'use strict';
// Daily target-weight models. Weights use closed days only and fill at the next open. Virtual money.
const { ema, START_CASH } = require('./engine');
const D = 864e5, COST = 0.0015; // fee 0.1% + slippage 0.05% on every dollar traded
const std = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
// data: {PAIR: daily candles}; make(ctx) -> (i, prevWeights) => {PAIR: weight}; negative = short.
function portfolio(data, make, from, to, band = 0.1) {
  const pairs = Object.keys(data), byT = pairs.map(p => new Map(data[p].map(x => [x.t, x])));
  const T = data[pairs[0]].map(x => x.t).filter(t => byT.every(m => m.has(t)));
  const c = Object.fromEntries(pairs.map((p, j) => [p, T.map(t => byT[j].get(t))])), f = make(c, T);
  let e = START_CASH, peak = e, dd = 0, qty = {}, cash = e, want = {}; const curve = [], trades = []; pairs.forEach(p => { qty[p] = 0; });
  const val = (i, k) => cash + pairs.reduce((s, p) => s + qty[p] * c[p][i][k], 0);
  for (let i = 1; i < T.length; i++) {
    if (T[i] < from || T[i] >= to) continue;
    want = f(i - 1, want) || want; e = val(i, 'o');
    for (const p of pairs) {
      const w = want[p] || 0, now = qty[p] * c[p][i].o / e;
      if (Math.abs(w - now) < band && !(w === 0 && now !== 0)) continue;
      const usd = (w - now) * e; qty[p] = w === 0 ? 0 : qty[p] + usd / c[p][i].o; cash -= usd + Math.abs(usd) * COST;
      trades.push({ pair: p, t: T[i], side: usd > 0 ? 'покупка' : 'продажа', price: c[p][i].o, usd: Math.abs(usd), weight: w });
    }
    e = val(i, 'c'); peak = Math.max(peak, e); dd = Math.max(dd, 1 - e / peak); curve.push([T[i], e]);
  }
  const n = T.length - 1;
  return { equity: e, ret: e / START_CASH - 1, maxDD: dd, curve, trades, holdings: pairs.filter(p => qty[p]).map(p => ({ pair: p, weight: qty[p] * c[p][n].c / e, usd: qty[p] * c[p][n].c, price: c[p][n].c })) };
}
// Trend with volatility-sized bets: the calmer the market, the larger the position. Never above 100%.
const volTrend = target => (c, T) => {
  const P = Object.keys(c), cl = {}, E = {}; for (const p of P) { cl[p] = c[p].map(x => x.c); E[p] = [50, 100, 200].map(n => ema(cl[p], n)); }
  return i => { const w = {}; for (const p of P) { if (i < 200) { w[p] = 0; continue; }
    const up = E[p].filter(e => cl[p][i] > e[i]).length / 3, r = []; for (let j = i - 29; j <= i; j++) r.push(cl[p][j] / cl[p][j - 1] - 1);
    w[p] = up * Math.min(1, target / (std(r) * Math.sqrt(365))) / P.length; } return w; };
};
// Donchian ensemble after Zarattini, Pagani, Barbon "Catching Crypto Trends" (2025): nine breakout lengths on closes, each with a
// ratcheting mid-channel stop, averaged and sized by 90-day volatility. Here spot only, so never above 100% (the paper allows 200%).
const NS = [5, 10, 20, 30, 60, 90, 150, 250, 360];
function donchian(cl, n) { // 1/0 position after each close, plus closed trades [entry index, exit index]
  let on = false, stop = 0, at = 0; const pos = [], closed = [];
  for (let i = 0; i < cl.length; i++) {
    if (i < n - 1) { pos.push(0); continue; }
    let up = -Infinity, dn = Infinity; for (let j = i - n + 1; j <= i; j++) { up = Math.max(up, cl[j]); dn = Math.min(dn, cl[j]); }
    if (on && cl[i] <= stop) { on = false; closed.push([at, i]); } // stop was set from earlier closes
    else if (!on && cl[i] === up && up > dn) { on = true; at = i; stop = 0; }
    if (on) stop = Math.max(stop, (up + dn) / 2);
    pos.push(on ? 1 : 0);
  }
  return { pos, closed };
}
const ensemble = target => c => {
  const P = Object.keys(c), X = {}; for (const p of P) { const cl = c[p].map(x => x.c), m = NS.map(n => donchian(cl, n).pos); X[p] = { cl, up: cl.map((_, i) => m.reduce((s, a) => s + a[i], 0) / NS.length) }; }
  const last = {};
  return i => { const w = {}; for (const p of P) { if (i < 90) { w[p] = 0; continue; }
    const { cl, up } = X[p], r = []; for (let j = i - 89; j <= i; j++) r.push(cl[j] / cl[j - 1] - 1);
    const size = Math.min(1, target / (std(r) * Math.sqrt(365))), old = last[p];
    // A change of volatility alone is followed only when it moves the size by more than 20%, as in the paper.
    if (!old || Math.abs(size / old.size - 1) > 0.2 || old.up !== up[i]) last[p] = { size, up: up[i] };
    w[p] = last[p].up * last[p].size / P.length; } return w; };
};
// Pair trade: when ETH/BTC stretches too far from its average, bet on it returning.
const pairs = (n, zin) => c => {
  const r = c.ETHUSDT.map((x, i) => Math.log(x.c / c.BTCUSDT[i].c)); let s = 0;
  return i => { if (i < n) return { BTCUSDT: 0, ETHUSDT: 0 }; const a = r.slice(i - n + 1, i + 1), z = (r[i] - a.reduce((x, y) => x + y, 0) / n) / std(a);
    if (s === 0 && Math.abs(z) > zin) s = -Math.sign(z); else if (s && (z * s > -0.5 || Math.abs(z) > 4)) s = 0;
    return { ETHUSDT: s * 0.5, BTCUSDT: -s * 0.5 }; };
};
// Crowd mood index (alternative.me, 0 = panic, 100 = greed). mood: Map(day -> value)
const crowd = (mood, buy, sell, follow) => (c, T) => { let on = false; return i => { const v = mood.get(T[i]); if (v === undefined) return { BTCUSDT: on ? 1 : 0 };
  if (follow) on = v >= buy ? true : v < sell ? false : on; else on = v <= buy ? true : v >= sell ? false : on; return { BTCUSDT: on ? 1 : 0 }; }; };
// Spot long + equal futures short. Half the money is in spot, half is margin (1x), so income = half the funding rate.
// Entry or exit costs 4 half-legs ~0.3% of notional (0.15% of capital) each way. Basis moves are not modelled.
function carry(fund, enter, exit, from, to, k = 21) {
  let e = START_CASH, peak = e, dd = 0, on = false, n = 0, inT = 0, tot = 0, last = null; const curve = [];
  for (let i = k; i < fund.length; i++) {
    const x = fund[i]; if (x.t < from || x.t >= to) continue;
    const avg = fund.slice(i - k, i).reduce((s, y) => s + y.r, 0) / k * 1095;
    if (!on && avg > enter) { on = true; e *= 1 - 0.0015; n++; } else if (on && avg < exit) { on = false; e *= 1 - 0.0015; }
    if (on) { e *= 1 + x.r / 2; inT++; } tot++; last = avg;
    peak = Math.max(peak, e); dd = Math.max(dd, 1 - e / peak); curve.push([x.t, e]);
  }
  return { equity: e, ret: e / START_CASH - 1, maxDD: dd, trades: { length: n }, curve, on, avg: last, share: inT / tot };
}
module.exports = { portfolio, volTrend, ensemble, donchian, NS, pairs, crowd, carry, std };
