import { itemImagesMap, detailGallery } from './state.js';
import { escapeHtml, priceMarkup, parsePriceValue, encodeOnclick, buildImageKey, isSoldOut, whatsappButton, callButton } from './utils.js';
import { getFavoriteLookup } from './favorites.js';

const CART_ICON_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 18c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm10 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-14.5-14h-2V2H0v2h1.5l2.7 5.59L3.25 12c-.16.28-.25.61-.25.96C3 14.1 3.9 15 5 15h14v-2H5.42c-.14 0-.25-.11-.25-.25l.03-.12L6.1 11H19c.75 0 1.41-.41 1.75-1.03L23.7 4H4.21l-.71-2H2.5z"/></svg>`;
const PLAY_ICON_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;
const HEART_ICON_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
const PLAY_BIG_SVG = `<svg width='14' height='14' viewBox='0 0 24 24' fill='currentColor'><path d='M8 5v14l11-7z'/></svg>`;
const CART_BIG_SVG = `<svg width='14' height='14' viewBox='0 0 24 24' fill='currentColor'><path d='M7 18c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm10 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-14.5-14h-2V2H0v2h1.5l2.7 5.59L3.25 12c-.16.28-.25.61-.25.96C3 14.1 3.9 15 5 15h14v-2H5.42c-.14 0-.25-.11-.25-.25l.03-.12L6.1 11H19c.75 0 1.41-.41 1.75-1.03L23.7 4H4.21l-.71-2H2.5z'/></svg>`;

