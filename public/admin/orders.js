// ═══════════════════════════════════════════════════════════════════
//  ORDERS MODULE  (admin)
//  The orders section: live list per status, details, status change, delete.
//
//  Reads: each status is subscribed to once, when it is first opened, and
//  stays live until logout. Going back and forth costs nothing more; after
//  that only orders that change are read.
// ═══════════════════════════════════════════════════════════════════

import { db } from '../firebase.js';
import {
  collection, query, where, orderBy, limit, onSnapshot, updateDoc, deleteDoc, doc
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { STATUSES, getCounts, orderChanged } from './sales.js';
import { askConfirm } from './confirm.js';

const TONE = { 'جديد': 'new', 'مؤكد': 'ok', 'منجز': 'done', 'ملغي': 'off' };
const PAGE = 50;

const $ = id => document.getElementById(id);
const feeds = new Map();      // status → { orders, size, error, stop }
const open  = new Set();      // expanded order ids
const mine  = new Set();      // orders this browser just moved: not "new arrivals"
let status  = STATUSES[0];
let text    = '';
let visible = false;
let ui;                       // { toast, icon, esc, matcher, onArrival, onChange }

export function initOrders(deps) {
  ui = deps;
  $('view-orders').addEventListener('click', onClick);
}

export function showOrders(next, search = '', animate = false) {
  status  = STATUSES.includes(next) ? next : STATUSES[0];
  text    = search;
  visible = true;
  if (!feeds.has(status)) subscribe(status, PAGE);
  renderOrders(animate);
}
export const hideOrders = () => { visible = false; };

export function stopOrders() {
  feeds.forEach(f => f.stop());
  feeds.clear();
  open.clear();
  visible = false;
}

function subscribe(st, size) {
  const old  = feeds.get(st);
  const feed = { orders: old?.orders || null, size, error: null, stop: () => {} };
  old?.stop();
  feeds.set(st, feed);
  let first = true;
  feed.stop = onSnapshot(
    query(collection(db, 'Orders'), where('status', '==', st), orderBy('createdAt', 'desc'), limit(size)),
    snap => {
      feed.orders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      feed.error  = null;
      const arrived = !first && st === 'جديد'
        && snap.docChanges().some(c => c.type === 'added' && c.newIndex === 0 && !mine.has(c.doc.id));
      first = false;
      if (arrived) { ui.toast('وصل طلب جديد'); ui.onArrival(); }
      if (visible && st === status) renderOrders();
    },
    err => {
      console.warn('Orders not loaded:', err.message);
      feed.error = err.message;
      if (visible && st === status) renderOrders();
    });
}

const money = n => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when  = ts => ts?.toDate
  ? ts.toDate().toLocaleString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : 'بدون تاريخ';

export function renderOrders(animate = false) {
  if (!visible) return;
  const { esc, icon, matcher } = ui, counts = getCounts(), feed = feeds.get(status);
  $('order-chips').innerHTML = STATUSES.map(s =>
    `<a class="chip" href="#orders/${encodeURIComponent(s)}" ${s === status ? 'aria-current="true"' : ''}><i class="dot ${TONE[s]}"></i>${s}${counts ? `<b>${counts[s]}</b>` : ''}</a>`).join('');

  const box = $('orders-list');
  box.classList.toggle('enter', animate);
  if (feed.error) {
    // Firestore puts a "create this index" link in the message when one is missing.
    const link = /https:\/\/console\.firebase\.google\.com\/\S+/.exec(feed.error)?.[0];
    box.innerHTML = `<div class="empty">تعذّر تحميل الطلبات<br>${link
      ? `<a class="btn2 btn2-ghost" href="${esc(link)}" target="_blank" rel="noopener">إنشاء الفهرس المطلوب</a>`
      : '<button class="btn2 btn2-ghost" data-order-retry>إعادة المحاولة</button>'}</div>`;
    return;
  }
  if (!feed.orders) { box.innerHTML = '<div class="order wait"></div>'.repeat(4); return; }

  const isMatch = matcher(text);
  const list = feed.orders.filter(o => isMatch(`${o.customerName || ''} ${o.phone || ''}`));
  const more = feed.orders.length >= feed.size;
  box.innerHTML = (list.map(orderCard).join('')
      || `<div class="empty">${text ? 'لا يوجد طلب بهذا الاسم أو الرقم' : 'لا توجد طلبات بهذه الحالة'}</div>`)
    + (more ? `<div class="more"><p class="hint">المعروض أحدث ${feed.orders.length} طلب</p><button class="btn2 btn2-ghost" data-order-more>عرض طلبات أقدم</button></div>` : '');
}

function orderCard(o) {
  const { esc, icon } = ui, id = esc(o.id), isOpen = open.has(o.id);
  const items = Array.isArray(o.items) ? o.items : [];
  const total = o.total ?? items.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0);
  const pieces = items.reduce((s, i) => s + (Number(i.qty) || 1), 0);
  const tel = String(o.phone || '').replace(/[^\d+]/g, '');
  const row = (label, value) => value ? `<div><dt>${label}</dt><dd><bdi>${esc(value)}</bdi></dd></div>` : '';
  return `
    <article class="order${isOpen ? ' open' : ''}" data-order="${id}">
      <button class="order-head" aria-expanded="${isOpen}">
        <i class="dot ${TONE[status]}"></i>
        <span class="order-who"><b>${esc(o.customerName || 'بدون اسم')}</b><small>${when(o.createdAt)}</small></span>
        <span class="order-sum"><b>${money(total)} <small>JOD</small></b><small>القطع: ${pieces}</small></span>
        ${icon('down')}
      </button>
      ${isOpen ? `<div class="order-body">
        <div class="order-items">${items.map(i => `
          <div><img src="${esc(i.imageUrl || '')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
            <span><bdi>${esc(i.name || 'بدون اسم')}</bdi><small>${[i.condition, i.platform].filter(Boolean).map(esc).join('، ')}</small></span>
            <em>× ${Number(i.qty) || 1}</em><b>${money((i.price || 0) * (i.qty || 1))}</b></div>`).join('') || '<p class="hint">لا توجد منتجات في الطلب</p>'}</div>
        <dl>
          ${tel ? `<div><dt>الهاتف</dt><dd><a href="tel:${esc(tel)}"><bdi dir="ltr">${esc(o.phone)}</bdi></a></dd></div>` : ''}
          ${row('البريد', o.email)}${row('الاستلام', o.deliveryMethod)}${row('العنوان', o.address)}
          ${o.deliveryFee > 0 ? row('رسوم التوصيل', money(o.deliveryFee) + ' JOD') : ''}${row('ملاحظة', o.note)}
          ${row('رقم الطلب', o.id)}
        </dl>
        <div class="order-foot">
          <div class="seg" role="group" aria-label="حالة الطلب">${STATUSES.map(s =>
            `<button data-order-status="${s}" aria-pressed="${s === status}"><i class="dot ${TONE[s]}"></i>${s}</button>`).join('')}</div>
          <button class="btn2 btn2-danger" data-order-del>${icon('trash')}حذف الطلب</button>
        </div>
      </div>` : ''}
    </article>`;
}

