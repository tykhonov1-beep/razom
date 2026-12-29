// One-off study, run at build time where the exchange is reachable. Parameters are chosen on 2021-2024 only.
const test = require('node:test'), { STRATS, simulate, rotate, hold } = require('./engine'), { klines, pool } = require('./market');
const U = 'BTC ETH BNB XRP ADA DOGE LTC LINK DOT BCH XLM TRX EOS XTZ ATOM UNI AAVE FIL'.split(' ').map(x => x + 'USDT');
const A = Date.UTC(2021, 0, 1), B = Date.UTC(2025, 0, 1), C = Date.UTC(2026, 11, 29);
const s = r => { const m = r.months.map(x => x[1]); return { ret: +(r.ret * 100).toFixed(1), dd: +(r.maxDD * 100).toFixed(1), n: r.trades.length, win: +(100 * (r.winRate || 0)).toFixed(0), avgM: +(100 * (Math.pow(1 + r.ret, 1 / m.length) - 1)).toFixed(2), bestM: +(100 * Math.max(...m)).toFixed(1), worstM: +(100 * Math.min(...m)).toFixed(1), m50: m.filter(x => x >= .5).length, months: m.length }; };
const out = (k, v) => console.log('RES ' + k + ' ' + JSON.stringify(v));
test('research', { timeout: 840000, skip: !process.env.RENDER }, async () => {
  try {
    for (const [tf, ms] of [['5m', 3e5], ['15m', 9e5], ['1h', 36e5], ['4h', 144e5]]) {
      const d = {}; await pool(['BTCUSDT', 'ETHUSDT'], 2, async p => { d[p] = await klines(p, tf, B - 400 * ms); });
      for (const n in STRATS) out('TF ' + tf + ' ' + n, s(simulate(d, n, B, C)));
    }
    const h4 = {}, d1 = {};
    await pool(U, 4, async p => { try { h4[p] = await klines(p, '4h', Date.UTC(2020, 9, 1)); d1[p] = await klines(p, '1d', Date.UTC(2020, 2, 1)); } catch (e) { out('SKIP ' + p, e.message); } });
    out('LASTDAY', Object.fromEntries(Object.entries(d1).map(([p, a]) => [p, a.length ? new Date(a[0].t).toISOString().slice(0, 10) + '..' + new Date(a[a.length - 1].t).toISOString().slice(0, 10) : 'none'])));
    out('HOLD', { train: hold(d1, A, B), test: hold(d1, B, C), btcTrain: hold({ BTCUSDT: d1.BTCUSDT }, A, B), btcTest: hold({ BTCUSDT: d1.BTCUSDT }, B, C) });
    for (const n in STRATS) for (const risk of [.01, .02]) for (const [w, a, b] of [['train', A, B], ['test', B, C]]) out(`MULTI ${n} ${risk} ${w}`, s(simulate(h4, n, a, b, C, risk)));
    for (const look of [14, 30, 60, 90]) for (const k of [3, 5]) for (const trend of [50, 100, 200]) for (const [w, a, b] of [['train', A, B], ['test', B, C]]) out(`ROT ${look} ${k} ${trend} ${w}`, s(rotate(d1, { look, k, trend }, a, b)));
  } catch (e) { out('ERROR', e.stack); }
});
