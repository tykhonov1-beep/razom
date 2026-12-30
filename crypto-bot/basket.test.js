const test = require('node:test'), A = require('node:assert'), { basket } = require('./basket');
const D = 864e5, O = { look: 5, k: 2, enter: .05, exit: 0 };
function mk(n, seed, end = n) { let s = seed, p = 100; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, d = { spot: [], perp: [], fund: [] };
  for (let i = 0; i < n; i++) { const q = p * (1 + (rnd() - .495) * .08), b = 1 + (rnd() - .5) * .002, x = { t: i * D, o: p, h: Math.max(p, q) * 1.01, l: Math.min(p, q) * .99, c: q }; if (i < end) { d.spot.push(x); d.perp.push({ ...x, o: x.o * b, h: x.h * b, c: x.c * b }); for (let j = 1; j <= 3; j++) d.fund.push({ t: i * D + j * 8 * 36e5 + 5, r: (rnd() - .4) * .001 }); } p = q; } return d; }
const F = { A: mk(900, 7), B: mk(900, 99), C: mk(900, 1234, 600) };
const sum = a => a.reduce((x, y) => x + y.pnl, 0);
test('basket accounting', () => { const r = basket(F, O, 0, Infinity); A.ok(r.trades.length > 10); A.ok(Math.abs(1000 + sum(r.trades) + sum(r.open) - r.equity) < 1e-6); });
test('basket has no look-ahead', () => { const cut = Object.fromEntries(Object.entries(F).map(([p, d]) => [p, { spot: d.spot.slice(0, 500), perp: d.perp.slice(0, 500), fund: d.fund.filter(x => x.t < 500 * D + 6e4) }])); A.deepStrictEqual(basket(cut, O, 0, Infinity).curve, basket(F, O, 0, Infinity).curve.slice(0, 500)); });
const flat = (px, r, n = 20) => { const c = Array.from({ length: n }, (_, i) => ({ t: i * D, o: px(i), h: px(i), l: px(i), c: px(i) })); return { spot: c, perp: c.map(x => ({ ...x })), fund: c.map(x => ({ t: x.t + 8 * 36e5, r })) }; };
test('basket: price moves cancel, funding is paid on half the capital', () => { const r = basket({ A: flat(i => 100 + i, .001) }, { look: 5, k: 1, enter: 0 }, 0, Infinity); A.ok(Math.abs(r.costs - 1.5) < .01); A.ok(r.income > 15 * .5 && r.income < 15 * .62); A.ok(Math.abs(r.equity - 1000 - r.income + r.costs) < 1e-6); });
test('basket: an overnight squeeze liquidates the short', () => { const d = flat(() => 100, .001); d.perp[10].h = 250; const r = basket({ A: d }, { look: 5, k: 1, enter: 0 }, 0, Infinity); A.strictEqual(r.liq, 1); A.ok(r.equity < 560); });
