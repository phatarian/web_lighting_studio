/** Header dropdown menus (Add, Scene / Project): click to open, click outside / Esc / choosing an item closes. */
export function initMenus() {
  const menus = [...document.querySelectorAll('.menu')];
  const closeAll = except => menus.forEach(m => { if (m !== except) m.classList.remove('open'); });
  for (const m of menus) {
    m.querySelector(':scope > button').onclick = e => { e.stopPropagation(); closeAll(m); m.classList.toggle('open'); };
    m.querySelector('.popover').addEventListener('click', e => { if (e.target.closest('button:not(.dis)')) m.classList.remove('open'); });
  }
  document.addEventListener('click', e => { if (!e.target.closest('.menu')) closeAll(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
}
