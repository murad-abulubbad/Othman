import { catItems } from './state.js';
import { escapeHtml, normalizeSearch, isSoldOut } from './utils.js';
import { openGameDetails } from './products.js';

const MIN_LETTERS   = 2;
const FIRST_RESULTS = 6;
const MAX_RESULTS   = 30;
const textOf = new WeakMap();
let found = [];
let expanded = false;

function searchText(item) {
  let text = textOf.get(item);
  if (!text) {
    const genres = Array.isArray(item.genre) ? item.genre.join(' ') : (item.genre || '');
    const name = normalizeSearch(item.name);
    text = {
      name,
      words: name.split(/[^\p{L}\p{N}]+/u).flatMap(w => w.startsWith('ال') ? [w, w.slice(2)] : [w]),
      all: normalizeSearch(`${item.name} ${item.platform} ${genres}`)
    };
    textOf.set(item, text);
  }
  return text;
}

function findProducts(query) {
  const words = query.split(/\s+/);
  const rank = item => {
    const { name } = searchText(item);
    const match = name.startsWith(query) ? 0 : name.includes(query) ? 1 : 2;
    return match + (isSoldOut(item) ? 3 : 0);
  };
  const items  = Object.values(catItems).flat();
  const byName = items.filter(item => words.every(w => searchText(item).words.some(n => n.startsWith(w))));
  const hits = byName.length ? byName : items.filter(item => words.every(w => searchText(item).all.includes(w)));
  return hits
    .map(item => ({ item, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank)
    .map(r => r.item);
}

function resultRow(item, i) {
  const onSale = item.discountPrice > 0 && item.discountPrice < item.originalPrice;
  const price = item.contactOnly
    ? 'تواصل معنا'
    : isSoldOut(item)
    ? '<span class="home-search-out">نفذت الكمية</span>'
    : item.price > 0
      ? `${onSale ? `<s>${item.originalPrice.toFixed(2)}</s> ` : ''}<b>${item.price.toFixed(2)}</b> JOD`
      : 'حسب الطلب';
  return `
    <button type="button" class="home-search-item" data-index="${i}">
      <img src="${escapeHtml(item.img || '/images/logo.jpg')}" alt="" loading="lazy">
      <span class="home-search-info">
        <span class="home-search-name" dir="auto">${escapeHtml(item.name)}</span>
        <span class="home-search-meta">${escapeHtml([item.platform, item.condition].filter(Boolean).join(' · '))}</span>
      </span>
      <span class="home-search-price">${price}</span>
    </button>`;
}

function render() {
  const input = document.getElementById('home-search-input');
  const box   = document.getElementById('home-search-results');
  if (!input || !box) return;

  const typed = normalizeSearch(input.value);
  const query = typed.length >= MIN_LETTERS ? typed : '';
  document.getElementById('home-search-clear').hidden = !input.value;
  box.hidden = !query;
  if (!query) { found = []; box.innerHTML = ''; return; }

  if (!Object.keys(catItems).length) {
    box.innerHTML = '<p class="home-search-note">جاري تحميل المنتجات...</p>';
    return;
  }
  const all = findProducts(query);
  found = all.slice(0, expanded ? MAX_RESULTS : FIRST_RESULTS);
  let more = '';
  if (!expanded && all.length > found.length) {
    more = `<button type="button" class="home-search-more" data-more>عرض المزيد (${all.length - found.length})</button>`;
  } else if (all.length > found.length) {
    more = `<p class="home-search-note">يظهر أول ${MAX_RESULTS} من ${all.length} منتج. اكتب اسماً أدق.</p>`;
  }
  box.innerHTML = found.length
    ? found.map(resultRow).join('') + more
    : '<p class="home-search-note">لا يوجد منتج بهذا الاسم</p>';
}

export function refreshHomeSearch() {
  if (document.getElementById('home-search-input')?.value) render();
}

export function initHomeSearch() {
  const root  = document.getElementById('home-search');
  const input = document.getElementById('home-search-input');
  const box   = document.getElementById('home-search-results');
  if (!root || !input || !box) return;

  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    expanded = false;
    timer = setTimeout(render, 120);
  });
  input.addEventListener('focus', render);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter')  input.blur();
    if (e.key === 'Escape') box.hidden = true;
  });
  document.getElementById('home-search-clear').addEventListener('click', () => {
    input.value = '';
    render();
    input.focus();
  });
  box.addEventListener('click', e => {
    if (e.target.closest('[data-more]')) { expanded = true; return render(); }
    const item = found[e.target.closest('[data-index]')?.dataset.index];
    if (item) openGameDetails(item);
  });
  document.addEventListener('click', e => {
    if (e.target.isConnected && !e.target.closest('#home-search, #game-detail-modal, #trailer-modal')) box.hidden = true;
  });
}
