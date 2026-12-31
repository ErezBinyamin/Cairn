function parseHtmlTableRows(rawText) {
  if (typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(rawText, 'text/html');
  const table =
    doc.querySelector('#data-table-observations') ||
    Array.from(doc.querySelectorAll('table')).find(t =>
      /date/i.test(t.textContent || '') && /value/i.test(t.textContent || '')
    );
  if (!table) return null;

  const rows = [];
  for (const tr of table.querySelectorAll('tbody tr')) {
    const th = tr.querySelector('th');
    const tds = tr.querySelectorAll('td');
    const x = (th ? th.textContent : tds[0]?.textContent || '').trim();
    const rawY = (th ? tds[0]?.textContent : tds[1]?.textContent || '').trim();
    if (!x || !rawY || rawY === '.') continue;
    const y = Number(rawY);
    if (Number.isFinite(y)) rows.push({ x, y });
  }
  return rows;
}

function tokenizeJqExpr(expr) {
  const cleaned = String(expr || '').trim();
  if (!cleaned) return [];
  // Split top-level pipes, then extract .field, [index], or []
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
    const htmlRows = parseHtmlTableRows(trimmed);
    if (htmlRows && htmlRows.length > 0) return htmlRows;
  }

  return parseCsvColumns(text, opts.colA ?? 0, opts.colB ?? 1);
}
