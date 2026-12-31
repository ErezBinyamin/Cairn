import { LOWER } from '../util/constants.js';
import { state } from '../util/state.js';
import { readDragPayload } from '../util/format.js';
import { parseTwoColumn } from '../util/parsers.js';
import { nextLowerNick } from '../util/series.js';

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseDatasetRows(ds) {
  const mode = ds.type === 'json' ? 'json' : ds.type === 'csv' ? 'csv' : 'auto';
  return parseTwoColumn(ds.rawText, ds.regex || '', {
    mode,
    colA: ds.colA ?? 0,
    colB: ds.colB ?? 1,
    pathA: ds.pathA ?? '.observations[].date',
    pathB: ds.pathB ?? '.observations[].value'
  });
}

function moveDataset(sourceId, targetFolderId, beforeDatasetId = null) {
  const srcIdx = state.datasets.findIndex(d => d.id === sourceId);
  if (srcIdx === -1) return;
  const [item] = state.datasets.splice(srcIdx, 1);
  item.folderId = targetFolderId || null;

  if (beforeDatasetId && beforeDatasetId !== sourceId) {
    const targetIdx = state.datasets.findIndex(d => d.id === beforeDatasetId);
    if (targetIdx !== -1) {
      state.datasets.splice(targetIdx, 0, item);
      return;
    }
  }
  state.datasets.push(item);
}

function moveFolder(sourceFolderId, targetFolderId) {
  if (!sourceFolderId || !targetFolderId || sourceFolderId === targetFolderId) return;
  const from = state.folders.findIndex(f => f.id === sourceFolderId);
  const to = state.folders.findIndex(f => f.id === targetFolderId);
  if (from === -1 || to === -1) return;
  const [moved] = state.folders.splice(from, 1);
  state.folders.splice(to, 0, moved);
}

function clearDragClasses() {
  document.querySelectorAll('.dragging, .drag-target, .drag-over, .drag-target-folder')
    .forEach(el => el.classList.remove('dragging', 'drag-target', 'drag-over', 'drag-target-folder'));
}

