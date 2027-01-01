import { LOWER } from '../util/constants.js';
import { state } from '../util/state.js';
import { readDragPayload } from '../util/format.js';
import {
  applyRowEdits,
  DEFAULT_HTML_PARSER_SCRIPT,
  parseHtmlScriptRows,
  parseTwoColumn
} from '../util/parsers.js';
import { nextLowerNick } from '../util/series.js';

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function highlightJs(code) {
  const escaped = escapeAttr(code);
  const tokenRegex =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|for|of|in|new|try|catch|throw|continue|break)\b|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*(?=\s*\())/gm;
  return escaped.replace(tokenRegex, match => {
    if (match.startsWith('//') || match.startsWith('/*')) {
      return `<span class="tok-cmt">${match}</span>`;
    }
    if (match.startsWith("'") || match.startsWith('"') || match.startsWith('`')) {
      return `<span class="tok-str">${match}</span>`;
    }
    if (/^\d/.test(match)) {
      return `<span class="tok-num">${match}</span>`;
    }
    if (/^(const|let|var|function|return|if|else|for|of|in|new|try|catch|throw|continue|break)$/.test(match)) {
      return `<span class="tok-kw">${match}</span>`;
    }
    return `<span class="tok-fn">${match}</span>`;
  });
}

function syncHtmlHighlight(node, dsId) {
  const textarea = node.querySelector(`[data-html-script="${dsId}"]`);
  const pre = node.querySelector(`[data-html-highlight="${dsId}"]`);
  if (!textarea || !pre) return;
  const codeEl = pre.querySelector('code');
  if (codeEl) codeEl.innerHTML = highlightJs(textarea.value) + '\n';
  pre.scrollTop = textarea.scrollTop;
  pre.scrollLeft = textarea.scrollLeft;
}

function parseDatasetRows(ds) {
  let rows;
  if (ds.type === 'html') {
    rows = parseHtmlScriptRows(ds.rawText, ds.htmlScript || DEFAULT_HTML_PARSER_SCRIPT, {
      url: ds.sourceValue || '',
      type: 'html',
      colA: ds.colA ?? 0,
      colB: ds.colB ?? 1
    });
  } else {
    const mode = ds.type === 'json' ? 'json' : ds.type === 'csv' ? 'csv' : 'auto';
    rows = parseTwoColumn(ds.rawText, ds.regex || '', {
      mode,
      colA: ds.colA ?? 0,
      colB: ds.colB ?? 1,
      pathA: ds.pathA ?? '.observations[].date',
      pathB: ds.pathB ?? '.observations[].value'
    });
  }
  return applyRowEdits(rows, ds.rowEdits);
}

function wirePreviewCellEditing(node, ds, onChange) {
  node.querySelectorAll('[data-edit-field]').forEach(cell => {
    const editCell = () => {
      if (cell.querySelector('input')) return;
      const rowIndex = Number(cell.dataset.editRow);
      const field = cell.dataset.editField;
      const row = ds.rows[rowIndex];
      if (!row || (field !== 'x' && field !== 'y')) return;

      const input = document.createElement('input');
      input.type = field === 'y' ? 'number' : 'text';
      input.value = String(row[field] ?? '');
      input.className = 'preview-cell-input';
      input.setAttribute('aria-label', cell.getAttribute('aria-label'));
      if (field === 'y') input.step = 'any';
      cell.replaceChildren(input);
      input.focus();
      input.select();

      let finished = false;
      const finish = commit => {
        if (finished) return;
        if (!commit) {
          finished = true;
          cell.textContent = String(row[field] ?? '');
          return;
        }

        const value = field === 'x' ? input.value.trim() : input.valueAsNumber;
        if ((field === 'x' && !value) || (field === 'y' && !Number.isFinite(value))) {
          input.setCustomValidity(field === 'x' ? 'Enter a non-empty value.' : 'Enter a finite number.');
          input.reportValidity();
          input.focus();
          return;
        }

        finished = true;
        row[field] = value;
        const existingEdits = ds.rowEdits?.[rowIndex] || {};
        ds.rowEdits = {
          ...ds.rowEdits,
          [rowIndex]: { ...existingEdits, [field]: value }
        };
        cell.textContent = String(value);
        onChange();
      };

      input.addEventListener('input', () => input.setCustomValidity(''));
      input.addEventListener('blur', () => finish(true));
      input.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      });
    };

    cell.addEventListener('click', editCell);
    cell.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        editCell();
      }
    });
  });
}

