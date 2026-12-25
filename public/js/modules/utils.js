const HTML_ESCAPE_MAP = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPE_MAP[ch]);
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export function parsePriceValue(priceText) {
  const normalized = String(priceText || '').replace(/[٠-٩]/g, d => AR_DIGITS.indexOf(d));
  const match = normalized.match(/\d+(?:\.\d+)?/);
  return match ? parseFloat(match[0]) : 0;
}

export function extractYouTubeId(url) {
  if (!url) return '';
  const shortMatch = url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/);
  if (shortMatch) return shortMatch[1];
  const watchMatch = url.match(/[?&]v=([a-zA-Z0-9_-]+)/);
  if (watchMatch) return watchMatch[1];
  const embedMatch = url.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]+)/);
  if (embedMatch) return embedMatch[1];
  if (/^[a-zA-Z0-9_-]{11}$/.test(url)) return url;
  return url;
}

export function encodeOnclick(value) {
  return encodeURIComponent(JSON.stringify(value)).replace(/'/g, '%27');
}

export function decodeOnclick(encoded) {
  try { return JSON.parse(decodeURIComponent(encoded)); }
  catch { return null; }
}

export function isSoldOut(item) {
  const q = item?.quantity;
  return q !== null && q !== undefined && Number(q) === 0;
}

export function buildImageKey(name, mainImg) {
  return name + '_' + (mainImg || '').slice(-20);
}

export function initCopyProtection() {
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('copy', e => e.preventDefault());
  document.addEventListener('cut', e => e.preventDefault());
  document.addEventListener('keydown', e => {
    if (
      (e.ctrlKey || e.metaKey) &&
      ['c', 'u', 's', 'a', 'p'].includes(e.key.toLowerCase())
    ) e.preventDefault();
    if (e.key === 'F12') e.preventDefault();
  });
}
