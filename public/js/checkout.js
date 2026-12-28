import { app } from '../firebase-store.js';
import { escapeHtml } from './modules/utils.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js';

const functions = getFunctions(app, 'europe-west1');
const sendOrder = httpsCallable(functions, 'placeOrder', { timeout: 40000 });
const checkPromo = httpsCallable(functions, 'checkPromoCode', { timeout: 20000 });

const CART_KEY = 'ofg-cart';
let cart = [];
try { cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch {}

let deliveryFee = 0;
let deliveryLabel = '';
let promo = null;

const itemsSum = () => cart.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0);
const cents = n => Math.round(n * 100) / 100;
// Same sum as discountOf on the server, which has the final say.
function promoDiscount() {
  const total = cents(itemsSum());
  if (!promo || !total || total < promo.minTotal) return 0;
  return cents(Math.min(total, promo.type === 'percent' ? total * promo.value / 100 : promo.value));
}

function renderItems() {
  const list = document.getElementById('co-items-list');
  if (!cart.length) {
    list.innerHTML = '<div class="co-empty">السلة فارغة — <a href="/" style="color:#2a8cff">ارجع للمتجر</a></div>';
    updateTotals();
    return;
  }
  list.innerHTML = cart.map(item => {
    const condClass = item.condition === 'جديد' ? 'new' : 'used';
    const condLabel = item.condition || '';
    const lineTotal = (item.price || 0) * (item.qty || 1);
    return `
    <div class="co-item">
      ${item.img ? `<img class="co-item-img" src="${escapeHtml(item.img)}" alt="${escapeHtml(item.name)}">` : ''}
      <div class="co-item-info">
        <div class="co-item-name">${escapeHtml(item.name)}</div>
        <div class="co-item-meta">
          ${condLabel ? `<span class="co-badge ${condClass}">${escapeHtml(condLabel)}</span>` : ''}
          ${item.platform ? `<span class="co-badge qty">${escapeHtml(item.platform)}</span>` : ''}
          <span class="co-badge qty">× ${escapeHtml(item.qty || 1)}</span>
        </div>
      </div>
      <div class="co-item-price">${lineTotal.toFixed(2)} JOD</div>
    </div>`;
  }).join('');
  updateTotals();
}

function updateTotals() {
  const itemsTotal = itemsSum();
  const discount = promoDiscount();
  document.getElementById('promo-row').hidden = !promo;
  document.getElementById('promo-form').hidden = Boolean(promo);
  if (promo) {
    document.getElementById('promo-name').textContent  = promo.code;
    document.getElementById('sum-discount').textContent = discount ? `- ${discount.toFixed(2)} JOD` : `للطلبات من ${promo.minTotal.toFixed(2)} JOD`;
  }
  document.getElementById('sum-items').textContent    = itemsTotal.toFixed(2) + ' JOD';
  document.getElementById('sum-delivery').textContent = deliveryFee > 0 ? deliveryFee.toFixed(2) + ' JOD' : (deliveryLabel ? 'مجاني' : '—');
  document.getElementById('sum-total').textContent    = (itemsTotal - discount + deliveryFee).toFixed(2) + ' JOD';
}

async function applyPromo(event) {
  event.preventDefault();
  const input = document.getElementById('promo-input');
  const msg   = document.getElementById('promo-msg');
  const btn   = document.getElementById('promo-btn');
  const code  = input.value.trim();
  msg.textContent = '';
  if (!code) return;
  if (!cart.length) { msg.textContent = 'السلة فارغة'; return; }
  btn.disabled = true; btn.textContent = '...';
  try {
    promo = (await checkPromo({ code, total: cents(itemsSum()) })).data;
    input.value = '';
    updateTotals();
  } catch (err) {
    msg.textContent = /[\u0600-\u06FF]/.test(err.message) ? err.message : 'تعذّر فحص الكود. تأكد من الإنترنت وحاول مرة ثانية.';
  }
  btn.disabled = false; btn.textContent = 'تطبيق';
}

function removePromo() {
  promo = null;
  updateTotals();
}

document.querySelectorAll('.delivery-option').forEach(opt => {
  opt.addEventListener('click', () => {
    document.querySelectorAll('.delivery-option').forEach(o => o.classList.remove('selected'));
    opt.classList.add('selected');
    const radio = opt.querySelector('input[type=radio]');
    if (radio) radio.checked = true;
    deliveryFee   = parseFloat(opt.dataset.fee) || 0;
    deliveryLabel = opt.querySelector('.delivery-label')?.textContent || '';
    updateTotals();

    const addrField = document.getElementById('address-field');
    if (radio && radio.value !== 'pickup') {
      addrField.style.display = 'block';
    } else {
      addrField.style.display = 'none';
      document.getElementById('co-address').value = '';
    }
  });
});