function moveDataset(sourceId, beforeDatasetId = null) {
  const srcIdx = state.datasets.findIndex(d => d.id === sourceId);
  if (srcIdx === -1) return;
  const [item] = state.datasets.splice(srcIdx, 1);

  if (beforeDatasetId && beforeDatasetId !== sourceId) {
    const targetIdx = state.datasets.findIndex(d => d.id === beforeDatasetId);
    if (targetIdx !== -1) {
      state.datasets.splice(targetIdx, 0, item);
      return;
    }
  }
  state.datasets.push(item);
}

function clearDragClasses() {
  document
    .querySelectorAll('.dragging, .drag-target')
    .forEach(el => el.classList.remove('dragging', 'drag-target'));
}

function renderParserControls(ds) {
  if (ds.type === 'html') {
    const scriptVal = ds.htmlScript || DEFAULT_HTML_PARSER_SCRIPT;
    return `
      <div class="row" style="flex-direction:column;align-items:stretch;gap:6px;">
        <div class="row" style="justify-content:space-between;margin:0;">
          <span class="muted">HTML DOM Script (<code>doc, meta</code> → <code>{ colA, colB }</code> or <code>{ rows }</code>)</span>
          <div class="row" style="margin:0;">
            <button type="button" class="secondary" data-inspect-html="${ds.id}">Inspect Tables</button>
            <button type="button" class="secondary" data-reset-html="${ds.id}">Reset Skeleton</button>
            <button class="secondary" data-reparse="${ds.id}">Apply Parser</button>
          </div>
        </div>
        <div class="html-editor-shell">
          <pre class="html-highlight-layer" data-html-highlight="${ds.id}" aria-hidden="true"><code>${highlightJs(scriptVal)}\n</code></pre>
          <textarea
            class="html-script-input"
            data-html-script="${ds.id}"
            spellcheck="false"
          >${escapeAttr(scriptVal)}</textarea>
        </div>
        <pre data-html-inspect-out="${ds.id}" style="display:none;margin:0;max-height:160px;overflow:auto;"></pre>
      </div>
    `;
  }

  if (ds.type === 'json') {
    return `
      <div class="row">
        <label class="muted">colA jq:
          <input data-jq-a="${ds.id}" value="${escapeAttr(ds.pathA ?? '.observations[].date')}" style="width:220px;font-family:monospace;" />
        </label>
        <label class="muted">colB jq:
          <input data-jq-b="${ds.id}" value="${escapeAttr(ds.pathB ?? '.observations[].value')}" style="width:220px;font-family:monospace;" />
        </label>
        <button class="secondary" data-reparse="${ds.id}">Apply Parser</button>
      </div>
    `;
  }

  return `
    <div class="row">
      <label class="muted">colA index:
        <input type="number" min="0" data-col-a="${ds.id}" value="${ds.colA ?? 0}" style="width:76px;font-family:monospace;" />
      </label>
      <label class="muted">colB index:
        <input type="number" min="0" data-col-b="${ds.id}" value="${ds.colB ?? 1}" style="width:76px;font-family:monospace;" />
      </label>
      <button class="secondary" data-reparse="${ds.id}">Apply Parser</button>
    </div>
  `;
}

