// ═══════════════════════════════════════════════════════════════════
//  SELECT MODULE  (admin)
//  Draws a styled dropdown on top of a native <select>. The <select> keeps
//  the value and fires `change`, so the rest of the code does not know.
//  Desktop: a small menu under the button. Phone: a sheet from the bottom.
// ═══════════════════════════════════════════════════════════════════

const synced = [];
let pop, back, current = null;   // current = { sel, btn, active }

// Call after setting select.value from code (that fires no event).
export function syncSelects() { synced.forEach(sync => sync()); }

export function enhanceSelect(sel) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dd';
  btn.id = sel.id + '-dd';
  btn.setAttribute('role', 'combobox');
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = '<span></span><svg class="i" aria-hidden="true"><use href="#i-down"/></svg>';
  sel.classList.add('dd-native');
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');
  sel.after(btn);

  let last;
  const sync = () => {
    const text = sel.selectedOptions[0]?.textContent || '';
    if (text === last) return;
    last = text;
    btn.firstElementChild.textContent = text;
    btn.classList.toggle('set', sel.value !== '');
    btn.setAttribute('aria-label', `${sel.getAttribute('aria-label')}: ${text}`);
  };
  synced.push(sync);
  new MutationObserver(sync).observe(sel, { childList: true });
  sel.addEventListener('change', sync);
  sync();

  btn.addEventListener('click', () => current?.btn === btn ? close() : open(sel, btn));
  btn.addEventListener('keydown', onKey);
  btn.addEventListener('blur', close);
}

function build() {
  back = document.createElement('div');
  back.className = 'dd-back';
  pop = document.createElement('div');
  pop.className = 'dd-pop';
  pop.id = 'dd-pop';
  pop.setAttribute('role', 'listbox');
  document.body.append(back, pop);
  // Keep focus on the button, which owns the keyboard.
  [pop, back].forEach(el => el.addEventListener('mousedown', e => e.preventDefault()));
  back.addEventListener('click', close);
  pop.addEventListener('click', e => {
    const opt = e.target.closest('[role=option]');
    if (opt) choose([...pop.children].indexOf(opt));
  });
  addEventListener('resize', close);
  addEventListener('scroll', e => { if (e.target !== pop && !isSheet()) close(); }, true);
}

const isSheet = () => matchMedia('(max-width: 600px)').matches;

function open(sel, btn) {
  if (!pop) build();
  close();
  current = { sel, btn, active: sel.selectedIndex };
  pop.replaceChildren(...[...sel.options].map((o, i) => {
    const el = document.createElement('div');
    el.setAttribute('role', 'option');
    el.id = 'dd-opt-' + i;
    el.setAttribute('aria-selected', i === sel.selectedIndex);
    el.innerHTML = '<span></span><svg class="i" aria-hidden="true"><use href="#i-tick"/></svg>';
    el.firstElementChild.textContent = o.textContent;
    return el;
  }));
  pop.setAttribute('aria-label', sel.getAttribute('aria-label'));
  btn.setAttribute('aria-expanded', 'true');
  btn.setAttribute('aria-controls', 'dd-pop');
  btn.focus();

  pop.removeAttribute('style');
  if (!isSheet()) {
    const r = btn.getBoundingClientRect();
    const below = innerHeight - r.bottom - 16, above = r.top - 16;
    const up = below < 220 && above > below;
    pop.style.minWidth  = r.width + 'px';
    pop.style.maxHeight = Math.min(340, up ? above : below) + 'px';
    pop.style.right     = document.documentElement.clientWidth - r.right + 'px';
    if (up) pop.style.bottom = innerHeight - r.top + 6 + 'px';
    else    pop.style.top    = r.bottom + 6 + 'px';
  }
  pop.classList.add('open');
  back.classList.add('open');
  setActive(current.active);
}

function close() {
  if (!current) return;
  current.btn.setAttribute('aria-expanded', 'false');
  current.btn.removeAttribute('aria-activedescendant');
  pop.classList.remove('open');
  back.classList.remove('open');
  current = null;
}

function setActive(i) {
  const n = pop.children.length;
  if (!n) return;
  current.active = Math.max(0, Math.min(n - 1, i));
  [...pop.children].forEach((el, j) => el.classList.toggle('active', j === current.active));
  pop.children[current.active].scrollIntoView({ block: 'nearest' });
  current.btn.setAttribute('aria-activedescendant', 'dd-opt-' + current.active);
}

function choose(i) {
  const { sel } = current;
  const changed = sel.selectedIndex !== i;
  close();
  if (!changed) return;
  sel.selectedIndex = i;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

function onKey(e) {
  if (!current) {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); e.currentTarget.click(); }
    return;
  }
  const to = { ArrowDown: current.active + 1, ArrowUp: current.active - 1, Home: 0, End: 1e6 }[e.key];
  if (to !== undefined)                        { e.preventDefault(); setActive(to); }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(current.active); }
  else if (e.key === 'Escape')                 { e.stopPropagation(); close(); }
}
