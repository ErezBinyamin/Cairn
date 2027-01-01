export const DEFAULT_HTML_PARSER_SCRIPT = `// Edit selector / colAIdx / colBIdx for BLS "https://www.bls.gov/cps/cpsaat18.htm"
const tables = Array.from(doc.querySelectorAll('table'));
const table =
  doc.querySelector('#data-table-observations') ||
  tables.find(t => t.querySelectorAll('tr').length > 50) ||
  tables[0];

if (!table) return { colA: [], colB: [] };

const colAIdx = Number.isFinite(Number(meta?.colA)) ? Number(meta.colA) : 0;
const colBIdx = Number.isFinite(Number(meta?.colB)) ? Number(meta.colB) : 1;
const colA = [];
const colB = [];

for (const tr of table.querySelectorAll('tr')) {
  const cells = Array.from(tr.querySelectorAll('th, td')).map(el =>
    (el.textContent || '').replace(/\\s+/g, ' ').trim()
  );
  if (cells.length <= Math.max(colAIdx, colBIdx)) continue;

  const x = cells[colAIdx];
  const rawY = cells[colBIdx].replace(/[,$%\\s]/g, '').replace(/\\(\\d+\\)$/, '');
  const y = Number(rawY);
  if (x && Number.isFinite(y)) {
    colA.push(x);
    colB.push(y);
  }
}

return { colA, colB };
`;

function parseHtmlTableRows(rawText, colA = 0, colB = 1) {
  if (typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(rawText, 'text/html');
  const table =
    doc.querySelector('#data-table-observations') ||
    Array.from(doc.querySelectorAll('table')).find(t =>
      t.querySelectorAll('tbody tr').length > 0
    );
  if (!table) return null;

  const idxA = Math.max(0, parseInt(colA, 10) || 0);
  const idxB = Math.max(0, parseInt(colB, 10) || 1);
  const rows = [];

  for (const tr of table.querySelectorAll('tbody tr')) {
    const cells = Array.from(tr.querySelectorAll('th, td')).map(el =>
      (el.textContent || '').replace(/\s+/g, ' ').trim()
    );
    if (cells.length <= Math.max(idxA, idxB)) continue;

    const x = cells[idxA];
    const rawY = cells[idxB].replace(/[,$%]/g, '');
    if (!x || !rawY || rawY === '.' || rawY === '—' || rawY === '-') continue;

    const y = Number(rawY);
    if (Number.isFinite(y)) rows.push({ x, y });
  }
  return rows;
}

export function parseHtmlScriptRows(rawText, scriptText, meta = {}) {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(String(rawText || ''), 'text/html');
  const code = String(scriptText || DEFAULT_HTML_PARSER_SCRIPT);

  let out;
  try {
    const fn = new Function('doc', 'meta', `"use strict";\n${code}`);
    out = fn(doc, meta);
  } catch {
    return [];
  }

  if (!out) return [];
  if (Array.isArray(out)) {
    return out
      .map(r => ({ x: String(r?.x ?? '').trim(), y: Number(r?.y) }))
      .filter(r => r.x && Number.isFinite(r.y));
  }
  if (Array.isArray(out.rows)) {
    return out.rows
      .map(r => ({ x: String(r?.x ?? '').trim(), y: Number(r?.y) }))
      .filter(r => r.x && Number.isFinite(r.y));
  }
  if (Array.isArray(out.colA) && Array.isArray(out.colB)) {
    const len = Math.min(out.colA.length, out.colB.length);
    const rows = [];
    for (let i = 0; i < len; i++) {
      const x = String(out.colA[i] ?? '').trim();
      const y = Number(out.colB[i]);
      if (x && Number.isFinite(y)) rows.push({ x, y });
    }
    return rows;
  }
  return [];
}

function tokenizeJqExpr(expr) {
  const cleaned = String(expr || '').trim();
  if (!cleaned) return [];
  const stages = cleaned.split('|').map(s => s.trim()).filter(Boolean);
  const tokens = [];
  for (const stage of stages) {
    const re = /\.([A-Za-z0-9_-]+)|\[(\d*)\]/g;
    let m;
    while ((m = re.exec(stage)) !== null) {
      if (m[1] !== undefined) tokens.push({ type: 'prop', key: m[1] });
      else if (m[2] === '') tokens.push({ type: 'fanout' });
      else tokens.push({ type: 'index', idx: Number(m[2]) });
    }
  }
  return tokens;
}

function evalJqTokens(root, tokens) {
  let current = [root];
  for (const tok of tokens) {
    const next = [];
    for (const node of current) {
      if (node == null) continue;
      if (tok.type === 'prop' && typeof node === 'object' && !Array.isArray(node)) {
        if (tok.key in node) next.push(node[tok.key]);
      } else if (tok.type === 'index' && Array.isArray(node)) {
        if (tok.idx < node.length) next.push(node[tok.idx]);
      } else if (tok.type === 'fanout' && Array.isArray(node)) {
        for (const item of node) next.push(item);
      }
    }
    current = next;
  }
  return current;
}

export function parseCsvColumns(rawText, colA = 0, colB = 1) {
  const text = String(rawText || '').replace(/\r\n/g, '\n');
  const idxA = Math.max(0, parseInt(colA, 10) || 0);
  const idxB = Math.max(0, parseInt(colB, 10) || 1);
  const rows = [];

  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || /^observation_date,|^date,/i.test(line)) continue;
    const parts = line.split(/[,\t]+/).map(p => p.replace(/^"|"$/g, '').trim());
    const x = parts[idxA];
    const y = Number(parts[idxB]);
    if (x && Number.isFinite(y)) rows.push({ x, y });
  }
  return rows;
}

