// ═══════════════════════════════════════════════════════════════════
//  CHARTS MODULE  (admin)
//  The drawing pieces shared by the overview and the category analysis.
//  Everything returns HTML; text passed in must already be escaped.
// ═══════════════════════════════════════════════════════════════════

export const num   = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
export const money = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

// A round number at or above the largest bar: 1, 2, 4, 5 or 10 × a power of ten.
function niceMax(v) {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 5, 10].map(m => m * p).find(m => m >= v);
}

export function chart(list, unit) {
  const max = niceMax(Math.max(...list.map(b => b.sum)));
  return `
    <div class="chart" role="img" aria-label="المبيعات حسب ${unit}، التفاصيل في الجدول أسفل الرسم">
      <div class="chart-y">${[max, max / 2, 0].map(v => `<span>${money(v)}</span>`).join('')}</div>
      <div class="chart-plot">${list.map((b, i) => `
        <div class="col" data-tip="${money(b.sum)} JOD\n${b.name}، الطلبات: ${b.count}">
          <i style="height:${b.sum / max * 100}%;--i:${i}"></i>${b.tick ? `<b>${b.tick}</b>` : ''}
        </div>`).join('')}</div>
    </div>
    <details class="as-table"><summary>عرض كجدول</summary><div><table>
      <thead><tr><th>${unit}</th><th>الطلبات</th><th>المبيعات (JOD)</th></tr></thead>
      <tbody>${list.map(b => `<tr><td>${b.name}</td><td>${b.count}</td><td>${money(b.sum)}</td></tr>`).reverse().join('')}</tbody>
    </table></div></details>`;
}

// Horizontal bars share one component. `rows`: { html, value, show?, href?, tip? }
export function bars(rows) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return `<div class="bars">${rows.map((r, i) => {
    const tag = r.href ? 'a' : 'div';
    return `<${tag} class="bar" ${r.href ? `href="${r.href}"` : ''} ${r.tip ? `data-tip="${r.tip}"` : ''}>
      <span class="bar-name">${r.html}</span><span class="bar-track">${r.value ? `<i style="width:${r.value / max * 100}%;--i:${i}"></i>` : ''}</span><b>${r.show ?? num(r.value)}</b></${tag}>`;
  }).join('')}</div>`;
}

export const tile = (label, value, { unit = '', href = '', note = '', cls = '' } = {}) => {
  const tag = href ? 'a' : 'div';
  return `<${tag} class="tile ${cls}" ${href ? `href="${href}"` : ''}><span>${label}</span>
    <strong><em data-count="${value}">${money(value)}</em>${unit ? ` <small>${unit}</small>` : ''}</strong>${note ? `<small>${note}</small>` : ''}</${tag}>`;
};

// A few products in a row each: picture, name, note, one number.
// `rows`: { it?, name, imageUrl, note?, value }
export function productList(rows, esc) {
  return `<div class="top">${rows.map(r => {
    const inner = `<img src="${esc(r.imageUrl || '')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
      <span><bdi>${esc(r.name)}</bdi>${r.note ? `<small>${r.note}</small>` : ''}</span><b>${r.value}</b>`;
    return r.it ? `<button data-item-open="${esc(r.it.id)}">${inner}</button>` : `<div>${inner}</div>`;
  }).join('')}</div>`;
}

// Entrance: numbers count up. Skipped for people who ask for less motion.
export function countUp(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const els = [...root.querySelectorAll('[data-count]')].map(el => ({ el, to: Number(el.dataset.count), text: el.textContent }));
  const start = performance.now(), whole = v => num(Math.round(v));
  (function tick(now) {
    const t = Math.min(1, Math.max(0, now - start) / 600), ease = 1 - (1 - t) ** 3;
    els.forEach(({ el, to, text }) => { el.textContent = t < 1 ? whole(to * ease) : text; });
    if (t < 1 && root.isConnected) requestAnimationFrame(tick);
  })(start);
}
