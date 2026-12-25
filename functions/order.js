import { createHash } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { FieldValue } from 'firebase-admin/firestore';
import { OrderError } from './errors.js';
import { discountOf, promoProblem, promoRefs, readCode } from './promo.js';

const MINUTE = 60 * 1000;
const DAY    = 24 * 60 * MINUTE;

export const LIMITS = {
  phone: [{ window: 60 * MINUTE, max: 3 }, { window: DAY, max: 6 }],
  ip:    [{ window: 10 * MINUTE, max: 5 }, { window: DAY, max: 25 }]
};

const DELIVERY = {
  pickup: { label: 'استلام شخصي', fee: 0 },
  jarash: { label: 'داخل جرش',    fee: 2 },
  north:  { label: 'الشمال',      fee: 3.5 },
  south:  { label: 'الجنوب',      fee: 5 }
};

const MAX_LINES = 50;
const MAX_QTY   = 50;
const MAX_PRICE = 10000;

const bad = message => { throw new OrderError('invalid-argument', message); };

function text(value, max, label) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') bad(`${label} غير صالح`);
  const clean = value.trim();
  if (clean.length > max) bad(`${label} أطول من المسموح`);
  return clean;
}

export function readPhone(value) {
  const digits = text(value, 40, 'رقم الهاتف')
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/\D/g, '')
    .replace(/^(00962|962)0?/, '0');
  if (digits.length < 9 || digits.length > 15) bad('رقم الهاتف غير صحيح');
  return digits;
}

function readLine(line) {
  if (!line || typeof line !== 'object') bad('السلة غير صالحة');
  const { id, qty, price } = line;
  if (typeof id !== 'string' || !id || id.length > 200 || /\/|^\.\.?$|^__.*__$/.test(id)) bad('السلة غير صالحة');
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) bad(`أقصى كمية للمنتج الواحد ${MAX_QTY}`);
  if (typeof price !== 'number' || !Number.isFinite(price)) bad('السلة غير صالحة');
  return { id, qty, seenPrice: price };
}

export function priceOf(item) {
  const read = v => { const n = parseFloat(v) || 0; return n < 0 || n > MAX_PRICE ? 0 : n; };
  const original = read(item.originalPrice), discount = read(item.discountPrice);
  return discount > 0 && discount < original ? discount : original;
}
const soldOut = item => item.quantity !== null && item.quantity !== undefined && Number(item.quantity) <= 0;
const money   = n => Math.round(n * 100) / 100;

async function priceLines(db, tx, lines) {
  const fetch = async (name, ids) => {
    const unique = [...new Set(ids)];
    const snaps  = unique.length ? await tx.getAll(...unique.map(id => db.collection(name).doc(id))) : [];
    return new Map(snaps.filter(s => s.exists).map(s => [s.id, s.data()]));
  };
  const products = await fetch('Items', lines.map(l => l.id));

  const changes = {};
  for (const { id, seenPrice } of lines) {
    const item = products.get(id);
    if (!item || item.contactOnly === true || soldOut(item)) changes[id] = { gone: true };
    else if (Math.abs(priceOf(item) - seenPrice) > 0.001) changes[id] = { price: priceOf(item) };
  }
  if (Object.keys(changes).length) {
    throw new OrderError('failed-precondition', 'تغيّر سعر أو توفّر منتجات في سلتك', { details: { changes } });
  }

  const categories = await fetch('Categories',
    [...products.values()].map(p => p.categoryID).filter(id => typeof id === 'string' && id && !id.includes('/')));
  return lines.map(({ id, qty }) => {
    const item = products.get(id);
    return {
      itemId: id,
      name: String(item.name || ''),
      price: priceOf(item),
      qty,
      imageUrl:  item.images?.[0] || item.imageUrl || '',
      condition: item.condition || 'مستعمل',
      platform:  categories.get(item.categoryID)?.name || ''
    };
  });
}

