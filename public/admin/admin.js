import { db, auth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from '../firebase.js';
import {
  collection, query, where, getDocs, getDoc, getCountFromServer, addDoc, updateDoc, deleteDoc, doc
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { initGenres, loadGenres, renderGenreTags, getGenres, setGenres, renderGenres, manageCard, lockedText } from './genres.js';
import { askConfirm } from './confirm.js';
import { uploadCatImage, uploadItemImage, deleteStoredImages } from './upload.js';
import { readCatalog, writeCatalog } from './cache.js';
import { enhanceSelect, syncSelects } from './select.js';
import { loadSales, setDays, getCounts } from './sales.js';
import { renderHome, periodPicker } from './home.js';
import { renderStats, categoryActions, setMetric, toggleAll } from './stats.js';
import { initOrders, showOrders, hideOrders, stopOrders, renderOrders } from './orders.js';

// ── STATE ──────────────────────────────────────────────
let categories = [];
let items      = [];
let itemsLoaded = false;
let loadedAt   = 0;                         // last full read from Firestore
let loading    = false;
let selectedItemIds = new Set();

const PAGE = 48;
const CACHE_TTL = 6 * 60 * 60 * 1000;
let view    = { type: 'home', catId: '' };  // home | stats | all | none | cat | orders | manage
let entering = false;                       // play the entrance motion once per navigation
let filters = { text: '', status: 'all', condition: '', genre: '', sort: '' };
let shown   = PAGE;
let sorting = false;                        // category reorder mode
let picking = false;                        // multi-select mode
// A phone fits twice as many products as rows, so it starts there.
let layout  = localStorage.getItem('ofg_admin_layout')
  || (matchMedia('(max-width: 600px)').matches ? 'rows' : 'grid');

// ── HELPERS ────────────────────────────────────────────
function $ (id) { return document.getElementById(id); }

let toastTimer;
function toast(msg, isErr = false) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('err', isErr);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

// Catalog text is typed into this panel, but it is still rendered back
// through innerHTML — an apostrophe or angle bracket in a product name
// would break the markup, and imported data could carry worse.
const esc = v => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const icon = name => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;

// Lets "العاب" find "ألعاب", "اكسسوارات" find "إكسسوارات", "٤" find "4".
const norm = v => String(v ?? '').toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  .trim();
// Normalized names are remembered: typing filters thousands of products.
const normCache = new Map();
function normCached(value) {
  let n = normCache.get(value);
  if (n === undefined) normCache.set(value, n = norm(value));
  return n;
}
function matcher(text) {
  const words = norm(text).split(/\s+/).filter(Boolean);
  if (!words.length) return () => true;
  return value => { const hay = normCached(value); return words.every(w => hay.includes(w)); };
}

// Call after every successful write: the store must refetch, and this
// browser's copy of the catalog must match what was just saved.
function catalogChanged() {
  try { localStorage.removeItem('ofg_data_cache'); } catch {}
  writeCatalog({ ts: loadedAt, categories, items, genres: getGenres() });
}

// Looked up once per product on every render, so it is indexed.
let catIndex = new Map(), indexed = null, indexedSize = -1;
function catById(id) {
  if (indexed !== categories || indexedSize !== categories.length) {
    catIndex = new Map(categories.map(c => [c.id, c]));
    indexed = categories;
    indexedSize = categories.length;
  }
  return catIndex.get(id);
}
// A product whose category was deleted counts as uncategorized too.
const isUncategorized = it => !catById(it.categoryID);
// Same rule as the store: a missing quantity means "not tracked".
const isSoldOut = it => it.quantity !== null && it.quantity !== undefined && Number(it.quantity) <= 0;
const hasDiscount = it => Number(it.discountPrice) > 0;
const finalPrice  = it => Number(hasDiscount(it) ? it.discountPrice : it.originalPrice) || 0;
const genresOf    = it => Array.isArray(it.genre) ? it.genre : (it.genre ? [it.genre] : []);
const imagesOf    = it => it?.images?.length ? [...it.images] : (it?.imageUrl ? [it.imageUrl] : []);

function thumb(cat) {
  if (cat?.imageUrl) return `<img class="thumb" src="${esc(cat.imageUrl)}" alt="" loading="lazy">`;
  return `<span class="thumb" style="background:${esc(cat?.color || '')}">${esc((cat?.name || '؟').trim()[0])}</span>`;
}

// ── AUTH ───────────────────────────────────────────────
async function login() {
  const email    = $('admin-user').value.trim();
  const password = $('admin-pass').value;
  const errEl    = $('login-err');
  errEl.textContent = '';

  if (!email || !password) {
    errEl.textContent = 'الرجاء إدخال الإيميل وكلمة المرور';
    return;
  }

  const btn = $('login-btn');
  btn.disabled = true;
  btn.textContent = 'جاري التحقق...';
  try {
    await signInWithEmailAndPassword(auth, email, password);
    // Auth state listener will handle UI transition
  } catch (e) {
    errEl.textContent = 'الإيميل أو كلمة المرور غير صحيحة';
  }
  btn.disabled = false;
  btn.textContent = 'تسجيل الدخول';
}

onAuthStateChanged(auth, (user) => {
  $('page-loader').style.display   = 'none';
  $('dashboard').style.display     = user ? 'block' : 'none';
  $('login-overlay').style.display = user ? 'none' : 'flex';
  if (user) init();
  else { stopOrders(); $('admin-pass').value = ''; }
});

async function init() {
  history.replaceState(null, '');   // a refresh may keep an old overlay state
  readHash();
  loadSales(false, salesChanged);
  await loadCatalog();
}

// ── CATALOG LOADING ────────────────────────────────────
// Reading the whole catalog costs one Firestore read per product, so it is
// done once and kept in this browser. Later visits only ask for the product
// count (a couple of reads). A full read happens when the count differs, when
// the copy is older than CACHE_TTL, or when the refresh button is pressed.
// Edits made on another device can therefore show late in the list, but
// opening a product always fetches that one product fresh.
async function loadCatalog(force = false) {
  if (loading) return;
  loading = true;
  renderSyncState();
  try {
    if (!force) {
      const cached = await readCatalog();
      if (cached?.items) {
        ({ categories, items } = cached);
        loadedAt = cached.ts;
        itemsLoaded = true;
        setGenres(cached.genres);
        render();
        if (Date.now() - loadedAt < CACHE_TTL) {
          const count = cached.items.length;
          const same = await getCountFromServer(collection(db, 'Items'))
            .then(s => s.data().count === count, () => true);
          if (same) return;
        }
      }
    }
    const [cats, prods] = await Promise.all([
      getDocs(collection(db, 'Categories')),
      getDocs(collection(db, 'Items')),
      loadGenres().catch(e => console.warn('Genres not loaded:', e.message))
    ]);
    const orderOf = c => typeof c.order === 'number' ? c.order : Infinity;
    categories = cats.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => orderOf(a) === orderOf(b) ? 0 : orderOf(a) - orderOf(b));
    items = prods.docs.map(d => {
      const { platform, ...rest } = d.data() || {};
      return { id: d.id, ...rest };
    });
    itemsLoaded = true;
    loadedAt = Date.now();
    writeCatalog({ ts: loadedAt, categories, items, genres: getGenres() });
    render();
    if (force) toast('تم تحديث البيانات');
  } catch (e) {
    toast('خطأ في تحميل البيانات: ' + e.message, true);
  } finally {
    loading = false;
    renderSyncState();
  }
}

function renderSyncState() {
  const min = Math.floor((Date.now() - loadedAt) / 60000);
  const ago = min < 1 ? 'الآن' : min < 60 ? `قبل ${min} د` : `قبل ${Math.floor(min / 60)} س`;
  document.querySelectorAll('.sync').forEach(btn => {
    btn.disabled = loading;
    btn.classList.toggle('busy', loading);
    btn.innerHTML = `${icon('sync')}<span>${loading ? 'جاري التحديث' : `آخر تحديث: ${ago}`}</span>`;
  });
}

// New orders show as a badge wherever the panel is open.
function salesChanged() {
  const n = getCounts()?.['جديد'] || 0;
  document.querySelectorAll('.new-badge').forEach(b => {
    b.textContent = n > 99 ? '99+' : n;
    b.hidden = !n;
    b.setAttribute('aria-label', `طلبات جديدة: ${n}`);
  });
  refreshHome();
  renderOrders();
}

function refreshAll() {
  loadSales(true, salesChanged);
  return loadCatalog(true);
}

// ── NAVIGATION ─────────────────────────────────────────
// The view lives in the URL hash, so refresh and Back work.
function readHash() {
  const [type, id = '', sub = ''] = location.hash.slice(1).split('/');
  view = ['cat', 'stats'].includes(type) && id ? { type, catId: decodeURIComponent(id) }
       : { type: ['all', 'none', 'orders', 'manage'].includes(type) ? type : 'home', catId: '' };
  if (type === 'orders') view.status = decodeURIComponent(id);
  if (type === 'manage') view.tab = id === 'genres' ? 'genres' : 'cats';
  sorting = false;
  // "#all/out" and "#cat/ID/out" open the list already filtered
  const wanted = type === 'cat' ? sub : type === 'all' ? id : '';
  filters.status = STATUS.some(s => s[0] === wanted) ? wanted : 'all';
  shown = PAGE;
  selectedItemIds.clear();   // never carry a delete selection out of sight
  picking = false;
  entering = true;
  document.body.classList.remove('side-open');
  render();
  entering = false;
  $('cat-strip').querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => {
  filters.text = '';
  $('item-search').value = '';
  readHash();
});

// The phone's Back button closes an open drawer or form instead of leaving
// the page: each one adds a history entry, and closing it takes it back.
function pushOverlay(name) {
  if (history.state?.overlay) history.replaceState({ overlay: name }, '');
  else history.pushState({ overlay: name }, '');
}
function popOverlay(name) {
  if (history.state?.overlay === name) history.back();
}
window.addEventListener('popstate', () => {
  document.body.classList.remove('side-open');
  if (!form || history.state?.overlay === 'panel') return;
  if (unsaved()) pushOverlay('panel');   // stay on the form while asking
  closeItemPanel();
});

function openSide() {
  document.body.classList.add('side-open');
  pushOverlay('side');
}
function closeSide() {
  document.body.classList.remove('side-open');
  popOverlay('side');
}

// ── RENDER ─────────────────────────────────────────────
function render() {
  $('view-home').hidden   = view.type !== 'home';
  $('view-stats').hidden  = view.type !== 'stats';
  $('view-manage').hidden = view.type !== 'manage';
  $('view-orders').hidden = view.type !== 'orders';
  $('view-items').hidden  = ['home', 'stats', 'orders', 'manage'].includes(view.type);
  renderSide();
  if (view.type !== 'orders') hideOrders();
  if (['home', 'stats'].includes(view.type)) refreshHome();
  else if (view.type === 'orders') {
    $('item-search').placeholder = 'ابحث باسم الزبون أو رقمه';
    showOrders(view.status, $('item-search').value.trim(), entering);
    syncSelection();
  }
  else if (view.type === 'manage') renderManage();
  else renderItems();
}

function refreshHome() {
  if (!['home', 'stats'].includes(view.type)) return;
  const inCat = view.type === 'stats' && catById(view.catId);
  $('item-search').placeholder = inCat ? `ابحث في ${inCat.name}` : 'ابحث عن منتج';
  // The figures play their entrance when they first appear, not on each refresh.
  const animate = entering || !homeShown;
  homeShown = itemsLoaded;
  const ctx = {
    esc, icon, thumb, items, categories, isSoldOut, isUncategorized, finalPrice, hasDiscount, genresOf,
    loaded: itemsLoaded, recent: recentCats(), periodPicker: periodPicker()
  };
  if (view.type === 'home') renderHome($('view-home'), ctx, animate);
  else renderStats($('view-stats'), ctx, view.catId, animate);
  renderSyncState();
  syncSelection();
}
let homeShown = false;

// Redraw the category table alone, so its bars move and the page stays put.
function replay() {
  refreshHome();
  document.querySelector('.cats')?.classList.add('enter');
}

// Categories this browser added products to, newest first.
function recentCats() {
  try { return JSON.parse(localStorage.getItem('ofg_admin_recent')) || []; } catch { return []; }
}
function rememberCat(id) {
  localStorage.setItem('ofg_admin_recent', JSON.stringify([id, ...recentCats().filter(x => x !== id)].slice(0, 6)));
}

function renderSide() {
  const counts = new Map();
  let none = 0;
  for (const it of items) {
    if (isUncategorized(it)) none++;
    else counts.set(it.categoryID, (counts.get(it.categoryID) || 0) + 1);
  }
  $('count-all').textContent  = itemsLoaded ? items.length : '';
  $('count-none').textContent = none;
  $('nav-none').hidden = !(itemsLoaded && categories.length && none) && view.type !== 'none';
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === view.type));

  const text = $('cat-search').value;
  const isMatch = matcher(text);
  $('cat-list').innerHTML = categories.filter(c => isMatch(c.name)).map(c => `
    <div class="cat-row${view.catId === c.id ? ' on' : ''}">
      <a href="#stats/${encodeURIComponent(c.id)}">${thumb(c)}<span>${esc(c.name)}</span><em>${counts.get(c.id) || 0}</em></a>
      <button class="icon-btn" data-add-in="${esc(c.id)}" title="إضافة منتج في ${esc(c.name)}" aria-label="إضافة منتج في ${esc(c.name)}">${icon('plus')}</button>
    </div>`).join('') || `<p class="empty">${text ? 'لا يوجد تصنيف بهذا الاسم' : itemsLoaded ? 'لا توجد تصنيفات بعد' : ''}</p>`;

  $('cat-strip').innerHTML = categories.map(c => `
    <a href="#cat/${encodeURIComponent(c.id)}" class="${view.catId === c.id ? 'on' : ''}">${thumb(c)}<span>${esc(c.name)}</span></a>`).join('');
}

