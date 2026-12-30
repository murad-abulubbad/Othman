import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { OrderError } from './errors.js';

const TRY_WINDOW = 10 * 60 * 1000;
const MAX_TRIES  = 15;

const hash  = value => createHash('sha256').update(value).digest('hex').slice(0, 40);
const money = n => Math.round(n * 100) / 100;
const bad   = message => { throw new OrderError('invalid-argument', message); };

export function readCode(value) {
  if (typeof value !== 'string' || value.length > 60) bad('كود الخصم غير صحيح');
  const code = value.normalize('NFKC').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s+/g, '').toUpperCase();
  if (!/^[\p{L}\p{N}-]{3,20}$/u.test(code)) bad('كود الخصم من 3 إلى 20 حرفاً أو رقماً، بدون رموز');
  return code;
}

const promoRef = (db, code) => db.collection('PromoCodes').doc(code);
export const promoRefs = (db, code, phone) => [
  promoRef(db, code),
  db.collection('PromoUses').doc(hash(`${code}|${phone}`))
];

// The last day counts in full, by Jordan time.
const expired = (promo, now) => Boolean(promo.expiresAt) && now > Date.parse(`${promo.expiresAt}T23:59:59+03:00`);

export function promoProblem(promo, total, now = Date.now()) {
  if (!promo || !promo.active) return 'كود الخصم غير صحيح';
  if (expired(promo, now)) return 'انتهت مدة كود الخصم';
  if ((promo.uses || 0) >= promo.maxUses) return 'انتهى عدد الأشخاص المسموح لكود الخصم';
  if (total < promo.minTotal) return `كود الخصم للطلبات من ${promo.minTotal.toFixed(2)} دينار وأكثر`;
  return '';
}

export function discountOf(promo, total) {
  return money(Math.min(total, promo.type === 'percent' ? total * promo.value / 100 : promo.value));
}

// What the checkout page shows before the order is sent. The order itself is priced again in saveOrder.
export async function checkPromo(db, data, ip, now = Date.now()) {
  const code  = readCode(data?.code);
  const total = Number(data?.total);
  if (!Number.isFinite(total) || total < 0) bad('السلة غير صالحة');

  const triesRef = db.collection('RateLimits').doc(`promo_${hash(ip)}`);
  await db.runTransaction(async tx => {
    const hits = ((await tx.get(triesRef)).get('hits') || []).filter(t => now - t < TRY_WINDOW);
    if (hits.length >= MAX_TRIES) throw new OrderError('resource-exhausted', 'محاولات كثيرة. جرّب كود الخصم بعد 10 دقائق.', { by: 'promo' });
    tx.set(triesRef, { hits: [...hits, now] });
  });

  const promo = (await promoRef(db, code).get()).data();
  const problem = promoProblem(promo, total, now);
  if (problem) throw new OrderError('failed-precondition', problem);
  return { code, type: promo.type, value: promo.value, minTotal: promo.minTotal };
}

function readPromo(data) {
  const number = (value, label, min, max) => {
    const n = value === '' || value === null || value === undefined ? 0 : Number(value);
    if (!Number.isFinite(n) || n < min || n > max) bad(`${label}: اكتب رقماً من ${min} إلى ${max}`);
    return n;
  };
  if (data.type !== 'percent' && data.type !== 'fixed') bad('اختر نوع الخصم');
  const people = number(data.maxUses, 'عدد الأشخاص', 1, 100000);
  if (!Number.isInteger(people)) bad('عدد الأشخاص: اكتب رقماً صحيحاً');
  const expiresAt = data.expiresAt || '';
  if (expiresAt && (!/^\d{4}-\d{2}-\d{2}$/.test(expiresAt) || Number.isNaN(Date.parse(expiresAt)))) bad('تاريخ الانتهاء غير صحيح');
  return {
    type: data.type,
    value: data.type === 'percent' ? number(data.value, 'نسبة الخصم', 1, 100) : money(number(data.value, 'قيمة الخصم', 0.1, 1000)),
    minTotal: money(number(data.minTotal, 'الحد الأدنى للطلب', 0, 10000)),
    maxUses: people,
    active: data.active === true,
    expiresAt
  };
}

// Admin app only: index.js lets the accounts in admin-access.js through and nobody else.
export async function managePromos(db, data) {
  const codes = db.collection('PromoCodes');
  if (data?.action === 'list') {
    const snap = await codes.orderBy('createdAt', 'desc').limit(200).get();
    return { promos: snap.docs.map(d => ({ ...d.data(), code: d.id, createdAt: null, expired: expired(d.data(), Date.now()) })) };
  }
  const code = readCode(data?.code);
  const ref  = codes.doc(code);
  if (data.action === 'delete') {
    await ref.delete();
    return { code };
  }
  if (data.action !== 'save') bad('طلب غير معروف');
  const promo = readPromo(data);
  await db.runTransaction(async tx => {
    const { exists } = await tx.get(ref);
    if (data.isNew && exists) throw new OrderError('already-exists', 'هذا الكود موجود مسبقاً');
    if (!data.isNew && !exists) throw new OrderError('not-found', 'هذا الكود محذوف');
    if (exists) tx.update(ref, promo);
    else tx.set(ref, { ...promo, uses: 0, createdAt: FieldValue.serverTimestamp() });
  });
  return { code };
}
