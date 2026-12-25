const HTML_ESCAPE_MAP = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPE_MAP[ch]);
}

export function priceMarkup(value) {
  const label = String(value ?? '');
  return /^(?:<span class="price-old">\d{1,5}\.\d{2}<\/span>)?<span class="price-new">\d{1,5}\.\d{2}<\/span>$/.test(label)
    ? label : escapeHtml(label);
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeSearch(value) {
  return String(value ?? '').toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, d => AR_DIGITS.indexOf(d))
    .trim();
}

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

const STORE_PHONE = '962775560404';
const CONTACT_SVG = {
  whatsapp: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2a9.9 9.9 0 0 0-8.59 14.86L2.05 22l5.25-1.38A9.9 9.9 0 1 0 12.04 2zm5.8 14.02c-.25.69-1.44 1.32-1.99 1.36-.5.05-.98.23-3.3-.69-2.79-1.1-4.55-3.95-4.69-4.13-.14-.19-1.12-1.49-1.12-2.84s.71-2.02.96-2.3c.25-.27.55-.34.73-.34l.53.01c.17 0 .4-.07.62.47l.85 2.07c.07.14.11.3.02.48l-.27.45-.41.48c-.14.14-.28.29-.12.56.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.12.59-.07l.85-.99c.19-.27.37-.23.62-.14l1.97.93c.27.14.46.21.52.32.07.12.07.66-.09 1.11z"/></svg>',
  call: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1A17 17 0 0 1 3 4c0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>'
};

// data-action="contact" has no handler: it only stops the click from also opening the product card.
export function whatsappButton(name) {
  const message = encodeURIComponent(`مرحبا، بدي أستفسر عن: ${name}`).replace(/'/g, '%27');
  return `<a class="contact-btn contact-wa" data-action="contact" href="https://wa.me/${STORE_PHONE}?text=${message}" target="_blank" rel="noopener">${CONTACT_SVG.whatsapp} واتساب</a>`;
}

export function callButton() {
  return `<a class="contact-btn contact-call" data-action="contact" href="tel:+${STORE_PHONE}">${CONTACT_SVG.call} اتصال</a>`;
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
