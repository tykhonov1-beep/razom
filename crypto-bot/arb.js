'use strict';
// Cross-exchange price comparison from public tickers. Read-only: it never places orders.
const j = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'paper-bot' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const q = (o, s, b, a, bs, as) => { b = +b; a = +a; if (b > 0 && a > 0) o[s] = { b, a, bu: bs ? +bs * b : null, au: as ? +as * a : null }; };
// fee = taker fee per trade, deliberately on the high side
const EX = {
  Binance: { fee: 0.001, f: async o => { for (const x of await j('https://data-api.binance.vision/api/v3/ticker/bookTicker')) q(o, x.symbol, x.bidPrice, x.askPrice, x.bidQty, x.askQty); } },
  Bybit: { fee: 0.001, f: async o => { for (const x of (await j('https://api.bybit.com/v5/market/tickers?category=spot')).result.list) q(o, x.symbol, x.bid1Price, x.ask1Price, x.bid1Size, x.ask1Size); } },
  OKX: { fee: 0.001, f: async o => { for (const x of (await j('https://www.okx.com/api/v5/market/tickers?instType=SPOT')).data) q(o, x.instId.replace('-', ''), x.bidPx, x.askPx, x.bidSz, x.askSz); } },
  KuCoin: { fee: 0.001, f: async o => { for (const x of (await j('https://api.kucoin.com/api/v1/market/allTickers')).data.ticker) q(o, x.symbol.replace('-', ''), x.buy, x.sell, x.bestBidSize, x.bestAskSize); } },
  Gate: { fee: 0.002, f: async o => { for (const x of await j('https://api.gateio.ws/api/v4/spot/tickers')) q(o, x.currency_pair.replace('_', ''), x.highest_bid, x.lowest_ask, x.highest_size, x.lowest_size); } },
  MEXC: { fee: 0.001, f: async o => { for (const x of await j('https://api.mexc.com/api/v3/ticker/bookTicker')) q(o, x.symbol, x.bidPrice, x.askPrice, x.bidQty, x.askQty); } },
  WhiteBIT: { fee: 0.001, f: async o => { for (const [s, x] of Object.entries((await j('https://whitebit.com/api/v1/public/tickers')).result)) q(o, s.replace('_', ''), x.ticker.bid, x.ticker.ask); } },
};
let nets = null, netsAt = 0;
// Cheapest network fee per coin (KuCoin publishes it openly) as an estimate for the other exchanges.
async function networks() {
  if (nets && Date.now() - netsAt < 6 * 3600e3) return nets;
  const m = {}; for (const x of (await j('https://api.kucoin.com/api/v3/currencies')).data) {
    const c = (x.chains || []).filter(k => k.isWithdrawEnabled && k.isDepositEnabled).sort((a, b) => a.withdrawalMinFee - b.withdrawalMinFee)[0];
    if (c) m[x.currency] = { fee: +c.withdrawalMinFee, chain: c.chainName };
  }
  netsAt = Date.now(); return nets = m;
}
async function scan(size = 1000) {
  const books = {}, errors = [];
  await Promise.all(Object.entries(EX).map(async ([n, x]) => { try { const o = {}; await x.f(o); books[n] = o; } catch (e) { errors.push(n + ': ' + e.message); } }));
  let net = {}; try { net = await networks(); } catch (e) { errors.push('сети: ' + e.message); }
  const names = Object.keys(books), syms = new Set(names.flatMap(n => Object.keys(books[n]).filter(s => s.endsWith('USDT')))), rows = []; let compared = 0;
  for (const s of syms) {
    const at = names.filter(n => books[n][s]); if (at.length < 2) continue; compared++;
    const mid = at.map(n => (books[n][s].a + books[n][s].b) / 2).sort((a, b) => a - b)[Math.floor(at.length / 2)], coin = s.slice(0, -4);
    for (const A of at) for (const B of at) {
      if (A === B) continue; const a = books[A][s], b = books[B][s], gross = b.b / a.a - 1; if (gross <= 0) continue;
      // The same ticker can be a different coin elsewhere, so big gaps are flagged, not trusted.
      const odd = gross > 0.05 || Math.abs(a.a / mid - 1) > 0.05 || Math.abs(b.b / mid - 1) > 0.05;
      const depth = Math.min(a.au ?? Infinity, b.bu ?? Infinity), use = Math.min(size, depth), nf = net[coin];
      const wd = nf ? nf.fee * a.a : null, fees = use * (EX[A].fee + EX[B].fee);
      rows.push({ coin, buy: A, sell: B, ask: a.a, bid: b.b, gross, use, depth: isFinite(depth) ? depth : null, fees, network: wd, chain: nf?.chain || null, profit: wd === null ? null : use * gross - fees - wd, odd });
    }
  }
  const ok = rows.filter(x => !x.odd && x.profit !== null && x.use >= 50);
  const best = ok.sort((a, b) => b.profit - a.profit).slice(0, 12);
  const uah = names.filter(n => books[n].USDTUAH).map(n => ({ ex: n, buy: books[n].USDTUAH.a, sell: books[n].USDTUAH.b, fee: EX[n].fee }));
  return { at: Date.now(), size, exchanges: names, errors, compared, positive: ok.filter(x => x.profit > 0).length, overDollar: ok.filter(x => x.profit > 1).length, best, uah, suspicious: rows.filter(x => x.odd).length };
}
module.exports = { scan, EX };
