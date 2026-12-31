// Donchian ensemble ("Catching Crypto Trends", 2025) on daily BTC and ETH, spot only. Fixed in advance: among the 4 variants take the
// highest 2021-2024 return with drawdown under 20%, then run ONLY that one on 2025-2026.
// Account rule: profit in both periods, 2025-2026 drawdown under 20%, at least 30 closed breakout trades in 2025-2026.
const { klines } = require('../market'), M = require('../models');
const D = 864e5, A = Date.UTC(2021, 0, 1), B = Date.UTC(2025, 0, 1), Y = Date.UTC(2026, 0, 1), C = Date.UTC(2026, 11, 31), BAND = .02;
const pc = x => +(100 * x).toFixed(1);
const s = r => { const m = new Map(); for (const [t, e] of r.curve) m.set(new Date(t).toISOString().slice(0, 7), e); let p = 1000; const v = [...m.values()].map(e => { const x = e / p - 1; p = e; return x; });
  const u = r.trades.reduce((a, x) => a + x.usd, 0); return { ret: pc(r.ret), dd: pc(r.maxDD), rebalances: r.trades.length, traded: +u.toFixed(0), costs: +(u * .0015).toFixed(0), best: pc(Math.max(...v)), worst: pc(Math.min(...v)), months: v.length, up: v.filter(x => x > 0).length }; };
module.exports = async out => {
  const d = {}; for (const p of ['BTCUSDT', 'ETHUSDT']) { d[p] = await klines(p, '1d', Date.UTC(2018, 0, 1)); const k = d[p]; out('DATA ' + p, { n: k.length, gaps: k.filter((x, i) => i && x.t - k[i - 1].t !== D).length, first: new Date(k[0].t).toISOString().slice(0, 10), last: new Date(k[k.length - 1].t).toISOString().slice(0, 10) }); }
  const sets = { BTC: { BTCUSDT: d.BTCUSDT }, 'BTC+ETH': d }; let best = null;
  const run = (o, a, b) => M.portfolio(sets[o.set], M.ensemble(o.target), a, b, BAND);
  for (const set of Object.keys(sets)) for (const target of [.25, .4]) { const o = { set, target }, r = run(o, A, B); out(`ENS ${set} ${target} train`, s(r)); if (r.maxDD < .2 && (!best || r.ret > best.ret)) best = { o, ret: r.ret }; }
  if (!best) return out('CHOSEN', null);
  out('CHOSEN', best.o); const r = run(best.o, B, C); out('CHOSEN test', s(r));
  const cut = r.curve.filter(x => x[0] < Y).pop()[1]; out('CHOSEN by year', { y2025: pc(cut / 1000 - 1), y2026: pc(r.equity / cut - 1) });
  let n = 0, up = 0; for (const k of Object.values(sets[best.o.set])) for (const len of M.NS) for (const [i, j] of M.donchian(k.map(x => x.c), len).closed) if (k[i].t >= B && k[j].t < C) { n++; if (k[j].c > k[i].c * 1.003) up++; }
  out('CHOSEN closed breakout trades in test', { n, up });
  for (const [k, a, b] of [['train', A, B], ['test', B, C]]) { const w = Object.fromEntries(Object.entries(d).map(([p, x]) => { const q = x.filter(y => y.t >= a && y.t < b); return [p, pc(q[q.length - 1].c / q[0].o - 1)]; })); out('REF just holding ' + k, w); }
};
