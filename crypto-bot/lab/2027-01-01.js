// Cross-exchange funding, Binance (A) against Bybit (B), 18 coins. Fixed in advance: among the 8 variants take the highest
// 2021-2024 return with drawdown under 10%, then run ONLY that one on 2025-2026.
// Account rule: profit in both periods, 2025-2026 drawdown under 20%, at least 30 closed trades in 2025-2026.
const { pool } = require('../market'), { crossFunding } = require('../crossfund');
const D = 864e5, A = Date.UTC(2021, 0, 1), B = Date.UTC(2025, 0, 1), Y = Date.UTC(2026, 0, 1), C = Date.UTC(2027, 0, 1), S0 = Date.UTC(2020, 10, 1);
const COINS = 'BTC ETH XRP BNB ADA DOGE LTC LINK BCH XLM DOT TRX EOS XTZ ATOM UNI AAVE FIL'.split(' ').map(x => x + 'USDT');
async function j(u) { for (let n = 0; ; n++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) { const e = new Error('HTTP ' + r.status + ' ' + new URL(u).host); e.stop = [400, 403, 418, 429, 451].includes(r.status); throw e; } const x = await r.json(); if (x.retCode) { const e = new Error('bybit ' + x.retCode + ' ' + x.retMsg); e.stop = true; throw e; } return x; } catch (e) { if (e.stop || n >= 2) throw e; await new Promise(z => setTimeout(z, 2000)); } } }
async function fapi(path, key, size) { const a = []; let t = S0; for (;;) { const r = await j(`https://fapi.binance.com${path}&startTime=${t}&limit=${size}`); a.push(...r); if (r.length < size) return a; t = key(r[r.length - 1]) + 1; } }
// Bybit returns the newest rows first, so walk backwards from the end.
async function bybit(path, key, size, endName) { const m = new Map(); let end = C - 1; for (;;) { const r = (await j(`https://api.bybit.com${path}&${endName}=${end}&limit=${size}`)).result.list, old = r.filter(x => key(x) <= end); for (const x of old) m.set(key(x), x); const first = Math.min(...old.map(key)); if (!old.length || first <= S0) break; end = first - 1; } return [...m.entries()].filter(x => x[0] >= S0).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
const cd = k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] }), day = t => new Date(t).toISOString().slice(0, 10), pc = x => +(100 * x).toFixed(1);
const s = r => { const m = new Map(); for (const [t, e] of r.curve) m.set(day(t).slice(0, 7), e); let p = 1000; const v = [...m.values()].map(e => { const x = e / p - 1; p = e; return x; }), g = r.trades.map(x => x.pnl).sort((a, b) => b - a), h = r.trades.map(x => (x.out - x.in) / D).sort((a, b) => a - b);
  return { ret: pc(r.ret), dd: pc(r.maxDD), n: r.trades.length, won: g.filter(x => x > 0).length, open: r.open.length, liq: r.liq, moves: r.moves, funding: +r.income.toFixed(0), costs: +r.costs.toFixed(0), share: +r.share.toFixed(2), medianDays: h[h.length >> 1] ?? null, best: pc(Math.max(...v)), worst: pc(Math.min(...v)), months: v.length, up: v.filter(x => x > 0).length, top: g.slice(0, 2).map(x => +x.toFixed(0)), bottom: g.slice(-2).map(x => +x.toFixed(0)) }; };
module.exports = async out => {
  const d = {};
  await pool(COINS, 3, async p => { try {
    const a = { perp: (await fapi(`/fapi/v1/klines?symbol=${p}&interval=1d`, x => x[0], 1000)).map(cd), fund: (await fapi(`/fapi/v1/fundingRate?symbol=${p}`, x => x.fundingTime, 1000)).map(x => ({ t: x.fundingTime, r: +x.fundingRate })) };
    const b = { perp: (await bybit(`/v5/market/kline?category=linear&symbol=${p}&interval=D`, x => +x[0], 1000, 'end')).map(cd), fund: (await bybit(`/v5/market/funding/history?category=linear&symbol=${p}`, x => +x.fundingRateTimestamp, 200, 'endTime')).map(x => ({ t: +x.fundingRateTimestamp, r: +x.fundingRate })) };
    if (![a.perp, a.fund, b.perp, b.fund].every(x => x.length)) throw new Error('empty ' + [a.perp, a.fund, b.perp, b.fund].map(x => x.length));
    d[p] = { A: a, B: b }; const gaps = x => x.filter((y, i) => i && y.t - x[i - 1].t !== D).length, days = f => new Set(f.map(x => Math.floor((x.t - 6e4) / D))).size;
    out('DATA ' + p, { bin: [a.perp.length, a.fund.length, days(a.fund), day(a.perp[0].t), day(a.perp[a.perp.length - 1].t)], byb: [b.perp.length, b.fund.length, days(b.fund), day(b.perp[0].t), day(b.fund[0].t), day(b.perp[b.perp.length - 1].t)], gaps: [gaps(a.perp), gaps(b.perp)] });
  } catch (e) { out('DATA ERR ' + p, e.message); } });
  out('COINS', Object.keys(d).length); if (Object.keys(d).length < COINS.length) return out('STOP', 'not every coin loaded, no test run');
  let best = null;
  for (const look of [7, 30]) for (const k of [3, 5]) for (const enter of [.05, .1]) { const o = { look, k, enter }, r = crossFunding(d, o, A, B); out(`CROSS ${look} ${k} ${enter} train`, s(r)); if (r.maxDD < .1 && (!best || r.ret > best.ret)) best = { o, ret: r.ret }; }
  if (!best) return out('CHOSEN', null);
  out('CHOSEN', best.o); const r = crossFunding(d, best.o, B, C); out('CHOSEN test', s(r));
  const cut = r.curve.filter(x => x[0] < Y).pop()[1]; out('CHOSEN by year', { y2025: pc(cut / 1000 - 1), y2026: pc(r.equity / cut - 1) });
  // Where the profit came from: same variant, no new parameters. price = result without funding and trading costs.
  for (const [k, x] of [['train', crossFunding(d, best.o, A, B)], ['test', r]]) { const g = {}; for (const y of x.trades) { const z = g[y.why] ||= { n: 0, pnl: 0, funding: 0 }; z.n++; z.pnl += y.pnl; z.funding += y.funding; }
    for (const z of Object.values(g)) { z.pnl = Math.round(z.pnl); z.funding = Math.round(z.funding); } out('SPLIT ' + k, { funding: Math.round(x.income), costs: Math.round(x.costs), price: Math.round(x.equity - 1000 - x.income + x.costs), byExit: g });
    out('EXTREMES ' + k, [...x.trades].sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl)).slice(0, 6).map(y => [y.pair, day(y.in), day(y.out), Math.round(y.pnl), Math.round(y.funding), y.why])); }
};
