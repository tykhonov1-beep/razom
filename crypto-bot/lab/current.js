const { get, pool } = require('../market');
const STABLE = /^(USDC|FDUSD|TUSD|USDP|DAI|BUSD|USD1|USDE|USDS|XUSD|BFUSD|RLUSD|PYUSD|USDD|U|EUR|EURI|AEUR|GBP|PAXG|XAUT|WBTC|WBETH|BNSOL)USDT$|(UP|DOWN|BULL|BEAR)USDT$/;
module.exports = async out => {
  const syms = (await get('/api/v3/exchangeInfo?permissions=SPOT')).symbols.filter(x => x.quoteAsset === 'USDT').map(x => x.symbol);
  const from = Date.UTC(2024, 0, 1), rows = [];
  await pool(syms, 6, async s => { const k = await get(`/api/v3/klines?symbol=${s}&interval=1d&startTime=0&limit=62`); if (k.length) rows.push({ s, t: k[0][0], k: k.map(x => ({ o: +x[1], h: +x[2], c: +x[4] })) }); });
  rows.sort((a, b) => a.t - b.t);
  const n = rows.filter(r => r.t >= from && !STABLE.test(r.s));
  out('COUNT', { all: syms.length, got: rows.length, since2024: n.length });
  for (const [name, a, b] of [['2024', from, Date.UTC(2025, 0, 1)], ['2025', Date.UTC(2025, 0, 1), Date.UTC(2026, 0, 1)], ['2026', Date.UTC(2026, 0, 1), Infinity], ['ALL', from, Infinity]])
    for (const d of [1, 3, 7, 30, 60]) { // buy at the open of day 2, sell at the close d days later, 0.3% costs
      const v = n.filter(r => r.t >= a && r.t < b && r.k.length > d + 1).map(r => 100 * r.k[d].c / r.k[1].o * 0.997).sort((x, y) => x - y); if (!v.length) continue;
      out(`NEW ${name} ${d}`, { n: v.length, median: +v[v.length >> 1].toFixed(1), mean: +(v.reduce((x, y) => x + y, 0) / v.length).toFixed(1), up: +(v.filter(x => x > 100).length / v.length).toFixed(2), x3: v.filter(x => x >= 300).length, half: +(v.filter(x => x <= 50).length / v.length).toFixed(2), max: +v[v.length - 1].toFixed(0) });
    }
  out('RECENT', rows.filter(r => r.t > Date.now() - 75 * 864e5).map(r => [r.s, r.t]));
  for (let i = 0; i < syms.length; i += 150) out('SYMS', syms.slice(i, i + 150).map(s => s.slice(0, -4)).join(' '));
};
