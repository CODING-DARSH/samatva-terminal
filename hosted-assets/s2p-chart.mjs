/**
 * Lightweight, rock-solid interactive hollow-candle chart for S2P Plan & Chart.
 * Draws EMA20, Pivot 20D, Hard Stop, 10D Low (L10), and optional 3xATR14 directly
 * on the candles with hover/touch OHLC crosshair, wheel/button zoom, and drag-pan.
 * Uses Samatva theme CSS tokens for all 5 themes (Dusk, Black, Aurora, Light, Paper).
 */
import { emaSeries, fin } from './s2p-engine.mjs';

const fmtPx = (v) => (fin(v) ? '₹' + v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—');

export function mountS2PChart(host, rawBars, { symbol = '', levels = null, trailMode = 'L10' } = {}) {
  const bars = (rawBars || []).filter((b) => b && fin(b.o) && fin(b.h) && fin(b.l) && fin(b.c) && b.c > 0 && b.h >= b.l);
  if (bars.length < 2) {
    host.innerHTML = '<div class="empty">Not enough daily candles to draw chart.</div>';
    return () => {};
  }

  const closes = bars.map((b) => b.c);
  const ema20 = emaSeries(closes, 20);
  let activeTrailMode = trailMode || 'L10';
  let span = Math.min(120, bars.length);
  let end = bars.length - 1;
  let hoverIdx = null;
  let drag = null;
  let disposed = false;

  host.innerHTML = `
    <div class="s2pc-wrap">
      <div class="s2pc-head">
        <div class="s2pc-ohlc" data-ohlc>Hover or touch chart for OHLCV &amp; date</div>
        <div class="s2pc-zoom" role="group" aria-label="Chart range">
          <button type="button" data-span="40">40D</button>
          <button type="button" data-span="80">80D</button>
          <button type="button" data-span="120" aria-pressed="true">120D</button>
          <button type="button" data-span="250">1Y</button>
          <button type="button" data-span="fit">All</button>
        </div>
      </div>
      <div class="s2pc-stage">
        <canvas class="s2pc-canvas" aria-label="${symbol} S2P daily candle chart"></canvas>
      </div>
      <div class="s2pc-foot">
        <button type="button" data-pan="-20" aria-label="Pan earlier">‹ Earlier</button>
        <input type="range" min="0" max="${Math.max(0, bars.length - 1)}" value="${end}" data-pos aria-label="Chart window position">
        <button type="button" data-pan="20" aria-label="Pan later">Later ›</button>
      </div>
    </div>`;

  const canvas = host.querySelector('.s2pc-canvas');
  const stage = host.querySelector('.s2pc-stage');
  const ohlcEl = host.querySelector('[data-ohlc]');
  const slider = host.querySelector('[data-pos]');
  const ctx = canvas.getContext('2d');

  function palette() {
    const cs = getComputedStyle(document.documentElement);
    const v = (k, d) => cs.getPropertyValue(k).trim() || d;
    return {
      bg: v('--chart-bg', '#11161f'),
      grid: v('--chart-grid', 'rgba(148,163,184,0.10)'),
      text: v('--chart-text', '#94a3b8'),
      bull: v('--ab-bull', '#22c55e'),
      bear: v('--ab-bear', '#ef4444'),
      accent: v('--ab-accent', '#38bdf8'),
      warn: v('--ab-warn', '#f59e0b'),
      ink: v('--ab-ink-primary', '#f1f5f9'),
      ema: '#a78bfa',
    };
  }

  function updateCaption(idx) {
    const b = bars[idx ?? bars.length - 1];
    if (!b) return;
    const chg = idx > 0 ? ((b.c / bars[idx - 1].c) - 1) * 100 : (bars.length > 1 && b === bars[bars.length - 1] ? ((b.c / bars[bars.length - 2].c) - 1) * 100 : 0);
    const clr = chg > 0 ? 'positive' : chg < 0 ? 'negative' : '';
    const dStr = b.day || new Date(b.t + 19800000).toISOString().slice(0, 10);
    const e20 = ema20[idx ?? bars.length - 1];
    const volStr = fin(b.v) && b.v > 0 ? ` · Vol ${Math.round(b.v).toLocaleString('en-IN')}` : '';
    ohlcEl.innerHTML = `<strong>${dStr}</strong> · O ${fmtPx(b.o)} H ${fmtPx(b.h)} L ${fmtPx(b.l)} C <strong class="${clr}">${fmtPx(b.c)} (${chg > 0 ? '+' : ''}${chg.toFixed(2)}%)</strong>${fin(e20) ? ` · EMA20 ${fmtPx(e20)}` : ''}${volStr}`;
  }

  function draw() {
    if (disposed || !ctx) return;
    const pal = palette();
    const w = Math.max(260, Math.floor(stage.clientWidth || host.clientWidth || 640));
    const h = window.innerWidth <= 640 ? 310 : 390;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);

    const padL = 8, padR = 76, padT = 18, padB = 24;
    const volH = 52;
    const plotW = Math.max(100, w - padL - padR);
    const priceH = Math.max(120, h - padT - padB - volH - 12);
    const volTop = padT + priceH + 10;

    span = Math.max(15, Math.min(bars.length, span));
    end = Math.max(span - 1, Math.min(bars.length - 1, Math.round(end)));
    const start = Math.max(0, end - span + 1);
    const slice = bars.slice(start, end + 1);
    slider.value = String(end);

    let lo = Infinity, hi = -Infinity, maxVol = 0;
    for (let k = 0; k < slice.length; k++) {
      const b = slice[k];
      if (b.l < lo) lo = b.l;
      if (b.h > hi) hi = b.h;
      const e = ema20[start + k];
      if (fin(e)) { lo = Math.min(lo, e); hi = Math.max(hi, e); }
      if (fin(b.v) && b.v > maxVol) maxVol = b.v;
    }

    // Keep nearby S2P reference lines inside Y-range (ignore outliers >35% away)
    const lvList = [];
    if (levels && end >= bars.length - 6) {
      const mid = slice[slice.length - 1].c;
      const cand = [
        { price: levels.pivot20, color: pal.accent, label: 'Pivot', dash: [5, 4] },
        { price: levels.l10Trail, color: pal.bull, label: 'L10 Trail', dash: [] },
        { price: levels.hardStop, color: pal.bear, label: 'Stop', dash: [] },
      ];
      if (activeTrailMode === 'ATR3' && fin(levels.atr3Trail)) {
        cand.push({ price: levels.atr3Trail, color: pal.warn, label: '3×ATR', dash: [3, 3] });
      }
      for (const item of cand) {
        if (fin(item.price) && item.price > 0) {
          lvList.push(item);
          if (Math.abs(item.price - mid) / mid < 0.35) {
            lo = Math.min(lo, item.price);
            hi = Math.max(hi, item.price);
          }
        }
      }
    }

    const pad = (hi - lo) * 0.08 || Math.max(1, lo * 0.02);
    lo -= pad; hi += pad;
    const xOf = (k) => padL + ((k + 0.5) / slice.length) * plotW;
    const yOf = (p) => padT + ((hi - p) / Math.max(1e-9, hi - lo)) * priceH;

    // Horizontal grid & right price ticks
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = pal.text;
    ctx.font = '11px InterVar, PlexSans, system-ui, sans-serif';
    ctx.textAlign = 'left';
    for (let i = 0; i <= 5; i++) {
      const p = lo + ((hi - lo) * i) / 5;
      const y = Math.round(yOf(p)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
      ctx.fillText(p.toLocaleString('en-IN', { maximumFractionDigits: p >= 1000 ? 0 : 1 }), padL + plotW + 6, y + 3.5);
    }

    // X-axis date ticks
    ctx.textAlign = 'center';
    const xSteps = Math.min(5, Math.max(2, Math.floor(plotW / 110)));
    for (let i = 0; i < xSteps; i++) {
      const k = Math.min(slice.length - 1, Math.round((i / (xSteps - 1)) * (slice.length - 1)));
      const d = (slice[k].day || '').slice(2); // YY-MM-DD
      ctx.fillText(d, xOf(k), h - 7);
    }

    // S2P level lines (drawn behind candles cleanly)
    const usedTagY = [];
    for (const item of lvList) {
      if (item.price < lo || item.price > hi) continue;
      const y = Math.round(yOf(item.price)) + 0.5;
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = item.dash.length ? 1.2 : 1.5;
      ctx.setLineDash(item.dash);
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
      ctx.restore();

      // Right-axis pill (avoid vertical overlap)
      let ty = y;
      for (const prev of usedTagY) if (Math.abs(ty - prev) < 16) ty = prev + 16;
      usedTagY.push(ty);
      ctx.fillStyle = item.color;
      ctx.fillRect(padL + plotW + 2, ty - 8, padR - 4, 15);
      ctx.fillStyle = '#071018';
      ctx.font = 'bold 10px InterVar, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(item.price >= 1000 ? item.price.toFixed(0) : item.price.toFixed(1), padL + plotW + 6, ty + 3.5);
    }

    // Volume bars
    if (maxVol > 0) {
      const bw = Math.max(1.5, Math.min(10, (plotW / slice.length) * 0.65));
      for (let k = 0; k < slice.length; k++) {
        const b = slice[k];
        if (!fin(b.v) || b.v <= 0) continue;
        const vh = Math.max(1, (b.v / maxVol) * volH);
        const bx = xOf(k) - bw / 2;
        ctx.fillStyle = b.c >= b.o ? pal.bull : pal.bear;
        ctx.globalAlpha = 0.35;
        ctx.fillRect(bx, volTop + volH - vh, bw, vh);
      }
      ctx.globalAlpha = 1;
    }

    // Hollow rising & falling candles (user's exact chart preference!)
    const cw = Math.max(2, Math.min(11, (plotW / slice.length) * 0.68));
    for (let k = 0; k < slice.length; k++) {
      const b = slice[k];
      const cx = Math.round(xOf(k)) + 0.5;
      const col = b.c >= b.o ? pal.bull : pal.bear;
      const yH = yOf(b.h), yL = yOf(b.l);
      const yO = yOf(b.o), yC = yOf(b.c);
      const topB = Math.min(yO, yC);
      const botB = Math.max(yO, yC);
      const bh = Math.max(1.5, botB - topB);

      ctx.strokeStyle = col;
      ctx.lineWidth = 1.25;
      // Upper wick
      ctx.beginPath(); ctx.moveTo(cx, yH); ctx.lineTo(cx, topB); ctx.stroke();
      // Lower wick
      ctx.beginPath(); ctx.moveTo(cx, botB); ctx.lineTo(cx, yL); ctx.stroke();
      // Hollow body filled with background
      ctx.fillStyle = pal.bg;
      ctx.fillRect(cx - cw / 2, topB, cw, bh);
      ctx.strokeRect(cx - cw / 2, topB, cw, bh);
    }

    // EMA 20 line
    ctx.save();
    ctx.strokeStyle = pal.ema;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    let started = false;
    for (let k = 0; k < slice.length; k++) {
      const e = ema20[start + k];
      if (!fin(e)) continue;
      const px = xOf(k), py = yOf(e);
      if (!started) { ctx.moveTo(px, py); started = true; }
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Crosshair on hover / touch
    if (hoverIdx !== null && hoverIdx >= start && hoverIdx <= end) {
      const k = hoverIdx - start;
      const hx = Math.round(xOf(k)) + 0.5;
      ctx.save();
      ctx.strokeStyle = pal.text;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, volTop + volH); ctx.stroke();
      ctx.restore();
    }
    updateCaption(hoverIdx);
  }

  function idxAtClientX(clientX) {
    const rect = canvas.getBoundingClientRect();
    const padL = 8, padR = 76;
    const plotW = Math.max(100, rect.width - padL - padR);
    const start = Math.max(0, end - span + 1);
    const rel = (clientX - rect.left - padL) / plotW;
    const k = Math.max(0, Math.min(end - start, Math.floor(rel * (end - start + 1))));
    return start + k;
  }

  canvas.addEventListener('pointerdown', (ev) => {
    drag = { x: ev.clientX, end0: end };
    hoverIdx = idxAtClientX(ev.clientX);
    draw();
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (drag && ev.buttons) {
      const rect = canvas.getBoundingClientRect();
      const plotW = Math.max(100, rect.width - 84);
      const deltaBars = Math.round(((drag.x - ev.clientX) / plotW) * span);
      end = Math.max(span - 1, Math.min(bars.length - 1, drag.end0 + deltaBars));
    }
    hoverIdx = idxAtClientX(ev.clientX);
    draw();
  });
  window.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { hoverIdx = null; draw(); });
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const factor = ev.deltaY > 0 ? 1.18 : 0.85;
    span = Math.max(20, Math.min(bars.length, Math.round(span * factor)));
    draw();
  }, { passive: false });

  slider.oninput = () => { end = Number(slider.value); draw(); };
  host.querySelectorAll('[data-pan]').forEach((b) => {
    b.onclick = () => { end = Math.max(span - 1, Math.min(bars.length - 1, end + Number(b.dataset.pan))); draw(); };
  });
  host.querySelectorAll('[data-span]').forEach((b) => {
    b.onclick = () => {
      span = b.dataset.span === 'fit' ? bars.length : Math.min(bars.length, Number(b.dataset.span));
      end = bars.length - 1;
      host.querySelectorAll('[data-span]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      draw();
    };
  });

  const ro = new ResizeObserver(() => draw());
  ro.observe(stage);
  const onTheme = () => draw();
  window.addEventListener('aether-theme', onTheme);
  draw();

  const dispose = () => {
    disposed = true;
    ro.disconnect();
    window.removeEventListener('aether-theme', onTheme);
  };
  dispose.setTrailMode = (m) => { activeTrailMode = m || 'L10'; draw(); };
  return dispose;
}