function renderDatasetNode(ds, nickCounts, onChange) {
  const dup = (nickCounts.get(ds.nick) || 0) > 1;
  const hasError = dup || ds.status === 'err' || ds.rows.length === 0;
  const opts = LOWER.map(l => `<option value="${l}" ${ds.nick === l ? 'selected' : ''}>${l}</option>`).join('');
  const node = document.createElement('div');
  node.draggable = true;
  node.dataset.dsId = ds.id;

  if (!ds.expanded) {
    node.className = `ds-tile ${hasError ? 'has-error' : ''}`;
    const statusMsg = dup ? 'Duplicate nick' : (ds.error || (ds.rows.length === 0 ? 'Parse error' : 'Click to expand'));
    node.innerHTML = `
      <div class="row" style="justify-content:space-between;align-items:flex-start;margin:0;">
        <select data-nick="${ds.id}">${opts}</select>
        <button type="button" class="btn-x" data-del="${ds.id}" title="Remove dataset" aria-label="Remove dataset">×</button>
      </div>
      <div class="ds-tile-title">${escapeAttr(ds.label)}</div>
      <div class="muted">${escapeAttr(statusMsg)}</div>
    `;
    node.querySelector('[data-nick]').addEventListener('click', e => e.stopPropagation());
    node.addEventListener('click', () => {
      ds.expanded = true;
      renderDataTree(onChange);
    });
    node.querySelector('[data-nick]').onchange = e => {
      ds.nick = e.target.value;
      renderDataTree(onChange);
      onChange();
    };
    node.querySelector('[data-del]').onclick = e => {
      e.stopPropagation();
      state.datasets = state.datasets.filter(d => d.id !== ds.id);
      renderDataTree(onChange);
      onChange();
    };
  } else {
    node.className = 'ds-row';
    const maxPreviewPage = Math.max(0, Math.ceil(ds.rows.length / 7) - 1);
    ds.previewPage = Math.min(
      Number.isInteger(ds.previewPage) ? Math.max(0, ds.previewPage) : 0,
      maxPreviewPage
    );
    const previewStart = ds.previewPage * 7;
    const previewRows = ds.rows.slice(previewStart, previewStart + 7).map((row, index) => ({
      row,
      index: previewStart + index
    }));
    const previewEnd = previewStart + previewRows.length;
    const sourceArg = ds.sourceValue || (ds.manualText ? 'manual text' : 'uploaded file');
    node.innerHTML = `
      <div class="row">
        <span class="muted" title="Drag to reorder datasets">⋮⋮</span>
        <select data-nick="${ds.id}">${opts}</select>
        ${dup ? '<span class="warn">Duplicate</span>' : ''}
        <input data-label="${ds.id}" value="${escapeAttr(ds.label)}" aria-label="Dataset label" placeholder="Dataset label" style="min-width:160px;font-weight:600;" />
        <span class="badge">${(ds.type || 'csv').toUpperCase()}</span>
        <span class="muted" title="Source argument">src: <code>${escapeAttr(sourceArg)}</code></span>
        <span class="${hasError ? 'err' : 'ok'}">${ds.rows.length} rows ${ds.error ? '— ' + escapeAttr(ds.error) : ''}</span>
        <div class="row" style="margin-left:auto;">
          <button class="secondary" data-collapse="${ds.id}">Collapse</button>
          <button class="secondary" data-preview="${ds.id}">${ds.showPreview ? 'Hide Preview' : 'Preview CSV'}</button>
          <button type="button" class="btn-x" data-del="${ds.id}" title="Remove dataset" aria-label="Remove dataset">×</button>
        </div>
      </div>
      ${renderParserControls(ds)}
      ${ds.showPreview ? `
        <table>
          <thead><tr><th>colA</th><th>colB</th></tr></thead>
          <tbody>${previewRows.map(({ row, index }) => `
            <tr>
              <td class="editable-cell" data-edit-row="${index}" data-edit-field="x" tabindex="0" aria-label="Edit colA value, row ${index + 1}" title="Click to edit">${escapeAttr(row.x)}</td>
              <td class="editable-cell" data-edit-row="${index}" data-edit-field="y" tabindex="0" aria-label="Edit colB value, row ${index + 1}" title="Click to edit">${escapeAttr(row.y)}</td>
            </tr>
          `).join('')}</tbody>
        </table>
        <div class="row" style="justify-content:space-between;margin-top:8px;">
          <span class="muted">${ds.rows.length ? `Showing lines ${previewStart + 1}-${previewEnd} of ${ds.rows.length}` : 'No preview rows'}</span>
          <div class="row" style="margin:0;">
            ${ds.previewPage > 0 ? '<button type="button" class="secondary" data-preview-prev>Previous 7 lines</button>' : ''}
            ${previewEnd < ds.rows.length ? '<button type="button" class="secondary" data-preview-next>Next 7 lines</button>' : ''}
          </div>
        </div>
      ` : ''}
    `;
    node.querySelector('[data-nick]').onchange = e => {
      ds.nick = e.target.value;
      renderDataTree(onChange);
      onChange();
    };
    node.querySelector('[data-label]').onchange = e => {
      ds.label = e.target.value.trim() || ds.sourceValue || 'dataset';
      onChange();
    };
    node.querySelector('[data-collapse]').onclick = () => {
      ds.expanded = false;
      renderDataTree(onChange);
    };
    node.querySelector('[data-preview]').onclick = () => {
      ds.showPreview = !ds.showPreview;
      renderDataTree(onChange);
    };
    const previousPreviewBtn = node.querySelector('[data-preview-prev]');
    if (previousPreviewBtn) {
      previousPreviewBtn.onclick = () => {
        ds.previewPage -= 1;
        renderDataTree(onChange);
      };
    }
    const nextPreviewBtn = node.querySelector('[data-preview-next]');
    if (nextPreviewBtn) {
      nextPreviewBtn.onclick = () => {
        ds.previewPage += 1;
        renderDataTree(onChange);
      };
    }
    wirePreviewCellEditing(node, ds, onChange);
    node.querySelector('[data-del]').onclick = () => {
      state.datasets = state.datasets.filter(d => d.id !== ds.id);
      renderDataTree(onChange);
      onChange();
    };

    const htmlScriptEl = node.querySelector(`[data-html-script="${ds.id}"]`);
    if (htmlScriptEl) {
      syncHtmlHighlight(node, ds.id);
      htmlScriptEl.addEventListener('input', () => {
        ds.htmlScript = htmlScriptEl.value;
        syncHtmlHighlight(node, ds.id);
      });
      htmlScriptEl.addEventListener('scroll', () => {
        syncHtmlHighlight(node, ds.id);
      });
    }

    const inspectBtn = node.querySelector(`[data-inspect-html="${ds.id}"]`);
    if (inspectBtn) {
      inspectBtn.onclick = () => {
        const out = node.querySelector(`[data-html-inspect-out="${ds.id}"]`);
        if (!out || typeof DOMParser === 'undefined') return;
        const doc = new DOMParser().parseFromString(ds.rawText || '', 'text/html');
        const tables = Array.from(doc.querySelectorAll('table'));
        const summary = tables.map((t, i) => {
          const rows = Array.from(t.querySelectorAll('tr'));
          const firstRow = rows[0]
            ? Array.from(rows[0].querySelectorAll('th, td')).map(c => c.textContent.replace(/\s+/g, ' ').trim()).slice(0, 6)
            : [];
          const sampleRow = rows.find(r => r.querySelector('td'));
          const sampleCells = sampleRow
            ? Array.from(sampleRow.querySelectorAll('th, td')).map(c => c.textContent.replace(/\s+/g, ' ').trim()).slice(0, 6)
            : [];
          return `[table ${i}] id="${t.id || ''}" rows=${rows.length} hdr=${JSON.stringify(firstRow)} sample=${JSON.stringify(sampleCells)}`;
        });
        out.style.display = 'block';
        out.textContent = summary.length ? summary.join('\n') : 'No <table> elements found in rawText.';
      };
    }

    const resetHtmlBtn = node.querySelector(`[data-reset-html="${ds.id}"]`);
    if (resetHtmlBtn) {
      resetHtmlBtn.onclick = () => {
        ds.htmlScript = DEFAULT_HTML_PARSER_SCRIPT;
        renderDataTree(onChange);
      };
    }

    node.querySelector('[data-reparse]').onclick = () => {
      if (ds.type === 'html') {
        ds.htmlScript = node.querySelector(`[data-html-script="${ds.id}"]`)?.value ?? DEFAULT_HTML_PARSER_SCRIPT;
      } else if (ds.type === 'json') {
        ds.pathA = node.querySelector(`[data-jq-a="${ds.id}"]`)?.value ?? '.observations[].date';
        ds.pathB = node.querySelector(`[data-jq-b="${ds.id}"]`)?.value ?? '.observations[].value';
      } else {
        ds.colA = Math.max(0, parseInt(node.querySelector(`[data-col-a="${ds.id}"]`)?.value, 10) || 0);
        ds.colB = Math.max(0, parseInt(node.querySelector(`[data-col-b="${ds.id}"]`)?.value, 10) || 1);
      }
      ds.rowEdits = {};
      ds.rows = parseDatasetRows(ds);
      ds.status = ds.rows.length ? 'ok' : 'err';
      ds.error = ds.rows.length ? '' : 'No parseable rows';
      renderDataTree(onChange);
      onChange();
    };
  }

  node.addEventListener('dragstart', e => {
    e.stopPropagation();
    state.dragPayload = { kind: 'dataset', id: ds.id };
    node.classList.add('dragging');
    e.dataTransfer.setData('text/plain', JSON.stringify(state.dragPayload));
  });
  node.addEventListener('dragend', () => {
    state.dragPayload = null;
    clearDragClasses();
  });
  node.addEventListener('dragover', e => {
    e.preventDefault();
    e.stopPropagation();
    node.classList.add('drag-target');
  });
  node.addEventListener('dragleave', () => node.classList.remove('drag-target'));
  node.addEventListener('drop', e => {
    e.preventDefault();
    e.stopPropagation();
    const payload = readDragPayload(e, state.dragPayload);
    if (!payload || payload.kind !== 'dataset' || payload.id === ds.id) return;
    moveDataset(payload.id, ds.id);
    renderDataTree(onChange);
    onChange();
  });

  return node;
}

