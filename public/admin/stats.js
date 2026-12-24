// ═══════════════════════════════════════════════════════════════════
//  CATEGORY ANALYSIS  (admin)
//  The comparison table on the overview, and one full page per category.
//  Uses the products and orders already in memory: no extra reads.
// ═══════════════════════════════════════════════════════════════════

import { num, money, tile, bars, chart, productList, countUp } from './charts.js';
import { salesState, summarize, productFinder } from './sales.js';

const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const piecesOf = it => Math.max(0, parseInt(it.quantity) || 0);

let sortBy = 'value', showAll = false;
const TOP = 8;
const METRICS = {
  value:  ['قيمة المخزون', r => r.value,  v => `${num(v)} <small>JOD</small>`],
  pieces: ['القطع',        r => r.pieces, num],
  out:    ['النافد',       r => r.out,    num],
  sold:   ['المبيعات',     r => r.sold,   v => `${num(v)} <small>JOD</small>`],
};
export function setMetric(key) { if (METRICS[key]) sortBy = key; }
export function toggleAll() { showAll = !showAll; }

// One row of figures per category, plus "no category" when it has products.
function analyze({ items, categories, isSoldOut, finalPrice }) {
  const rows = new Map(categories.map(c => [c.id, { cat: c, items: [], pieces: 0, value: 0, out: 0, sold: 0, soldQty: 0 }]));
  const none = { cat: null, items: [], pieces: 0, value: 0, out: 0, sold: 0, soldQty: 0 };
  for (const it of items) {
    const r = rows.get(it.categoryID) || none, q = piecesOf(it);
    r.items.push(it);
    r.pieces += q;
    r.value  += q * finalPrice(it);
    if (isSoldOut(it)) r.out++;
  }
  let unknown = 0;
  if (salesState().sales) {
    for (const p of summarize(productFinder(items)).products) {
      if (!p.it) { unknown += p.sum; continue; }
      const r = rows.get(p.it.categoryID) || none;
      r.sold += p.sum;
      r.soldQty += p.qty;
    }
  }
  const list = [...rows.values()];
  if (none.items.length) list.push(none);
  return { list, unknown };
}

export function categoryTable(ctx) {
  const { esc, thumb, icon } = ctx, { period } = salesState();
  const { list, unknown } = analyze(ctx);
  const [, get, fmt] = METRICS[sortBy];
  const total = list.reduce((s, r) => s + r.value, 0), max = Math.max(1, ...list.map(get));
  const sorted = [...list].sort((a, b) => get(b) - get(a));
  const rows = showAll ? sorted : sorted.slice(0, TOP);
  return `
    <div class="home-head"><h2>تحليل التصنيفات</h2></div>
    <div class="chips metric" role="group" aria-label="ترتيب التصنيفات حسب">${Object.entries(METRICS).map(([k, [label]]) =>
      `<button class="chip" data-metric="${k}" aria-pressed="${k === sortBy}">${label}</button>`).join('')}</div>
    <div class="box cats">
      ${sortBy === 'sold' ? `<p class="hint">المبيعات في ${period}، بدون التوصيل والطلبات الملغية.</p>` : ''}
      ${rows.map((r, i) => {
        const v = get(r), name = r.cat ? esc(r.cat.name) : 'بدون تصنيف';
        return `<a class="cat-stat" href="${r.cat ? '#stats/' + encodeURIComponent(r.cat.id) : '#none'}">
          ${thumb(r.cat || { name: '؟' })}
          <span class="cs-name"><b>${name}</b>
            <small>القطع: ${num(r.pieces)}<i></i>المنتجات: ${num(r.items.length)}<i></i><span class="${r.out ? 'has-out' : ''}">نفذ: ${num(r.out)}</span>${sortBy === 'sold' ? `<i></i>بيع منها: ${num(r.soldQty)}` : ''}</small>
            <span class="bar-track">${v ? `<i style="width:${v / max * 100}%;--i:${i}"></i>` : ''}</span></span>
          <span class="cs-val"><b>${fmt(v)}</b>${sortBy === 'value' ? `<small>${pct(r.value, total)}% من المخزون</small>` : sortBy === 'out' ? `<small>${pct(r.out, r.items.length)}% من منتجاته</small>` : ''}</span>
          ${icon('go')}</a>`;
      }).join('')}
      ${unknown && sortBy === 'sold' ? `<p class="hint">مبيعات منتجات محذوفة أو لم يُعرف تصنيفها: ${money(unknown)} JOD</p>` : ''}
      ${list.length > TOP ? `<button class="btn2 btn2-ghost" data-all-cats>${showAll ? 'عرض أقل' : `عرض كل التصنيفات (${list.length})`}</button>` : ''}
    </div>`;
}

