import {
  addToCart, removeFromCart, increaseQty, decreaseQty,
  addGameToCartFromEncoded, openCart, closeCart,
  updateCartUI,
  openOrderModal, closeOrderModal, submitOrder
} from './modules/cart.js?v=2';

import {
  toggleFavorite, removeFavorite, renderFavorites,
  updateFavoriteButtons, updateFavoriteBadge,
  toggleFavoriteSidebar, closeFavoriteSidebar, goToFavoriteItem
} from './modules/favorites.js';

import {
  renderGameGrid, openGameDetails, closeGameDetails, showDetailImage,
  nextDetailImage, prevDetailImage
} from './modules/products.js';

import {
  openTrailer, openTrailerFromEncoded, closeTrailer
} from './modules/trailer.js';

import {
  navigateToPage, applyPendingDeepLink, initRouterModule
} from './modules/router.js';

import { initNavbar } from './modules/navbar.js';

import {
  generateBgSymbols, initStatsCounter, watchPrices,
  initRevealObserver, initDesktopEffects, initTickerVisibility
} from './modules/effects.js';

import { startFirestoreLoader } from './modules/firestore.js';
import { initCopyProtection } from './modules/utils.js';

Object.assign(window, {
  addToCart,
  removeFromCart,
  increaseQty,
  decreaseQty,
  addGameToCartFromEncoded,
  openCart,
  closeCart,
  openOrderModal,
  closeOrderModal,
  submitOrder,

  toggleFavorite,
  removeFavorite,
  toggleFavoriteSidebar,
  closeFavoriteSidebar,
  goToFavoriteItem,

  openGameDetails,
  closeGameDetails,
  showDetailImage,
  nextDetailImage,
  prevDetailImage,
  renderGameGrid,

  openTrailer,
  openTrailerFromEncoded,
  closeTrailer,

  navigateToPage,
  _applyPendingDeepLink: applyPendingDeepLink
});

const idle = window.requestIdleCallback
  || ((cb) => setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 1));

function boot() {
  initCopyProtection();
  initRouterModule();
  updateCartUI();
  renderFavorites();
  updateFavoriteButtons();
  updateFavoriteBadge();

  requestAnimationFrame(() => {
    initNavbar();
    startFirestoreLoader();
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
