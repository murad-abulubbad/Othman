import { priceOf } from './order.js';

const SITE  = 'https://othmanforgaming.com';
const STORE = 'Othman For Gaming';
const LOGO  = `${SITE}/images/logo.jpg`;
const MAX_SITEMAP = 50000;

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pageUrl  = slug => `${SITE}/products/${encodeURIComponent(slug)}`;

const PLATFORMS = [
  [/بلاي ?ستيشن *(\d)?/, 'playstation'], [/[اإأ]كس ?بوكس *(\d+)?/, 'xbox'],
  [/نينتندو وي/, 'wii'], [/نينتندو/, 'nintendo'], [/بي [إا]س بي/, 'psp']
];
function platformOf(category) {
  for (const [pattern, name] of PLATFORMS) {
    const found = category.match(pattern);
    if (found) return found[1] ? `${name}-${found[1]}` : name;
  }
  return '';
}

const PLATFORM_NAMES = { playstation: 'PlayStation', xbox: 'Xbox', wii: 'Nintendo Wii', nintendo: 'Nintendo', psp: 'PSP' };
function platformName(category) {
  const [name, version] = platformOf(category).split('-');
  return [PLATFORM_NAMES[name], name === 'xbox' && version === '1' ? 'One' : version].filter(Boolean).join(' ');
}

// "Red Dead Redemption II" on PlayStation 4 becomes "red-dead-redemption-ii-playstation-4".
function slugOf(name, category) {
  const clean = text => text.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 70).replace(/-$/, '');
  const latin = clean(name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' '));
  const label = /[a-z]{3}/.test(latin) ? latin : clean(name.replace(/[\p{M}\u0640]/gu, '').toLowerCase());
  const platform = platformOf(category);
  return [label, label.includes(platform) ? '' : platform].filter(Boolean).join('-') || 'product';
}

const isPublic = item => typeof item.name === 'string' && item.name.trim() !== '';

const imagesOf = item => (Array.isArray(item.images) && item.images.length ? item.images : [item.imageUrl])
  .filter(url => typeof url === 'string' && url)
  .flatMap(url => { try { return [new URL(url, SITE)]; } catch { return []; } })
  .filter(url => url.protocol === 'https:')
  .map(url => url.href);

function describe({ id, slug, category }, item) {
  const service = item.contactOnly === true;
  const price = service ? 0 : priceOf(item);
  return {
    id, slug, category, service, price,
    name: item.name.trim(),
    images: imagesOf(item),
    condition: service ? '' : item.condition || 'مستعمل',
    // Same rule as the store: a missing quantity is available, an empty one is sold out.
    soldOut: !service && item.quantity !== undefined && Number(item.quantity) <= 0,
    description: typeof item.description === 'string' ? item.description.trim() : ''
  };
}

const priceText = p => (p.price ? `${p.price.toFixed(2)} دينار` : p.service ? 'السعر عند التواصل' : 'حسب الطلب');

// The name people type in Google: "Red Dead Redemption II - PlayStation 4".
function fullName(p) {
  const kind = platformName(p.category) || p.category;
  return kind && !p.name.toLowerCase().includes(kind.toLowerCase()) ? `${p.name} - ${kind}` : p.name;
}

// The lines Google shows under the title.
function summary(p) {
  const name = fullName(p);
  const english = !/[\u0600-\u06FF]/.test(name);
  const text = [
    p.service ? `${name} في الأردن من ${STORE}`
      : english ? `Buy ${name} in Jordan at ${STORE}` : `اشتري ${name} في الأردن من ${STORE}`,
    p.price ? `السعر ${priceText(p)}` : priceText(p),
    p.condition && `الحالة: ${p.condition}`,
    p.service ? '' : 'التوصيل متوفر',
    p.description
  ].filter(Boolean).join('. ').replace(/\s+/g, ' ').trim();
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

// Google needs a price to show a product result, so items without one get no product data.
function productData(p) {
  if (!p.price) return '';
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description || summary(p),
    image: p.images.length ? p.images : [LOGO],
    category: p.category || undefined,
    offers: {
      '@type': 'Offer',
      url: pageUrl(p.slug),
      price: p.price.toFixed(2),
      priceCurrency: 'JOD',
      availability: `https://schema.org/${p.soldOut ? 'OutOfStock' : 'InStock'}`,
      itemCondition: `https://schema.org/${p.condition === 'جديد' ? 'NewCondition' : 'UsedCondition'}`,
      seller: { '@type': 'Organization', name: STORE, url: `${SITE}/` }
    }
  };
  return `<script type="application/ld+json">${asData(data)}</script>`;
}

// The page is the store itself (public/index.html) with this product already open in it.
const SHELL_AGE = 5 * 60 * 1000;
let shell = { html: '', at: 0 };
async function loadStore() {
  if (Date.now() - shell.at < SHELL_AGE) return shell.html;
  try {
    const response = await fetch(`${SITE}/`, { signal: AbortSignal.timeout(8000) });
    const html = await response.text();
    if (!response.ok || !html.includes(BOX)) throw new Error(`Store page not usable: ${response.status}`);
    shell = { html, at: Date.now() };
  } catch (err) {
    if (!shell.html) throw err;
  }
  return shell.html;
}

const MODAL = 'class="game-detail-modal" id="game-detail-modal"';
const BOX   = '<div class="game-detail-box" id="game-detail-box"></div>';
const HEAD_TAGS = /<title>[^<]*<\/title>|<meta name="description"[^>]*>|<link rel="canonical"[^>]*>/g;
const withHead = (store, head) => store.replace(HEAD_TAGS, '').replace('</head>', () => `${head}\n</head>`);

