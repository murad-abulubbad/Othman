// ═══════════════════════════════════════════════════════════════════
//  HOME MODULE  (admin)
//  The opening screen: quick add, sales, stock, and every category compared.
// ═══════════════════════════════════════════════════════════════════

import { num, money, tile, bars, chart, productList, countUp } from './charts.js';
import { STATUSES, MAX_ORDERS, salesState, summarize, productFinder } from './sales.js';
import { categoryTable } from './stats.js';

export function periodPicker() {
  const { days } = salesState();
  return `<div class="seg small" role="group" aria-label="الفترة">${[[7, '7 أيام'], [30, '30 يوم'], [0, 'الكل']].map(([d, label]) =>
        `<button data-days="${d}" aria-pressed="${days === d}">${label}</button>`).join('')}</div>`;
}

function salesHtml({ esc, icon, items, isSoldOut }) {
  const { sales, failed, days, loadingAll, period } = salesState();
  if (!sales) {
    return failed
      ? `<div class="box note">${icon('alert')}<p>تعذّر تحميل الطلبات. تأكد من الاتصال ثم اضغط «آخر تحديث».</p></div>`
      : '<div class="box wait" style="height:340px"></div>';
  }
  if (loadingAll) return '<div class="box wait note" style="height:340px"><p>جاري تحميل كل الطلبات...</p></div>';
  const find = productFinder(items), s = summarize(find);
  const older = days !== 0 && sales.total > 0;
  const none   = `<div class="empty">لا توجد مبيعات في ${period}${older ? '<br><button class="btn2 btn2-ghost" data-days="0">عرض كل الفترات</button>' : ''}</div>`;
  return `
    <div class="sales">
      <div class="box sales-main">
        <div class="hero"><span>المبيعات، ${period}</span>
          <strong><em data-count="${s.total}">${money(s.total)}</em> <small>JOD</small></strong>
          <small>من الطلبات المنجزة: <b>${money(s.done)} JOD</b>. بدون التوصيل والطلبات الملغية${
            sales.capped ? `. محسوبة على أحدث ${MAX_ORDERS} طلب` : ''}${s.undated ? `. طلبات بدون تاريخ لا تظهر في الرسم: ${s.undated}` : ''}</small></div>
        ${s.count ? chart(s.bars, s.unit) : none}
      </div>
      <div class="tiles">
        ${tile('طلبات جديدة بانتظار التأكيد', sales.counts['جديد'], { href: '#orders', cls: sales.counts['جديد'] ? 'hot' : '', note: 'كل الفترات' })}
        ${tile('الطلبات', s.count, { note: `${period}، بدون الملغية` })}
        ${tile('متوسط الطلب', Math.round(s.avg * 100) / 100, { unit: 'JOD', note: period })}
      </div>
      <div class="box"><h3>الأكثر مبيعاً <small>${period}</small></h3>
        ${s.products.length ? productList(s.products.slice(0, 5).map(p => ({ ...p, value: num(p.qty),
          note: p.it && isSoldOut(p.it) ? '<span class="has-out">نفذ من المخزون</span>' : '' })), esc) : `<p class="empty">لا توجد مبيعات في ${period}</p>`}
      </div>
      <div class="box"><h3>حالة الطلبات <small>كل الفترات</small></h3>
        ${bars(STATUSES.map(x => ({ html: x, value: sales.counts[x], href: '#orders/' + encodeURIComponent(x) })))}
        <p class="hint">مجموع الطلبات: <b>${num(sales.total)}</b></p></div>
    </div>`;
}

function stockHtml({ icon, items, isSoldOut, isUncategorized, finalPrice }) {
  let pieces = 0, value = 0, out = 0, none = 0;
  for (const it of items) {
    const q = Math.max(0, parseInt(it.quantity) || 0), sold = isSoldOut(it);
    pieces += q; value += q * finalPrice(it);
    if (sold) out++;
    if (isUncategorized(it)) none++;
  }
  return `
    <div class="tiles four">
      ${tile('المنتجات', items.length, { href: '#all' })}
      ${tile('القطع المتوفرة', pieces)}
      ${tile('قيمة المخزون', Math.round(value), { unit: 'JOD', note: 'حسب سعر البيع الحالي' })}
      ${tile(`${icon('alert')} منتجات نفذت`, out, { href: '#all/out', cls: out ? 'warn' : '' })}
    </div>
    ${none ? `<a class="box note" href="#none">${icon('alert')}<p>منتجات بدون تصنيف: <b>${num(none)}</b>. لا تظهر للزبائن داخل أي قسم.</p><span>عرضها</span></a>` : ''}`;
}

// Categories the team adds to most: last used first, then the biggest.
function quickAdd({ esc, thumb, icon, categories, items, recent }) {
  const size = new Map();
  items.forEach(it => size.set(it.categoryID, (size.get(it.categoryID) || 0) + 1));
  const rank = c => { const i = recent.indexOf(c.id); return i < 0 ? 1e6 - (size.get(c.id) || 0) : i; };
  return `<div class="quick">${[...categories].sort((a, b) => rank(a) - rank(b)).slice(0, 6).map(c => `
    <button data-add-in="${esc(c.id)}">${thumb(c)}<span>${esc(c.name)}</span>${icon('plus')}</button>`).join('')}</div>`;
}

export function renderHome(root, ctx, animate) {
  root.innerHTML = `
    <div class="home-head"><h1>إضافة سريعة</h1><button class="sync"></button></div>
    ${ctx.loaded ? quickAdd(ctx) : '<div class="box wait" style="height:72px"></div>'}
    <div class="home-head"><h2>المبيعات</h2>
      ${periodPicker()}</div>
    ${salesHtml(ctx)}
    <div class="home-head"><h2>المخزون</h2></div>
    ${ctx.loaded ? stockHtml(ctx) + categoryTable(ctx) : '<div class="box wait" style="height:300px"></div>'}`;
  root.classList.toggle('enter', animate);
  if (animate) countUp(root);
}
