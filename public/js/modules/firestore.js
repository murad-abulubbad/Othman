import { escapeHtml } from './utils.js';
import { db, collection, query, where, limit, orderBy, getDocs, onSnapshot } from '../../firebase-store.js';
import { catItems, catPageTitles, linkCartToCatalog } from './state.js';
import { BATCH, renderGameGrid, openGameDetails } from './products.js';
import { buildFilterBarHtml, setupCategoryFilter, attachDropdownCloseHandler } from './filter.js';
import { applyPendingDeepLink, currentPage } from './router.js';
import { sectionSlug, arabicSlug } from './slug.js';
import { initTickerVisibility } from './effects.js';
import { refreshHomeSearch } from './search.js';

const CACHE_KEY = 'ofg_data_cache';
// Saved products only fill the page at once; the live ones replace them as soon as they arrive.
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;

function getCachedData() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { ts, categories, items } = JSON.parse(raw);
    if (Date.now() - ts > CACHE_TTL || !categories.length || !items.length) return null;
    return { categories, items };
  } catch { return null; }
}

function setCachedData(categories, items) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), categories, items }));
  } catch {}
}

window.bustFirestoreCache = function () {
  try { localStorage.removeItem(CACHE_KEY); } catch {}
};

let _categories = [];
let _items = [];
let _catsReady = false;
let _itemsReady = false;
let _rendered = false;
let _shown = '';
let _unsubCats = null;
let _unsubItems = null;

function tryRender() {
  if (!_catsReady || !_itemsReady) return;
  setCachedData(_categories, _items);
  showCatalog();
}

// Drawing the same catalog again would restart its images and clear the customer's filters.
function showCatalog() {
  const data = JSON.stringify([_categories, _items]);
  if (data === _shown) return;
  _shown = data;
  renderAll(_categories, _items);
}

// Before the server answers, or without a connection, Firestore gives what it happens to hold: nothing, or
// a few products. Only a list the server confirmed is the store; LIVE makes sure the confirmation is reported.
const isPartial = snap => snap.metadata.fromCache;
const LIVE = { includeMetadataChanges: true };

// Firestore sends the fields in a different order each time; sorted, the same product always reads the same.
const readDoc = d => Object.fromEntries(
  Object.entries({ id: d.id, ...d.data() }).sort(([a], [b]) => (a < b ? -1 : 1)));

function listenToItems() {
  const onItems = (snap) => {
    if (isPartial(snap)) return;
    _items = snap.docs.map(readDoc);
    _itemsReady = true;
    tryRender();
  };
  _unsubItems = onSnapshot(collection(db, 'Items'), LIVE, onItems,
    () => getDocs(collection(db, 'Items')).then(onItems));
}

// On a section's own link its first products are read alone, so they show before the whole catalog arrives.
async function showFirstItems() {
  const cat = nameSections(_categories).find(c => c.slug === currentPage());
  if (!cat) return;
  const snap = await getDocs(query(collection(db, 'Items'), where('categoryID', '==', cat.id), limit(BATCH)));
  const loading = document.getElementById('catalog-loading');
  if (_rendered || snap.empty || !loading || currentPage() !== cat.slug) return;

  loading.classList.remove('page-active');
  loading.insertAdjacentHTML('afterend', `
    <section id="${cat.slug}" class="dynamic-category-section page-active">
      ${sectionTitle(cat)}
      <p class="catalog-loading-text">جاري تحميل باقي المنتجات...</p>
      <div class="image-grid" id="first-items"></div>
    </section>`);
  renderGameGrid('first-items', snap.docs.map(d => ({ ...formatItem(readDoc(d)), platform: cat.name })), cat.name, cat.color);
}