function openContactSheet() {
  const selectedOpt = document.querySelector('.delivery-option.selected');
  const errEl = document.getElementById('co-err');
  if (!selectedOpt) {
    document.querySelector('.delivery-options').style.outline = '2px solid #f87171';
    setTimeout(() => document.querySelector('.delivery-options').style.outline = '', 1800);
    return;
  }
  const val = selectedOpt.querySelector('input').value;
  const addrField = document.getElementById('address-field');
  addrField.style.display = val !== 'pickup' ? 'block' : 'none';
  if (val === 'pickup') document.getElementById('co-address').value = '';

  const sheet = document.getElementById('contact-sheet');
  const overlay = document.getElementById('contact-overlay');
  sheet.style.display = 'block'; overlay.style.display = 'block';
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => { requestAnimationFrame(() => sheet.classList.add('open')); });
  setTimeout(() => document.getElementById('co-name').focus(), 400);
}
function closeContactSheet() {
  const sheet = document.getElementById('contact-sheet');
  const overlay = document.getElementById('contact-overlay');
  sheet.classList.remove('open');
  setTimeout(() => { sheet.style.display='none'; overlay.style.display='none'; }, 380);
  document.body.style.overflow = '';
}

function applyChanges(changes) {
  const names = test => [...new Set(cart.filter(i => test(changes[i.id])).map(i => i.name))].join('، ');
  const gone = names(c => c?.gone), repriced = names(c => c && !c.gone);
  cart = cart.filter(i => !changes[i.id]?.gone);
  cart.forEach(i => {
    if (changes[i.id]) { i.price = changes[i.id].price; i.priceLabel = null; }
  });
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  renderItems();
  return [
    gone && `لم يعد متوفراً وحُذف من السلة: ${gone}.`,
    repriced && `تغيّر سعر: ${repriced}.`,
    cart.length && `المجموع الجديد ${document.getElementById('sum-total').textContent}. اضغط إرسال للتأكيد.`
  ].filter(Boolean).join(' ');
}

async function placeOrder() {
  const name    = document.getElementById('co-name').value.trim();
  const phone   = document.getElementById('co-phone').value.trim();
  const email   = document.getElementById('co-email').value.trim();
  const address = document.getElementById('co-address').value.trim();
  const note    = document.getElementById('co-note').value.trim();
  const errEl   = document.getElementById('co-err');
  const btn     = document.getElementById('co-submit-btn');
  const selectedOpt = document.querySelector('.delivery-option.selected');

  errEl.textContent = '';

  if (!cart.length) { errEl.textContent = 'السلة فارغة'; return; }
  if (!name)        { errEl.textContent = 'الرجاء إدخال الاسم الكامل'; return; }
  if (!phone)       { errEl.textContent = 'الرجاء إدخال رقم الهاتف'; return; }
  if (!selectedOpt) { errEl.textContent = 'الرجاء اختيار طريقة الاستلام'; return; }

  const delivery = selectedOpt.querySelector('input').value;
  if (delivery !== 'pickup' && !address) {
    errEl.textContent = 'الرجاء إدخال العنوان التفصيلي';
    return;
  }

  const unlinked = cart.filter(i => !i.id);
  if (unlinked.length) {
    errEl.textContent = `ارجع للمتجر واحذف هذه المنتجات من السلة ثم أضفها من جديد: ${unlinked.map(i => i.name).join('، ')}`;
    return;
  }

  const discount = promoDiscount();
  btn.disabled = true; btn.textContent = 'جاري الإرسال...';

  try {
    await sendOrder({
      customerName: name,
      phone,
      email,
      address,
      note,
      delivery,
      ...(discount && { promo: { code: promo.code, discount } }),
      items: cart.map(i => ({ id: i.id, qty: i.qty || 1, price: i.price || 0 }))
    });

    localStorage.setItem(CART_KEY, '[]');

    closeContactSheet();
    document.getElementById('co-main').style.display       = 'none';
    document.querySelector('.co-page-title').style.display = 'none';
    document.getElementById('co-success').style.display    = 'block';

  } catch (err) {
    if (err.details?.promo) removePromo();
    errEl.textContent = err.details?.promo
      ? `${err.message}. المجموع بدون الكود ${document.getElementById('sum-total').textContent}. اضغط إرسال للتأكيد.`
      : err.details?.changes ? applyChanges(err.details.changes)
      : /[\u0600-\u06FF]/.test(err.message) ? err.message : 'تعذّر إرسال الطلب. تأكد من الإنترنت وحاول مرة ثانية.';
    btn.disabled = false; btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-left:7px"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg> إرسال الطلب';
  }
}

document.getElementById('co-items-list').addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement) event.target.style.opacity = '.2';
}, true);
document.getElementById('promo-form').addEventListener('submit', applyPromo);
document.getElementById('promo-remove').addEventListener('click', removePromo);
document.getElementById('open-contact').addEventListener('click', openContactSheet);
document.getElementById('contact-overlay').addEventListener('click', closeContactSheet);
document.querySelector('.cs-close').addEventListener('click', closeContactSheet);
document.getElementById('co-submit-btn').addEventListener('click', placeOrder);
renderItems();
