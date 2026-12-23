'use strict';

// Outcomes for signals archived at publication, evaluated against completed daily bars.
// The position opens at the first regular NSE open after publication.
function evaluatePublishedSignals(history, bars, benchmark, direction = 1) {
  if (!Array.isArray(history)) return null;
  const byDate = new Map(bars.map(b => [b.d, b]));
  const sessions = benchmark.map(b => b.d);
  return [1, 7, 42].map(days => {
    const column = days === 42 ? 1 : 0;
    const trades = [];
    let lastExit = -1, wins = 0, n = 0, gains = 0, losses = 0, pending = 0, missing = 0, overlap = 0;
    for (const signal of history) {
      if (!(direction * signal.scores[column] >= 60) || (signal.scores.length >= 3 && !(signal.scores[2] >= 10))) continue;
      if (!sessions.length || (signal.session_date && sessions[0] > signal.session_date)) { missing++; continue; }
      const published = Date.parse(signal.published_at);
      const start = sessions.findIndex(date => Date.parse(date + 'T09:15:00+05:30') > published);
      if (start < 0) { pending++; continue; }
      if (start <= lastExit) { overlap++; continue; }
      lastExit = start + days - 1;
      if (lastExit >= sessions.length) { pending++; continue; }
      const window = sessions.slice(start, start + days).map(date => byDate.get(date));
      if (window.some((b,i) => !b || !(b.o > 0 && b.c > 0 && b.l > 0 && b.h >= Math.max(b.o,b.c) && b.l <= Math.min(b.o,b.c)) || (i && !(b.factor > 0)))) { missing++; continue; }
      let shares = 1, adverse = 0;
      const entry = window[0].o;
      for (const [i,b] of window.entries()) {
        if (i) shares *= b.factor;
        const extreme = direction === 1 ? b.l : b.h;
        adverse = Math.max(adverse, -direction * (shares * extreme / entry - 1) * 100);
      }
      const gross = direction * (shares * window.at(-1).c / entry - 1) * 100;
      const net = gross - 0.5;
      trades.push({ gross, adverse, aligned: direction*signal.scores[1-column]>=25, turnover: signal.scores[2] });
      n++;
      if (net > 0) { wins++; gains += net; } else losses -= net;
    }
    const p = n ? wins / n : 0;
    const lower = n ? (p + 1.96**2/(2*n) - 1.96*Math.sqrt(p*(1-p)/n + 1.96**2/(4*n*n))) / (1+1.96**2/n) : 0;
    const pf = losses > 0 ? gains / losses : null;
    const scenarios = [
      { order: 0, fee: 0.5 },
      { order: 100000, fee: 0.25 },
      { order: 1000000, fee: 0.50 },
    ].map(({ order, fee }) => {
      let equity = 1, peak = 1, drawdown = 0, positive = 0, negative = 0, largest = 0, count = 0, winners = 0;
      for (const { gross, turnover } of trades) {
        if (order && !(turnover > 0)) continue;
        const participation = order ? order / (turnover * 1e7) : 0;
        const result = gross - fee - 2 * Math.sqrt(participation);
        count++;
        if (result > 0) { winners++; positive += result; largest = Math.max(largest, result); }
        else negative -= result;
        equity *= Math.max(0, 1 + result / 100);
        peak = Math.max(peak, equity);
        drawdown = Math.max(drawdown, 100 * (1 - equity / peak));
      }
      return { order, fee, count, winRate: count ? 100*winners/count : null,
        profitFactor: negative ? positive/negative : null, drawdown: count ? drawdown : null,
        winnerShare: positive ? 100*largest/positive : null, mean: count ? (positive-negative)/count : null };
    });
    // A recent period and a doubled cost assumption challenge fragile full-history results.
    const recent = trades.slice(n-Math.ceil(n/3));
    const stress = recent.map(t=>t.gross-1);
    const stressGain = stress.reduce((a,b)=>a+Math.max(0,b),0);
    const stressLoss = stress.reduce((a,b)=>a+Math.max(0,-b),0);
    const stressPF = stressLoss ? stressGain/stressLoss : null;
    const recentPass = recent.length >= 10 && stressGain>0 && stressGain >= 1.5*stressLoss &&
      stressGain-Math.max(0,...stress)>stressLoss;
    const worstAdversePct = n ? Math.max(...trades.map(t=>t.adverse)) : null;
    const aligned = trades.filter(t=>t.aligned);
    const positive = aligned.reduce((v,t)=>v+Math.max(0,t.gross-0.5),0);
    const negative = aligned.reduce((v,t)=>v+Math.max(0,0.5-t.gross),0);
    return { days, direction, worstAdversePct, recentN:recent.length, stressPF, recentPass,
      alignedN:aligned.length,alignedPF:negative ? positive/negative : null,
      scenarios, n, pending, missing, overlap, winRate: n ? 100*p : null, profitFactor: pf,
      meanNetPct: n ? (gains-losses)/n : null,
      supported: n >= 30 && lower > 0.5 && pf !== null && pf >= 1.5 && recentPass && missing === 0 };
  });
}
module.exports = { evaluatePublishedSignals };
