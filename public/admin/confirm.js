// ═══════════════════════════════════════════════════════════════════
//  CONFIRM MODULE  (admin)
//  The one "are you sure?" window. Every delete goes through it.
//  askConfirm() resolves true only when the red button is pressed: cancel,
//  Escape, a click outside and the phone's Back button all answer "no".
// ═══════════════════════════════════════════════════════════════════

const $ = id => document.getElementById(id);
let busy = false;

export function askConfirm({ title, name = '', text = 'لا يمكن التراجع عن الحذف.', image = '', ok = 'نعم، احذف', cancel = 'إلغاء', icon = 'trash' }) {
  if (busy) return Promise.resolve(false);
  busy = true;
  return new Promise(resolve => {
    const box = $('confirm-modal'), before = document.activeElement;
    $('confirm-title').textContent  = title;
    $('confirm-name').textContent   = name;
    $('confirm-text').textContent   = text;
    $('confirm-ok').textContent     = ok;
    $('confirm-cancel').textContent = cancel;
    $('confirm-icon').setAttribute('href', `#i-${icon}`);
    $('confirm-img').hidden = !image;
    if (image) $('confirm-img').src = image; else $('confirm-img').removeAttribute('src');
    box.style.display = 'flex';
    $('confirm-cancel').focus();   // a stray Enter never deletes
    history.pushState({ overlay: 'confirm' }, '');

    let answer = false;
    const finish = () => {
      box.style.display = 'none';
      box.removeEventListener('click', click);
      document.removeEventListener('keydown', key, true);
      removeEventListener('popstate', finish);
      before?.focus?.({ preventScroll: true });
      busy = false;
      resolve(answer);
    };
    // Leave through the history entry added above, then answer.
    let leaving = false;
    const leave = yes => {
      if (leaving) return;
      leaving = true;
      answer = yes;
      history.back();
    };
    const click = e => {
      if (e.target.closest('#confirm-ok')) leave(true);
      else if (e.target === box || e.target.closest('#confirm-cancel')) leave(false);
    };
    const key = e => {
      if (e.key === 'Escape') { e.stopPropagation(); leave(false); }
      if (e.key === 'Tab') {     // keep focus inside
        e.preventDefault();
        $(document.activeElement === $('confirm-cancel') ? 'confirm-ok' : 'confirm-cancel').focus();
      }
    };
    box.addEventListener('click', click);
    document.addEventListener('keydown', key, true);
    addEventListener('popstate', finish);
  });
}
