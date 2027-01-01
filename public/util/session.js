import { state } from './state.js';
import { applyRowEdits, parseTwoColumn } from './parsers.js';
import { normalizeHex } from './format.js';
import { SPECTRAL7_COLORS } from './constants.js';

export const SESSION_VERSION = 5;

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

function serializePlotLine(line) {
  return {
    nick: line.nick,
    title: line.title,
    color: line.color,
    thickness: line.thickness,
    style: line.style,
    fill: line.fill,
    formula: line.formula,
    units: line.units,
    freq: line.freq,
    calculus: line.calculus
  };
}

function restorePlotLines(rawLines, existingByNick) {
  if (!Array.isArray(rawLines)) return [];
  return rawLines.filter(line => line && typeof line === 'object').map((line, index) => {
    const nick = String(line.nick || 'A').slice(0, 1).toUpperCase();
    const previous = existingByNick.get(nick);
    const thickness = Number(line.thickness ?? previous?.thickness ?? 2);
    const style = ['solid', 'dashed', 'dotted'].includes(line.style)
      ? line.style
      : previous?.style ?? 'solid';
    const units = ['lin', 'chg', 'pch', 'log'].includes(line.units)
      ? line.units
      : previous?.units ?? 'lin';
    const freq = ['orig', 'm', 'q', 'a'].includes(line.freq)
      ? line.freq
      : previous?.freq ?? 'orig';
    const calculus = ['none', 'deriv', 'integral'].includes(line.calculus)
      ? line.calculus
      : previous?.calculus ?? 'none';

    return {
      id: crypto.randomUUID(),
      nick,
      title: String(line.title || `Line ${nick}`),
      color: normalizeHex(line.color, previous?.color ?? SPECTRAL7_COLORS[index % SPECTRAL7_COLORS.length]),
      thickness: Number.isFinite(thickness) ? Math.min(10, Math.max(0.5, thickness)) : 2,
      style,
      fill: typeof line.fill === 'boolean' ? line.fill : previous?.fill ?? false,
      formula: String(line.formula || previous?.formula || 'a'),
      units,
      freq,
      calculus
    };
  });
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
          pathB: d.pathB ?? '.observations[].value',
          ...(d.rowEdits && Object.keys(d.rowEdits).length ? { rowEdits: d.rowEdits } : {})
        };
      })
    },
    plot: {
      activePlotId: state.activePlotId,
      plots: state.plots.map(plot => ({
        id: plot.id,
        name: plot.name,
        lines: plot.lines.map(serializePlotLine),
        axisTitles: { ...plot.axisTitles },
        range: plot.range
      })),
      lines: state.lines.map(serializePlotLine),
      axisTitles: { ...state.axisTitles },
      range: state.range
    },
    analyze: {
      regY: regYEl ? regYEl.value : '',
      regX,
      quantileN: quantileEl ? Math.max(2, parseInt(quantileEl.value, 10) || 4) : 4
    }
  };
}

export function downloadSessionJson(filename = 'cairn-session.json') {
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
      const rowEdits = d.rowEdits && typeof d.rowEdits === 'object' && !Array.isArray(d.rowEdits)
        ? d.rowEdits
        : {};
      const rows = applyRowEdits(
        parseTwoColumn(rawText, '', { mode, colA, colB, pathA, pathB }),
        rowEdits
      );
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
        rowEdits,
        status,
        error,
        expanded: false,
        showPreview: false
      };
    })
  );

  state.datasets = datasets;

  const existingByNick = new Map(state.lines.map(line => [line.nick, line]));
  const rawPlots = Array.isArray(cfg.plot?.plots)
    ? cfg.plot.plots.filter(plot => plot && typeof plot === 'object')
    : [];
  if (rawPlots.length) {
    const usedIds = new Set();
    state.plots = rawPlots.map((plot, index) => {
      const id = typeof plot.id === 'string' && plot.id && !usedIds.has(plot.id)
        ? plot.id
        : `plot-${crypto.randomUUID()}`;
      usedIds.add(id);
      return {
        id,
        name: String(plot.name || `Plot ${index + 1}`),
        lines: restorePlotLines(plot.lines, existingByNick),
        axisTitles: {
          x: String(plot.axisTitles?.x ?? 'Date'),
          y: String(plot.axisTitles?.y ?? 'Value')
        },
        range: ['1Y', '5Y', '10Y', 'MAX'].includes(plot.range) ? plot.range : 'MAX'
      };
    });
    state.activePlotId = state.plots.find(plot => plot.id === cfg.plot.activePlotId)?.id || state.plots[0].id;
  } else {
    const id = state.plots[0]?.id || `plot-${crypto.randomUUID()}`;
    state.plots = [{
      id,
      name: 'Plot 1',
      lines: restorePlotLines(cfg.plot?.lines, existingByNick),
      axisTitles: {
        x: String(cfg.plot?.axisTitles?.x ?? 'Date'),
        y: String(cfg.plot?.axisTitles?.y ?? 'Value')
      },
      range: ['1Y', '5Y', '10Y', 'MAX'].includes(cfg.plot?.range) ? cfg.plot.range : 'MAX'
    }];
    state.activePlotId = id;
  }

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
