'use strict';
// Paper trading only: no exchange keys, no order endpoints. Spot, long only, no leverage.
const FEE = 0.001, SLIP = 0.0005, RISK = 0.02, DAY_LIMIT = 0.03, START_CASH = 1000, H4 = 4 * 3600e3;

function ema(a, n) { const k = 2 / (n + 1), r = []; a.forEach((v, i) => r.push(i ? v * k + r[i - 1] * (1 - k) : v)); return r; }
function rsi(a, n = 14) {
  let u = 0, d = 0; const r = [NaN];
  for (let i = 1; i < a.length; i++) {
    const x = a[i] - a[i - 1], up = Math.max(x, 0), dn = Math.max(-x, 0);
    if (i === 1) { u = up; d = dn; } else { u += (up - u) / n; d += (dn - d) / n; }
    r.push(d === 0 ? 100 : 100 - 100 / (1 + u / d));
  }
  return r;
}
// Max/min of the n candles BEFORE i (no look-ahead).
function prev(a, n, f) { return a.map((_, i) => i < n ? NaN : f(...a.slice(i - n, i))); }

const STRATS = {
  TrendBreakout: { title: 'Пробой максимума', stop: 0.08, make(c) {
    const cl = c.map(x => x.c), e = ema(cl, 200), hh = prev(c.map(x => x.h), 20, Math.max), ll = prev(c.map(x => x.l), 10, Math.min);
    return i => ({ enter: cl[i] > hh[i] && cl[i] > e[i], exit: cl[i] < ll[i] }); } },
  RsiDip: { title: 'Покупка просадки (RSI)', stop: 0.06, make(c) {
    const cl = c.map(x => x.c), e = ema(cl, 200), r = rsi(cl);
    return i => ({ enter: r[i] < 30 && cl[i] > e[i], exit: r[i] > 55 }); } },
  EmaCross: { title: 'Пересечение EMA 20/50', stop: 0.08, make(c) {
    const cl = c.map(x => x.c), a = ema(cl, 20), b = ema(cl, 50), e = ema(cl, 200);
    return i => ({ enter: i > 0 && a[i] > b[i] && a[i - 1] <= b[i - 1] && cl[i] > e[i], exit: i > 0 && a[i] < b[i] && a[i - 1] >= b[i - 1] }); } },
};

// data: {PAIR: [{t,o,h,l,c}]}. Signals come from a CLOSED candle and fill at the next open.
function simulate(data, name, from, to, now = Date.now()) {
  const S = STRATS[name], pairs = Object.keys(data), sig = {}, idx = {}, pos = {}, last = {}, trades = [];
  for (const p of pairs) { sig[p] = S.make(data[p]); idx[p] = new Map(data[p].map((x, i) => [x.t, i])); }
  const times = [...new Set(pairs.flatMap(p => data[p].map(x => x.t)))].filter(t => t >= from && t < to).sort((a, b) => a - b);
  let cash = START_CASH, peak = START_CASH, dd = 0, day = null, dayEq = START_CASH;
  const equity = () => cash + pairs.reduce((s, p) => s + (pos[p] ? pos[p].qty * last[p] : 0), 0);
  const close = (p, price, t, why) => {
    const x = pos[p], px = price * (1 - SLIP), got = x.qty * px * (1 - FEE);
    cash += got; delete pos[p];
    trades.push({ pair: p, in: x.t, out: t, entry: x.entry, exit: px, pnl: got - x.cost, why });
  };
  for (const t of times) {
    for (const p of pairs) { const i = idx[p].get(t); if (i !== undefined) last[p] = data[p][i].o; }
    const d = Math.floor(t / 864e5); if (d !== day) { day = d; dayEq = equity(); }
    for (const p of pairs) {
      const i = idx[p].get(t); if (i === undefined || i < 210) continue;
      const k = data[p][i];
      // The signal candle must itself have closed after the start: no trades from before launch.
      const s = data[p][i - 1].t >= from ? sig[p](i - 1) : { enter: false, exit: false };
      if (pos[p] && s.exit) close(p, k.o, t, 'сигнал');
      else if (!pos[p] && s.enter && equity() > dayEq * (1 - DAY_LIMIT)) {
        const px = k.o * (1 + SLIP), spend = Math.min(cash, equity() * RISK / S.stop);
        if (spend > 10) { cash -= spend; pos[p] = { t, entry: px, qty: spend * (1 - FEE) / px, cost: spend, stop: px * (1 - S.stop) }; }
      }
      if (pos[p] && k.l <= pos[p].stop) close(p, Math.min(k.o, pos[p].stop), t, 'стоп-лосс');
      last[p] = k.c;
    }
    const e = equity(); peak = Math.max(peak, e); dd = Math.max(dd, 1 - e / peak);
  }
  const e = equity(), wins = trades.filter(x => x.pnl > 0).length;
  return { name, title: S.title, equity: e, ret: e / START_CASH - 1, maxDD: dd, trades,
    winRate: trades.length ? wins / trades.length : null, candlesClosed: times.filter(t => t + H4 <= now).length,
    open: Object.entries(pos).map(([p, x]) => ({ pair: p, in: x.t, entry: x.entry, stop: x.stop, cost: x.cost, price: last[p], pnl: x.qty * last[p] * (1 - FEE) - x.cost })) };
}
function hold(data, from, to) {
  const r = Object.values(data).map(c => { const w = c.filter(x => x.t >= from && x.t < to); return w.length ? w[w.length - 1].c / w[0].o - 1 : 0; });
  return r.reduce((a, b) => a + b, 0) / r.length;
}
module.exports = { STRATS, simulate, hold, ema, rsi, prev, H4, START_CASH };
