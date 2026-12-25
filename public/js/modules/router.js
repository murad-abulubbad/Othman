import { PAGE_TITLES, PAGE_IDS, catPageTitles, setPendingDeepLink } from './state.js';

const TRANS_TITLE_COLORS = [
  { name: 'red',   c: '#D6002A' },
  { name: 'green', c: '#00B83A' },
  { name: 'blue',  c: '#1E6FE6' }
];

let _pageTransitionLock = false;
let _transColorIdx = 0;

function revealCardsIn(target) {
  if (!target) return;
  target.querySelectorAll('.section-title, .section-line, .image-card').forEach(el => {
    el.classList.add('visible');
  });
}

export function navigateToPage(pageId, push = true) {
  if (_pageTransitionLock) return;

  const isDynCat = pageId.startsWith('cat-') || window._catSlugMap?.has(pageId);
  if (pageId !== 'home' && !PAGE_IDS.includes(pageId) && !isDynCat) pageId = 'home';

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

  const originalOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  overlay?.classList.remove('exit');
  overlay?.classList.add('show');

  setTimeout(() => {
    if (pageId === 'home') {
      document.body.classList.remove('in-page-mode');
      document.querySelectorAll('section.page-active').forEach(s => s.classList.remove('page-active'));
    } else {
      document.body.classList.add('in-page-mode');
      document.querySelectorAll('section.page-active').forEach(s => s.classList.remove('page-active'));
      const next = document.getElementById(pageId);
      if (next) {
        next.classList.add('page-active');
        revealCardsIn(next);
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }

    if (push) {
      const newHash = pageId === 'home' ? ' ' : '#' + pageId;
      if (location.hash !== newHash && !(pageId === 'home' && !location.hash)) {
        history.pushState({ page: pageId }, '', pageId === 'home' ? location.pathname : '#' + pageId);
      }
    }

    overlay?.classList.add('exit');
    setTimeout(() => {
      overlay?.classList.remove('show', 'exit');
      document.body.style.overflow = originalOverflow;
      _pageTransitionLock = false;
    }, 900);
  }, 1100);
}

function onAnchorClick(e) {
  const link = e.target.closest('a[href^="#"]');
  if (!link) return;
  const href = link.getAttribute('href').slice(1);
  const target = href || 'home';
  if (target === 'home' || PAGE_IDS.includes(target) || target.startsWith('cat-') || window._catSlugMap?.has(target)) {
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
  const target = location.hash.replace('#', '') || 'home';
  navigateToPage(target, false);
}

function initRouter() {
  const initial = location.hash.replace('#', '') || 'home';
  if (initial !== 'home' && (PAGE_IDS.includes(initial) || initial.startsWith('cat-') || window._catSlugMap?.has(initial))) {
    setPendingDeepLink(initial);
    document.body.classList.add('in-page-mode');
  } else {
    document.body.classList.remove('in-page-mode');
  }
}

export function applyPendingDeepLink() {
  const id = window._pendingDeepLink;
  if (!id) return;
  window._pendingDeepLink = null;
  document.querySelectorAll('section').forEach(s => s.classList.toggle('page-active', s.id === id));
  const target = document.getElementById(id);
  if (target) {
    target.querySelectorAll('.section-title, .section-line').forEach(el => el.classList.add('visible'));
    target.querySelectorAll('.image-card').forEach((el, i) => {
      setTimeout(() => el.classList.add('visible'), (i % 8) * 35);
    });
  }
}

export function initRouterModule() {
  initRouter();
  document.addEventListener('click', onAnchorClick);
  window.addEventListener('popstate', onPopState);
}
