'use strict';
// Cross-exchange funding: long the perpetual where the rate is lower, equal short where it is higher. Virtual money, lab only.
// data: {PAIR: {A: {perp, fund}, B: {perp, fund}}} (A, B = two exchanges; perp = daily candles, fund = [{t, r}]).
// Decisions use closed days only and fill at the next open. Each leg has its own margin on its own exchange.
const { START_CASH } = require('./engine');
const D = 864e5, COST = 0.0015, MAINT = 0.01, MOVE = 1; // cost per leg traded; $1 network fee when margin is moved between exchanges
function crossFunding(data, { look, k, enter, exit = 0, lev = 2 }, from, to) {
  const X = {}, days = new Set();
  // A payment stamped 00:00 belongs to whoever held during the previous day.
  const side = s => { const f = new Map(); for (const x of s.fund) { const t = Math.floor((x.t - 6e4) / D) * D; f.set(t, (f.get(t) || 0) + x.r); } return { c: new Map(s.perp.map(x => [x.t, x])), f, end: s.perp[s.perp.length - 1].t }; };
  for (const [p, d] of Object.entries(data)) {
    X[p] = { A: side(d.A), B: side(d.B) }; X[p].end = Math.min(X[p].A.end, X[p].B.end);
    for (const t of X[p].A.c.keys()) if (t >= from && t < to && X[p].B.c.has(t)) days.add(t);
  }
  let cash = START_CASH, peak = cash, dd = 0, income = 0, costs = 0, liq = 0, used = 0, moves = 0; const pos = {}, trades = [], curve = [];
  // x: q coins on each leg, L/S = exchange of the long/short leg, PL/PS = last prices, ML/MS = margins with profit and loss included
  const val = x => x.ML + x.MS, equity = () => cash + Object.values(pos).reduce((a, x) => a + val(x), 0);
  const mark = (x, l, s) => { x.ML += x.q * (l - x.PL); x.MS -= x.q * (s - x.PS); x.PL = l; x.PS = s; };
  const close = (p, t, why) => { const x = pos[p], c = COST * x.q * (x.PL + x.PS), got = val(x) - c; cash += got; costs += c; trades.push({ pair: p, in: x.t, out: t, pnl: got - x.cost, funding: x.fund, why }); delete pos[p]; };
  // Yearly rate of A minus B over the closed days before t; null when any day is missing on either exchange.
  const diff = (p, t) => { let s = 0; for (let i = 1; i <= look; i++) { const a = X[p].A.f.get(t - i * D), b = X[p].B.f.get(t - i * D); if (a === undefined || b === undefined) return null; s += a - b; } return s / look * 365; };
  for (const t of [...days].sort((a, b) => a - b)) {
    for (const p of Object.keys(pos)) {
      const x = pos[p], l = X[p][x.L].c.get(t), s = X[p][x.S].c.get(t);
      if (!l || !s) { if (t > X[p].end) close(p, t, 'снята с торгов'); continue; }
      mark(x, l.o, s.o);
      const r = diff(p, t); if (r !== null && (x.S === 'A' ? r : -r) < exit) { close(p, t, 'разница ушла'); continue; }
      const half = val(x) / 2, px = l.o + s.o;
      if (Math.min(x.ML, x.MS) < half / 2) { x.ML = x.MS = half - MOVE / 2; costs += MOVE; moves++; }
      if (x.q * px / 2 > half * lev * 1.5) { const q = half * lev / (px / 2), c = COST * (x.q - q) * px; x.q = q; x.ML -= c / 2; x.MS -= c / 2; costs += c; } // a price rise made the position too big
    }
    const free = k - Object.keys(pos).length;
    if (free > 0) for (const [p, r] of Object.keys(X).filter(p => !pos[p] && X[p].A.c.get(t) && X[p].B.c.get(t)).map(p => [p, diff(p, t)]).filter(x => x[1] !== null && Math.abs(x[1]) > enter).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, free)) {
      const slot = Math.min(cash, equity() / k); if (slot < 10) break;
      const S = r > 0 ? 'A' : 'B', L = r > 0 ? 'B' : 'A', PL = X[p][L].c.get(t).o, PS = X[p][S].c.get(t).o, q = slot * lev / (PL + PS), cl = COST * q * PL, cs = COST * q * PS;
      cash -= slot; costs += cl + cs; pos[p] = { t, L, S, q, PL, PS, ML: slot / 2 - cl, MS: slot / 2 - cs, cost: slot, fund: 0 };
    }
    for (const p of Object.keys(pos)) {
      const x = pos[p], l = X[p][x.L].c.get(t), s = X[p][x.S].c.get(t); if (!l || !s) continue;
      const badL = x.ML + x.q * (l.l - x.PL) < MAINT * x.q * l.l, badS = x.MS - x.q * (s.h - x.PS) < MAINT * x.q * s.h;
      if (badL || badS) { // the hit leg loses its whole margin, the other leg is closed at the day's close
        mark(x, l.c, s.c); if (badL) x.ML = 0; if (badS) x.MS = 0; liq++; close(p, t, 'ликвидация'); continue; }
      const f = x.q * (x.PS * (X[p][x.S].f.get(t) || 0) - x.PL * (X[p][x.L].f.get(t) || 0));
      mark(x, l.c, s.c); x.ML += f / 2; x.MS += f / 2; x.fund += f; income += f;
    }
    used += Object.keys(pos).length / k;
    const e = equity(); peak = Math.max(peak, e); dd = Math.max(dd, 1 - e / peak); curve.push([t, e]);
  }
  const e = equity();
  return { equity: e, ret: e / START_CASH - 1, maxDD: dd, trades, curve, income, costs, liq, moves, share: curve.length ? used / curve.length : 0, open: Object.entries(pos).map(([p, x]) => ({ pair: p, in: x.t, cost: x.cost, pnl: val(x) - x.cost })) };
}
module.exports = { crossFunding };
