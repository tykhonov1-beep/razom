const test = require('node:test'), A = require('node:assert');
const { simulate, STRATS, H4, rsi } = require('./engine');
function mk(n, seed) { let p = 100, s = seed; const o = []; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; const q = p * (1 + (s / 2147483647 - 0.495) * 0.05); o.push({ t: i * H4, o: p, h: Math.max(p, q) * 1.004, l: Math.min(p, q) * 0.996, c: q }); p = q; } return o; }
const D = { A: mk(4000, 7), B: mk(4000, 99) };
test('accounting: equity = start + realised + open pnl', () => { for (const n in STRATS) { const r = simulate(D, n, 0, Infinity); A.ok(r.trades.length > 3, n); const s = 1000 + r.trades.reduce((a, x) => a + x.pnl, 0) + r.open.reduce((a, x) => a + x.pnl, 0); A.ok(Math.abs(s - r.equity) < 1, n + ' ' + s + ' ' + r.equity); } });
test('no look-ahead: closed trades do not change when future is added', () => { const cut = { A: D.A.slice(0, 3000), B: D.B.slice(0, 3000) }; for (const n in STRATS) { const a = simulate(cut, n, 0, Infinity).trades, b = simulate(D, n, 0, Infinity).trades.slice(0, a.length); A.deepStrictEqual(a, b); } });
test('no entries before the first closed candle after start', () => { const f = 1000 * H4; for (const n in STRATS) for (const x of simulate(D, n, f, Infinity).trades) A.ok(x.in >= f + H4); });
test('stop loss caps the loss', () => { const c = D.A.slice(0, 3000); for (const n in STRATS) for (const x of simulate({ A: c }, n, 0, Infinity).trades) if (x.why === 'стоп-лосс') A.ok(x.exit / x.entry > 1 - STRATS[n].stop - 0.03); });
test('rsi bounds', () => A.ok(rsi(D.A.map(x => x.c)).slice(1).every(v => v >= 0 && v <= 100)));
const { rotate } = require('./engine');
const DD = {}; [3, 7, 11, 19].forEach((s, j) => { DD[j ? 'C' + j : 'BTCUSDT'] = mk(1500, s).map((x, i) => ({ ...x, t: i * 864e5 })); });
test('rotation: accounting and no look-ahead', () => {
  const o = { look: 30, k: 2, trend: 100 }, r = rotate(DD, o, 0, Infinity); A.ok(r.trades.length > 5);
  const s = 1000 + r.trades.reduce((a, x) => a + x.pnl, 0) + r.open.reduce((a, x) => a + x.pnl, 0); A.ok(Math.abs(s - r.equity) < 3);
  const cut = Object.fromEntries(Object.entries(DD).map(([k, v]) => [k, v.slice(0, 1000)])), a = rotate(cut, o, 0, Infinity).trades;
  A.deepStrictEqual(a, r.trades.slice(0, a.length));
});
const MD = require('./models');
test('daily models: no look-ahead, no leverage', () => {
  const d = { BTCUSDT: DD.BTCUSDT, ETHUSDT: DD.C1 }, cut = { BTCUSDT: d.BTCUSDT.slice(0, 1000), ETHUSDT: d.ETHUSDT.slice(0, 1000) };
  for (const m of [MD.volTrend(0.3), MD.pairs(60, 2)]) { const a = MD.portfolio(cut, m, 0, Infinity), b = MD.portfolio(d, m, 0, Infinity); A.ok(a.trades.length > 3); A.deepStrictEqual(a.trades, b.trades.slice(0, a.trades.length)); A.ok(b.trades.every(x => Math.abs(x.weight) <= 1)); }
});
test('donchian: enters on a new high, leaves on a close under the ratcheting mid-channel stop', () => {
  const { pos, closed } = MD.donchian([10, 9, 8, 11, 12, 13, 12, 11, 10, 14], 3);
  A.deepStrictEqual(pos, [0, 0, 0, 1, 1, 1, 0, 0, 0, 1]); A.deepStrictEqual(closed, [[3, 6]]);
});
test('ensemble: no look-ahead, no leverage, no shorts', () => {
  const d = { BTCUSDT: DD.BTCUSDT, ETHUSDT: DD.C1 }, cut = { BTCUSDT: d.BTCUSDT.slice(0, 1000), ETHUSDT: d.ETHUSDT.slice(0, 1000) }, m = MD.ensemble(0.4);
  const a = MD.portfolio(cut, m, 400 * 864e5, Infinity, .02), b = MD.portfolio(d, m, 400 * 864e5, Infinity, .02); A.ok(a.trades.length > 3); A.deepStrictEqual(a.trades, b.trades.slice(0, a.trades.length)); A.ok(b.trades.every(x => x.weight >= 0 && x.weight <= .5));
});