async function onClick(e) {
  const hit = sel => e.target.closest(sel);
  if (hit('[data-order-more]'))  return subscribe(status, feeds.get(status).size + PAGE);
  if (hit('[data-order-retry]')) { feeds.delete(status); return showOrders(status, text); }
  const card = hit('[data-order]');
  if (!card) return;
  const id = card.dataset.order, from = status;

  if (hit('.order-head')) {
    open.has(id) ? open.delete(id) : open.add(id);
    renderOrders();
    return $('orders-list').querySelector(`[data-order="${CSS.escape(id)}"] .order-head`)?.focus({ preventScroll: true });
  }

  const to = hit('[data-order-status]')?.dataset.orderStatus;
  if (to) {
    if (to === from) return;
    card.classList.add('busy');
    mine.add(id);
    try {
      await updateDoc(doc(db, 'Orders', id), { status: to });
      open.delete(id);
      orderChanged(id, from, to);
      ui.onChange();
      ui.toast(`انتقل الطلب إلى «${to}»`);
    } catch (err) {
      mine.delete(id);
      card.classList.remove('busy');
      ui.toast('لم تتغيّر الحالة: ' + err.message, true);
    }
    return;
  }

  if (hit('[data-order-del]')) {
    const name = feeds.get(from).orders.find(o => o.id === id)?.customerName || 'بدون اسم';
    if (!await askConfirm({ title: 'حذف هذا الطلب؟', name: `طلب ${name}`, text: 'سيُحذف الطلب نهائياً، ولا يمكن التراجع.' })) return;
    try {
      await deleteDoc(doc(db, 'Orders', id));
      open.delete(id);
      orderChanged(id, from, null);
      ui.onChange();
      ui.toast('تم حذف الطلب');
    } catch (err) { ui.toast('لم يُحذف الطلب: ' + err.message, true); }
  }
}