export function startFirestoreLoader() {
  const cached = getCachedData();
  if (cached && !_rendered) {
    _categories = cached.categories;
    _items = cached.items;
    _catsReady = true;
    _itemsReady = true;
    showCatalog();
  }

  if (_unsubCats) { _unsubCats(); _unsubCats = null; }
  if (_unsubItems) { _unsubItems(); _unsubItems = null; }

  const wantsSection = !_rendered && Boolean(window._pendingDeepLink);

  const onCategories = (snap) => {
    if (isPartial(snap)) return;
    _categories = snap.docs.map(readDoc);
    _catsReady = true;
    if (!_itemsReady) renderSectionCards(nameSections(_categories));
    tryRender();
    // Asked for together, the sections would wait for every product to arrive.
    if (_unsubItems) return;
    _unsubItems = () => {};
    if (wantsSection) showFirstItems().catch(() => {}).finally(listenToItems);
    else listenToItems();
  };
  _unsubCats = onSnapshot(
    query(collection(db, 'Categories'), orderBy('order', 'asc')),
    LIVE,
    onCategories,
    () => getDocs(collection(db, 'Categories')).then(onCategories)
  );

  attachDropdownCloseHandler();
}

const PLACEHOLDER_NAV_ICON = `<span class='section-nav-icon'><svg width='28' height='28' viewBox='0 0 24 24' fill='currentColor'><path d='M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-10 7H8v3H6v-3H3v-2h3V8h2v3h3v2zm4.5 2c-.83 0-1.5-.67-1.5-1.5S14.67 12 15.5 12s1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm4-3c-.83 0-1.5-.67-1.5-1.5S18.67 9 19.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z'/></svg></span>`;

const SIDEBAR_FALLBACK_ICON = `<svg width='24' height='24' viewBox='0 0 24 24' fill='rgba(255,255,255,0.5)'><path d='M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-10 7H8v3H6v-3H3v-2h3V8h2v3h3v2zm4.5 2c-.83 0-1.5-.67-1.5-1.5S14.67 12 15.5 12s1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm4-3c-.83 0-1.5-.67-1.5-1.5S18.67 9 19.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z'/></svg>`;

const COMING_SOON_HTML = (catName) => `
  <div class="coming-soon-block">
    <span class="big-icon">
      <svg width='48' height='48' viewBox='0 0 24 24' fill='rgba(255,255,255,0.2)'><path d='M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V19H7v2h10v-2h-4v-3.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z'/></svg>
    </span>
    <h3>قسم ${escapeHtml(catName)} قادم قريباً</h3>
    <p>سيتم إضافة المنتجات لهذا القسم قريباً، تابعنا على السوشيال ميديا لتصلك آخر التحديثات.</p>
    <div class="countdown">COMING SOON</div>
  </div>`;

const MAX_PRICE = 10000;

function formatItem(item) {
  const contactOnly = item.contactOnly === true;
  let originalPrice = contactOnly ? 0 : parseFloat(item.originalPrice) || 0;
  let discountPrice = parseFloat(item.discountPrice) || 0;
  if (originalPrice > MAX_PRICE || originalPrice < 0) originalPrice = 0;
  if (discountPrice > MAX_PRICE || discountPrice < 0) discountPrice = 0;
  const finalPrice = (discountPrice > 0 && discountPrice < originalPrice) ? discountPrice : originalPrice;

  let priceLabel;
  if (finalPrice > 0 && finalPrice <= MAX_PRICE) {
    priceLabel = (discountPrice > 0 && discountPrice < originalPrice)
      ? `<span class="price-old">${originalPrice.toFixed(2)}</span><span class="price-new">${discountPrice.toFixed(2)}</span>`
      : `<span class="price-new">${originalPrice.toFixed(2)}</span>`;
  } else {
    priceLabel = contactOnly ? 'السعر عند التواصل' : 'حسب الطلب';
  }

  let mainImage = item.imageUrl;
  let imagesArray = [];
  if (item.images && Array.isArray(item.images) && item.images.length > 0) {
    mainImage = item.images[0];
    imagesArray = item.images;
  } else if (item.imageUrl) {
    imagesArray = [item.imageUrl];
  }

  return {
    id: item.id,
    name: item.name,
    img: mainImage,
    images: imagesArray,
    price: finalPrice,
    priceLabel,
    genre: item.genre,
    contactOnly,
    condition: contactOnly ? '' : item.condition || 'مستعمل',
    trailer: item.videoTrailerUrl,
    originalPrice,
    discountPrice,
    description: item.description || '',
    quantity: !contactOnly && item.quantity !== undefined ? Number(item.quantity) : null
  };
}