const linkedCount = catId => items.filter(it => it.categoryID === catId).length;
const genreCount  = name => itemsLoaded ? items.filter(it => genresOf(it).includes(name)).length : null;

function renderManage() {
  const onCats = view.tab === 'cats';
  document.querySelectorAll('[data-manage-tab]').forEach(a =>
    a.dataset.manageTab === view.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('manage-cats').hidden   = $('cat-add-btn').hidden = !onCats;
  $('cat-sort-btn').hidden  = !onCats || categories.length < 2;
  $('manage-genres').hidden = $('genre-add-btn').hidden = onCats;
  $('cat-sort-btn').setAttribute('aria-pressed', sorting);
  $('cat-sort-btn').lastChild.textContent = sorting ? 'تم' : 'ترتيب';
  $('count-cats').textContent = categories.length || '';
  $('manage-hint').textContent = sorting ? 'اسحب التصنيف لمكانه، أو استخدم الأسهم.'
    : onCats ? 'التصنيف المرتبط بمنتجات لا يمكن حذفه.'
    : 'تظهر كخيارات عند إضافة منتج. النوع المرتبط بمنتجات لا يمكن حذفه.';
  $('item-search').placeholder = onCats ? 'ابحث عن تصنيف' : 'ابحث عن نوع';

  const isMatch = matcher(filters.text);
  $('manage-cats').innerHTML = categories.filter(c => isMatch(c.name)).map(c => manageCard({
    kind: 'cat', what: 'التصنيف', id: c.id, name: c.name, sorting,
    n: itemsLoaded ? linkedCount(c.id) : null, media: thumb(c), href: `#stats/${encodeURIComponent(c.id)}`
  })).join('') || `<p class="empty">${categories.length ? 'لا يوجد تصنيف بهذا الاسم' : 'لا توجد تصنيفات بعد'}</p>`;
  $('manage-cats').classList.toggle('sorting', sorting);
  renderGenres();
  $('view-manage').classList.toggle('enter', entering);
}

const inView = it =>
  view.type === 'cat'  ? it.categoryID === view.catId :
  view.type === 'none' ? isUncategorized(it) : true;

const STATUS = [
  ['all',      'الكل',        () => true],
  ['in',       'متوفر',       it => !isSoldOut(it)],
  ['out',      'نفذ',         isSoldOut],
  ['sale',     'عليه خصم',    hasDiscount],
  ['featured', 'شريط الجديد', it => it.featured === true],
];
const SORTS = {
  name:         (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'),
  'price-asc':  (a, b) => finalPrice(a) - finalPrice(b),
  'price-desc': (a, b) => finalPrice(b) - finalPrice(a),
  qty:          (a, b) => (Number(a.quantity) || 0) - (Number(b.quantity) || 0),
};

// Everything except the status chip, so each chip can show its own count.
function filterTest() {
  const isMatch = matcher(filters.text);
  return it => isMatch(it.name) &&
    (!filters.condition || it.condition === filters.condition) &&
    (!filters.genre || genresOf(it).includes(filters.genre));
}

function getVisibleItems() {
  const passesFilters = filterTest();
  const test = STATUS.find(s => s[0] === filters.status)[2];
  const list = items.filter(it => inView(it) && passesFilters(it) && test(it));
  return SORTS[filters.sort] ? list.sort(SORTS[filters.sort]) : list;
}

function renderHead() {
  const cat  = view.type === 'cat' ? catById(view.catId) : null;
  const mine = items.filter(inView);
  const pieces = mine.reduce((sum, it) => sum + Math.max(0, parseInt(it.quantity) || 0), 0);
  const title = cat ? cat.name
    : view.type === 'none' ? 'بدون تصنيف'
    : view.type === 'cat' ? (categories.length ? 'التصنيف غير موجود' : '') : 'كل المنتجات';

  $('view-head').style.setProperty('--tint', cat?.color || '#2a8cff');
  $('view-head').innerHTML = `
    ${cat ? thumb(cat) : ''}
    <div class="view-title">
      <h1>${esc(title)}</h1>
      <p>${itemsLoaded ? `<span>المنتجات: <b>${mine.length}</b></span><span>القطع المتوفرة: <b>${pieces}</b></span>` : ''}
        <button class="sync"></button></p>
    </div>
    ${cat ? categoryActions(cat, 'cat', { esc, icon })
      : view.type === 'all' ? `<button class="btn2 btn2-primary head-add" id="item-add-btn">${icon('plus')}إضافة منتج</button>` : ''}`;
  renderSyncState();
  $('item-search').placeholder = cat ? `ابحث في ${cat.name}` : 'ابحث عن منتج';
}

function itemCard(it) {
  const out = isSoldOut(it), sel = selectedItemIds.has(it.id), id = esc(it.id);
  const cat = view.type === 'cat' ? '' : catById(it.categoryID)?.name;
  const off = hasDiscount(it) && Number(it.originalPrice) > Number(it.discountPrice)
    ? Math.round((1 - it.discountPrice / it.originalPrice) * 100) : 0;
  const qty = out ? 'نفذ' : it.quantity == null ? 'غير محددة' : `الكمية ${Number(it.quantity)}`;
  return `
    <article class="card${out ? ' out' : ''}${sel ? ' sel' : ''}" data-item-edit="${id}">
      <label class="pick"><input type="checkbox" data-item-select="${id}" ${sel ? 'checked' : ''} aria-label="تحديد ${esc(it.name)}"></label>
      <div class="cover">
        ${imagesOf(it)[0] ? `<img src="${esc(imagesOf(it)[0])}" alt="" loading="lazy" onerror="this.remove()">` : ''}
        <div class="flags">
          ${out ? '<span class="flag flag-out">نفذ</span>' : ''}
          ${off ? `<span class="flag flag-off">خصم ${off}%</span>` : ''}
          ${it.featured === true ? '<span class="flag flag-new">جديد</span>' : ''}
        </div>
      </div>
      <div class="info">
        <div class="txt">
          <button class="name">${esc(it.name)}</button>
          <div class="meta">${[cat, it.condition].filter(Boolean).map(esc).join('، ')}</div>
        </div>
        <div class="buy">
          <div class="price">${finalPrice(it)} <small>JOD</small>${hasDiscount(it) ? `<s>${esc(it.originalPrice)}</s>` : ''}</div>
          <span class="qty${out ? ' zero' : ''}">${qty}</span>
          <button class="icon-btn" data-item-del="${id}" title="حذف" aria-label="حذف ${esc(it.name)}">${icon('trash')}</button>
        </div>
      </div>
    </article>`;
}

function renderItems() {
  renderHead();

  const passesFilters = filterTest();
  const base = items.filter(it => inView(it) && passesFilters(it));
  $('status-chips').innerHTML = STATUS.map(([key, label, test]) =>
    `<button class="chip" data-status="${key}" aria-pressed="${filters.status === key}">${label}<b>${base.filter(test).length}</b></button>`
  ).join('');

  // Searching inside one category: point to matches living in the others.
  const elsewhere = filters.text && view.type !== 'all'
    ? items.filter(it => !inView(it) && passesFilters(it)).length : 0;
  $('elsewhere').innerHTML = elsewhere
    ? `<button class="elsewhere" id="search-all">نتائج في تصنيفات أخرى: ${elsewhere}. اعرض البحث في كل المنتجات</button>` : '';

  const list = getVisibleItems();
  const grid = $('items-grid');
  grid.className = `grid${layout === 'rows' ? ' rows' : ''}${entering ? ' enter' : ''}`;
  $('layout-btn').innerHTML = icon(layout === 'rows' ? 'grid' : 'list');
  $('layout-btn').title = layout === 'rows' ? 'عرض كصور' : 'عرض كقائمة';
  $('layout-btn').setAttribute('aria-label', $('layout-btn').title);

  if (list.length) {
    grid.innerHTML = list.slice(0, shown).map(itemCard).join('');
  } else if (!itemsLoaded) {
    grid.innerHTML = '<div class="card ghost"><div class="cover"></div><div class="info"></div></div>'.repeat(10);
  } else {
    const filtered = filters.text || filters.condition || filters.genre || filters.status !== 'all';
    grid.innerHTML = filtered
      ? '<div class="empty">لا توجد منتجات مطابقة<br><button class="btn2 btn2-ghost" id="clear-filters">مسح البحث والفلاتر</button></div>'
      : `<div class="empty">لا توجد منتجات هنا بعد<br><button class="btn2 btn2-primary" data-add-in="${esc(view.catId)}">${icon('plus')}إضافة أول منتج</button></div>`;
  }
  $('items-more').innerHTML = list.length > shown
    ? `<button class="btn2 btn2-ghost" id="show-more">عرض المزيد (${list.length - shown})</button>` : '';
  syncSelection();
}

function syncSelection() {
  const n = selectedItemIds.size;
  $('bulk').hidden = n === 0;
  syncSelects();
  $('bulk-count').textContent = `المحدد: ${n}`;
  $('items-grid').classList.toggle('picking', picking || n > 0);
  $('pick-btn').setAttribute('aria-pressed', picking || n > 0);
  $('filters').classList.toggle('filtered', !!(filters.condition || filters.genre || filters.sort));
  document.querySelectorAll('[data-item-select]').forEach(cb => {
    cb.checked = selectedItemIds.has(cb.dataset.itemSelect);
    cb.closest('.card').classList.toggle('sel', cb.checked);
  });
}

function setFilter(key, value) {
  if (view.type === 'orders') return showOrders(view.status, value);
  if (view.type === 'manage') {
    filters.text = value;
    sorting = false;   // positions only make sense in the full list
    return renderManage();
  }
  // Searching from the overview looks through every product.
  if (['home', 'stats'].includes(view.type)) {
    if (!value) return;
    history.pushState(null, '', view.type === 'stats' ? '#cat/' + encodeURIComponent(view.catId) : '#all');
    readHash();
  }
  filters[key] = value;
  shown = PAGE;
  selectedItemIds.clear();
  renderItems();
}

// ── CATEGORIES ─────────────────────────────────────────
async function saveCategoryOrder() {
  await Promise.all(categories.map((c, i) => {
    if (c.order === i + 1) return null;
    return updateDoc(doc(db, 'Categories', c.id), { order: i + 1 }).then(() => { c.order = i + 1; });
  }));
}

async function reorderCategory(fromId, toIdx) {
  const from = categories.findIndex(c => c.id === fromId);
  if (from === -1 || toIdx < 0 || toIdx >= categories.length || from === toIdx) return;
  const before = [...categories];
  const [moved] = categories.splice(from, 1);
  categories.splice(toIdx, 0, moved);
  render();
  try {
    await saveCategoryOrder();
    catalogChanged();
    toast('تم حفظ الترتيب');
  } catch (err) {
    categories = before;
    render();
    toast('خطأ في حفظ الترتيب: ' + err.message, true);
  }
}

async function addCategory() {
  const name = $('cat-name').value.trim();
  if (!name) { $('cat-name').focus(); return; }
  const color = $('cat-color').value;
  const file  = $('cat-image-file').files[0];
  const btn   = $('cat-save-btn');
  btn.disabled = true; btn.textContent = 'جاري الحفظ...';
  try {
    const imageUrl = file ? await uploadCatImage(file) : '';
    const order    = Math.max(0, ...categories.map(c => c.order || 0)) + 1;
    const docRef   = await addDoc(collection(db, 'Categories'), { name, imageUrl, color, order });
    categories.push({ id: docRef.id, name, imageUrl, color, order });
    catalogChanged();
    $('cat-add-modal').style.display = 'none';
    toast('تمت إضافة التصنيف');
    render();
  } catch (e) { toast('خطأ: ' + e.message, true); }
  btn.disabled = false; btn.textContent = 'حفظ';
}

function openCatEdit(cat) {
  $('cat-edit-id').value          = cat.id;
  $('cat-edit-name').value        = cat.name || '';
  $('cat-edit-color').value       = cat.color || '#3b82f6';
  $('cat-edit-image-file').value  = '';
  $('cat-edit-fname').textContent = 'تغيير الصورة';
  $('cat-edit-preview').src           = cat.imageUrl || '';
  $('cat-edit-preview').style.display = cat.imageUrl ? 'block' : 'none';
  $('cat-edit-modal').style.display   = 'flex';
}

async function saveCatEdit() {
  const cat  = catById($('cat-edit-id').value);
  const name = $('cat-edit-name').value.trim();
  if (!cat || !name) return;
  const file = $('cat-edit-image-file').files[0];
  const btn  = $('cat-edit-save-btn');
  btn.disabled = true; btn.textContent = 'جاري الحفظ...';
  try {
    const data = {
      name,
      imageUrl: file ? await uploadCatImage(file) : (cat.imageUrl || ''),
      color: $('cat-edit-color').value
    };
    await updateDoc(doc(db, 'Categories', cat.id), data);
    Object.assign(cat, data);
    catalogChanged();
    $('cat-edit-modal').style.display = 'none';
    render();
    toast('تم تعديل التصنيف');
  } catch (e) { toast('خطأ: ' + e.message, true); }
  btn.disabled = false; btn.textContent = 'حفظ';
}

// A category that still has products must never be deleted: the products
// would drop out of every section of the store. Checked twice, on the loaded
// list and then on the server, because this browser's copy may be old. If the
// server cannot be asked, nothing is deleted.
let deletingCat = false;
async function deleteCategory(id) {
  const cat = catById(id);
  if (!cat || deletingCat) return;
  const linked = linkedCount(id);
  if (!itemsLoaded || linked) return toast(lockedText('التصنيف', itemsLoaded ? linked : null), true);
  if (!await askConfirm({ title: 'حذف هذا التصنيف؟', name: cat.name, image: cat.imageUrl })) return;

  deletingCat = true;
  try {
    let live;
    try {
      live = (await getCountFromServer(query(collection(db, 'Items'), where('categoryID', '==', id)))).data().count;
    } catch (e) {
      return toast('لم يُحذف التصنيف: تعذّر التأكد من منتجاته. حاول مرة أخرى.', true);
    }
    if (live !== 0) {
      toast(lockedText('التصنيف', live), true);
      return loadCatalog(true);
    }
    await deleteDoc(doc(db, 'Categories', id));
    categories = categories.filter(c => c.id !== id);
    catalogChanged();
    render();
    toast('تم حذف التصنيف');
  } catch (e) { toast('خطأ: ' + e.message, true); }
  finally { deletingCat = false; }
}

// ── ITEMS ──────────────────────────────────────────────
async function deleteItem(id) {
  const item = items.find(it => it.id === id);
  if (!item || !await askConfirm({ title: 'حذف هذا المنتج؟', name: item.name, image: imagesOf(item)[0] })) return;
  if (form?.id === id) closeItemPanel(true);
  try {
    await deleteDoc(doc(db, 'Items', id));
    items = items.filter(it => it.id !== id);
    selectedItemIds.delete(id);
    catalogChanged();
    render();
    toast('تم حذف المنتج');
    await deleteStoredImages(imagesOf(item));
  } catch (err) { toast('خطأ: ' + err.message, true); }
}

async function deleteSelectedItems() {
  const ids = [...selectedItemIds];
  if (!ids.length || !await askConfirm({ title: 'حذف المنتجات المحددة؟', name: `عددها: ${ids.length}` })) return;
  try {
    await Promise.all(ids.map(id => deleteDoc(doc(db, 'Items', id))));
    items = items.filter(it => !ids.includes(it.id));
    selectedItemIds.clear();
    catalogChanged();
    render();
    toast(`تم حذف المنتجات (${ids.length})`);
  } catch (err) { toast('خطأ: ' + err.message, true); }
}

// ── ITEM PANEL ─────────────────────────────────────────
// One object per opening. An upload that finishes after the panel moved on
// to another product still lands in the form it was started from.
let form = null;

function openItemPanel(item = null, catId = '', condition = 'مستعمل') {
  form = { id: item?.id || '', catId, images: [], base: null, uploads: 0, dirty: false };
  $('item-panel-title').textContent = item ? 'تعديل المنتج' : 'منتج جديد';
  $('item-save-next').hidden = !!item;
  $('item-delete').hidden    = !item;
  $('item-image-file').value = '';
  $('form-err').textContent  = '';
  fillForm(item, condition);
  showCatPicker(!item && !catById(form.catId));

  $('item-panel').hidden = false;
  document.body.style.overflow = 'hidden';
  document.querySelector('.panel-body').scrollTop = 0;
  pushOverlay('panel');
  // No focus jump on touch: it would pop the keyboard over the form.
  if (matchMedia('(hover: hover)').matches) (($('cat-pick').hidden ? $('item-name') : $('cat-pick-search'))).focus();
  if (item) refreshOpenItem(form, item);
}

function fillForm(item, condition) {
  if (item) form.catId = item.categoryID || '';
  form.images = imagesOf(item);
  $('item-name').value            = item?.name || '';
  $('item-originalPrice').value   = item?.originalPrice ?? '';
  $('item-discountPrice').value   = Number(item?.discountPrice) > 0 ? item.discountPrice : '';
  $('item-quantity').value        = item ? (item.quantity ?? '') : 1;
  $('item-description').value     = item?.description || '';
  $('item-videoTrailerUrl').value = item?.videoTrailerUrl || '';
  $('item-featured').checked      = item?.featured === true;
  const cond = item?.condition || condition;
  document.querySelectorAll('[name="item-condition"]').forEach(r => { r.checked = r.value === cond; });
  renderGenreTags(item ? genresOf(item) : []);
  renderShots();
  form.base = readForm();
}

function readForm() {
  const qty = $('item-quantity').value;
  return {
    name:          $('item-name').value.trim(),
    imageUrl:      form.images[0] || '', // Keep for backward compatibility
    images:        [...form.images],     // First image is the main one
    categoryID:    form.catId,
    condition:     document.querySelector('[name="item-condition"]:checked')?.value || 'مستعمل',
    genre:         [...document.querySelectorAll('#item-genre-wrap .genre-tag.active')].map(b => b.dataset.value),
    quantity:      qty === '' ? null : Math.max(0, parseInt(qty) || 0),
    originalPrice: parseFloat($('item-originalPrice').value) || 0,
    discountPrice: parseFloat($('item-discountPrice').value) || 0,
    description:     $('item-description').value.trim(),
    videoTrailerUrl: $('item-videoTrailerUrl').value.trim(),
    featured:        $('item-featured').checked,
  };
}

// The list may come from this browser's saved copy, so the product being
// edited is read again (one read) in case another device changed it.
async function refreshOpenItem(target, item) {
  let snap;
  try { snap = await getDoc(doc(db, 'Items', item.id)); } catch { return; }
  if (form !== target) return;
  if (!snap.exists()) {
    items = items.filter(it => it.id !== item.id);
    closeItemPanel(true);
    catalogChanged();
    render();
    return toast('هذا المنتج محذوف من جهاز آخر', true);
  }
  const { platform, ...fresh } = snap.data();
  Object.assign(item, fresh);
  // Never overwrite what the user already typed. Saving sends changed
  // fields only, so the other device's work is safe either way.
  if (target.dirty) return;
  const before = JSON.stringify(target.base);
  fillForm(item, 'مستعمل');
  if (JSON.stringify(form.base) !== before) {
    showCatPicker(false);
    catalogChanged();
    renderItems();
  }
}

// Returns false when the user chose to stay.
const unsaved = () => !!form && (form.dirty || form.uploads > 0);

async function closeItemPanel(force = false) {
  if (!form) return;
  if (!force && unsaved()) {
    const mine = form;
    const leave = await askConfirm({
      title: 'إغلاق بدون حفظ؟', text: 'التغييرات التي أدخلتها ستضيع.',
      ok: 'إغلاق بدون حفظ', cancel: 'متابعة التعديل', icon: 'alert'
    });
    if (!leave || form !== mine) return;
  }
  form = null;
  $('item-panel').hidden = true;
  document.body.style.overflow = '';
  popOverlay('panel');
}

async function deleteShot(i) {
  const mine = form, url = form.images[i];
  if (!await askConfirm({ title: 'حذف هذه الصورة؟', text: 'تُحذف من المنتج عند الضغط على حفظ.', image: url }) || form !== mine) return;
  form.images = form.images.filter(u => u !== url);
  form.dirty = true;
  renderShots();
}

function showCatPicker(open) {
  const cat = catById(form.catId);
  $('cat-current').innerHTML = `${thumb(cat)}<span>${esc(cat?.name || 'اختر التصنيف')}</span>${cat ? '<small>تغيير</small>' : ''}`;
  $('cat-current').setAttribute('aria-expanded', open);
  $('cat-pick').hidden = !open;
  $('cat-pick-search').value = '';
  if (open) renderCatPicker();
}

function renderCatPicker() {
  const isMatch = matcher($('cat-pick-search').value);
  const list = categories.filter(c => isMatch(c.name));
  $('cat-pick-list').innerHTML = list.map(c =>
    `<button type="button" data-pick-cat="${esc(c.id)}" class="${c.id === form.catId ? 'on' : ''}">${thumb(c)}<span>${esc(c.name)}</span></button>`
  ).join('') || '<p>لا يوجد تصنيف بهذا الاسم</p>';
}

function renderShots() {
  $('shots').innerHTML = form.images.map((url, i) => `
    <div class="shot">
      <img src="${esc(url)}" alt="">
      ${i ? `<button type="button" class="icon-btn shot-main" data-shot-main="${i}" title="اجعلها الرئيسية" aria-label="اجعلها الصورة الرئيسية">${icon('star')}</button>` : ''}
      <button type="button" class="icon-btn shot-del" data-shot-del="${i}" title="حذف الصورة" aria-label="حذف الصورة">${icon('x')}</button>
    </div>`).join('') +
    `<button type="button" class="shot shot-add" id="shot-add">${icon('image')}${form.images.length ? 'إضافة صور' : 'اضغط لاختيار الصور أو اسحبها هنا'}</button>`;
  syncSaveButtons();
}

function syncSaveButtons(saving = false) {
  const busy = saving || form?.uploads > 0;
  $('item-save-btn').disabled  = busy;
  $('item-save-next').disabled = busy;
  $('item-save-btn').textContent = saving ? 'جاري الحفظ...' : form?.uploads ? 'جاري رفع الصور...' : 'حفظ';
  $('upload-progress').hidden = !form?.uploads;
}

async function addImages(fileList) {
  const files = [...fileList].filter(f => f.type.startsWith('image/'));
  if (!files.length || !form) return;
  const target = form;
  target.dirty = true;
  target.uploads += files.length;
  syncSaveButtons();
  for (const file of files) {
    try {
      target.images.push(await uploadItemImage(file, p => {
        if (form === target) $('upload-progress').firstElementChild.style.width = Math.round(p * 100) + '%';
      }));
    } catch (err) {
      console.error('Upload failed:', err);
      toast(`فشل رفع: ${file.name}`, true);
    }
    target.uploads--;
    if (form === target) renderShots();
  }
}

async function saveItem(addAnother = false) {
  if (!form || form.uploads || $('item-save-btn').disabled) return;
  const target = form, { id, base } = form, data = readForm();
  const fail = (msg, el) => { $('form-err').textContent = msg; el?.focus(); };
  $('form-err').textContent = '';

  if (!id && !catById(data.categoryID)) { showCatPicker(true); return fail('اختر التصنيف', $('cat-pick-search')); }
  if (!id && !data.images.length)       return fail('أضف صورة واحدة على الأقل');
  if (!data.name)                       return fail('اكتب اسم المنتج', $('item-name'));
  if (data.originalPrice <= 0)          return fail('اكتب السعر', $('item-originalPrice'));
  if (data.discountPrice > data.originalPrice) return fail('السعر بعد الخصم أكبر من السعر الأصلي', $('item-discountPrice'));
  // Older products may have no quantity at all; leave those as they are.
  if (data.quantity === null && (!id || base.quantity !== null)) return fail('اكتب الكمية', $('item-quantity'));

  const changes = Object.fromEntries(Object.entries(data)
    .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(base[key])));
  if (id && !Object.keys(changes).length) return closeItemPanel(true);

  syncSaveButtons(true);
  try {
    if (id) {
      const old = items.find(i => i.id === id);
      await updateDoc(doc(db, 'Items', id), changes);
      if (old) Object.assign(old, changes);
      deleteStoredImages(base.images.filter(url => !data.images.includes(url)));
    } else {
      const docRef = await addDoc(collection(db, 'Items'), data);
      items.unshift({ id: docRef.id, ...data }); // first, so it is easy to see
      rememberCat(data.categoryID);
    }
    catalogChanged();
    toast(id ? 'تم حفظ التعديل' : `تمت الإضافة إلى ${catById(data.categoryID).name}`);
    if (form === target) {
      if (addAnother) openItemPanel(null, data.categoryID, data.condition);
      else closeItemPanel(true);
    }
    render();
  } catch (err) {
    fail('خطأ في الحفظ: ' + err.message);
  }
  syncSaveButtons();
}

// ── EVENTS ─────────────────────────────────────────────
const addInCurrentView = () => openItemPanel(null, view.catId);

const CLICK_IDS = {
  'login-btn': login,
  'logout-btn': () => signOut(auth),
  'side-open': openSide,
  'item-add-btn': addInCurrentView,
  'tab-add': addInCurrentView,
  'filter-btn': () => {
    const open = $('filters').classList.toggle('open');
    $('filter-btn').setAttribute('aria-expanded', open);
  },
  'pick-btn': () => {
    picking = !(picking || selectedItemIds.size);
    if (!picking) selectedItemIds.clear();
    syncSelection();
  },
  'item-delete': () => deleteItem(form.id),
  'show-more': () => { shown += PAGE; renderItems(); },
  'clear-filters': () => {
    Object.assign(filters, { text: '', status: 'all', condition: '', genre: '' });
    ['item-search', 'filter-condition', 'filter-genre'].forEach(id => { $(id).value = ''; });
    renderItems();
  },
  'search-all': () => {
    const text = filters.text;
    history.pushState(null, '', '#all');
    readHash();
    $('item-search').value = text;
    setFilter('text', text);
  },
  'layout-btn': () => {
    layout = layout === 'rows' ? 'grid' : 'rows';
    localStorage.setItem('ofg_admin_layout', layout);
    renderItems();
  },
  'bulk-clear': () => { picking = false; selectedItemIds.clear(); syncSelection(); },
  'bulk-all': () => { getVisibleItems().slice(0, shown).forEach(it => selectedItemIds.add(it.id)); syncSelection(); },
  'delete-selected-items': deleteSelectedItems,
  'cat-sort-btn': () => {
    sorting = !sorting;
    filters.text = $('item-search').value = '';
    renderManage();
  },
  'cat-add-btn': () => {
    $('cat-name').value = '';
    $('cat-color').value = '#3b82f6';
    $('cat-image-file').value = '';
    $('cat-img-fname').textContent = 'اختر صورة';
    $('cat-add-preview').style.display = 'none';
    $('cat-add-modal').style.display = 'flex';
    $('cat-name').focus();
  },
  'cat-save-btn': addCategory,
  'cat-cancel-btn': () => { $('cat-add-modal').style.display = 'none'; },
  'cat-edit-save-btn': saveCatEdit,
  'cat-edit-cancel-btn': () => { $('cat-edit-modal').style.display = 'none'; },
  'item-close': () => closeItemPanel(),
  'item-save-next': () => saveItem(true),
  'cat-current': () => showCatPicker($('cat-pick').hidden),
  'shot-add': () => $('item-image-file').click(),
};

document.addEventListener('click', e => {
  const byId = e.target.closest('button[id]');
  if (byId && Object.hasOwn(CLICK_IDS, byId.id)) { CLICK_IDS[byId.id](); return; }

  const hit = attr => e.target.closest(`[data-${attr}]`);
  let el;
  // From the drawer, the category takes over the drawer's history entry.
  const link = e.target.closest('a[href^="#"]');
  if (link && history.state?.overlay === 'side') {
    e.preventDefault();
    history.replaceState(null, '', link.getAttribute('href'));
    filters.text = $('item-search').value = '';
    return readHash();
  }
  if (hit('side-close')) return closeSide();
  if (e.target.closest('.sync')) return refreshAll();
  if ((el = hit('days'))) {
    const missing = setDays(+el.dataset.days);
    entering = true; refreshHome(); entering = false;
    if (missing) loadSales(true, salesChanged);
    return;
  }
  if ((el = hit('metric')))  { setMetric(el.dataset.metric); return replay(); }
  if (hit('all-cats'))       { toggleAll(); return refreshHome(); }
  if ((el = hit('item-open'))) return openItemPanel(items.find(i => i.id === el.dataset.itemOpen));
  if ((el = hit('step'))) {
    const qty = $('item-quantity');
    qty.value = Math.max(0, (parseInt(qty.value) || 0) + Number(el.dataset.step));
    form.dirty = true;
    return;
  }
  if ((el = hit('status')))    return setFilter('status', el.dataset.status);
  if ((el = hit('add-in')))    { document.body.classList.remove('side-open'); return openItemPanel(null, el.dataset.addIn); }
  if ((el = hit('cat-move'))) {
    const id = el.closest('[data-cat-row]').dataset.catRow;
    return reorderCategory(id, categories.findIndex(c => c.id === id) + Number(el.dataset.catMove));
  }
  if ((el = hit('cat-edit')))  return openCatEdit(catById(el.dataset.catEdit));
  if ((el = e.target.closest('.locked'))) return showTip(el);
  if ((el = hit('cat-del')))   return deleteCategory(el.dataset.catDel);
  if ((el = hit('pick-cat')))  { form.catId = el.dataset.pickCat; form.dirty = true; return showCatPicker(false); }
  if ((el = hit('shot-del')))  return deleteShot(+el.dataset.shotDel);
  if ((el = hit('shot-main'))) {
    form.images.unshift(...form.images.splice(+el.dataset.shotMain, 1));
    form.dirty = true;
    return renderShots();
  }
  if (e.target.closest('#item-genre-wrap .genre-tag')) { form.dirty = true; return; }
  if ((el = hit('item-del')))  return deleteItem(el.dataset.itemDel);
  if (e.target.closest('.pick')) return;
  if ((el = hit('item-edit'))) {
    if (picking || selectedItemIds.size) {
      const id = el.dataset.itemEdit;
      if (!selectedItemIds.delete(id)) selectedItemIds.add(id);
      return syncSelection();
    }
    const item = items.find(i => i.id === el.dataset.itemEdit);
    if (item) openItemPanel(item);
  }
});

document.addEventListener('change', e => {
  const cb = e.target.closest('[data-item-select]');
  if (!cb) return;
  if (cb.checked) selectedItemIds.add(cb.dataset.itemSelect);
  else selectedItemIds.delete(cb.dataset.itemSelect);
  syncSelection();
});

$('item-search').addEventListener('input', e => setFilter('text', e.target.value.trim()));
$('filter-condition').addEventListener('change', e => setFilter('condition', e.target.value));
$('filter-genre').addEventListener('change', e => setFilter('genre', e.target.value));
$('item-sort').addEventListener('change', e => setFilter('sort', e.target.value));
$('cat-search').addEventListener('input', renderSide);
$('cat-pick-search').addEventListener('input', renderCatPicker);
$('cat-pick-search').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault(); // Enter picks the first match instead of submitting
  $('cat-pick-list').querySelector('button')?.click();
  $('item-name').focus();
});

