import { db } from '../firebase.js';
import {
  collection, getDocs, getCountFromServer, addDoc, updateDoc, deleteDoc, doc, query, where
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { askConfirm } from './confirm.js';

const $ = (id) => document.getElementById(id);

const esc = v => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

let genres = [];
let _toast = (msg) => console.log(msg);
let _onChange = () => {};
let _linked = () => null;
let _isMatch = () => () => true;
let _refresh = () => {};

export function getGenres() { return genres; }

const svg = name => `<svg class="i"><use href="#i-${name}"/></svg>`;

export const lockedText = (what, n) => n == null ? 'جاري تحميل المنتجات'
  : `لا يمكن حذف هذا ${what}\nمرتبط بمنتجات، عددها: ${n}`;

export function manageCard({ kind, what, id, name, n, media, href, sorting }) {
  const safe = esc(name), key = esc(id);
  const main = `${media}<span class="mc-text"><b>${safe}</b><small>${n == null ? '...' : n ? `المنتجات: ${n}` : 'بدون منتجات'}</small></span>`;
  const tools = sorting
    ? `<button class="icon-btn" data-cat-move="-1" aria-label="تحريك ${safe} للأعلى">${svg('up')}</button>
       <button class="icon-btn" data-cat-move="1" aria-label="تحريك ${safe} للأسفل">${svg('down')}</button>`
    : `<button class="icon-btn" data-${kind}-edit="${key}" aria-label="تعديل ${safe}">${svg('edit')}</button>` + (n === 0
      ? `<button class="icon-btn del" data-${kind}-del="${key}" aria-label="حذف ${safe}">${svg('trash')}</button>`
      : `<button class="icon-btn locked" aria-disabled="true" data-${kind}-del="${key}" data-tip="${lockedText(what, n)}" aria-label="حذف ${safe}: غير متاح. ${lockedText(what, n)}">${svg('lock')}</button>`);
  return `<div class="cat-row mcard" data-${kind}-row="${key}"${sorting ? ' draggable="true"' : ''}>
    ${href && !sorting ? `<a class="mc-main" href="${href}">${main}</a>` : `<div class="mc-main">${main}</div>`}${tools}</div>`;
}

export function setGenres(list) { genres = list || []; renderGenres(); }

function bustStoreCache() {
  try { localStorage.removeItem('ofg_data_cache'); } catch {}
}

export async function loadGenres() {
  const snap = await getDocs(collection(db, 'Genres'));
  setGenres(snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || 0));
}

export function renderGenres() {
  const filterSel = $('filter-genre');
  if (filterSel) {
    const cur = filterSel.value;
    filterSel.innerHTML = '<option value="">كل الأنواع</option>' +
      genres.map(g => `<option value="${esc(g.name)}">${esc(g.name)}</option>`).join('');
    filterSel.value = cur;
  }

  $('count-genres').textContent = genres.length || '';
  const isMatch = _isMatch();
  $('manage-genres').innerHTML = genres.filter(g => isMatch(g.name)).map(g => manageCard({
    kind: 'genre', what: 'النوع', id: g.id, name: g.name, n: _linked(g.name),
    media: `<span class="thumb tag">${svg('tag')}</span>`
  })).join('') || `<p class="empty">${genres.length ? 'لا يوجد نوع بهذا الاسم' : 'لا توجد أنواع بعد'}</p>`;
}

export function renderGenreTags(selectedValues = []) {
  const wrap = $('item-genre-wrap');
  if (!wrap) return;
  const known = genres.map(g => g.name);
  const extras = selectedValues.filter(v => v && !known.includes(v));
  const tags = [
    ...genres.map(g => ({ value: g.name, label: g.name, legacy: false })),
    ...extras.map(v => ({ value: v, label: `⚠️ ${v}`, legacy: true }))
  ];
  wrap.innerHTML = tags.map(t => {
    const on = selectedValues.includes(t.value);
    return `<button type="button" class="genre-tag${on ? ' active' : ''}" aria-pressed="${on}" data-value="${esc(t.value)}"${t.legacy ? ' title="نوع قديم غير موجود بالجدول — سيُحفظ كما هو"' : ''}><i class="tick">${svg('tick')}</i><span>${esc(t.label)}</span></button>`;
  }).join('') || '<p>لا توجد أنواع بعد. أضفها من «إدارة التصنيفات والأنواع» في القائمة.</p>';
}

async function addGenre() {
  const name = $('genre-name').value.trim();
  if (!name) return;
  if (genres.some(g => g.name === name)) { _toast('هذا النوع موجود مسبقاً', true); return; }
  const saveBtn = $('genre-save-btn');
  saveBtn.disabled = true;
  try {
    const maxOrder = genres.length ? Math.max(...genres.map(g => g.order || 0)) : 0;
    const order = maxOrder + 1;
    const docRef = await addDoc(collection(db, 'Genres'), { name, order });
    genres.push({ id: docRef.id, name, order });
    _onChange(null, name);
    renderGenres();
    $('genre-add-modal').style.display = 'none';
    _toast('✅ تم إضافة النوع');
    bustStoreCache();
  } catch (e) { _toast('خطأ: ' + e.message, true); }
  saveBtn.disabled = false;
}