// Cards are drawn a batch at a time: the next batch is added when the customer gets near the last card.
export const BATCH = 24;
const waiting = new WeakMap();
const nearEnd = new IntersectionObserver(entries => entries.forEach(({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  nearEnd.unobserve(target);
  waiting.get(target)?.();
}), { rootMargin: '900px' });

export function renderGameGrid(targetId, games, platform, color) {
  const grid = document.getElementById(targetId);
  if (!grid) return;
  grid.innerHTML = '';
  addCards(grid, games, platform, color);
}

function addCards(grid, games, platform, color) {

  const isPS5 = platform === 'PS5';
  const platformColor = /^#[0-9a-f]{6}$/i.test(color) ? color : (isPS5 ? '#2A8CFF' : '#CC0000');
  const platformStyle = platform
    ? `style="background:${platformColor};color:#fff;box-shadow:0 0 10px ${platformColor}80"`
    : '';
  const favoriteLookup = getFavoriteLookup();
  const showPlatformBadge = platform && platform !== 'Other' && platform !== 'أخرى';

  const cards = document.createElement('template');
  cards.innerHTML = games.slice(0, BATCH).map(g => {
    const condition = g.contactOnly ? '' : g.condition || 'مستعمل';
    const conditionClass = condition === 'جديد' ? ' is-new' : '';
    const isOutOfStock = isSoldOut(g);

    const itemKey = buildImageKey(g.name, g.img);
    const imagesArray = g.images || [g.img];
    itemImagesMap[itemKey] = imagesArray;

    const detailData = encodeOnclick({
      id: g.id,
      name: g.name,
      img: g.img,
      _imgKey: itemKey,
      price: g.price,
      priceLabel: g.priceLabel,
      genre: g.genre,
      condition,
      trailer: g.trailer,
      originalPrice: g.originalPrice,
      discountPrice: g.discountPrice,
      description: g.description,
      platform,
      contactOnly: g.contactOnly,
      quantity: g.quantity
    });
    const cartData = encodeOnclick({
      id: g.id,
      name: g.name,
      price: g.price,
      priceLabel: g.priceLabel || '',
      img: g.img,
      icon: '',
      kind: 'game',
      platform,
      condition,
      quantity: g.quantity
    });
    const trailerData = encodeOnclick({
      id: g.trailer,
      title: g.name,
      provider: g.trailerProvider || 'youtube'
    });

    const trailerButton = g.trailer
      ? `<button class="image-card-trailer" data-action="trailer" data-value="${trailerData}">${PLAY_ICON_SVG} تريلر</button>`
      : '';

    const hasDiscount = g.originalPrice && g.discountPrice && g.discountPrice < g.originalPrice;
    let priceHtml;
    if (g.priceLabel) {
      priceHtml = `<div class="image-card-price image-card-price-text${g.contactOnly ? ' is-contact' : ''}">${priceMarkup(g.priceLabel)}</div>`;
    } else if (hasDiscount) {
      priceHtml = `<div class="image-card-price"><span style="text-decoration:line-through;opacity:.6;font-size:.85em">${escapeHtml(g.originalPrice)}</span> <span style="color:#ff4444;font-weight:bold">${escapeHtml(g.discountPrice)}</span> <span style="font-size:.55em;opacity:.55">JOD</span></div>`;
    } else {
      priceHtml = `<div class="image-card-price">${escapeHtml(g.price)} <span style="font-size:.55em;opacity:.55">JOD</span></div>`;
    }

    const addButton = g.contactOnly ? whatsappButton(g.name) : (g.price > 0 || g.priceLabel) && !isOutOfStock
      ? `<button class="image-card-add" data-action="add" data-value="${cartData}">${CART_ICON_SVG} أضف</button>`
      : '';

    const isFav = favoriteLookup.has(`${g.name}::${platform || ''}`);
    const genreText = Array.isArray(g.genre) ? g.genre.join(' · ') : (g.genre || ' ');

    return `
    <div class="image-card${isPS5 ? ' is-ps5' : ''}${isOutOfStock ? ' is-out-of-stock' : ''}" data-item-id="${escapeHtml(g.id || '')}" data-action="details" data-value="${detailData}">
      <div class="image-card-imgwrap">
        ${showPlatformBadge ? `<span class="image-card-platform" ${platformStyle}>${escapeHtml(platform)}</span>` : ''}
        ${condition ? `<span class="product-condition-badge${conditionClass}">${escapeHtml(condition)}</span>` : ''}
        ${isOutOfStock ? '<span class="out-of-stock-badge">نفذت الكمية</span>' : ''}
        <img class="image-card-img" src="${escapeHtml(g.img)}" alt="${escapeHtml(g.name)}" loading="lazy" decoding="async" fetchpriority="low"/>
      </div>
      <div class="image-card-body">
        <div class="image-card-title">${escapeHtml(g.name)}</div>
        <div class="image-card-genre">${escapeHtml(genreText)}</div>
        <div class="image-card-bottom">
          ${priceHtml}
          <div class="image-card-actions">
            <button class="favorite-btn${isFav ? ' active' : ''}" data-action="favorite" data-value="${detailData}">${HEART_ICON_SVG}</button>
            ${trailerButton}
            ${addButton}
          </div>
        </div>
      </div>
    </div>`;
  }).join('');

  const added = [...cards.content.children];
  grid.append(...added);
  requestAnimationFrame(() => {
    added.forEach((el, i) => {
      el.style.transitionDelay = ((i % 6) * 0.05) + 's';
      el.classList.add('visible');
    });
  });

  const rest = games.slice(BATCH);
  if (!rest.length) return;
  const last = added.at(-1);
  waiting.set(last, () => { if (last.parentNode === grid) addCards(grid, rest, platform, color); });
  nearEnd.observe(last);
}

// Slide an arrow or thumbnail is heading to; null while the customer swipes freely.
let slideTarget = null;

function markDetailImage(index) {
  detailGallery.index = index;
  document.querySelectorAll('.detail-slide, .detail-thumb').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.value) === index);
  });
  const counter = document.getElementById('detail-counter');
  if (counter) counter.textContent = `صورة ${index + 1} من ${detailGallery.images.length}`;
}

export function showDetailImage(index) {
  const track = document.getElementById('detail-track');
  if (!track || !detailGallery.images[index]) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  track.classList.remove('hint');
  slideTarget = index;
  markDetailImage(index);
  track.scrollTo({
    left: index * track.querySelector('.detail-slide').offsetWidth,
    behavior: calm ? 'auto' : 'smooth'
  });
}

