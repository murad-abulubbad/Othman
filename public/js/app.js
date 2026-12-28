import {
  increaseQty, decreaseQty,
  addGameToCartFromEncoded, openCart, closeCart,
  updateCartUI
} from './modules/cart.js?v=3';

import {
  toggleFavorite, removeFavorite, renderFavorites,
  updateFavoriteButtons, updateFavoriteBadge,
  toggleFavoriteSidebar, closeFavoriteSidebar
} from './modules/favorites.js';

import {
  openGameDetails, closeGameDetails,
  nextDetailImage, prevDetailImage, showDetailImage
} from './modules/products.js';

import {
  openTrailerFromEncoded, closeTrailer
} from './modules/trailer.js';

import {
  navigateToPage, openProductSection, initRouterModule
} from './modules/router.js';

import { initNavbar } from './modules/navbar.js';
import { initHomeSearch } from './modules/search.js';

import {
  generateBgSymbols, initStatsCounter, watchPrices,
  initRevealObserver, initDesktopEffects, initTickerVisibility
} from './modules/effects.js';

import { startFirestoreLoader, openTickerItem, openServedProduct } from './modules/firestore.js';
import { initCopyProtection, decodeOnclick } from './modules/utils.js';

function categoriesOpen(open) {
  document.getElementById('cat-sidebar').classList.toggle('open', open);
  document.getElementById('cat-sidebar-overlay').classList.toggle('open', open);
}

function handleClick(event) {
  const element = event.target.closest('[data-action]');
  if (!element) return;
  const { action, value } = element.dataset;
  switch (action) {
    case 'open-cart': return openCart();
    case 'close-cart': return closeCart();
    case 'checkout': return location.assign('/checkout');
    case 'increase': return increaseQty(Number(value));
    case 'decrease': return decreaseQty(Number(value));
    case 'add': return addGameToCartFromEncoded(value, element);
    case 'favorite': return toggleFavorite(element, value);
    case 'toggle-favorites': return toggleFavoriteSidebar();
    case 'close-favorites': return closeFavoriteSidebar();
    case 'remove-favorite': {
      const item = decodeOnclick(value);
      if (item) removeFavorite(item.name, item.platform);
      return;
    }
    case 'details': {
      const game = decodeOnclick(value);
      if (game) openGameDetails(game);
      return;
    }
    case 'detail-backdrop': return closeGameDetails(event);
    case 'close-details': return closeGameDetails();
    case 'previous': return prevDetailImage();
    case 'next': return nextDetailImage();
    case 'show-image': return showDetailImage(Number(value));
    case 'trailer': return openTrailerFromEncoded(value);
    case 'trailer-backdrop': return closeTrailer(event);
    case 'close-trailer': return closeTrailer();
    case 'open-categories': return categoriesOpen(true);
    case 'close-categories': return categoriesOpen(false);
    case 'category':
      categoriesOpen(false);
      return navigateToPage(value);
    case 'home': return navigateToPage('home');
    case 'product-section': return openProductSection();
    case 'open-social': return document.getElementById('social-popup').classList.add('open');
    case 'social-backdrop':
      if (event.target === element) element.classList.remove('open');
      return;
    case 'close-social': return document.getElementById('social-popup').classList.remove('open');
    case 'ticker': return openTickerItem(value);
  }
}

function imageError({ target }) {
  if (!(target instanceof HTMLImageElement)) return;
  if (target.matches('.image-card-img, .home-search-item img, .detail-gallery img')) {
    if (target.getAttribute('src') === '/images/logo.jpg') return;
    target.style.objectFit = 'cover';
    target.src = '/images/logo.jpg';
  } else if (target.matches('.cart-item-img, .favorite-item-img')) {
    target.style.display = 'none';
  } else if (target.hasAttribute('data-cover-icon')) {
    target.closest('.game-detail-cover')?.classList.add('no-image');
    const icon = document.createElement('span');
    icon.className = 'game-detail-cover-icon';
    icon.textContent = target.dataset.coverIcon;
    target.replaceWith(icon);
  }
}

const idle = window.requestIdleCallback
  || ((cb) => setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 1));

function boot() {
  document.getElementById('async-fonts').media = 'all';
  document.addEventListener('click', handleClick);
  document.addEventListener('error', imageError, true);
  initCopyProtection();
  initRouterModule();
  updateCartUI();
  renderFavorites();
  updateFavoriteButtons();
  updateFavoriteBadge();

  requestAnimationFrame(() => {
    initNavbar();
    initHomeSearch();
    if (openServedProduct()) loadCatalogAfterProduct();
    else startFirestoreLoader();
    hideLoader();
  });

  idle(() => {
    initRevealObserver();
    watchPrices();
    initStatsCounter();
    initDesktopEffects();
    generateBgSymbols();
    initTickerVisibility();
  }, { timeout: 2000 });
}

// The product shows first, then the catalog loads by itself. Search engines open every product page
// and need nothing more, so for them each visit does not read the whole catalog.
function loadCatalogAfterProduct() {
  if (/bot|crawl|spider|slurp|inspectiontool|lighthouse/i.test(navigator.userAgent)) return;
  if (document.readyState === 'complete') startFirestoreLoader();
  else window.addEventListener('load', startFirestoreLoader, { once: true });
}

function hideLoader() {
  const loader = document.getElementById('loader');
  if (!loader) return;
  const hide = () => loader.classList.add('hidden');
  if (document.readyState === 'complete') {
    setTimeout(hide, 800);
  } else {
    window.addEventListener('load', () => setTimeout(hide, 800));
  }
  setTimeout(hide, 4000);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .catch(() => {});
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
