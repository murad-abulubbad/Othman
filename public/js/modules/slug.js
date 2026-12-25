import { normalizeSearch } from './utils.js';

const RESERVED = new Set(['home', 'sections', 'admin', 'orders', 'checkout', 'index', 'products', 'js', 'css', 'images', 'assets']);

// Arabic section names in English, so a copied link stays readable. Longer phrases come first.
const BRANDS = [
  ['بلايستيشن', 'playstation'], ['بلاي ستيشن', 'playstation'], ['اكس بوكس', 'xbox'], ['اكسبوكس', 'xbox'],
  ['نينتندو وي', 'nintendo-wii'], ['نينتندو', 'nintendo'], ['بي اس بي', 'psp'], ['البي سي', 'pc'], ['الكمبيوتر', 'pc'],
  ['نظارات الواقع الافتراضي vr', 'vr'], ['نظارات الواقع الافتراضي', 'vr'], ['الهواتف الذكيه', 'mobile'],
  ['العاب الطيبين', 'retro'], ['اورجينال', 'original'], ['مركز الصيانه', 'maintenance'], ['الصيانه', 'maintenance'],
  ['عجلات القياده', 'steering-wheels'], ['اناره وديكور', 'lighting-decor'], ['سماعات', 'headsets'],
  ['فيجرز ومجسمات', 'figures'], ['فيجرز', 'figures'], ['مجسمات', 'figures']
];
const KINDS = [
  ['سيديات', 'games'], ['اكسسوارات', 'accessories'], ['اكسسورات', 'accessories'],
  ['اجهزه', 'consoles'], ['كروت', 'cards']
];
const FILLERS = ['غرفه', 'العاب', 'الالعاب', 'للالعاب'];

function englishName(name) {
  let text = ` ${normalizeSearch(name).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const kinds = [];
  for (const [arabic, english] of BRANDS) text = text.replace(` ${arabic} `, ` ${english} `);
  for (const [arabic, english] of KINDS) {
    if (text.includes(` ${arabic} `)) {
      text = text.replace(` ${arabic} `, ' ');
      kinds.push(english);
    }
  }
  const words = text.split(' ').filter(word => word && !FILLERS.includes(word));
  const slug = [...words, ...kinds].join('-');
  return /^[a-z0-9-]*[a-z][a-z0-9-]*$/.test(slug) ? slug : '';
}

export function arabicSlug(name) {
  return (name || '').trim().replace(/\s+/g, '-').replace(/[^\u0600-\u06FF\w-]/g, '');
}

export function sectionSlug(category, taken) {
  const slug = englishName(category.name) || arabicSlug(category.name) || 'section';
  return RESERVED.has(slug) || taken.has(slug) ? `${slug}-${category.id.slice(0, 4).toLowerCase()}` : slug;
}