export function nextDetailImage() {
  showDetailImage((detailGallery.index + 1) % detailGallery.images.length);
}

export function prevDetailImage() {
  const count = detailGallery.images.length;
  showDetailImage((detailGallery.index - 1 + count) % count);
}

function initDetailGallery() {
  slideTarget = null;
  const track = document.getElementById('detail-track');
  if (!track) return;

  track.addEventListener('scroll', () => {
    const index = Math.round(track.scrollLeft / track.querySelector('.detail-slide').offsetWidth);
    if (slideTarget !== null) {
      if (index === slideTarget) slideTarget = null;
      return;
    }
    if (index !== detailGallery.index && detailGallery.images[index]) markDetailImage(index);
  }, { passive: true });

  const takeOver = () => {
    slideTarget = null;
    track.classList.remove('hint');
  };
  track.addEventListener('pointerdown', takeOver, { passive: true });
  track.addEventListener('wheel', takeOver, { passive: true });
}

export function openGameDetails(game) {
  const modal = document.getElementById('game-detail-modal');
  const box = document.getElementById('game-detail-box');
  if (!modal || !box) return;

  const hasNumericPrice = Number(game.price || 0) > 0;
  const priceText = game.priceText || game.priceLabel
    || (hasNumericPrice ? `${Number(game.price || 0).toFixed(2)} JOD` : 'حسب الطلب');
  const rawLabel = game.platform || game.category || game.section || '';
  const detailLabel = (rawLabel === 'Other' || rawLabel === 'أخرى') ? '' : rawLabel;
  const genreText = (Array.isArray(game.genre) ? game.genre.join(' · ') : game.genre)
    || game.sub || game.specs || game.kindLabel || 'Othman For Gaming';
  const descText = game.desc || game.description || '';
  const iconText = game.icon || '';

  let images = game.images;
  if (!images && game._imgKey && itemImagesMap[game._imgKey]) {
    images = itemImagesMap[game._imgKey];
  }
  if (typeof images === 'string') {
    try { images = JSON.parse(images); } catch { images = null; }
  }
  detailGallery.images = Array.isArray(images) && images.length > 0
    ? images
    : (game.img ? [game.img] : []);
  detailGallery.index = 0;

  let galleryHtml;
  if (detailGallery.images.length > 1) {
    const picture = (src, alt) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" draggable="false"/>`;
    galleryHtml = `
      <div class="detail-gallery" dir="ltr">
        <div class="detail-gallery-main">
          <button class="gallery-nav prev" data-action="previous" aria-label="الصورة السابقة">&#8249;</button>
          <div class="detail-track hint" id="detail-track">
            ${detailGallery.images.map((src, i) => `<div class="detail-slide${i ? '' : ' active'}" data-value="${i}">${picture(src, `${game.name} - صورة ${i + 1}`)}</div>`).join('')}
          </div>
          <button class="gallery-nav next" data-action="next" aria-label="الصورة التالية">&#8250;</button>
        </div>
        <div class="detail-counter" id="detail-counter" dir="rtl">صورة 1 من ${detailGallery.images.length}</div>
        <div class="detail-gallery-thumbs">
          ${detailGallery.images.map((src, i) => `<button class="detail-thumb${i ? '' : ' active'}" data-action="show-image" data-value="${i}" aria-label="صورة ${i + 1}">${picture(src, '')}</button>`).join('')}
        </div>
      </div>`;
  } else if (game.img) {
    galleryHtml = `<img src="${escapeHtml(game.img)}" alt="${escapeHtml(game.name)}"
               data-cover-icon="${escapeHtml(iconText)}"/>`;
  } else {
    galleryHtml = `<span class="game-detail-cover-icon">${escapeHtml(iconText)}</span>`;
  }

  const cartData = encodeOnclick({
    id: game.id,
    name: game.name,
    price: hasNumericPrice ? Number(game.price || 0) : parsePriceValue(priceText),
    priceLabel: game.priceLabel || (!hasNumericPrice && priceText ? priceText : ''),
    img: detailGallery.images[0] || game.img,
    icon: iconText,
    kind: game.kind || 'item',
    platform: game.platform || null,
    section: game.section || game.category || null,
    condition: game.condition || '',
    quantity: game.quantity
  });

  const favLookup = getFavoriteLookup();
  const isFav = favLookup.has(`${game.name}::${game.platform || ''}`);

  const trailerAction = game.trailer
    ? `<button class="image-card-trailer" data-action="trailer" data-value="${encodeOnclick({ id: game.trailer, title: game.name, provider: game.trailerProvider || 'youtube' })}">${PLAY_BIG_SVG} مشاهدة التريلر</button>`
    : '';

  const isOutOfStock = isSoldOut(game);

  const addAction = game.contactOnly
    ? whatsappButton(game.name) + callButton()
    : isOutOfStock
    ? `<span class="detail-sold-out">نفذت الكمية</span>`
    : (game.canAdd !== false && (hasNumericPrice || game.priceLabel || game.addable)
        ? `<button class="image-card-add" data-action="add" data-value="${cartData}">${CART_BIG_SVG} أضف للسلة</button>`
        : '');

  const detailDataForFav = encodeOnclick({
    id: game.id,
    name: game.name,
    price: hasNumericPrice ? Number(game.price || 0) : 0,
    priceLabel: game.priceLabel || '',
    img: detailGallery.images[0] || game.img,
    icon: iconText,
    kind: game.kind || 'item',
    platform: game.platform || null,
    contactOnly: game.contactOnly,
    condition: game.condition || ''
  });

  box.innerHTML = `
    <button class="game-detail-close" data-action="close-details">×</button>
    <div class="game-detail-cover${game.img ? '' : ' no-image'}${detailGallery.images.length > 1 ? ' has-gallery' : ''}">
      ${detailLabel ? `<span class="game-detail-platform">${escapeHtml(detailLabel)}</span>` : ''}
      ${galleryHtml}
    </div>
    <div class="game-detail-content">
      ${detailLabel ? `<div class="game-detail-kicker">${escapeHtml(detailLabel)}</div>` : ''}
      ${game.condition ? `<div class="game-detail-condition${game.condition === 'جديد' ? ' is-new' : ''}">${escapeHtml(game.condition)}</div>` : ''}
      <div class="game-detail-name">${escapeHtml(game.name)}</div>
      <div class="game-detail-genre">${escapeHtml(genreText)}</div>
      <div class="game-detail-price${game.contactOnly ? ' is-contact' : ''}">${priceMarkup(priceText)}</div>
      ${descText ? `<div class="game-detail-desc">${escapeHtml(descText)}</div>` : ''}
      <div class="game-detail-actions">
        <button class="favorite-btn${isFav ? ' active' : ''}" data-action="favorite" data-value="${detailDataForFav}" title="${isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}">${HEART_ICON_SVG}</button>
        ${trailerAction}
        ${addAction}
      </div>
    </div>`;
  initDetailGallery();
  modal.classList.add('active');
  document.body.style.overflow = 'hidden';
}

// On a /products/... link the product is the page itself, not a window over it.
export function leaveProductPage() {
  if (!document.body.classList.contains('product-page')) return;
  document.body.classList.remove('product-page');
  document.title = 'Othman For Gaming';
  closeGameDetails();
}

export function closeGameDetails(event) {
  if (event && event.target.id !== 'game-detail-modal') return;
  if (document.body.classList.contains('product-page')) return;
  const modal = document.getElementById('game-detail-modal');
  const box = document.getElementById('game-detail-box');
  if (!modal || !box) return;
  modal.classList.remove('active');
  box.innerHTML = '';
  if (!document.getElementById('trailer-modal')?.classList.contains('active')) {
    document.body.style.overflow = '';
  }
}
