const test = require('node:test'), A = require('node:assert'), { calendar, expiries } = require('./calendar');
const D = 864e5, H8 = 8 * 36e5;
function mk(n, seed, L = 90) { let s = seed, p = 100; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, spot = [], fut = [];
  for (let i = 0; i < n; i++) { const q = p * (1 + (rnd() - .495) * .08); spot.push({ t: i * D, o: p, h: Math.max(p, q) * 1.01, l: Math.min(p, q) * .99, c: q }); p = q; }
  for (let e = L; e < n + 2 * L; e += L) { const c = [], r = rnd() * .2 - .03; for (let i = Math.max(0, e - 2 * L); i <= e && i < n; i++) { const b = 1 + r * (e - i) / 365, x = spot[i]; c.push({ t: i * D, o: x.o * b, h: x.h * b, l: x.l * b, c: x.c * b }); } const z = spot[e]; fut.push({ name: 'E' + e, exp: e * D + H8, settle: z && z.o, spotAtExp: z && z.o * 1.0005, c }); }
  return { spot, fut }; }
const F = { A: mk(900, 7), B: mk(900, 99) }, sum = a => a.reduce((x, y) => x + y.pnl, 0);
for (const which of ['near', 'best']) {
  const O = { which, enter: 0 };
  test('calendar accounting ' + which, () => { const r = calendar(F, O, 0, Infinity); A.ok(r.trades.length > 5); A.ok(Math.abs(1000 + sum(r.trades) + sum(r.open) - r.equity) < 1e-6); });
  test('calendar has no look-ahead ' + which, () => { const cut = Object.fromEntries(Object.entries(F).map(([p, d]) => [p, { spot: d.spot.slice(0, 500), fut: d.fut.filter(f => f.c.length && f.c[0].t < 500 * D).map(f => f.exp < 500 * D ? f : { ...f, settle: null, spotAtExp: null, c: f.c.filter(x => x.t < 500 * D) }) }])); A.deepStrictEqual(calendar(cut, O, 0, Infinity).curve, calendar(F, O, 0, Infinity).curve.slice(0, 500)); });
}
const one = (px, b, n = 91) => { const spot = Array.from({ length: n + 5 }, (_, i) => ({ t: i * D, o: px(i), h: px(i), l: px(i), c: px(i) })); return { A: { spot, fut: [{ name: 'X', exp: 90 * D + H8, settle: px(90), spotAtExp: px(90), c: spot.slice(0, n).map((x, i) => { const k = 1 + b * (90 - i) / 90, v = x.c * k; return { t: x.t, o: v, h: v, l: v, c: v }; }) }] } }; };
test('calendar: earns the entry premium minus four fills, whatever the price does', () => { const r = calendar(one(i => 100 + i * .1, .03), { which: 'near', enter: 0 }, 0, Infinity); A.strictEqual(r.trades.length, 1); const t = r.trades[0], q = 500 / 100.1; A.ok(Math.abs(t.pnl - (q * 100.1 * t.basis - r.costs)) < 1e-6); A.ok(Math.abs(r.costs - .0015 * q * (100.1 * (2 + t.basis) + 218)) < 1e-6); });
test('calendar: no trade when the premium does not cover the costs', () => A.strictEqual(calendar(one(() => 100, .005), { which: 'near', enter: 0 }, 0, Infinity).trades.length, 0));
test('calendar: a squeeze liquidates the short', () => { const d = one(() => 100, .03); d.A.fut[0].c[10].h = 250; A.strictEqual(calendar(d, { which: 'near', enter: 0 }, 0, Infinity).liq, 1); });
test('calendar: delivery dates', () => A.deepStrictEqual(expiries(2021, 2021).map(t => new Date(t).toISOString().slice(0, 10)), ['2021-03-26', '2021-06-25', '2021-09-24', '2021-12-31']));
test('calendar: money from a delivery is never used before it arrives', () => { for (const which of ['near', 'best']) for (const p of ['A', 'B']) { const r = calendar({ A: F[p] }, { which, enter: 0 }, 0, Infinity), a = [...r.trades, ...r.open]; for (let i = 1; i < a.length; i++) A.ok(a[i].in >= a[i - 1].out); } });
