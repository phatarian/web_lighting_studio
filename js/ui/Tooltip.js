import { el } from '../utils/Helpers.js';

/** One fixed-position tooltip for every [data-tip] element (works inside scrolling side panels). */
export function initTooltips() {
  const tip = el('div', 'tooltip'); document.body.append(tip);
  const hide = () => { tip.style.display = 'none'; };
  document.addEventListener('mouseover', e => {
    const t = e.target.closest?.('[data-tip]'); if (!t) { hide(); return; }
    tip.textContent = t.dataset.tip; tip.style.display = 'block';
    const r = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(6, Math.min(r.left, innerWidth - w - 8)) + 'px';
    tip.style.top = (r.bottom + h + 10 > innerHeight ? Math.max(6, r.top - h - 6) : r.bottom + 6) + 'px';
  });
  document.addEventListener('scroll', hide, true);
}