// Switch between a category's analysis and its products, and add to it.
export function categoryActions(cat, on, { esc, icon }) {
  const id = encodeURIComponent(cat.id);
  const tab = (type, label) => `<a href="#${type}/${id}"${type === on ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<nav class="cat-tabs" aria-label="${esc(cat.name)}">${tab('stats', 'التحليل')}${tab('cat', 'المنتجات')}</nav>
    <button class="btn2 btn2-primary head-add" data-add-in="${esc(cat.id)}">${icon('plus')}إضافة منتج هنا</button>`;
}

const RANGES = [[0, 10], [10, 20], [20, 30], [30, 50], [50, Infinity]];

// Products available against sold out, as one bar split in two.
function availability(n, out) {
  const parts = [['متوفر', n - out, 'in'], ['نفذ', out, 'gone']];
  return `<div class="split" role="img" aria-label="${parts.map(([l, v]) => `${l}: ${v}، ${pct(v, n)}%`).join('. ')}">${parts.map(([l, v, c]) =>
      v ? `<i class="${c}" style="flex:${v}" data-tip="${pct(v, n)}%\n${l}: ${num(v)}"></i>` : '').join('')}</div>
    <div class="legend">${parts.map(([l, v, c]) => `<span><i class="${c}"></i>${l} <b>${num(v)}</b> <small>${pct(v, n)}%</small></span>`).join('')}</div>`;
}