// Gives every section its link name.
function nameSections(categories) {
  const slugMap = new Map();
  const oldLinks = new Map();
  const named = categories.map(cat => {
    const slug = sectionSlug(cat, slugMap);
    oldLinks.set(arabicSlug(cat.name), slug);
    slugMap.set(slug, cat.id);
    return { ...cat, slug };
  });
  window._catSlugMap = slugMap;
  window._oldSectionLinks = oldLinks;
  return named;
}

function sectionTitle(cat) {
  const color = /^#[0-9a-f]{6}$/i.test(cat.color) ? cat.color : '#3b82f6';
  return `<h2 class="section-title visible" style="color:${color};text-shadow:0 0 20px ${color}40">${escapeHtml(cat.name)}</h2>
        <div class="section-line visible" style="background:${color};box-shadow:0 0 15px ${color}"></div>`;
}

function renderAll(allCategories, items) {
  _rendered = true;
  try {
    const categories = nameSections(allCategories);
    const itemsByCategory = new Map();
    const categoriesById = new Map();
    const categoryCounts = new Map();

    categories.forEach(cat => {
      categoriesById.set(cat.id, cat);
      itemsByCategory.set(cat.id, []);
      categoryCounts.set(cat.id, 0);
    });

    items.forEach(item => {
      const catId = item.categoryID;
      if (!itemsByCategory.has(catId)) itemsByCategory.set(catId, []);
      itemsByCategory.get(catId).push(item);
      categoryCounts.set(catId, (categoryCounts.get(catId) || 0) + 1);
    });

    renderSectionCards(categories);
    renderDynamicSections(categories, items, itemsByCategory);
    linkCartToCatalog();
    refreshHomeSearch();
    populateTicker(items, categoriesById);
    populateCatSidebar(categories, categoryCounts);

    applyPendingDeepLink();

  } catch (error) {
    const sectionsGrid = document.getElementById('sections-grid');
    if (sectionsGrid) {
      sectionsGrid.innerHTML = '<div style="color: #ff6b6b; text-align: center; padding: 20px;">فشل تحميل البيانات. يرجى تحديث الصفحة.</div>';
    }
    console.error('[firestore] renderAll failed:', error);
  }
}

function replaceNavImage(event) {
  if (event.target.matches('img.section-nav-icon')) event.target.outerHTML = PLACEHOLDER_NAV_ICON;
}

let _sectionCards = '';
function renderSectionCards(categories) {
  const sectionsGrid = document.getElementById('sections-grid');
  if (!sectionsGrid) return;

  if (categories.length === 0) {
    sectionsGrid.innerHTML = '<div style="color: rgba(255,255,255,0.5); text-align: center; padding: 40px;">لا توجد أقسام حالياً. أضف أقسام من لوحة الإدارة.</div>';
    return;
  }

  sectionsGrid.addEventListener('error', replaceNavImage, true);

  const cards = categories.map(cat => {
    const iconHtml = cat.imageUrl
      ? `<img class="section-nav-icon" src="${escapeHtml(cat.imageUrl)}" alt="${escapeHtml(cat.name)}">`
      : PLACEHOLDER_NAV_ICON;
    return `
      <a href="/${cat.slug}" class="section-nav-card">
        ${iconHtml}
        <div class="section-nav-name">${escapeHtml(cat.name)}</div>
      </a>`;
  }).join('');
  if (cards === _sectionCards) return;
  _sectionCards = cards;
  sectionsGrid.innerHTML = cards;

  requestAnimationFrame(() => {
    sectionsGrid.querySelectorAll('.section-nav-card').forEach((el, i) => {
      el.style.transitionDelay = ((i % 6) * 0.08) + 's';
      setTimeout(() => el.classList.add('visible'), 30);
    });
  });
}

