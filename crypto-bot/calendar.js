'use strict';
// Calendar spread (cash and carry): buy the coin, sell the same amount of a quarterly futures contract that trades above it, hold to delivery.
// data: {PAIR: {spot: daily candles, fut: [{name, exp, settle, spotAtExp, c: daily candles}]}}. exp is the delivery time (08:00 UTC).
// Decisions use closed days only and fill at the next open. Each pair has its own equal slot. Virtual money.
const { START_CASH } = require('./engine');
const D = 864e5, COST = 0.0015, MAINT = 0.01, ROUND = 4 * COST; // four fills: coin in and out, contract in and delivery
function calendar(data, { which, enter }, from, to) {
  const X = {}, days = new Set(), pairs = Object.keys(data), n = pairs.length;
  for (const [p, d] of Object.entries(data)) {
    X[p] = { s: new Map(d.spot.map(x => [x.t, x])), fut: d.fut.map(f => ({ ...f, m: new Map(f.c.map(x => [x.t, x])) })).sort((a, b) => a.exp - b.exp) };
    for (const x of d.spot) if (x.t >= from && x.t < to) days.add(x.t);
  }
  let cash = START_CASH, peak = cash, dd = 0, costs = 0, liq = 0, used = 0; const pos = {}, trades = [], curve = [];
  const val = x => x.q * x.S + x.M, equity = () => cash + Object.values(pos).reduce((a, x) => a + val(x), 0);
  const mark = (x, S, P) => { x.M += x.q * (x.P - P); x.P = P; x.S = S; };
  const close = (p, t, why) => { const x = pos[p], c = COST * x.q * (x.S + (why === 'ликвидация' ? 0 : x.P)), got = val(x) - c; cash += got; costs += c; trades.push({ pair: p, name: x.f.name, in: x.t, out: t, pnl: got - x.cost, cost: x.cost, basis: x.basis, why }); delete pos[p]; };
  // Yearly return on the position size after all four fills, known at the moment of entry.
  const net = (p, f, t) => { const a = X[p].s.get(t - D), b = f.m.get(t - D); return a && b ? (b.c / a.c - 1 - ROUND) * 365 * D / (f.exp - t) : null; };
  for (const t of [...days].sort((a, b) => a - b)) {
    const freed = new Set(); // money is released at 08:00 on delivery day, so the next entry waits for the next open
    for (const p of Object.keys(pos)) {
      const x = pos[p], a = X[p].s.get(t), b = x.f.m.get(t); if (!a) continue;
      if (t + D > x.f.exp) { mark(x, x.f.spotAtExp, x.f.settle); close(p, x.f.exp, 'поставка'); freed.add(p); continue; }
      if (!b) continue; mark(x, a.o, b.o);
      const N = x.q * x.S;
      if (x.M < N / 2 || x.M > N * 2) { const q = (N + x.M) / 2 / x.S, c = 2 * Math.abs(q - x.q) * x.S * COST; x.M -= (q - x.q) * x.S + c; x.q = q; costs += c; }
    }
    for (const p of pairs) {
      if (pos[p] || freed.has(p)) continue; const a = X[p].s.get(t); if (!a) continue;
      let live = X[p].fut.filter(f => f.exp >= t + D && f.m.get(t)); if (which === 'near') live = live.slice(0, 1);
      const g = live.map(f => [f, net(p, f, t)]).filter(x => x[1] !== null && x[1] > enter).sort((a, b) => b[1] - a[1])[0]; if (!g) continue;
      const slot = Math.min(cash, equity() / n); if (slot < 10) continue;
      const S = a.o, P = g[0].m.get(t).o, q = slot / 2 / S, c = COST * q * (S + P);
      cash -= slot; costs += c; pos[p] = { f: g[0], t, q, S, P, M: slot / 2 - c, cost: slot, basis: P / S - 1 };
    }
    for (const p of Object.keys(pos)) {
      const x = pos[p], a = X[p].s.get(t), b = x.f.m.get(t); if (!a || !b) continue;
      if (x.M + x.q * (x.P - b.h) < MAINT * x.q * b.h) { x.M = 0; x.S = a.c; liq++; close(p, t, 'ликвидация'); continue; }
      mark(x, a.c, b.c);
    }
    used += Object.keys(pos).length / n;
    const e = equity(); peak = Math.max(peak, e); dd = Math.max(dd, 1 - e / peak); curve.push([t, e]);
  }
  const e = equity();
  return { equity: e, ret: e / START_CASH - 1, maxDD: dd, trades, curve, costs, liq, share: curve.length ? used / curve.length : 0, open: Object.entries(pos).map(([p, x]) => ({ pair: p, name: x.f.name, in: x.t, cost: x.cost, pnl: val(x) - x.cost, basis: x.basis })) };
}
// Delivery: last Friday of March, June, September and December, 08:00 UTC.
function expiries(y0, y1) { const r = []; for (let y = y0; y <= y1; y++) for (const m of [3, 6, 9, 12]) { const d = new Date(Date.UTC(y, m, 0, 8)); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 2) % 7); r.push(+d); } return r; }
module.exports = { calendar, expiries };
