'use strict';
const API = process.env.MARKET_API || 'https://data-api.binance.vision';
async function get(path) {
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(API + path, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) { const e = new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 120)}`); e.fatal = r.status === 400 || r.status === 418 || r.status === 429 || r.status === 451; throw e; }
      return await r.json();
    } catch (e) { if (e.fatal || n >= 2) throw e; await new Promise(z => setTimeout(z, 1500 * (n + 1))); }
  }
}
// Appends candles to `a`, refreshing the last (still forming) one.
async function klines(symbol, interval, start, a = []) {
  let from = a.length ? a[a.length - 1].t : start;
  for (;;) {
    const rows = await get(`/api/v3/klines?symbol=${symbol}&interval=${interval}&startTime=${from}&limit=1000`);
    for (const k of rows) { const x = { t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[7] }; if (a.length && a[a.length - 1].t === x.t) a[a.length - 1] = x; else a.push(x); }
    if (rows.length < 1000) return a;
    from = rows[rows.length - 1][0] + 1;
  }
}
async function pool(items, n, f) { const q = [...items.entries()], out = []; await Promise.all(Array.from({ length: n }, async () => { while (q.length) { const [i, x] = q.shift(); out[i] = await f(x); } })); return out; }
module.exports = { get, klines, pool };