$('item-form').addEventListener('submit', e => { e.preventDefault(); saveItem(); });
$('item-form').addEventListener('input', e => { if (form && e.target.id !== 'cat-pick-search') form.dirty = true; });
$('item-image-file').addEventListener('change', e => { addImages(e.target.files); e.target.value = ''; });
// Only a press that starts on the backdrop closes it, so dragging a text
// selection out of a field does not.
$('item-panel').addEventListener('mousedown', e => { if (e.target === $('item-panel')) closeItemPanel(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (form) closeItemPanel();
  else closeSide();
});

// Drop images anywhere on the panel
$('item-panel').addEventListener('dragover', e => { e.preventDefault(); $('shots').classList.add('over'); });
$('item-panel').addEventListener('dragleave', () => $('shots').classList.remove('over'));
$('item-panel').addEventListener('drop', e => {
  e.preventDefault();
  $('shots').classList.remove('over');
  addImages(e.dataTransfer.files);
});

// Drag to reorder categories (reorder mode only)
let dragId = '';
const rowOf = e => sorting ? e.target.closest?.('[data-cat-row]') : null;
$('manage-cats').addEventListener('dragstart', e => { const r = rowOf(e); if (r) { dragId = r.dataset.catRow; r.classList.add('dragging'); } });
$('manage-cats').addEventListener('dragend',   e => { dragId = ''; rowOf(e)?.classList.remove('dragging'); });
$('manage-cats').addEventListener('dragover',  e => { const r = rowOf(e); if (r && dragId) { e.preventDefault(); r.classList.add('drag-over'); } });
$('manage-cats').addEventListener('dragleave', e => rowOf(e)?.classList.remove('drag-over'));
$('manage-cats').addEventListener('drop', e => {
  const r = rowOf(e);
  if (!r || !dragId) return;
  e.preventDefault();
  reorderCategory(dragId, categories.findIndex(c => c.id === r.dataset.catRow));
});

// One tooltip for the whole panel: anything with data-tip.
function showTip(el) {
  const tip = $('tip');
  tip.textContent = el.dataset.tip;
  tip.classList.add('show');
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  tip.style.top  = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
}
const hideTip = () => $('tip').classList.remove('show');
document.addEventListener('pointerover', e => { const el = e.target.closest('[data-tip]'); el ? showTip(el) : hideTip(); });
document.addEventListener('focusin', e => { if (e.target.matches('[data-tip]')) showTip(e.target); });
document.addEventListener('focusout', hideTip);
document.addEventListener('scroll', hideTip, true);

['filter-condition', 'filter-genre', 'item-sort'].forEach(id => enhanceSelect($(id)));

$('admin-pass').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
$('cat-name').addEventListener('keydown', e => { if (e.key === 'Enter') addCategory(); });
$('cat-edit-name').addEventListener('keydown', e => { if (e.key === 'Enter') saveCatEdit(); });

function previewFile(inputId, nameId, imgId) {
  $(inputId).addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    $(nameId).textContent = f.name;
    $(imgId).src = URL.createObjectURL(f);
    $(imgId).style.display = 'block';
  });
}
previewFile('cat-image-file', 'cat-img-fname', 'cat-add-preview');
previewFile('cat-edit-image-file', 'cat-edit-fname', 'cat-edit-preview');

// ── ORDERS (modular) ───────────────────────────────────
initOrders({
  toast, icon, esc, matcher,
  onChange: salesChanged,
  onArrival: () => loadSales(false, salesChanged)
});

// ── GENRES (modular) ───────────────────────────────────
initGenres({
  toast,
  linked: genreCount,
  isMatch: () => matcher(view.type === 'manage' ? filters.text : ''),
  refresh: () => loadCatalog(true),
  onChange(oldName, newName) {
    if (oldName) items.forEach(it => {
      if (!genresOf(it).includes(oldName)) return;
      it.genre = genresOf(it).map(g => g === oldName ? newName : g).filter(Boolean);
    });
    if (oldName && filters.genre === oldName) { filters.genre = ''; $('filter-genre').value = ''; }
    catalogChanged();
  }
});
