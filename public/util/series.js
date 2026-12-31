import { LOWER, UPPER } from './constants.js';
import { state } from './state.js';

export function nextLowerNick() {
  const used = new Set(state.datasets.map(d => d.nick));
  return LOWER.find(l => !used.has(l)) || 'a';
}

export function nextUpperNick() {
  const used = new Set(state.lines.map(l => l.nick));
  return UPPER.find(l => !used.has(l)) || 'A';
}

export function resampleRows(rows, freq) {
  if (freq === 'orig') return rows;
  const buckets = new Map();
  for (const { x, y } of rows) {
    const y4 = x.slice(0, 4);
    const m = parseInt(x.slice(5, 7), 10) || 1;
    let key = x;
    if (freq === 'm') key = `${y4}-${String(m).padStart(2, '0')}-01`;
    if (freq === 'q') key = `${y4}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
    if (freq === 'a') key = `${y4}-01-01`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(y);
  }
  return Array.from(buckets.entries()).sort().map(([x, vals]) => ({
    x,
    y: vals.reduce((a, b) => a + b, 0) / vals.length
  }));
}

export function applyUnits(pts, units) {
  if (units === 'lin') return pts;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const cur = pts[i].y;
    const prev = i > 0 ? pts[i - 1].y : null;
    let v = null;
    if (units === 'log' && cur > 0) v = Math.log(cur);
    else if (units === 'chg' && prev !== null) v = cur - prev;
    else if (units === 'pch' && prev !== null && prev !== 0) v = ((cur - prev) / prev) * 100;
    if (v !== null && Number.isFinite(v)) out.push({ x: pts[i].x, y: v });
  }
  return out;
}

export function applyCalculus(pts, mode) {
  if (mode === 'none' || pts.length < 2) return pts;
  if (mode === 'deriv') {
    return pts.slice(1).map((p, i) => ({ x: p.x, y: p.y - pts[i].y }));
  }
  if (mode === 'integral') {
    let acc = 0;
    return pts.map((p, i) => {
      if (i > 0) acc += 0.5 * (pts[i - 1].y + p.y);
      return { x: p.x, y: acc };
    });
  }
  return pts;
}

export function computeAllLines() {
  const lineMaps = new Map();
  const results = [];

  for (const line of state.lines) {
    const aligned = new Map();
    for (const ds of state.datasets) {
      for (const r of resampleRows(ds.rows, line.freq)) {
        if (!aligned.has(r.x)) aligned.set(r.x, {});
        aligned.get(r.x)[ds.nick] = r.y;
      }
    }
    for (const [nick, m] of lineMaps.entries()) {
      for (const [x, y] of m.entries()) {
        if (!aligned.has(x)) aligned.set(x, {});
        aligned.get(x)[nick] = y;
      }
    }

    const compiled = window.math.compile(line.formula || 'a');
    const dates = Array.from(aligned.keys()).sort();
    const series = [];
    for (const d of dates) {
      try {
        const val = compiled.evaluate(aligned.get(d));
        if (typeof val === 'number' && Number.isFinite(val)) series.push({ x: d, y: val });
      } catch {}
    }
    const pts = applyCalculus(applyUnits(series, line.units), line.calculus);
    lineMaps.set(line.nick, new Map(pts.map(p => [p.x, p.y])));
    results.push({ line, pts });
  }

  state.lastComputedLines = lineMaps;
  return results;
}

export function getAllSeriesMaps() {
  computeAllLines();
  const all = new Map();
  state.datasets.forEach(d => all.set(d.nick, {
    kind: 'dataset',
    label: d.label,
    map: new Map(d.rows.map(r => [r.x, r.y]))
  }));
  state.lines.forEach(l => all.set(l.nick, {
    kind: 'line',
    label: l.title,
    map: state.lastComputedLines.get(l.nick) || new Map()
  }));
  return all;
}