export function renderDataTree(onChange) {
  const root = document.getElementById('dataTree');
  root.innerHTML = '';
  const nickCounts = new Map();
  state.datasets.forEach(d => nickCounts.set(d.nick, (nickCounts.get(d.nick) || 0) + 1));

  root.ondragover = e => {
    const payload = readDragPayload(e, state.dragPayload);
    if (payload?.kind === 'dataset') e.preventDefault();
  };
  root.ondrop = e => {
    const payload = readDragPayload(e, state.dragPayload);
    if (payload?.kind !== 'dataset') return;
    e.preventDefault();
    moveDataset(payload.id);
    renderDataTree(onChange);
    onChange();
  };

  state.datasets.forEach(ds => root.appendChild(renderDatasetNode(ds, nickCounts, onChange)));
}

export async function addDataset(onChange) {
  const type = document.getElementById('srcType').value;
  const input = document.getElementById('srcInput').value.trim();
  const fileInput = document.getElementById('srcFile');
  const manual = document.getElementById('manualText').value;
  const nick = nextLowerNick();

  let rawText = '';
  let label = input || type;
  let status = 'ok';
  let error = '';

  const hasFile = Boolean(fileInput.files && fileInput.files[0]);
  const hasUrl = !hasFile && /^https?:\/\//i.test(input);

  try {
    if (hasFile) {
      const f = fileInput.files[0];
      label = f.name;
      rawText = await f.text();
    } else if (type === 'fred') {
      const code = (input || 'GDP').toUpperCase();
      label = `FRED:${code}`;
      const res = await fetch(`/api/series/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'FRED fetch failed');
      rawText = data.observations.map(o => `${o.date},${o.value}`).join('\n');
    } else if (hasUrl) {
      label = input;
      const res = await fetch('/api/fetch-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: input })
      });
      const data = await res.json();
      rawText = data.rawText || '';
      if (!res.ok) {
        status = 'err';
        error = data.error || 'URL fetch failed';
      }
    } else {
      label = `${type.toUpperCase()}:manual`;
      rawText = manual;
    }
  } catch (e) {
    status = 'err';
    error = e.message;
  }

  const ds = {
    id: crypto.randomUUID(),
    folderId: state.folders[0]?.id || null,
    type,
    sourceValue: type === 'fred' ? (input || 'GDP').toUpperCase() : input,
    manualText: !hasFile && !hasUrl ? manual : '',
    htmlScript: type === 'html' ? DEFAULT_HTML_PARSER_SCRIPT : '',
    nick,
    label,
    rawText,
    regex: '',
    colA: 0,
    colB: 1,
    pathA: '.observations[].date',
    pathB: '.observations[].value',
    rows: [],
    status,
    error,
    expanded: false,
    showPreview: false
  };

  ds.rows = parseDatasetRows(ds);
  if (status === 'ok' && ds.rows.length === 0) {
    ds.status = 'err';
    ds.error = 'No parseable rows';
  }

  state.datasets.push(ds);
  fileInput.value = '';
  renderDataTree(onChange);
  onChange();
}

export function initDataPane(onChange) {
  document.getElementById('addSourceBtn').onclick = () => addDataset(onChange);
  renderDataTree(onChange);
}