function openGenreEdit(g) {
  $('genre-edit-id').value   = g.id;
  $('genre-edit-name').value = g.name || '';
  $('genre-edit-modal').style.display = 'flex';
}

async function saveGenreEdit() {
  const id      = $('genre-edit-id').value;
  const name    = $('genre-edit-name').value.trim();
  if (!name) return;
  const oldGenre = genres.find(g => g.id === id);
  const oldName  = oldGenre?.name;
  if (genres.some(g => g.name === name && g.id !== id)) { _toast('هذا النوع موجود مسبقاً', true); return; }
  try {
    await updateDoc(doc(db, 'Genres', id), { name });
    const idx = genres.findIndex(g => g.id === id);
    if (idx !== -1) { genres[idx].name = name; }

    if (oldName && oldName !== name) {
      const snap = await getDocs(query(collection(db, 'Items'), where('genre', 'array-contains', oldName)));
      const updates = snap.docs.map(d => {
        const newGenre = d.data().genre.map(v => v === oldName ? name : v);
        return updateDoc(doc(db, 'Items', d.id), { genre: newGenre });
      });
      await Promise.all(updates);
      if (updates.length) _toast(`✅ تم تعديل النوع وتحديث ${updates.length} منتج`);
      else _toast('✅ تم تعديل النوع');
    } else {
      _toast('✅ تم تعديل النوع');
    }

    if (oldName && oldName !== name) _onChange(oldName, name);
    renderGenres();
    $('genre-edit-modal').style.display = 'none';
    bustStoreCache();
  } catch (e) { _toast('خطأ: ' + e.message, true); }
}

let deleting = false;
async function deleteGenre(id) {
  const g = genres.find(x => x.id === id);
  if (!g || deleting) return;
  const linked = _linked(g.name);
  if (linked !== 0) return _toast(lockedText('النوع', linked), true);
  if (!await askConfirm({ title: 'حذف هذا النوع؟', name: g.name })) return;

  deleting = true;
  try {
    let live;
    try {
      const counts = await Promise.all(['array-contains', '=='].map(op =>
        getCountFromServer(query(collection(db, 'Items'), where('genre', op, g.name)))));
      live = counts.reduce((sum, c) => sum + c.data().count, 0);
    } catch (e) {
      return _toast('لم يُحذف النوع: تعذّر التأكد من منتجاته. حاول مرة أخرى.', true);
    }
    if (live !== 0) {
      _toast(lockedText('النوع', live), true);
      return _refresh();
    }
    await deleteDoc(doc(db, 'Genres', id));
    genres = genres.filter(x => x.id !== id);
    _onChange(g.name, null);
    renderGenres();
    _toast('تم حذف النوع');
    bustStoreCache();
  } catch (e) { _toast('خطأ: ' + e.message, true); }
  finally { deleting = false; }
}

export function initGenres({ toast, onChange, linked, isMatch, refresh } = {}) {
  if (typeof toast === 'function') _toast = toast;
  if (typeof onChange === 'function') _onChange = onChange;
  if (linked)  _linked  = linked;
  if (isMatch) _isMatch = isMatch;
  if (refresh) _refresh = refresh;

  document.addEventListener('click', (e) => {
    if (e.target.closest('#genre-add-btn')) {
      $('genre-name').value = '';
      $('genre-add-modal').style.display = 'flex';
      $('genre-name').focus();
      return;
    }
    if (e.target.closest('#genre-cancel-btn')) {
      $('genre-add-modal').style.display = 'none';
      return;
    }
    if (e.target.closest('#genre-save-btn')) {
      addGenre();
      return;
    }
    if (e.target.closest('#genre-edit-cancel-btn')) {
      $('genre-edit-modal').style.display = 'none';
      return;
    }
    if (e.target.closest('#genre-edit-save-btn')) {
      saveGenreEdit();
      return;
    }
    const editBtn = e.target.closest('[data-genre-edit]');
    if (editBtn) {
      const g = genres.find(x => x.id === editBtn.dataset.genreEdit);
      if (g) openGenreEdit(g);
      return;
    }
    const delBtn = e.target.closest('[data-genre-del]');
    if (delBtn) { if (!delBtn.classList.contains('locked')) deleteGenre(delBtn.dataset.genreDel); return; }

    const genreTag = e.target.closest('#item-genre-wrap .genre-tag');
    if (genreTag) {
      genreTag.setAttribute('aria-pressed', genreTag.classList.toggle('active'));
      return;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && document.activeElement?.id === 'genre-name') addGenre();
  });
}
