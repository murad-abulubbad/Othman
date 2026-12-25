import { app } from '../firebase.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js';
import { askConfirm } from './confirm.js';

const call = httpsCallable(getFunctions(app, 'europe-west1'), 'managePromos', { timeout: 30000 });
const $ = id => document.getElementById(id);

let promos = null;
let failed = false;
let editing = null;
let isMatch = () => true;
let ui;

const reason = err => (/[\u0600-\u06FF]/.test(err.message) ? err.message : 'تأكد من الإنترنت وحاول مرة ثانية');

export function initPromos(deps) {
  ui = deps;
  $('view-promos').addEventListener('click', onClick);
  $('promo-form').addEventListener('submit', save);
  $('promo-cancel').addEventListener('click', closeForm);
  document.querySelectorAll('[name="promo-type"]').forEach(r => r.addEventListener('change', syncType));
}

export function showPromos(matcher) {
  isMatch = matcher;
  if (!promos) load();
  render();
}

export function resetPromos() { promos = null; failed = false; }

async function load() {
  failed = false;
  try {
    promos = (await call({ action: 'list' })).data.promos;
  } catch (err) {
    console.warn('Promo codes not loaded:', err.message);
    failed = true;
  }
  render();
}

const amount = p => (p.type === 'percent' ? `${p.value}%` : `${p.value.toFixed(2)} JOD`);

function stateOf(p) {
  if (!p.active) return ['off', 'موقوف'];
  if (p.expired) return ['off', 'انتهت مدته'];
  if (p.uses >= p.maxUses) return ['off', 'خلص عدد الأشخاص'];
  return ['done', 'شغّال'];
}

function promoCard(p) {
  const { esc, icon } = ui, code = esc(p.code), [tone, state] = stateOf(p);
  const facts = [
    `استخدمه ${p.uses || 0} من ${p.maxUses}`,
    p.minTotal ? `للطلبات من ${p.minTotal} JOD` : '',
    p.expiresAt ? `لغاية ${esc(p.expiresAt)}` : ''
  ].filter(Boolean).join('، ');
  return `<div class="cat-row mcard" data-promo="${code}">
    <div class="mc-main"><span class="thumb tag">${icon('tag')}</span>
      <span class="mc-text"><b><bdi>${code}</bdi> — خصم <bdi>${amount(p)}</bdi></b>
        <small><i class="dot ${tone}"></i> ${state}. ${facts}</small></span></div>
    <button class="icon-btn" data-promo-edit aria-label="تعديل ${code}">${icon('edit')}</button>
    <button class="icon-btn del" data-promo-del aria-label="حذف ${code}">${icon('trash')}</button></div>`;
}

function render() {
  const box = $('promos-list');
  if (failed) {
    box.innerHTML = '<div class="empty">تعذّر تحميل أكواد الخصم<br><button class="btn2 btn2-ghost" data-promo-retry>إعادة المحاولة</button></div>';
  } else if (!promos) {
    box.innerHTML = '<p class="empty">جاري التحميل...</p>';
  } else {
    box.innerHTML = promos.filter(p => isMatch(p.code)).map(promoCard).join('')
      || `<p class="empty">${promos.length ? 'لا يوجد كود بهذا الاسم' : 'لا توجد أكواد بعد. اضغط «كود جديد» لإضافة أول كود.'}</p>`;
  }
}

function syncType() {
  const percent = document.querySelector('[name="promo-type"]:checked').value === 'percent';
  $('promo-value-label').textContent = percent ? 'نسبة الخصم %' : 'قيمة الخصم (JOD)';
  $('promo-value').step = percent ? '1' : '0.1';
}

function openForm(promo) {
  editing = promo;
  $('promo-title').textContent = promo ? `تعديل ${promo.code}` : 'كود خصم جديد';
  $('promo-code').value    = promo?.code || '';
  $('promo-code').disabled = Boolean(promo);
  document.querySelector(`[name="promo-type"][value="${promo?.type || 'percent'}"]`).checked = true;
  $('promo-value').value    = promo?.value ?? '';
  $('promo-minTotal').value = promo?.minTotal || '';
  $('promo-maxUses').value  = promo?.maxUses || '';
  $('promo-expiresAt').value = promo?.expiresAt || '';
  $('promo-active').checked = promo ? promo.active : true;
  $('promo-err').textContent = '';
  syncType();
  $('promo-modal').style.display = 'flex';
  $(promo ? 'promo-value' : 'promo-code').focus();
}
function closeForm() { $('promo-modal').style.display = 'none'; }

async function save(event) {
  event.preventDefault();
  const btn = $('promo-save');
  $('promo-err').textContent = '';
  btn.disabled = true; btn.textContent = 'جاري الحفظ...';
  try {
    await call({
      action: 'save', isNew: !editing,
      code: $('promo-code').value,
      type: document.querySelector('[name="promo-type"]:checked').value,
      value: $('promo-value').value,
      minTotal: $('promo-minTotal').value,
      maxUses: $('promo-maxUses').value,
      expiresAt: $('promo-expiresAt').value,
      active: $('promo-active').checked
    });
    closeForm();
    ui.toast(editing ? 'تم حفظ التعديل' : 'تمت إضافة الكود');
    await load();
  } catch (err) {
    $('promo-err').textContent = `لم يُحفظ الكود. ${reason(err)}`;
  }
  btn.disabled = false; btn.textContent = 'حفظ';
}

async function onClick(e) {
  if (e.target.closest('#promo-add-btn')) return openForm(null);
  if (e.target.closest('[data-promo-retry]')) { load(); return render(); }
  const code = e.target.closest('[data-promo]')?.dataset.promo;
  const promo = code && promos.find(p => p.code === code);
  if (!promo) return;
  if (e.target.closest('[data-promo-edit]')) return openForm(promo);
  if (!e.target.closest('[data-promo-del]')) return;
  if (!await askConfirm({ title: 'حذف كود الخصم؟', name: code, text: 'لن يقدر أي زبون يستخدمه بعد الحذف.' })) return;
  try {
    await call({ action: 'delete', code });
    promos = promos.filter(p => p.code !== code);
    render();
    ui.toast('تم حذف الكود');
  } catch (err) { ui.toast(`لم يُحذف الكود. ${reason(err)}`, true); }
}
