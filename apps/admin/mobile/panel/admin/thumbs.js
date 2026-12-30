// Photos are up to 1920 px wide. Lists ask the app for a small copy of each one
// when it comes near the screen, and fall back to the original if that fails.
const STORAGE = 'https://firebasestorage.googleapis.com/';
const KEEP    = 400;
const ready   = new Map();
const waiting = new Map();

const near = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    near.unobserve(target);
    request(target);
  }
}, { rootMargin: '400px' });

function request(img) {
  const url = img.dataset.photo;
  if (ready.has(url)) { img.src = ready.get(url); return; }
  if (waiting.has(url)) { waiting.get(url).push(img); return; }
  waiting.set(url, [img]);
  window.Thumb.postMessage(url);
}

window.thumbReady = (url, data) => {
  const images = waiting.get(url) || [];
  waiting.delete(url);
  let src = url;
  if (data) {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    src = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
    ready.set(url, src);
    if (ready.size > KEEP) {
      const [oldest, old] = ready.entries().next().value;
      ready.delete(oldest);
      URL.revokeObjectURL(old);
    }
  }
  images.forEach(img => { img.src = src; });
};

export function photo(url, esc) {
  if (ready.has(url)) return `src="${ready.get(url)}"`;
  if (window.Thumb && url?.startsWith(STORAGE)) return `data-photo="${esc(url)}"`;
  return `src="${esc(url || '')}" loading="lazy"`;
}

new MutationObserver(changes => {
  for (const { addedNodes } of changes) for (const node of addedNodes) {
    if (node.nodeType !== 1) continue;
    if (node.matches('img[data-photo]')) near.observe(node);
    node.querySelectorAll('img[data-photo]').forEach(img => near.observe(img));
  }
}).observe(document.body, { childList: true, subtree: true });
