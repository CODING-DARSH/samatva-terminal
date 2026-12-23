/**
 * EQUORA — Canvas Chart Demonstration Blueprint Renderer
 * Renders statistical Breakout / Pullback zones directly on quant-chart.js:
 *   - VCP Contraction Coil / Base Envelope
 *   - Pivot Resistance & Structural Support anchors
 *   - Action Entry Zone [Floor .. Trigger .. Cap]
 *   - Statistical Stop-Loss Risk Zone & Target 1 / Target 2 Reward Zones
 *   - Future Horizon GJR-t / YZ P10-P90 Projection Cone in right gutter
 *   - Candle Action Callouts & Historical Walk-Forward Signal Markers
 */

const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const fmtPx = (x, cur = 'INR') => {
  if (!fin(x)) return '—';
  const sym = cur === 'USD' ? '$' : '₹';
  return sym + x.toLocaleString(cur === 'USD' ? 'en-US' : 'en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const fmtNum = (x, d = 1) => (fin(x) ? x.toFixed(d) : '—');

export function drawBlueprintOverlay(ctx, bp, {
  data,
  start,
  times,
  x,
  y,
  left,
  right,
  width,
  futureCols,
  top,
  priceH,
  colors,
  tokens,
  drawingLabels,
}) {
  if (!bp || !bp.levels || !data?.length) return;
  const lv = bp.levels;
  const sz = bp.sizingSummary || {};

  const isLight = document.documentElement.dataset.theme === 'light' || document.documentElement.dataset.theme === 'paper';
  const colBull = colors.up || '#22C55E';
  const colBear = colors.down || '#E8687D';
  const colAccent = tokens.ink || '#D9B76F';
  const colBlue = isLight ? '#64748B' : '#94A3B8';

  const alphaFill = (hex, a) => {
    const clean = String(hex || '').replace('#', '');
    if (clean.length === 6) {
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      return `rgba(${r},${g},${b},${a})`;
    }
    return hex;
  };

  const lastDataIdx = data.length - 1;
  const nowX = x(lastDataIdx) + (width / (data.length + (futureCols || 0))) * 0.5;
  const forecastEndX = right;
  const hasForecastSpace = futureCols > 0 && forecastEndX - nowX > 28;
  const zoneLeft = Math.max(left, x(Math.max(0, lastDataIdx - 22)));
  const clampY = (px) => Math.max(top, Math.min(top + priceH, y(px)));

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, priceH);
  ctx.clip();

  // Collision-free 2D box tracker so pills, callouts, and banners never overlap on any viewport width
  const occupied = [];
  const overlapsAny = (x0, y0, w0, h0) => occupied.some((b) => !(
    x0 + w0 + 4 <= b.x ||
    b.x + b.w + 4 <= x0 ||
    y0 + h0 + 3 <= b.y ||
    b.y + b.h + 3 <= y0
  ));
  const placeRect = (prefX, prefY, w0, h0, extraX = null) => {
    const minX = left + 4;
    const maxX = Math.max(minX, right - w0 - 4);
    const minY = top + 4;
    const maxY = Math.max(minY, top + priceH - h0 - 4);
    const clampX = (vx) => Math.max(minX, Math.min(maxX, vx));
    const clampY0 = (vy) => Math.max(minY, Math.min(maxY, vy));
    const xCandidates = extraX != null ? [clampX(prefX), clampX(extraX)] : [clampX(prefX)];
    const dyOffsets = [0, 18, -18, 36, -36, 54, -54];
    for (const xc of xCandidates) {
      for (const dy of dyOffsets) {
        const yc = clampY0(prefY + dy);
        if (!overlapsAny(xc, yc, w0, h0)) {
          occupied.push({ x: xc, y: yc, w: w0, h: h0 });
          return { x: xc, y: yc };
        }
      }
    }
    const fx = clampX(prefX), fy = clampY0(prefY);
    occupied.push({ x: fx, y: fy, w: w0, h: h0 });
    return { x: fx, y: fy };
  };

  // Reserve HUD box bounds early so level pills & callouts stay clear of top-left HUD
  const verdictCol = bp.verdict.startsWith('ACTIONABLE') ? colBull : bp.verdict === 'NO_TRADE_GATED' ? colBear : colAccent;
  const hudTitle = `${bp.symbol} · ${bp.verdict.replace(/_/g, ' ')}`;
  const hudSub = `${sz.shares || 0} sh · R:R ${fin(sz.netRR_T2) ? sz.netRR_T2.toFixed(2) + '×' : '—'} · P(T1)=${fin(sz.pT1First) ? (sz.pT1First * 100).toFixed(0) + '%' : '—'} · P(SL)=${fin(sz.pSlFirst) ? (sz.pSlFirst * 100).toFixed(0) + '%' : '—'}`;
  ctx.font = `600 11px ${tokens.fontFamily}`;
  const w1 = ctx.measureText(hudTitle).width;
  ctx.font = `500 10px ${tokens.fontFamily}`;
  const w2 = ctx.measureText(hudSub).width;
  const hudW = Math.min(width - 16, Math.max(w1, w2) + 22);
  occupied.push({ x: left + 6, y: top + 6, w: hudW, h: 38 });

  // 1. VCP Consolidation Coil / Base Envelope across recent base bars
  if (bp.coilBox && fin(bp.coilBox.high) && fin(bp.coilBox.low)) {
    const rawFrom = times.get(bp.coilBox.fromTime);
    const fromCol = rawFrom != null ? Math.max(0, rawFrom - start) : Math.max(0, lastDataIdx - 32);
    if (fromCol < data.length) {
      const bx0 = Math.max(left, x(fromCol));
      const bx1 = Math.min(nowX, x(lastDataIdx));
      const by0 = clampY(bp.coilBox.high);
      const by1 = clampY(bp.coilBox.low);
      if (bx1 > bx0 && by1 > by0) {
        ctx.fillStyle = alphaFill(colBlue, isLight ? 0.06 : 0.075);
        ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
        ctx.strokeStyle = alphaFill(colBlue, 0.38);
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(bx0, by0, bx1 - bx0, by1 - by0);
        ctx.setLineDash([]);
        ctx.fillStyle = alphaFill(colBlue, 0.92);
        ctx.font = `600 9.5px ${tokens.fontFamily}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const coilLbl = 'VCP BASE ENVELOPE';
        const cw = ctx.measureText(coilLbl).width + 6;
        const cPos = placeRect(bx0 + 6, Math.max(by0 + 5, by1 - 15), cw, 13, left + 8);
        ctx.fillText(coilLbl, cPos.x, cPos.y);
      }
    }
  }

  // 2. Shaded Reward Zone (EntryCap -> Target2), Action Entry Band (EntryFloor -> EntryCap), Stop Risk Zone (Stop -> EntryFloor)
  const yT2 = y(lv.target2);
  const yT1 = y(lv.target1);
  const yCap = y(lv.entryCap);
  const yTrig = y(lv.entryTrigger);
  const yFloor = y(lv.entryFloor);
  const ySL = y(lv.stopLoss);

  const fillBand = (ya, yb, color, op) => {
    const y0 = Math.max(top, Math.min(ya, yb));
    const y1 = Math.min(top + priceH, Math.max(ya, yb));
    if (y1 <= y0) return;
    ctx.fillStyle = alphaFill(color, op);
    ctx.fillRect(zoneLeft, y0, right - zoneLeft, y1 - y0);
  };

  fillBand(yT2, yCap, colBull, isLight ? 0.08 : 0.09);
  fillBand(yCap, yFloor, colAccent, isLight ? 0.16 : 0.14);
  fillBand(yFloor, ySL, colBear, isLight ? 0.09 : 0.10);

  // 3. Future Horizon Forecast Divider & GJR-t / YZ P10-P90 Cone
  if (hasForecastSpace) {
    ctx.strokeStyle = alphaFill(colors.text, 0.35);
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(nowX, top);
    ctx.lineTo(nowX, top + priceH);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `600 9.5px ${tokens.fontFamily}`;
    const fLbl = `+${bp.horizon}S FORECAST`;
    const fw = ctx.measureText(fLbl).width + 10;
    const fPos = placeRect(nowX + 5, top + 5, fw, 15, right - fw - 4);
    ctx.fillStyle = isLight ? 'rgba(255,255,255,0.88)' : 'rgba(11,16,24,0.84)';
    ctx.fillRect(fPos.x, fPos.y, fw, 15);
    ctx.fillStyle = alphaFill(colors.text, 0.85);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fLbl, fPos.x + 5, fPos.y + 7.5);

    const conePts = bp.projectionCone?.points;
    if (Array.isArray(conePts) && conePts.length > 1) {
      const m = conePts.length - 1;
      const fx = (d) => nowX + (d / m) * (forecastEndX - nowX - 6);
      const drawPoly = (loKey, hiKey, fillOp) => {
        ctx.fillStyle = alphaFill(colBlue, fillOp);
        ctx.beginPath();
        conePts.forEach((p, idx) => {
          const px = fx(idx), py = clampY(p[hiKey]);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        for (let idx = m; idx >= 0; idx--) {
          ctx.lineTo(fx(idx), clampY(conePts[idx][loKey]));
        }
        ctx.closePath();
        ctx.fill();
      };
      drawPoly('p10', 'p90', isLight ? 0.14 : 0.15);
      drawPoly('p25', 'p75', isLight ? 0.22 : 0.20);

      // Median P50 curve
      ctx.strokeStyle = colBlue;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 2]);
      ctx.beginPath();
      conePts.forEach((p, idx) => {
        const px = fx(idx), py = clampY(p.p50);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 4. Crisp Horizontal Demonstration Lines + Non-Overlapping Pill Labels on Canvas
  const drawLevelLine = (px, color, dash, lineW, tagText, axisText, alignOffset = 0, preferLeftAnchor = false) => {
    if (!fin(px)) return;
    const yy = y(px);
    if (yy < top - 4 || yy > top + priceH + 4) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineW;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(zoneLeft, yy);
    ctx.lineTo(right, yy);
    ctx.stroke();
    ctx.restore();

    if (axisText && drawingLabels) {
      drawingLabels.push({ y: yy, text: axisText, color, priority: 3 });
    }
    if (tagText) {
      ctx.save();
      ctx.font = `600 10px ${tokens.fontFamily}`;
      const tw = ctx.measureText(tagText).width + 12;
      const rightAnchorX = Math.max(zoneLeft + 4, right - tw - 6);
      const leftAnchorX = Math.max(left + 6, Math.min(nowX - tw - 10, zoneLeft));
      const prefX = preferLeftAnchor ? leftAnchorX : rightAnchorX;
      const altX = preferLeftAnchor ? rightAnchorX : leftAnchorX;
      const pos = placeRect(prefX, yy + alignOffset - 8.5, tw, 17, altX);
      ctx.fillStyle = isLight ? 'rgba(255,255,255,0.94)' : 'rgba(11,16,24,0.90)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.fillRect(pos.x, pos.y, tw, 17);
      ctx.strokeRect(pos.x + 0.5, pos.y + 0.5, tw - 1, 16);
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, pos.x + 6, pos.y + 8.5);
      ctx.restore();
    }
  };

  if (fin(lv.pivotResistance)) {
    drawLevelLine(lv.pivotResistance, alphaFill(colors.text, 0.55), [2, 4], 1, null, null);
  }
  if (fin(lv.trailStop) && Math.abs(lv.trailStop - lv.stopLoss) / lv.stopLoss > 0.004) {
    drawLevelLine(lv.trailStop, alphaFill(colBear, 0.55), [2, 4], 1, null, null);
  }

  const cur = bp.currency || (String(bp.symbol || '').endsWith('.US') ? 'USD' : 'INR');
  const fmtInr = (v) => fmtPx(v, cur);
  const t2Pct = bp.levels.planEntry > 0 ? ((lv.target2 / bp.levels.planEntry - 1) * 100) : null;
  const t1Pct = bp.levels.planEntry > 0 ? ((lv.target1 / bp.levels.planEntry - 1) * 100) : null;
  const slPct = bp.levels.planEntry > 0 ? ((lv.planEntry - lv.stopLoss) / lv.planEntry) * 100 : null;

  drawLevelLine(
    lv.target2,
    colBull,
    [],
    1.8,
    `T2 ${fmtInr(lv.target2)} (+${fmtNum(t2Pct)}%${fin(sz.pT2First) ? ' · P ' + (sz.pT2First * 100).toFixed(0) + '%' : ''})`,
    `T2 ${lv.target2.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
    11,
    false
  );
  drawLevelLine(
    lv.target1,
    colBull,
    [5, 3],
    1.35,
    `T1 ${fmtInr(lv.target1)} (+${fmtNum(t1Pct)}%${fin(sz.pT1First) ? ' · P ' + (sz.pT1First * 100).toFixed(0) + '%' : ''})`,
    `T1 ${lv.target1.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
    -11,
    false
  );
  drawLevelLine(
    lv.entryCap,
    alphaFill(colAccent, 0.72),
    [3, 3],
    1,
    null,
    null
  );
  drawLevelLine(
    lv.entryTrigger,
    colAccent,
    [],
    2.0,
    `ENTRY ${fmtInr(lv.entryTrigger)} [${fmtNum(lv.entryFloor, 1)}–${fmtNum(lv.entryCap, 1)}]`,
    `ENTRY ${lv.entryTrigger.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
    -12,
    true
  );
  drawLevelLine(
    lv.stopLoss,
    colBear,
    [],
    1.8,
    `SL ${fmtInr(lv.stopLoss)} (-${fmtNum(slPct)}%${fin(sz.shares) ? ' · ' + sz.shares + ' sh' : ''})`,
    `SL ${lv.stopLoss.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
    11,
    false
  );

  // 5. Candle Setup Callouts & Historical Walk-Forward Dots
  for (const hm of bp.historicalMarkers || []) {
    const rawIdx = times.get(hm.time);
    if (rawIdx == null) continue;
    const localIdx = rawIdx - start;
    if (localIdx < 0 || localIdx >= data.length) continue;
    const b = data[localIdx];
    const cx = x(localIdx);
    const cy = Math.min(top + priceH - 8, y(b.l) + 10);
    const col = hm.outcome === 'TARGET_2' ? colBull : hm.outcome === 'STOP' ? colBear : colAccent;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx - 4, cy + 3);
    ctx.lineTo(cx + 4, cy + 3);
    ctx.closePath();
    ctx.fill();
  }

  for (const c of bp.callouts || []) {
    const rawIdx = times.get(c.time);
    if (rawIdx == null) continue;
    const localIdx = rawIdx - start;
    if (localIdx < 0 || localIdx >= data.length) continue;
    const cx = x(localIdx);
    const cy = clampY(c.price);
    const col = c.kind === 'COIL' ? colBull : colAccent;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `600 9.5px ${tokens.fontFamily}`;
    const tw = ctx.measureText(c.text).width + 8;
    const pos = placeRect(cx - tw / 2, cy - 23, tw, 14, zoneLeft + 4);
    ctx.fillStyle = isLight ? 'rgba(255,255,255,0.92)' : 'rgba(11,16,24,0.88)';
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.fillRect(pos.x, pos.y, tw, 14);
    ctx.strokeRect(pos.x + 0.5, pos.y + 0.5, tw - 1, 13);
    ctx.fillStyle = col;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(c.text, pos.x + 4, pos.y + 7);
  }

  // 6. Top-Left Translucent Trade Action Demonstration HUD inside Canvas
  ctx.fillStyle = isLight ? 'rgba(255,255,255,0.94)' : 'rgba(11,16,24,0.90)';
  ctx.strokeStyle = alphaFill(verdictCol, 0.7);
  ctx.lineWidth = 1;
  ctx.fillRect(left + 6, top + 6, hudW, 36);
  ctx.strokeRect(left + 6.5, top + 6.5, hudW - 1, 35);
  ctx.fillStyle = verdictCol;
  ctx.fillRect(left + 6, top + 6, 3.5, 36);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `600 11px ${tokens.fontFamily}`;
  ctx.fillText(hudTitle, left + 15, top + 10);
  ctx.fillStyle = colors.text;
  ctx.font = `500 10px ${tokens.fontFamily}`;
  ctx.fillText(hudSub, left + 15, top + 25);

  ctx.restore();
}