export function readOrder(data) {
  if (!data || typeof data !== 'object') bad('الطلب غير صالح');
  const customerName = text(data.customerName, 100, 'الاسم');
  if (!customerName) bad('الرجاء إدخال الاسم الكامل');
  const phone = readPhone(data.phone);

  const delivery = typeof data.delivery === 'string' && Object.hasOwn(DELIVERY, data.delivery) ? DELIVERY[data.delivery] : bad('الرجاء اختيار طريقة الاستلام');
  const address  = text(data.address, 300, 'العنوان');
  if (data.delivery !== 'pickup' && !address) bad('الرجاء إدخال العنوان التفصيلي');

  if (!Array.isArray(data.items) || !data.items.length) bad('السلة فارغة');
  if (data.items.length > MAX_LINES) bad('عدد المنتجات في السلة أكبر من المسموح');

  const lines = data.items.map(readLine);
  const totals = new Map();
  for (const { id, qty } of lines) {
    const quantity = (totals.get(id) || 0) + qty;
    if (quantity > MAX_QTY) bad(`أقصى كمية للمنتج الواحد ${MAX_QTY}`);
    totals.set(id, quantity);
  }

  const promo = data.promo ? { code: readCode(data.promo.code), seenDiscount: Number(data.promo.discount) } : null;

  return {
    customerName, phone, address, lines, promo,
    email: text(data.email, 150, 'البريد الإلكتروني'),
    note:  text(data.note, 1000, 'الملاحظة'),
    deliveryMethod: delivery.label,
    deliveryFee: delivery.fee
  };
}

export function clientIp(req) {
  const last = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
  const ip = last || req.socket?.remoteAddress || 'unknown';
  if (!isIPv6(ip) || ip.includes('.')) return ip;
  const [head, tail] = ip.split('::');
  const left  = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full  = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  return full.slice(0, 4).map(g => parseInt(g, 16).toString(16)).join(':') + '::/64';
}

async function readDiscount(db, tx, { code, seenDiscount }, phone, total, now) {
  const [promoSnap, useSnap] = await tx.getAll(...promoRefs(db, code, phone));
  const promo   = promoSnap.data();
  const refuse  = message => { throw new OrderError('failed-precondition', message, { details: { promo: true } }); };
  const problem = promoProblem(promo, total, now);
  if (problem) refuse(problem);
  if (useSnap.exists) refuse('استخدمت كود الخصم هذا من قبل');
  const discount = discountOf(promo, total);
  if (!(Math.abs(discount - seenDiscount) <= 0.001)) refuse('تغيّرت قيمة كود الخصم، طبّقه مرة ثانية');
  return {
    discount,
    markUsed() {
      tx.update(promoSnap.ref, { uses: FieldValue.increment(1) });
      tx.set(useSnap.ref, { code, usedAt: FieldValue.serverTimestamp() });
    }
  };
}

export async function saveOrder(db, { lines, promo, ...order }, ip, now = Date.now()) {
  const keyOf = (kind, value) => db.collection('RateLimits')
    .doc(`${kind}_${createHash('sha256').update(value).digest('hex').slice(0, 40)}`);
  const checks = [
    { kind: 'phone', ref: keyOf('phone', order.phone) },
    { kind: 'ip',    ref: keyOf('ip', ip) }
  ];
  const orderRef = db.collection('Orders').doc();

  await db.runTransaction(async tx => {
    const snaps = await tx.getAll(...checks.map(c => c.ref));
    const hits  = snaps.map(s => (s.get('hits') || []).filter(t => now - t < DAY));
    checks.forEach(({ kind }, i) => {
      if (LIMITS[kind].some(({ window, max }) => hits[i].filter(t => now - t < window).length >= max)) {
        throw new OrderError('resource-exhausted', 'وصلنا أكثر من طلب منك خلال وقت قصير. حاول لاحقاً أو تواصل معنا على واتساب.', { by: kind });
      }
    });
    const items      = await priceLines(db, tx, lines);
    const itemsTotal = money(items.reduce((s, i) => s + i.price * i.qty, 0));
    const used       = promo ? await readDiscount(db, tx, promo, order.phone, itemsTotal, now) : null;
    const discount   = used ? used.discount : 0;

    used?.markUsed();
    checks.forEach(({ ref }, i) => tx.set(ref, { hits: [...hits[i], now] }));
    tx.set(orderRef, {
      ...order, items, itemsTotal,
      ...(used && { promoCode: promo.code, discount }),
      total: money(itemsTotal - discount + order.deliveryFee),
      status: 'جديد',
      createdAt: FieldValue.serverTimestamp()
    });
  });
  return orderRef.id;
}