// Only what the store needs to open the product before the catalog is loaded.
const FIELDS = ['name', 'imageUrl', 'images', 'originalPrice', 'discountPrice', 'quantity', 'condition',
  'contactOnly', 'genre', 'videoTrailerUrl', 'description'];
const asData = value => JSON.stringify(value).replace(/</g, '\\u003c');

export function productPage(store, p, item) {
  const title = `${fullName(p)} | ${STORE} Jordan الأردن`;
  const served = { id: p.id, platform: p.category };
  FIELDS.forEach(field => { if (item[field] !== undefined) served[field] = item[field]; });

  const head = `<title>${escape(title)}</title>
<meta name="description" content="${escape(summary(p))}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${escape(pageUrl(p.slug))}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="${STORE}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(summary(p))}">
<meta property="og:url" content="${escape(pageUrl(p.slug))}">
<meta property="og:image" content="${escape(p.images[0] || LOGO)}">
${productData(p)}
<script type="application/json" id="served-product">${asData(served)}</script>`;

  const box = `<div class="game-detail-box" id="game-detail-box">
    <div class="game-detail-cover"><img src="${escape(p.images[0] || LOGO)}" alt="${escape(p.name)}"></div>
    <div class="game-detail-content">
      ${p.category ? `<div class="game-detail-kicker">${escape(p.category)}</div>` : ''}
      ${p.condition ? `<div class="game-detail-condition">${escape(p.condition)}</div>` : ''}
      <h1 class="game-detail-name">${escape(p.name)}</h1>
      <div class="game-detail-price">${priceText(p)}</div>
      ${p.soldOut ? '<span class="detail-sold-out">نفذت الكمية</span>' : ''}
      ${p.description ? `<div class="game-detail-desc">${escape(p.description)}</div>` : ''}
    </div>
  </div>`;
  return withHead(store, head)
    .replace('<body>', '<body class="in-page-mode product-page">')
    .replace(MODAL, () => MODAL.replace('game-detail-modal"', 'game-detail-modal active"'))
    .replace(BOX, () => box);
}

const missingPage = store => withHead(store, `<title>${STORE}</title>
<meta name="robots" content="noindex">`);

// Every product's link. Two products that would share one are told apart by condition, then by id; the oldest keeps the short link.
const INDEX_AGE = 60 * 60 * 1000;
const MISS_AGE  = 5 * 60 * 1000;
let index = { at: 0, bySlug: new Map() };
async function loadIndex(db, maxAge) {
  if (Date.now() - index.at < maxAge) return index.bySlug;
  const [items, categories] = await Promise.all([
    db.collection('Items').select('name', 'categoryID', 'condition', 'images', 'imageUrl').limit(MAX_SITEMAP - 1).get(),
    db.collection('Categories').select('name').get()
  ]);
  const names = new Map(categories.docs.map(d => [d.id, String(d.get('name') || '')]));
  const bySlug = new Map();
  items.docs.filter(d => isPublic(d.data()))
    .sort((a, b) => a.createTime.toMillis() - b.createTime.toMillis() || (a.id < b.id ? -1 : 1))
    .forEach(d => {
      const category = names.get(d.get('categoryID')) || '';
      const base = slugOf(d.get('name').trim(), category);
      const slug = [base, `${base}-${d.get('condition') === 'جديد' ? 'new' : 'used'}`, `${base}-${d.id.slice(0, 6).toLowerCase()}`]
        .find(s => !bySlug.has(s)) || `${base}-${d.id}`;
      bySlug.set(slug, { id: d.id, slug, category, images: imagesOf(d.data()) });
    });
  index = { at: Date.now(), bySlug };
  return bySlug;
}

async function sendProduct(db, link, res, getStore) {
  const entry = (await loadIndex(db, INDEX_AGE)).get(link) || (await loadIndex(db, MISS_AGE)).get(link);
  const [store, snap] = await Promise.all([getStore(), entry ? db.collection('Items').doc(entry.id).get() : null]);
  const item = snap?.exists ? snap.data() : null;
  if (!item || !isPublic(item)) {
    res.set('Cache-Control', 'public, max-age=60, s-maxage=300').status(404).type('html').send(missingPage(store));
    return;
  }
  res.set('Cache-Control', 'public, max-age=300, s-maxage=600').type('html')
    .send(productPage(store, describe(entry, item), item));
}

async function sendSitemap(db, res) {
  const entries = [...(await loadIndex(db, INDEX_AGE)).values()];
  const urls = entries.map(({ slug, images }) => `<url><loc>${escape(pageUrl(slug))}</loc>${
    images.map(src => `<image:image><image:loc>${escape(src)}</image:loc></image:image>`).join('')}</url>`);
  res.set('Cache-Control', 'public, max-age=3600, s-maxage=21600').type('application/xml')
    .send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
<url><loc>${SITE}/</loc></url>
${urls.join('\n')}
</urlset>`);
}

export async function sendPage(db, req, res, getStore = loadStore) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.set('Allow', 'GET, HEAD').status(405).send('');
    return;
  }
  if (req.path === '/sitemap.xml') return sendSitemap(db, res);
  let link = '';
  try { link = decodeURIComponent(req.path.replace(/^\/products\//, '').replace(/\/$/, '')).toLowerCase(); } catch {}
  return sendProduct(db, link, res, getStore);
}
