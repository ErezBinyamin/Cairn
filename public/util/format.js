export function normalizeHex(val, fallback = '#1d4ed8') {
  const clean = String(val || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toLowerCase();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toLowerCase()}`;
  return fallback;
}

export function dashForStyle(style) {
  if (style === 'dashed') return [8, 5];
  if (style === 'dotted') return [2, 5];
  return [];
}

export function readDragPayload(e, fallbackPayload) {
  if (fallbackPayload) return fallbackPayload;
  try {
    return JSON.parse(e.dataTransfer.getData('text/plain'));
  } catch {
    return null;
  }
}
