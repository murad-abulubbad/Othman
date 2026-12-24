// ═══════════════════════════════════════════════════════════════════
//  SALES MODULE  (admin)
//  Loads orders for the figures and sums them up. Never writes to Firestore.
//
//  Order counts by status use the same all-time queries on every visit
//  (5 reads), so they always match the orders section. Sales need the
//  orders themselves, one read each: the last 30 days, or all of them once
//  "الكل" is pressed. They are kept locally for 30 minutes and read again as
//  soon as any of the counts moves.
// ═══════════════════════════════════════════════════════════════════

import { db } from '../firebase.js';
import {
  collection, query, where, orderBy, limit, getDocs, getCountFromServer
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { readOrders, writeOrders } from './cache.js';

const ORDERS_TTL = 30 * 60 * 1000;
export const MAX_ORDERS = 500;
export const STATUSES   = ['جديد', 'مؤكد', 'منجز', 'ملغي'];
const DAY_NAMES  = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

let sales   = null;   // { ts, scope: '30'|'all', total, counts: {status: n}, capped, orders: [{ at, status, total, items }] }
let failed  = false;
let busy    = false;
let days    = 7;      // 0 = all time

function startOfDay(back = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - back);
  return d;
}

// Keeps only what the charts need. Customer names, phones and addresses are
// never copied into the browser's storage.
function slim(id, o) {
  const items = (Array.isArray(o.items) ? o.items : []).map(i => ({
    name: String(i.name || ''), qty: Number(i.qty) || 1, price: Number(i.price) || 0, imageUrl: i.imageUrl || ''
  }));
  return {
    id,
    at: o.createdAt?.toMillis?.() ?? (Number(new Date(o.createdAt ?? NaN)) || 0),
    status: o.status || 'جديد',
    total: o.itemsTotal ?? items.reduce((s, i) => s + i.price * i.qty, 0),   // delivery not included
    items
  };
}


const fingerprint = s => [s.total, ...STATUSES.map(x => s.counts[x])].join();

export async function loadSales(force, onChange) {
  if (busy) return;
  busy = true;
  try {
    if (!sales) {
      const saved = await readOrders();
      if (saved?.counts) { sales = saved; onChange(); }
    }
    const orders = collection(db, 'Orders');
    const [total, ...each] = (await Promise.all([
      getCountFromServer(orders),
      ...STATUSES.map(s => getCountFromServer(query(orders, where('status', '==', s))))
    ])).map(s => s.data().count);
    const now = { total, counts: Object.fromEntries(STATUSES.map((s, i) => [s, each[i]])) };

    const fresh = sales && fingerprint(sales) === fingerprint(now) && Date.now() - sales.ts < ORDERS_TTL
      && (days !== 0 || sales.scope === 'all');
    if (fresh && !force) return;

    const all  = days === 0;
    const snap = await getDocs(
      !all                ? query(orders, where('createdAt', '>=', startOfDay(29)), orderBy('createdAt', 'desc'), limit(MAX_ORDERS))
      : total > MAX_ORDERS ? query(orders, orderBy('createdAt', 'desc'), limit(MAX_ORDERS))
      : query(orders, limit(MAX_ORDERS)));   // no ordering: also returns orders that have no date
    sales = {
      ts: Date.now(), scope: all ? 'all' : '30', ...now,
      capped: snap.docs.length === MAX_ORDERS, orders: snap.docs.map(d => slim(d.id, d.data()))
    };
    failed = false;
    writeOrders(sales);
  } catch (err) {
    console.warn('Sales not loaded:', err.message);
    failed = true;
  } finally {
    busy = false;
    onChange();
  }
  // "الكل" was pressed while the 30 days were still loading
  if (!failed && days === 0 && sales.scope !== 'all') return loadSales(true, onChange);
}

export const getCounts = () => sales?.counts;

// The orders section changed or deleted (to = null) one order: update the
// figures here instead of reading every order again.
export function orderChanged(id, from, to) {
  if (!sales) return;
  sales.counts[from]--;
  if (to) sales.counts[to]++;
  else sales.total--;
  if (to) sales.orders.forEach(o => { if (o.id === id) o.status = to; });
  else sales.orders = sales.orders.filter(o => o.id !== id);
  writeOrders(sales);
}