export function renderStats(root, ctx, catId, animate) {
  const { esc, thumb, icon, isSoldOut, finalPrice, hasDiscount, genresOf, loaded } = ctx;
  if (!loaded) { root.innerHTML = '<div class="box wait" style="height:420px"></div>'; return; }
  const { list } = analyze(ctx), r = list.find(x => x.cat?.id === catId);
  if (!r) { root.innerHTML = '<div class="empty">التصنيف غير موجود<br><a class="btn2 btn2-ghost" href="#home">الرجوع للرئيسية</a></div>'; return; }

  const { cat, items } = r, link = encodeURIComponent(cat.id), n = items.length;
  const total   = list.reduce((s, x) => s + x.value, 0);
  const inStock = items.filter(it => piecesOf(it) > 0);
  const prices  = inStock.map(finalPrice);
  const avg     = prices.length ? prices.reduce((s, p) => s + p, 0) / prices.length : 0;
  const sale    = items.filter(hasDiscount).length;
  const untracked = items.filter(it => it.quantity == null).length;
  const image   = it => it.images?.[0] || it.imageUrl;
  const worth   = it => piecesOf(it) * finalPrice(it);

  const { sales, failed, days, loadingAll, period } = salesState();
  const find = productFinder(ctx.items);
  const s = sales && !loadingAll ? summarize(find, l => find(l)?.categoryID === cat.id) : null;
  const soldOf = new Map((s?.products || []).map(p => [p.it.id, p.qty]));

  const range = RANGES.map(([a, b]) => ({
    html: b === Infinity ? `${a} فأكثر` : `${a} إلى أقل من ${b}`,
    value: inStock.filter(it => finalPrice(it) >= a && finalPrice(it) < b).reduce((t, it) => t + piecesOf(it), 0)
  }));
  const cond = ['جديد', 'مستعمل'].map(c => {
    const of = inStock.filter(it => (it.condition || 'مستعمل') === c);
    const pieces = of.reduce((t, it) => t + piecesOf(it), 0);
    return { html: c, value: pieces, tip: `القطع: ${num(pieces)}\nقيمتها: ${num(of.reduce((t, it) => t + worth(it), 0))} JOD` };
  });
  const genres = new Map();
  items.forEach(it => genresOf(it).forEach(g => genres.set(g, (genres.get(g) || 0) + 1)));
  const topGenres = [...genres].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const topWorth  = inStock.slice().sort((a, b) => worth(b) - worth(a)).slice(0, 5);
  const gone = items.filter(isSoldOut).sort((a, b) => (soldOf.get(b.id) || 0) - (soldOf.get(a.id) || 0));

  root.innerHTML = `
    <div class="view-head stats-head" style="--tint:${esc(cat.color || '#2a8cff')}">
      ${thumb(cat)}
      <div class="view-title"><h1>${esc(cat.name)}</h1><p><a href="#home">الرئيسية</a><button class="sync"></button></p></div>
      ${categoryActions(cat, 'stats', ctx)}
    </div>
    <div class="tiles four">
      ${tile('قيمة المخزون', Math.round(r.value), { unit: 'JOD', note: `${pct(r.value, total)}% من كل المخزون` })}
      ${tile('القطع المتوفرة', r.pieces, untracked ? { note: `منتجات كميتها غير محددة: ${num(untracked)}` } : {})}
      ${tile('متوسط السعر', Math.round(avg * 100) / 100, { unit: 'JOD', note: 'للمنتجات المتوفرة' })}
      ${tile('عليها خصم', sale, { href: `#cat/${link}/sale`, note: `من ${num(n)} منتج` })}
    </div>
    <div class="box avail"><h3>المنتجات <small>${num(n)}</small></h3>${n ? availability(n, r.out) : '<p class="empty">لا توجد منتجات في هذا التصنيف</p>'}</div>

    <div class="home-head"><h2>المبيعات</h2>${ctx.periodPicker}</div>
    ${!s ? `<div class="box note"><p>${failed ? 'تعذّر تحميل الطلبات. تأكد من الاتصال ثم اضغط «آخر تحديث».' : 'جاري تحميل الطلبات...'}</p></div>` : `
    <div class="sales">
      <div class="box sales-main">
        <div class="hero"><span>مبيعات التصنيف، ${period}</span>
          <strong><em data-count="${s.total}">${money(s.total)}</em> <small>JOD</small></strong>
          <small>القطع المباعة: <b>${num(s.pieces)}</b>، في طلبات عددها: <b>${num(s.count)}</b></small></div>
        ${s.count ? chart(s.bars, s.unit) : `<div class="empty">لا توجد مبيعات في ${period}${days ? '<br><button class="btn2 btn2-ghost" data-days="0">عرض كل الفترات</button>' : ''}</div>`}
      </div>
      <div class="box"><h3>الأكثر مبيعاً <small>${period}</small></h3>
        ${s.products.length ? productList(s.products.slice(0, 5).map(p => ({ ...p, value: num(p.qty), note: isSoldOut(p.it) ? '<span class="has-out">نفذ من المخزون</span>' : `المتوفر: ${num(piecesOf(p.it))}` })), esc) : `<p class="empty">لا توجد مبيعات في ${period}</p>`}</div>
    </div>`}

    <div class="home-head"><h2>تفاصيل المخزون</h2></div>
    <div class="cols">
      <div class="box"><h3>القطع حسب السعر <small>JOD</small></h3>${bars(range)}</div>
      <div class="box"><h3>القطع حسب الحالة</h3>${bars(cond)}
        ${topGenres.length ? `<h3 class="gap">المنتجات حسب النوع</h3>${bars(topGenres.map(([g, c]) => ({ html: esc(g), value: c })))}` : ''}</div>
      <div class="box"><h3>الأعلى قيمة في المخزون <small>JOD</small></h3>
        ${topWorth.length ? productList(topWorth.map(it => ({ it, name: it.name, imageUrl: image(it), value: num(worth(it)), note: `${num(piecesOf(it))} × ${money(finalPrice(it))}` })), esc) : '<p class="empty">لا توجد قطع متوفرة</p>'}</div>
      <div class="box"><h3>نفذ من المخزون <small>${num(gone.length)}</small></h3>
        ${gone.length ? productList(gone.slice(0, 5).map(it => ({ it, name: it.name, imageUrl: image(it), value: '', note: soldOf.get(it.id) ? `بيع منه في ${period}: ${num(soldOf.get(it.id))}` : '' })), esc)
          + (gone.length > 5 ? `<a class="btn2 btn2-ghost wide" href="#cat/${link}/out">عرض كل النافد</a>` : '') : '<p class="empty">كل المنتجات متوفرة</p>'}</div>
    </div>`;
  root.classList.toggle('enter', animate);
  if (animate) countUp(root);
}