function renderDynamicSections(categories, items, itemsByCategory) {
  const dynamicSections = document.getElementById('dynamic-sections');
  if (!dynamicSections) return;

  dynamicSections.innerHTML = categories.map(cat => {
    const categoryItems = itemsByCategory.get(cat.id) || [];
    const hasItems = categoryItems.length > 0;
    const body = hasItems
      ? `${buildFilterBarHtml(cat.id, cat.name, categoryItems)}<div class="image-grid" id="grid-cat-${escapeHtml(cat.id)}"></div>`
      : COMING_SOON_HTML(cat.name);

    return `
      <section id="${cat.slug}" class="dynamic-category-section" data-cat-id="${escapeHtml(cat.id)}">
        ${sectionTitle(cat)}
        ${body}
      </section>`;
  }).join('');

  categories.forEach(cat => {
    const categoryItems = items.filter(item => item.categoryID === cat.id);
    if (categoryItems.length === 0) return;

    const formattedItems = categoryItems.map(item => ({ ...formatItem(item), platform: cat.name }));
    renderGameGrid(`grid-cat-${cat.id}`, formattedItems, cat.name, cat.color);

    requestAnimationFrame(() => {
      document.querySelectorAll(`#grid-cat-${CSS.escape(cat.id)} .image-card`).forEach((el, i) => {
        el.style.transitionDelay = ((i % 6) * 0.08) + 's';
        setTimeout(() => el.classList.add('visible'), 30);
      });
    });

    catItems[cat.id] = formattedItems;
    setTimeout(() => setupCategoryFilter(cat.id, cat.name, formattedItems, cat.color), 0);

    catPageTitles[cat.slug] = cat.name;
  });
}

// A /products/... link from Google arrives with its product inside the page, so it opens at once.
export function openServedProduct() {
  const data = document.getElementById('served-product');
  if (!data) return false;
  const { platform, ...item } = JSON.parse(data.textContent);
  openGameDetails({ ...formatItem(item), platform });
  return true;
}

let tickerProducts = new Map();

export function openTickerItem(id) {
  const product = tickerProducts.get(id);
  if (product) openGameDetails(product);
}

function populateTicker(items, categoriesById) {
  const tickerWrap = document.getElementById('news-ticker-wrap');
  const tickerTrack = document.getElementById('news-ticker-track');
  if (!tickerTrack) return;

  let featuredItems = items.filter(i => i.featured === true);
  if (featuredItems.length === 0) featuredItems = [...items].slice(0, 10);
  if (featuredItems.length === 0) return;

  tickerProducts = new Map(featuredItems.map(item =>
    [item.id, { ...formatItem(item), platform: categoriesById.get(item.categoryID)?.name || '' }]));

  const buildItem = (item) => {
    return `<div class="ticker-item" role="button" data-action="ticker" data-value="${escapeHtml(item.id)}">
        <span class="ticker-item-badge">جديد</span>
        ${item.img ? `<img src="${escapeHtml(item.img)}" alt="">` : ''}
        <span class="ticker-item-name">${escapeHtml(item.name)}</span>
      </div>`;
  };
  const itemsHtml = [...tickerProducts.values()].map(buildItem).join('');

  const minCopies = Math.max(10, Math.ceil(20 / featuredItems.length));
  const copies = minCopies % 2 === 0 ? minCopies : minCopies + 1;
  tickerTrack.innerHTML = itemsHtml.repeat(copies);
  if (tickerWrap) tickerWrap.classList.add('is-populated');
  tickerTrack.style.animationDuration = Math.max(20, featuredItems.length * 7) + 's';

  initTickerVisibility();
}

function populateCatSidebar(categories, categoryCounts) {
  const list = document.getElementById('cat-sidebar-list');
  if (!list) return;
  list.innerHTML = categories.map(cat => {
    const count = categoryCounts.get(cat.id) || 0;
    const img = cat.imageUrl
      ? `<img src="${escapeHtml(cat.imageUrl)}" alt="${escapeHtml(cat.name)}">`
      : SIDEBAR_FALLBACK_ICON;
    return `<button class="cat-sidebar-item" data-action="category" data-value="${cat.slug}">
      ${img}
      <span class="cat-sb-name">${escapeHtml(cat.name)}</span>
      <span class="cat-sb-count">${count}</span>
    </button>`;
  }).join('');
}