// Returns true when the chosen period needs orders that are not loaded yet.
export function setDays(n) {
  days = n;
  return n === 0 && sales?.scope !== 'all';
}

const shortDate = d => `${d.getDate()}/${d.getMonth() + 1}`;

// One bar per day, or per month for all time (the last 12 months).
function buckets(orders) {
  const list = [];
  if (days) {
    for (let i = days - 1; i >= 0; i--) {
      const d = startOfDay(i), day = DAY_NAMES[d.getDay()];
      list.push({ key: +d, name: `${day} ${shortDate(d)}`, tick: days > 7 ? (i % 7 ? '' : shortDate(d)) : day.slice(2) });
    }
  } else {
    const first = Math.min(...orders.filter(o => o.at).map(o => o.at)), m = startOfDay();
    m.setDate(1);
    while (list.length < 12 && (list.length < 3 || +new Date(m.getFullYear(), m.getMonth() + 1, 1) > first)) {
      const name = `${m.getMonth() + 1}/${m.getFullYear()}`;
      list.unshift({ key: +m, name, tick: String(m.getMonth() + 1) });
      m.setMonth(m.getMonth() - 1);
    }
  }
  list.forEach(b => { b.sum = 0; b.count = 0; });
  const byKey = new Map(list.map(b => [b.key, b]));
  for (const o of orders) {
    if (!o.at) continue;
    const d = new Date(o.at);
    d.setHours(0, 0, 0, 0);
    if (!days) d.setDate(1);
    const b = byKey.get(+d);
    if (b) { b.sum += o.total; b.count++; }
  }
  return list;
}

export const salesState = () => ({ sales, failed, days,
  loadingAll: days === 0 && !!sales && sales.scope !== 'all' && !failed,
  period: days === 0 ? 'كل الفترات' : days > 10 ? `آخر ${days} يوم` : `آخر ${days} أيام` });

// Orders store a product's name and picture, not its id or category. The
// picture is unique to a product; the name is used only when one product has
// it, because the same game is often sold for several consoles.
export function productFinder(items) {
  const byImage = new Map(), byName = new Map();
  for (const it of items) {
    const img = it.images?.[0] || it.imageUrl;
    if (img) byImage.set(img, byImage.has(img) ? null : it);
    byName.set(it.name, byName.has(it.name) ? null : it);
  }
  return line => byImage.get(line.imageUrl) || byName.get(line.name) || null;
}

// Totals for the chosen period. `keep(line)` limits them to some products;
// each order then counts only for the lines that are kept.
export function summarize(find, keep = null) {
  const from = days ? startOfDay(days - 1).getTime() : -1;
  let kept = sales.orders.filter(o => o.at >= from && o.status !== 'ملغي');
  if (keep) {
    kept = kept.map(o => {
      const lines = o.items.filter(keep);
      return { ...o, items: lines, total: lines.reduce((s, l) => s + l.price * l.qty, 0) };
    }).filter(o => o.items.length);
  }
  const products = new Map();
  let pieces = 0;
  for (const o of kept) for (const l of o.items) {
    const it = find(l), key = it?.id || l.imageUrl || l.name;
    const p = products.get(key) || { it, name: it?.name || l.name, imageUrl: l.imageUrl, qty: 0, sum: 0 };
    p.qty += l.qty;
    p.sum += l.qty * l.price;
    pieces += l.qty;
    products.set(key, p);
  }
  const sum = list => list.reduce((s, o) => s + o.total, 0), total = sum(kept);
  return {
    total, pieces, done: sum(kept.filter(o => o.status === 'منجز')),
    count: kept.length, avg: kept.length ? total / kept.length : 0,
    undated: kept.filter(o => !o.at).length,
    bars: buckets(kept), unit: days ? 'اليوم' : 'الشهر',
    products: [...products.values()].sort((a, b) => b.qty - a.qty || b.sum - a.sum)
  };
}
