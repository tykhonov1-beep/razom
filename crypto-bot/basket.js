'use strict';
// Funding basket: long spot + equal short perpetual in up to k coins with the highest trailing funding. Virtual money.
// data: {PAIR: {spot: daily candles, perp: daily candles, fund: [{t, r}]}}. Decisions use closed days only and fill at the next open.
const { START_CASH } = require('./engine');
const D = 864e5, COST = 0.0015, MAINT = 0.01; // cost per leg traded; exchange closes the short when margin falls to 1% of it
function basket(data, { look, k, enter, exit = 0 }, from, to) {
  const X = {}, days = new Set();
  for (const [p, d] of Object.entries(data)) {
    const s = new Map(d.spot.map(x => [x.t, x])), f = new Map(), perp = new Map(d.perp.map(x => [x.t, x]));
    // A payment stamped 00:00 belongs to whoever held during the previous day.
    for (const x of d.fund) { const t = Math.floor((x.t - 6e4) / D) * D; f.set(t, (f.get(t) || 0) + x.r); }
    X[p] = { s, f, perp, end: Math.min(d.spot[d.spot.length - 1].t, d.perp[d.perp.length - 1].t) };
    for (const x of d.spot) if (x.t >= from && x.t < to) days.add(x.t);
  }
  let cash = START_CASH, peak = cash, dd = 0, income = 0, costs = 0, liq = 0, used = 0; const pos = {}, trades = [], curve = [];
  const val = x => x.q * x.S + x.M, equity = () => cash + Object.values(pos).reduce((a, x) => a + val(x), 0);
  const mark = (x, S, P) => { x.M += x.q * (x.P - P); x.P = P; x.S = S; };
  const close = (p, t, why) => { const x = pos[p], c = COST * x.q * (x.S + (why === 'ликвидация' ? 0 : x.P)), got = val(x) - c; cash += got; costs += c; trades.push({ pair: p, in: x.t, out: t, pnl: got - x.cost, why }); delete pos[p]; };
  const avg = (p, t) => { let s = 0; for (let i = 1; i <= look; i++) { const r = X[p].f.get(t - i * D); if (r === undefined) return null; s += r; } return s / look * 365; };
  for (const t of [...days].sort((a, b) => a - b)) {
    for (const p of Object.keys(pos)) {
      const a = X[p].s.get(t), b = X[p].perp.get(t), x = pos[p];
      if (!a || !b) { if (t > X[p].end) close(p, t, 'снята с торгов'); continue; }
      mark(x, a.o, b.o);
      const r = avg(p, t); if (r !== null && r < exit) { close(p, t, 'ставка упала'); continue; }
      const N = x.q * x.S; // top the margin up (or the coin) when one side has outgrown the other twofold
      if (x.M < N / 2 || x.M > N * 2) { const q = (N + x.M) / 2 / x.S, c = 2 * Math.abs(q - x.q) * x.S * COST; x.M -= (q - x.q) * x.S + c; x.q = q; costs += c; }
    }
    const free = k - Object.keys(pos).length;
    if (free > 0) for (const [p] of Object.keys(X).filter(p => !pos[p] && X[p].s.get(t) && X[p].perp.get(t)).map(p => [p, avg(p, t)]).filter(x => x[1] !== null && x[1] > enter).sort((a, b) => b[1] - a[1]).slice(0, free)) {
      const slot = Math.min(cash, equity() / k); if (slot < 10) break;
      const S = X[p].s.get(t).o, P = X[p].perp.get(t).o, q = slot / 2 / S, c = COST * q * (S + P);
      cash -= slot; costs += c; pos[p] = { t, q, S, P, M: slot / 2 - c, cost: slot };
    }
    for (const p of Object.keys(pos)) {
      const a = X[p].s.get(t), b = X[p].perp.get(t), x = pos[p]; if (!a || !b) continue;
      if (x.M + x.q * (x.P - b.h) < MAINT * x.q * b.h) { x.M = 0; x.S = a.c; liq++; close(p, t, 'ликвидация'); continue; }
      const f = x.q * x.P * (X[p].f.get(t) || 0); mark(x, a.c, b.c); x.M += f; income += f;
    }
    used += Object.keys(pos).length / k;
    const e = equity(); peak = Math.max(peak, e); dd = Math.max(dd, 1 - e / peak); curve.push([t, e]);
  }
  const e = equity();
  return { equity: e, ret: e / START_CASH - 1, maxDD: dd, trades, curve, income, costs, liq, share: curve.length ? used / curve.length : 0, open: Object.entries(pos).map(([p, x]) => ({ pair: p, in: x.t, cost: x.cost, price: x.S, pnl: val(x) - x.cost })) };
}
module.exports = { basket };
