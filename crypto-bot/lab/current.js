// Funding basket over 18 coins, real spot and perpetual prices. Rule fixed in advance: among the 8 variants take the highest
// 2021-2024 return with drawdown under 10%, then run ONLY that one on 2025-2026.
const { klines, pool } = require('../market'), { basket } = require('../basket');
const A = Date.UTC(2021, 0, 1), B = Date.UTC(2025, 0, 1), Y = Date.UTC(2026, 0, 1), C = Date.UTC(2026, 11, 29), S0 = Date.UTC(2020, 10, 1);
const COINS = 'BTC ETH XRP BNB ADA DOGE LTC LINK BCH XLM DOT TRX EOS XTZ ATOM UNI AAVE FIL'.split(' ').map(x => x + 'USDT');
async function fapi(p) { for (let n = 0; ; n++) { try { const r = await fetch('https://fapi.binance.com' + p, { signal: AbortSignal.timeout(20000) }); if (!r.ok) { const e = new Error('fapi ' + r.status); e.stop = [400, 403, 418, 429, 451].includes(r.status); throw e; } return await r.json(); } catch (e) { if (e.stop || n >= 2) throw e; await new Promise(z => setTimeout(z, 2000)); } } }
async function all(path, key, size) { const a = []; let t = S0; for (;;) { const r = await fapi(`${path}&startTime=${t}&limit=${size}`); a.push(...r); if (r.length < size) return a; t = key(r[r.length - 1]) + 1; } }
const s = r => { const m = new Map(); for (const [t, e] of r.curve) m.set(new Date(t).toISOString().slice(0, 7), e); let p = 1000; const v = [...m.values()].map(e => { const x = e / p - 1; p = e; return 100 * x; }), g = r.trades.map(x => x.pnl).sort((a, b) => b - a);
  return { ret: +(100 * r.ret).toFixed(1), dd: +(100 * r.maxDD).toFixed(1), n: r.trades.length, open: r.open.length, liq: r.liq, funding: +r.income.toFixed(0), costs: +r.costs.toFixed(0), share: +r.share.toFixed(2), best: +Math.max(...v).toFixed(1), worst: +Math.min(...v).toFixed(1), months: v.length, up: v.filter(x => x > 0).length, top: g.slice(0, 2).map(x => +x.toFixed(0)), bottom: g.slice(-2).map(x => +x.toFixed(0)) }; };
module.exports = async out => {
  const d = {};
  await pool(COINS, 3, async p => { try {
    const spot = await klines(p, '1d', S0), perp = (await all(`/fapi/v1/klines?symbol=${p}&interval=1d`, x => x[0], 1000)).map(k => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] })), fund = (await all(`/fapi/v1/fundingRate?symbol=${p}`, x => x.fundingTime, 1000)).map(x => ({ t: x.fundingTime, r: +x.fundingRate }));
    d[p] = { spot, perp, fund }; out('DATA ' + p, [spot.length, perp.length, fund.length, ...[spot[0], spot[spot.length - 1], perp[0], perp[perp.length - 1]].map(x => new Date(x.t).toISOString().slice(0, 10))]);
  } catch (e) { out('DATA ERR ' + p, e.message); } });
  out('COINS', Object.keys(d).length); if (Object.keys(d).length < COINS.length) return out('STOP', 'not every coin loaded, no test run');
  let best = null;
  for (const look of [7, 30]) for (const k of [3, 5]) for (const enter of [.1, .2]) { const o = { look, k, enter }, r = basket(d, o, A, B); out(`BASKET ${look} ${k} ${enter} train`, s(r)); if (r.maxDD < .1 && (!best || r.ret > best.ret)) best = { o, ret: r.ret }; }
  if (!best) return out('CHOSEN', null);
  out('CHOSEN', best.o); const r = basket(d, best.o, B, C); out('CHOSEN test', s(r));
  const cut = r.curve.filter(x => x[0] < Y).pop()[1]; out('CHOSEN by year', { y2025: +(cut / 10 - 100).toFixed(1), y2026: +(100 * r.equity / cut - 100).toFixed(1) });
  // Reference, not a variant: the running BTC+ETH carry account under the same stricter accounting.
  const two = { BTCUSDT: d.BTCUSDT, ETHUSDT: d.ETHUSDT }, h = { look: 7, k: 2, enter: -9, exit: -99 }; out('REF BTC+ETH train', s(basket(two, h, A, B))); out('REF BTC+ETH test', s(basket(two, h, B, C)));
};