export function parseJsonJqPaths(rawText, pathA = '.observations[].date', pathB = '.observations[].value') {
  let data;
  try {
    data = JSON.parse(String(rawText || ''));
  } catch {
    return [];
  }

  const valsA = evalJqTokens(data, tokenizeJqExpr(pathA));
  const valsB = evalJqTokens(data, tokenizeJqExpr(pathB));
  const len = Math.min(valsA.length, valsB.length);
  const rows = [];

  for (let i = 0; i < len; i++) {
    const x = String(valsA[i] ?? '').trim();
    const y = Number(valsB[i]);
    if (x && Number.isFinite(y)) rows.push({ x, y });
  }
  return rows;
}

export function parseTwoColumn(rawText, regexStr, opts = {}) {
  const text = String(rawText || '').replace(/\r\n/g, '\n');
  const mode = opts.mode || 'auto';

  if (mode === 'html') {
    return parseHtmlScriptRows(text, opts.htmlScript || DEFAULT_HTML_PARSER_SCRIPT, {
      url: opts.url || '',
      type: 'html',
      colA: opts.colA ?? 0,
      colB: opts.colB ?? 1
    });
  }
  if (mode === 'json') {
    return parseJsonJqPaths(text, opts.pathA, opts.pathB);
  }
  if (mode === 'csv') {
    return parseCsvColumns(text, opts.colA ?? 0, opts.colB ?? 1);
  }

  if (regexStr && regexStr.trim()) {
    let re;
    try {
      re = new RegExp(regexStr.trim(), 'gm');
    } catch {
      return [];
    }
    const rows = [];
    let m;
    let safety = 0;
    while ((m = re.exec(text)) !== null) {
      if (++safety > 200000) break;
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      const x = (m[1] || '').trim();
      const y = Number((m[2] || '').trim());
      if (x && Number.isFinite(y)) rows.push({ x, y });
    }
    return rows;
  }

  const trimmed = text.trim();
  if (/^\s*<(!doctype|html|table|tbody|tr|div|section)/i.test(trimmed) || trimmed.includes('id="data-table-observations"')) {
    const htmlRows = parseHtmlTableRows(trimmed, opts.colA ?? 0, opts.colB ?? 1);
    if (htmlRows && htmlRows.length > 0) return htmlRows;
  }

  return parseCsvColumns(text, opts.colA ?? 0, opts.colB ?? 1);
}

export function applyRowEdits(rows, rowEdits) {
  if (!rowEdits || typeof rowEdits !== 'object' || Array.isArray(rowEdits)) return rows;

  return rows.map((row, index) => {
    const edit = rowEdits[index];
    if (!edit || typeof edit !== 'object' || Array.isArray(edit)) return row;

    const x = typeof edit.x === 'string' && edit.x.trim() ? edit.x : row.x;
    const y = typeof edit.y === 'number' && Number.isFinite(edit.y) ? edit.y : row.y;
    return x === row.x && y === row.y ? row : { x, y };
  });
}
