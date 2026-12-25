const CART_KEY = 'ofg-cart';

function readCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); }
  catch { return []; }
}

export const cart = readCart();

export function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); }
  catch (e) {}
}

const FAV_KEY = 'othman_favorites';
let _favoritesCache = null;

export function getFavorites() {
  if (Array.isArray(_favoritesCache)) return _favoritesCache;
  try { _favoritesCache = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); }
  catch { _favoritesCache = []; }
  return _favoritesCache;
}

export function setFavorites(list) {
  _favoritesCache = list;
  try { localStorage.setItem(FAV_KEY, JSON.stringify(list)); }
  catch (e) {}
}

export const itemImagesMap = window._itemImagesMap = window._itemImagesMap || {};

export const catPageTitles = window._catPageTitles = window._catPageTitles || {};

export const catItems = window._catItems = window._catItems || {};

export function findItemId({ name, img, condition }) {
  const same = Object.values(catItems).flat().filter(i => i.name === name);
  const hit  = same.find(i => img && i.img === img)
    || (same.length === 1 ? same[0] : same.find(i => i.condition === condition));
  return hit?.id || null;
}

// Carts saved before products carried an id.
export function linkCartToCatalog() {
  const old = cart.filter(i => !i.id);
  if (!old.length) return;
  old.forEach(i => { i.id = findItemId(i); });
  saveCart();
}

export const PAGE_TITLES = { home: 'الرئيسية' };
export const PAGE_IDS = [];

export function setPendingDeepLink(id) { window._pendingDeepLink = id; }
export function consumePendingDeepLink() {
  const id = window._pendingDeepLink;
  window._pendingDeepLink = null;
  return id;
}

export const detailGallery = {
  images: [],
  index: 0
};

export const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches;
export const IS_MOBILE = window.innerWidth <= 768;
