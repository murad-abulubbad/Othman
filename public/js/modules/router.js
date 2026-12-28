import { leaveProductPage } from './products.js';
import { PAGE_TITLES, PAGE_IDS, catPageTitles, setPendingDeepLink } from './state.js';
import { arabicSlug } from './slug.js';

const TRANS_TITLE_COLORS = [
  { name: 'red',   c: '#D6002A' },
  { name: 'green', c: '#00B83A' },
  { name: 'blue',  c: '#1E6FE6' }
];

let _pageTransitionLock = false;
let _transColorIdx = 0;

const isSection = id => PAGE_IDS.includes(id) || id.startsWith('cat-') || Boolean(window._catSlugMap?.has(id));
const urlOf = pageId => (pageId === 'home' ? '/' : `/${encodeURIComponent(pageId)}`);

// Sections used to live after a "#"; links customers saved in that form still open.
export function currentPage() {
  if (location.pathname.startsWith('/products/')) return 'home';
  let name = location.pathname.replace(/^\/|\/$/g, '').replace(/^index(\.html)?$/, '') || location.hash.slice(1);
  try { name = decodeURIComponent(name); } catch {}
  return !name || name === 'sections' ? 'home' : window._oldSectionLinks?.get(name) || name;
}

function revealCardsIn(target) {
  if (!target) return;
  target.querySelectorAll('.section-title, .section-line, .image-card').forEach(el => {
    el.classList.add('visible');
  });
}

export function navigateToPage(pageId, push = true) {
  if (_pageTransitionLock) return;

  if (pageId !== 'home' && !isSection(pageId)) pageId = 'home';

  const overlay = document.getElementById('page-transition');
  const transLogo = overlay?.querySelector('.trans-logo');
  if (transLogo) {
    transLogo.textContent = PAGE_TITLES[pageId] || catPageTitles[pageId] || 'O.F.G';
  }

  if (overlay) {
    const pick = TRANS_TITLE_COLORS[_transColorIdx % TRANS_TITLE_COLORS.length];
    _transColorIdx++;
    overlay.style.setProperty('--trans-title-color', pick.c);
    overlay.dataset.titleColor = pick.name;
  }

  _pageTransitionLock = true;

  // A product page keeps the scroll lock of its details box; carried over, it would freeze the next page.
  const originalOverflow = document.body.classList.contains('product-page') ? '' : document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  overlay?.classList.remove('exit');
  overlay?.classList.add('show');

  setTimeout(() => {
    leaveProductPage();
    if (pageId === 'home') {
      document.body.classList.remove('in-page-mode');
      document.querySelectorAll('section.page-active').forEach(s => s.classList.remove('page-active'));
    } else {
      document.body.classList.add('in-page-mode');
      document.querySelectorAll('section.page-active').forEach(s => s.classList.remove('page-active'));
      const next = document.getElementById(pageId) || document.getElementById('catalog-loading');
      if (next) {
        next.classList.add('page-active');
        revealCardsIn(next);
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }

    if (push && location.pathname + location.hash !== urlOf(pageId)) {
      history.pushState({ page: pageId }, '', urlOf(pageId));
    }

    overlay?.classList.add('exit');
    setTimeout(() => {
      overlay?.classList.remove('show', 'exit');
      document.body.style.overflow = originalOverflow;
      _pageTransitionLock = false;
    }, 900);
  }, 1100);
}

// From a /products/... page to the section its product belongs to.
export function openProductSection() {
  const { platform } = JSON.parse(document.getElementById('served-product').textContent);
  const name = arabicSlug(platform);
  const section = window._oldSectionLinks?.get(name);
  if (section || !name) return navigateToPage(section || 'home');
  // The catalog is not loaded yet: the old form of the link opens the right section once it is.
  location.assign(`/${encodeURIComponent(name)}`);
}

function onAnchorClick(e) {
  const link = e.target.closest('a[href^="#"], a.section-nav-card');
  if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const href = link.getAttribute('href').slice(1);
  const target = href || 'home';
  if (target === 'home' || isSection(target)) {
    e.preventDefault();
    if (link.classList.contains('section-nav-card')) {
      link.classList.add('tapped');
      setTimeout(() => link.classList.remove('tapped'), 600);
    }
    navigateToPage(target);
  } else if (target === 'sections') {
    e.preventDefault();
    if (document.body.classList.contains('in-page-mode')) {
      navigateToPage('home');
      setTimeout(() => document.getElementById('sections')?.scrollIntoView({ behavior: 'smooth' }), 1600);
    } else {
      document.getElementById('sections')?.scrollIntoView({ behavior: 'smooth' });
    }
  }
}

function onPopState() {
  if (location.pathname.startsWith('/products/')) return location.reload();
  navigateToPage(currentPage(), false);
}

function initRouter() {
  if (document.getElementById('served-product')) return;
  const initial = currentPage();
  if (initial === 'home') {
    document.body.classList.remove('in-page-mode');
    if (location.pathname !== '/') history.replaceState(null, '', `/${location.search}${location.hash}`);
  } else {
    setPendingDeepLink(initial);
    document.body.classList.add('in-page-mode');
  }
}

// Runs after every catalog render: the sections are rebuilt, so the open one is shown again.
export function applyPendingDeepLink() {
  if (document.body.classList.contains('product-page')) return;
  const opening = Boolean(window._pendingDeepLink);
  if (!opening && !document.body.classList.contains('in-page-mode')) return;
  window._pendingDeepLink = null;

  const id = currentPage();
  const target = isSection(id) ? document.getElementById(id) : null;
  if (!target) {
    document.body.classList.remove('in-page-mode');
    history.replaceState(null, '', `/${location.search}`);
    return;
  }
  if (opening) history.replaceState({ page: id }, '', urlOf(id));
  document.querySelectorAll('section').forEach(s => s.classList.toggle('page-active', s === target));
  target.querySelectorAll('.section-title, .section-line').forEach(el => el.classList.add('visible'));
  target.querySelectorAll('.image-card').forEach((el, i) => {
    setTimeout(() => el.classList.add('visible'), (i % 8) * 35);
  });
}

export function initRouterModule() {
  initRouter();
  document.addEventListener('click', onAnchorClick);
  window.addEventListener('popstate', onPopState);
}
