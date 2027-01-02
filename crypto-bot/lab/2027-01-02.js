// Calendar spread on BTC and ETH: long spot, short Binance USDT quarterly, held to delivery. Fixed in advance:
// 4 variants (nearest contract or the best of all listed; net yearly premium over 0 or 5%), pick the highest 2021-2024 return with drawdown
// under 10%, run ONLY that one on 2025-2026. Account rule: profit in both periods, 2025-2026 drawdown under 20%, at least 10 closed trades
// there, and a better 2025-2026 result than the running "spot + perpetual" account (+3.7% in lab-2026-12-30c), otherwise it adds nothing.
const { klines, get, pool } = require('../market'), { calendar, expiries } = require('../calendar');
const D = 864e5, A = Date.UTC(2021, 0, 1), B = Date.UTC(2025, 0, 1), Y = Date.UTC(2026, 0, 1), C = Date.UTC(2027, 0, 1);
async function j(u) { for (let n = 0; ; n++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) { const e = new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 100)); e.stop = [400, 403, 418, 429, 451].includes(r.status); throw e; } return await r.json(); } catch (e) { if (e.stop || n >= 2) throw e; await new Promise(z => setTimeout(z, 2000)); } } }
const cd = k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] }), day = t => new Date(t).toISOString().slice(0, 10), pc = x => +(100 * x).toFixed(2);
const s = r => { const m = new Map(); for (const [t, e] of r.curve) m.set(day(t).slice(0, 7), e); let p = 1000; const v = [...m.values()].map(e => { const x = e / p - 1; p = e; return x; });
  return { ret: pc(r.ret), dd: pc(r.maxDD), n: r.trades.length, won: r.trades.filter(x => x.pnl > 0).length, open: r.open.length, liq: r.liq, liqPnl: Math.round(r.trades.filter(x => x.why === 'ликвидация').reduce((a, x) => a + x.pnl, 0)), costs: Math.round(r.costs), share: +r.share.toFixed(2), best: pc(Math.max(...v)), worst: pc(Math.min(...v)), months: v.length, up: v.filter(x => x > 0).length }; };
module.exports = async out => {
  const d = {}, err = [], guess = []; let bad = 0;
  for (const p of ['BTCUSDT', 'ETHUSDT']) {
    const spot = (await klines(p, '1d', Date.UTC(2020, 11, 1))).filter(x => x.t < C), raw = await j('https://fapi.binance.com/futures/data/delivery-price?pair=' + p), dp = new Map(raw.map(x => [day(x.deliveryTime), +x.deliveryPrice])); out('DELIVERY ' + p, [raw.length, raw[0], raw[raw.length - 1]]);
    const fut = (await pool(expiries(2021, 2027).filter(e => e < Date.UTC(2027, 6, 1)), 3, async exp => { const name = p + '_' + day(exp).slice(2).replace(/-/g, ''); try {
      const c = (await j(`https://fapi.binance.com/fapi/v1/klines?symbol=${name}&interval=1d&limit=1000`)).map(cd).filter(x => x.t < C && x.t <= exp); if (!c.length) throw new Error('empty');
      const h = exp < C ? await get(`/api/v3/klines?symbol=${p}&interval=1m&startTime=${exp - 36e5}&limit=60`) : null;
      if (h && (h.length !== 60 || h[0][0] !== exp - 36e5)) throw new Error('minutes ' + h.length);
      // The exchange publishes only recent delivery prices; for the others use the last-hour average of spot minutes, checked below on the known ones.
      const est = h && h.reduce((a, x) => a + +x[4], 0) / 60, known = dp.get(day(exp)), f = { name, exp, settle: known || est, spotAtExp: h && +h[59][4], c }; if (h && known) err.push(pc(est / known - 1)); if (h && !known) guess.push(name);
      if (h && !f.settle) throw new Error('no delivery price');
      const S = new Map(spot.map(x => [x.t, x.c])); out('DATA ' + name, [c.length, day(c[0].t), day(c[c.length - 1].t), c.filter((x, i) => i && x.t - c[i - 1].t !== D).length, f.settle, f.spotAtExp, 'premium% at 90d', ...[90].map(n => { const t = Math.floor(exp / D) * D - n * D, x = c.find(y => y.t === t); return x ? pc(x.c / S.get(t) - 1) : null; })]);
      return f; } catch (e) { bad++; out('DATA ERR ' + name, e.message); return null; } })).filter(Boolean);
    d[p] = { spot, fut };
  }
  out('SETTLE estimate against official, %', { n: err.length, mean: +(err.reduce((a, x) => a + x, 0) / err.length).toFixed(3), worst: [Math.min(...err), Math.max(...err)], estimated: guess });
  if (bad) return out('STOP', bad + ' contracts missing, no test run');
  let best = null;
  for (const which of ['near', 'best']) for (const enter of [0, .05]) { const o = { which, enter }, r = calendar(d, o, A, B); out(`CAL ${which} ${enter} train`, s(r)); if (r.maxDD < .1 && (!best || r.ret > best.ret)) best = { o, ret: r.ret }; }
  if (!best) return out('CHOSEN', null);
  out('CHOSEN', best.o); const r = calendar(d, best.o, B, C); out('CHOSEN test', s(r));
  const cut = r.curve.filter(x => x[0] < Y).pop()[1]; out('CHOSEN by year', { y2025: pc(cut / 1000 - 1), y2026: pc(r.equity / cut - 1) });
  // Diagnostic only: same variant when the coin is sold exactly at the delivery price, so luck of the exit minute is removed.
  const even = Object.fromEntries(Object.entries(d).map(([p, x]) => [p, { ...x, fut: x.fut.map(f => ({ ...f, spotAtExp: f.settle })) }]));
  out('CHOSEN even exit', { train: s(calendar(even, best.o, A, B)), test: s(calendar(even, best.o, B, C)) });
  const list = x => [...x.trades, ...x.open].map(y => [y.name, day(y.in), y.out ? day(y.out) : 'open', pc(y.basis), +y.pnl.toFixed(1), y.why]);
  out('TRADES train', list(calendar(d, best.o, A, B))); out('TRADES test', list(r));
};