function renderParserControls(ds) {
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
    const previewRows = ds.rows.slice(0, 12);
    const sourceArg = ds.sourceValue || (ds.manualText ? 'manual text' : 'uploaded file');
    node.innerHTML = `
      <div class="row">
        <span class="muted" title="Drag to reorder or drop into a folder">⋮⋮</span>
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
          <tbody>${previewRows.map(r => `<tr><td>${escapeAttr(r.x)}</td><td>${r.y}</td></tr>`).join('')}</tbody>
        </table>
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
    node.querySelector('[data-del]').onclick = () => {
      state.datasets = state.datasets.filter(d => d.id !== ds.id);
      renderDataTree(onChange);
      onChange();
    };
    node.querySelector('[data-reparse]').onclick = () => {
      if (ds.type === 'json') {
        ds.pathA = node.querySelector(`[data-jq-a="${ds.id}"]`)?.value ?? '.observations[].date';
        ds.pathB = node.querySelector(`[data-jq-b="${ds.id}"]`)?.value ?? '.observations[].value';
      } else {
        ds.colA = Math.max(0, parseInt(node.querySelector(`[data-col-a="${ds.id}"]`)?.value, 10) || 0);
        ds.colB = Math.max(0, parseInt(node.querySelector(`[data-col-b="${ds.id}"]`)?.value, 10) || 1);
      }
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
    moveDataset(payload.id, ds.folderId, ds.id);
    renderDataTree(onChange);
    onChange();
  });

  return node;
}

function wireFolderDrop(box, folderId, onChange) {
  box.addEventListener('dragover', e => {
    e.preventDefault();
    const payload = readDragPayload(e, state.dragPayload);
    if (payload?.kind === 'folder' && folderId && payload.id !== folderId) {
      box.classList.add('drag-target-folder');
    } else {
      box.classList.add('drag-over');
    }
  });
  box.addEventListener('dragleave', () => box.classList.remove('drag-over', 'drag-target-folder'));
  box.addEventListener('drop', e => {
    e.preventDefault();
    box.classList.remove('drag-over', 'drag-target-folder');
    const payload = readDragPayload(e, state.dragPayload);
    if (!payload) return;
    if (payload.kind === 'folder' && folderId) {
      moveFolder(payload.id, folderId);
      renderDataTree(onChange);
    } else if (payload.kind === 'dataset') {
      moveDataset(payload.id, folderId, null);
      renderDataTree(onChange);
      onChange();
    }
  });
}

export function renderDataTree(onChange) {
  const root = document.getElementById('dataTree');
  root.innerHTML = '';
  const nickCounts = new Map();
  state.datasets.forEach(d => nickCounts.set(d.nick, (nickCounts.get(d.nick) || 0) + 1));

  const unfiled = state.datasets.filter(d => !d.folderId);
  if (unfiled.length) {
    const unfiledBox = document.createElement('div');
    unfiledBox.className = 'folder-box';
    unfiledBox.innerHTML = `<div class="folder-header"><strong>Unfiled</strong><span class="muted">${unfiled.length}</span></div>`;
    const grid = document.createElement('div');
    grid.className = 'folder-items-grid';
    unfiled.forEach(ds => grid.appendChild(renderDatasetNode(ds, nickCounts, onChange)));
    unfiledBox.appendChild(grid);
    wireFolderDrop(unfiledBox, null, onChange);
    root.appendChild(unfiledBox);
  }

  state.folders.forEach(folder => {
    const items = state.datasets.filter(d => d.folderId === folder.id);
    const box = document.createElement('div');
    box.className = `folder-box ${folder.minimized ? 'minimized' : ''}`;
    box.draggable = true;

    const header = document.createElement('div');
    header.className = 'folder-header';
    header.innerHTML = `
      <span class="muted" title="Drag folder to move">⋮⋮</span>
      <span>📁</span>
      <input value="${escapeAttr(folder.name)}" style="font-weight:600;max-width:190px;width:100%;" />
      ${folder.minimized ? `<span class="muted">${items.length}</span>` : `<span class="muted">${items.length} items</span>`}
      <button type="button" class="secondary" data-min style="${folder.minimized ? '' : 'margin-left:auto;'}">${folder.minimized ? 'Expand' : 'Minimize'}</button>
      ${folder.minimized ? '' : '<button type="button" class="secondary" data-del>Delete</button>'}
    `;

    const nameInput = header.querySelector('input');
    nameInput.onclick = e => e.stopPropagation();
    nameInput.onchange = e => { folder.name = e.target.value.trim() || 'Untitled Folder'; };

    header.querySelector('[data-min]').onclick = e => {
      e.stopPropagation();
      folder.minimized = !folder.minimized;
      renderDataTree(onChange);
    };
    const delBtn = header.querySelector('[data-del]');
    if (delBtn) {
      delBtn.onclick = () => {
        state.datasets.forEach(d => { if (d.folderId === folder.id) d.folderId = null; });
        state.folders = state.folders.filter(f => f.id !== folder.id);
        renderDataTree(onChange);
      };
    }

    box.appendChild(header);

    if (!folder.minimized) {
      const grid = document.createElement('div');
      grid.className = 'folder-items-grid';
      items.forEach(ds => grid.appendChild(renderDatasetNode(ds, nickCounts, onChange)));
      box.appendChild(grid);
    }

    box.addEventListener('dragstart', e => {
      state.dragPayload = { kind: 'folder', id: folder.id };
      box.classList.add('dragging');
      e.dataTransfer.setData('text/plain', JSON.stringify(state.dragPayload));
    });
    box.addEventListener('dragend', () => {
      state.dragPayload = null;
      clearDragClasses();
    });

    wireFolderDrop(box, folder.id, onChange);
    root.appendChild(box);
  });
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
  document.getElementById('addFolderBtn').onclick = () => {
    state.folders.push({
      id: `folder-${crypto.randomUUID().slice(0, 8)}`,
      name: `Folder ${state.folders.length + 1}`,
      minimized: false
    });
    renderDataTree(onChange);
  };
  renderDataTree(onChange);
}
