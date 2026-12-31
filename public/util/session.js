import { state } from './state.js';
import { parseTwoColumn } from './parsers.js';
import { normalizeHex } from './format.js';
import { SPECTRAL7_COLORS } from './constants.js';

export const SESSION_VERSION = 4;

function inferSourceFields(ds) {
  if (ds.type && ds.sourceValue !== undefined) {
    return {
      type: ds.type,
      sourceValue: ds.sourceValue,
      manualText: ds.manualText ?? ''
    };
  }
  if (typeof ds.label === 'string' && ds.label.startsWith('FRED:')) {
    return { type: 'fred', sourceValue: ds.label.slice(5).trim(), manualText: '' };
  }
  if (typeof ds.label === 'string' && /^https?:\/\//i.test(ds.label)) {
    return { type: 'json', sourceValue: ds.label, manualText: '' };
  }
  return { type: 'csv', sourceValue: '', manualText: ds.rawText ?? '' };
}

export function exportSessionConfig() {
  const regYEl = document.getElementById('regY');
  const quantileEl = document.getElementById('quantileN');
  const regX = Array.from(document.querySelectorAll('#regXChecks input:checked')).map(i => i.value);

  return {
    version: SESSION_VERSION,
    data: {
      datasets: state.datasets.map(d => {
        const src = inferSourceFields(d);
        return {
          type: src.type,
          sourceValue: src.sourceValue,
          ...(src.manualText ? { manualText: src.manualText } : {}),
          nick: d.nick,
          label: d.label,
          colA: d.colA ?? 0,
          colB: d.colB ?? 1,
          pathA: d.pathA ?? '.observations[].date',
          pathB: d.pathB ?? '.observations[].value'
        };
      })
    },
    plot: {
      lines: state.lines.map(l => ({
        nick: l.nick,
        title: l.title,
        formula: l.formula
      }))
    },
    analyze: {
      regY: regYEl ? regYEl.value : '',
      regX,
      quantileN: quantileEl ? Math.max(2, parseInt(quantileEl.value, 10) || 4) : 4
    }
  };
}

export function downloadSessionJson(filename = 'fred-clone-session.json') {
  const payload = JSON.stringify(exportSessionConfig(), null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function fetchDatasetRawText(entry) {
  const type = entry.type || 'csv';
  const sourceValue = String(entry.sourceValue || '').trim();

  if (type === 'fred') {
    const code = (sourceValue || String(entry.label || '').replace(/^FRED:/i, '') || 'GDP').toUpperCase();
    const res = await fetch(`/api/series/${encodeURIComponent(code)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'FRED fetch failed');
    return {
      rawText: data.observations.map(o => `${o.date},${o.value}`).join('\n'),
      status: 'ok',
      error: ''
    };
  }

  if (/^https?:\/\//i.test(sourceValue)) {
    const res = await fetch('/api/fetch-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: sourceValue })
    });
    const data = await res.json();
    return {
      rawText: data.rawText || '',
      status: res.ok ? 'ok' : 'err',
      error: res.ok ? '' : (data.error || 'URL fetch failed')
    };
  }

  return {
    rawText: String(entry.manualText ?? ''),
    status: 'ok',
    error: ''
  };
}

export async function importSessionConfig(rawJson) {
  const cfg = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  if (!cfg || typeof cfg !== 'object') throw new Error('Invalid session JSON.');

  const rawEntries = Array.isArray(cfg.data?.datasets) ? cfg.data.datasets : [];
  const defaultFolderId = state.folders[0]?.id ?? null;

  const datasets = await Promise.all(
    rawEntries.map(async d => {
      const src = inferSourceFields(d);
      const colA = Math.max(0, parseInt(d.colA, 10) || 0);
      const colB = Math.max(0, parseInt(d.colB, 10) || 1);
      const pathA = String(d.pathA ?? '.observations[].date');
      const pathB = String(d.pathB ?? '.observations[].value');

      let rawText = '';
      let status = 'ok';
      let error = '';

      try {
        const fetched = await fetchDatasetRawText({ ...d, ...src });
        rawText = fetched.rawText;
        status = fetched.status;
        error = fetched.error;
      } catch (err) {
        status = 'err';
        error = err.message;
      }

      const mode = src.type === 'json' ? 'json' : src.type === 'csv' ? 'csv' : 'auto';
      const rows = parseTwoColumn(rawText, '', { mode, colA, colB, pathA, pathB });
      if (status === 'ok' && rows.length === 0) {
        status = 'err';
        error = 'No parseable rows';
      }

      return {
        id: crypto.randomUUID(),
        folderId: defaultFolderId,
        type: src.type,
        sourceValue: src.sourceValue,
        manualText: src.manualText,
        nick: String(d.nick || 'a').slice(0, 1),
        label: String(d.label || src.sourceValue || 'dataset'),
        rawText,
        regex: '',
        colA,
        colB,
        pathA,
        pathB,
        rows,
        status,
        error,
        expanded: false,
        showPreview: false
      };
    })
  );

  state.datasets = datasets;

  const existingByNick = new Map(state.lines.map(l => [l.nick, l]));
  const incomingLines = Array.isArray(cfg.plot?.lines) ? cfg.plot.lines : [];
  state.lines = incomingLines.map((l, idx) => {
    const nick = String(l.nick || 'A').slice(0, 1).toUpperCase();
    const prev = existingByNick.get(nick);
    const color = normalizeHex(prev?.color, SPECTRAL7_COLORS[idx % SPECTRAL7_COLORS.length]);
    return {
      id: prev?.id || crypto.randomUUID(),
      nick,
      title: String(l.title || `Line ${nick}`),
      color,
      thickness: prev?.thickness ?? 2,
      style: prev?.style ?? 'solid',
      fill: prev?.fill ?? false,
      formula: String(l.formula || 'a'),
      units: prev?.units ?? 'lin',
      freq: prev?.freq ?? 'orig',
      calculus: prev?.calculus ?? 'none'
    };
  });

  const analyze = cfg.analyze || {};
  const quantileEl = document.getElementById('quantileN');
  if (quantileEl && Number.isFinite(Number(analyze.quantileN))) {
    quantileEl.value = String(Math.max(2, parseInt(analyze.quantileN, 10)));
  }

  return {
    regY: typeof analyze.regY === 'string' ? analyze.regY : '',
    regX: Array.isArray(analyze.regX) ? analyze.regX.map(String) : []
  };
}
