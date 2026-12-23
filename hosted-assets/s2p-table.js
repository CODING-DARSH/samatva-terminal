/**
 * Shared helpers for Samatva S2P workspaces:
 *  - Full ~2,357 NSE market snapshot loader (cached 5 min)
 *  - Full 17-universe catalog loader from breakout-engine (cached 10 min)
 *  - Effortless horizontal table scrolling (drag + ‹ / › buttons + edge indicators)
 */
import * as D from '/data.js';

let _scanCache = null;
let _scanAt = 0;
let _uniCache = null;
let _uniAt = 0;

export async function loadFullMarketSnapshot(force = false) {
  if (!force && _scanCache && Date.now() - _scanAt < 300000) return _scanCache;
  const data = await D.api('conviction-scan');
  if (data?.rows?.length) {
    _scanCache = data;
    _scanAt = Date.now();
  }
  return data;
}

export async function loadUniverseCatalog(force = false) {
  if (!force && _uniCache && Date.now() - _uniAt < 600000) return _uniCache;
  try {
    const res = await D.api('breakout-engine', { method: 'POST', body: { action: 'baskets' } });
    if (res?.catalog?.length && res?.baskets) {
      _uniCache = res;
      _uniAt = Date.now();
      return res;
    }
  } catch {}
  return null;
}

/**
 * Adds smooth horizontal ‹ / › scroll controls + desktop mouse drag-to-scroll
 * on any .s2p-table-wrap container (works alongside table-focus.js).
 */
export function wireTableScroll(root) {
  if (!root) return;
  root.querySelectorAll('.s2p-scroll-shell').forEach((shell) => {
    const wrap = shell.querySelector('.table-wrap');
    const prev = shell.querySelector('[data-scroll-left]');
    const next = shell.querySelector('[data-scroll-right]');
    const hint = shell.querySelector('[data-scroll-hint]');
    if (!wrap) return;

    const update = () => {
      const max = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
      if (prev) prev.disabled = wrap.scrollLeft <= 2;
      if (next) next.disabled = wrap.scrollLeft >= max - 2;
      if (hint) {
        hint.textContent = max > 4
          ? `Swipe / drag sideways (${Math.round((wrap.scrollLeft / max) * 100)}%)`
          : 'All columns visible';
      }
    };

    if (prev) prev.onclick = () => wrap.scrollBy({ left: -Math.max(240, wrap.clientWidth * 0.65), behavior: 'smooth' });
    if (next) next.onclick = () => wrap.scrollBy({ left: Math.max(240, wrap.clientWidth * 0.65), behavior: 'smooth' });
    wrap.addEventListener('scroll', update, { passive: true });
    new ResizeObserver(update).observe(wrap);

    // Desktop click-and-drag horizontal pan (ignore clicks on interactive controls)
    let startX = 0, startLeft = 0, dragging = false, moved = false;
    wrap.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'touch' || ev.button !== 0) return;
      if (ev.target.closest('button, a, input, select, label')) return;
      dragging = true;
      moved = false;
      startX = ev.clientX;
      startLeft = wrap.scrollLeft;
    });
    wrap.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 4) moved = true;
      if (moved) {
        wrap.scrollLeft = startLeft - dx;
        wrap.classList.add('is-dragging');
      }
    });
    const stopDrag = () => {
      dragging = false;
      wrap.classList.remove('is-dragging');
    };
    wrap.addEventListener('pointerup', stopDrag);
    wrap.addEventListener('pointercancel', stopDrag);
    wrap.addEventListener('pointerleave', stopDrag);
    wrap.addEventListener('click', (ev) => {
      if (moved) { ev.stopPropagation(); ev.preventDefault(); moved = false; }
    }, true);

    requestAnimationFrame(update);
  });
}

export function renderScrollControls(label = '') {
  return `<div class="s2p-scroll-bar">
    <span class="s2p-meta" data-scroll-hint>${label}</span>
    <div class="s2p-scroll-btns">
      <button type="button" data-scroll-left aria-label="Scroll table left">‹ Left</button>
      <button type="button" data-scroll-right aria-label="Scroll table right">Right ›</button>
    </div>
  </div>`;
}
