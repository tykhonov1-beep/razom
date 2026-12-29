const { klines } = require('../market'), M = require('../models'), { scan } = require('../arb');
const A = Date.UTC(2021, 0, 1), B = Date.UTC(2025, 0, 1), C = Date.UTC(2026, 11, 29);
const months = r => { const m = new Map(); for (const [t, e] of r.curve) m.set(new Date(t).toISOString().slice(0, 7), e); let p = 1000; return [...m.values()].map(e => { const x = e / p - 1; p = e; return x; }); };
const s = r => { const m = months(r); return { ret: +(100 * r.ret).toFixed(1), dd: +(100 * r.maxDD).toFixed(1), n: r.trades.length, best: +(100 * Math.max(...m)).toFixed(1), worst: +(100 * Math.min(...m)).toFixed(1), m50: m.filter(x => x >= .5).length, months: m.length, ...(r.share !== undefined ? { share: +r.share.toFixed(2), avgNow: +r.avg.toFixed(4), on: r.on } : {}) }; };
module.exports = async out => {
  out('ARB', await scan(1000));
  const d = {}; for (const p of ['BTCUSDT', 'ETHUSDT']) d[p] = await klines(p, '1d', Date.UTC(2020, 0, 1));
  const both = (k, f) => { out(k + ' train', s(f(A, B))); out(k + ' test', s(f(B, C))); };
  for (const v of [.2, .3, .4, .6]) both('VOL ' + v, (a, b) => M.portfolio(d, M.volTrend(v), a, b));
  for (const n of [30, 60, 90]) for (const z of [1.5, 2]) both(`PAIR ${n} ${z}`, (a, b) => M.portfolio(d, M.pairs(n, z), a, b));
  try {
    const g = (await (await fetch('https://api.alternative.me/fng/?limit=0')).json()).data, mood = new Map(g.map(x => [x.timestamp * 1000, +x.value])); out('FNG', { n: g.length, last: g[0] });
    for (const [b, x] of [[20, 60], [20, 75], [30, 60], [30, 75]]) both(`FEAR ${b} ${x}`, (p, q) => M.portfolio({ BTCUSDT: d.BTCUSDT }, M.crowd(mood, b, x), p, q));
    for (const [b, x] of [[50, 40], [60, 45]]) both(`GREED ${b} ${x}`, (p, q) => M.portfolio({ BTCUSDT: d.BTCUSDT }, M.crowd(mood, b, x, true), p, q));
  } catch (e) { out('FNG ERR', e.message); }
  for (const sym of ['BTCUSDT', 'ETHUSDT']) {
    let f = [], src;
    try { let t = Date.UTC(2020, 11, 1); for (;;) { const r = await fetch(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=${sym}&startTime=${t}&limit=1000`); if (!r.ok) throw new Error('fapi ' + r.status); const a = await r.json(); f.push(...a.map(x => ({ t: x.fundingTime, r: +x.fundingRate }))); if (a.length < 1000) break; t = a[a.length - 1].fundingTime + 1; } src = 'binance'; }
    catch (e) { out('FUND ERR ' + sym, e.message); f = []; let end = Date.now(); for (;;) { const a = (await (await fetch(`https://api.bybit.com/v5/market/funding/history?category=linear&symbol=${sym}&endTime=${end}&limit=200`)).json()).result.list; f.push(...a.map(x => ({ t: +x.fundingRateTimestamp, r: +x.fundingRate }))); if (a.length < 200 || +a[a.length - 1].fundingRateTimestamp < Date.UTC(2020, 11, 1)) break; end = +a[a.length - 1].fundingRateTimestamp - 1; } f.sort((x, y) => x.t - y.t); src = 'bybit'; }
    out('FUND ' + sym, { src, n: f.length, first: new Date(f[0].t).toISOString() });
    for (const [a, b] of [[-9, -99], [.05, 0], [.1, 0], [.1, .05]]) both(`CARRY ${sym} ${a} ${b}`, (p, q) => M.carry(f, a, b, p, q));
  }
};
