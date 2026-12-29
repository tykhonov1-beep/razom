'use strict';
const http = require('http');
const { STRATS, simulate, hold, H4, START_CASH } = require('./engine');
const PAIRS = ['BTCUSDT', 'ETHUSDT'], API = process.env.MARKET_API || 'https://data-api.binance.vision';
const HIST = Date.UTC(2020, 9, 1), BT = Date.UTC(2021, 0, 1), SPLIT = Date.UTC(2025, 0, 1);
const LIVE = Date.parse(process.env.LIVE_START || '2026-12-30T00:00:00Z');
const cache = {}; let busy = null, fetched = 0, backtest = null, lastError = null;

async function load(p) {
  const a = cache[p] || (cache[p] = []);
  let from = a.length ? a[a.length - 1].t : HIST;
  for (;;) {
    const r = await fetch(`${API}/api/v3/klines?symbol=${p}&interval=4h&startTime=${from}&limit=1000`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`${p}: HTTP ${r.status} ${(await r.text()).slice(0, 150)}`);
    const rows = await r.json();
    for (const k of rows) {
      const x = { t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] };
      if (a.length && a[a.length - 1].t === x.t) a[a.length - 1] = x; else a.push(x);
    }
    if (rows.length < 1000) return;
    from = rows[rows.length - 1][0] + 1;
  }
}
async function refresh() {
  if (Date.now() - fetched < 60e3) return;
  busy ||= (async () => { try { for (const p of PAIRS) await load(p); fetched = Date.now(); lastError = null; } catch (e) { lastError = String(e.message || e); console.error(lastError); } finally { busy = null; } })();
  await busy;
}
async function state() {
  await refresh();
  if (!fetched) return { ok: false, error: lastError };
  const now = Date.now(), run = (a, b) => ({ from: a, to: b, hold: hold(cache, a, b), results: Object.keys(STRATS).map(n => { const r = simulate(cache, n, a, b, now); return { ...r, tradeCount: r.trades.length, trades: undefined, open: undefined }; }) });
  backtest ||= [run(BT, SPLIT), run(SPLIT, LIVE)];
  return { ok: true, mode: 'paper', now, fetched, error: lastError, liveStart: LIVE, nextCandle: (Math.floor(now / H4) + 1) * H4,
    prices: Object.fromEntries(PAIRS.map(p => [p, cache[p][cache[p].length - 1].c])),
    live: Object.keys(STRATS).map(n => simulate(cache, n, LIVE, Infinity, now)), backtest };
}
const dt = t => new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const usd = v => (v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = v => (v < 0 ? '−' : v > 0 ? '+' : '') + Math.abs(v * 100).toFixed(1).replace('.', ',') + '%';
const cls = v => v > 0 ? 'up' : v < 0 ? 'dn' : '';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function page(s) {
  const css = `:root{color-scheme:light dark;--b:#f6f7f8;--c:#fff;--t:#15191d;--m:#5d6871;--l:#dfe3e6;--u:#08734a;--d:#b3261e}@media(prefers-color-scheme:dark){:root{--b:#101315;--c:#191d20;--t:#eceff1;--m:#9ba6ae;--l:#2c3338;--u:#4cc48f;--d:#ff8a80}}*{box-sizing:border-box}body{margin:0;background:var(--b);color:var(--t);font:16px/1.5 system-ui,sans-serif}main{max-width:900px;margin:auto;padding:28px 16px 60px}h1{font-size:26px;margin:0}h2{font-size:19px;margin:36px 0 10px}p{margin:6px 0;color:var(--m)}.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}.k{background:var(--c);border:1px solid var(--l);border-radius:10px;padding:16px}.k b{display:block;font-size:26px;font-variant-numeric:tabular-nums}.up{color:var(--u)}.dn{color:var(--d)}.w{overflow-x:auto;background:var(--c);border:1px solid var(--l);border-radius:10px}table{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums}th,td{padding:9px 12px;text-align:left;white-space:nowrap;border-bottom:1px solid var(--l)}tr:last-child td{border:0}th{color:var(--m);font-weight:500}`;
  const wrap = b => `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="120"><title>Тестовый крипто-бот</title><style>${css}</style><main>${b}</main></html>`;
  if (!s.ok) return wrap(`<h1>Нет данных с биржи</h1><p>${esc(s.error)}</p>`);
  const tbl = (h, rows, none) => rows.length ? `<div class="w"><table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table></div>` : `<p>${none}</p>`;
  const c = (v, f) => `<span class="${cls(v)}">${f(v)}</span>`;
  const open = s.live.flatMap(r => r.open.map(o => [r.title, o.pair, dt(o.in), usd(o.entry), usd(o.price), usd(o.stop), usd(o.cost), c(o.pnl, usd)]));
  const done = s.live.flatMap(r => r.trades.map(o => ({ ...o, title: r.title }))).sort((a, b) => b.out - a.out).map(o => [o.title, o.pair, dt(o.in), dt(o.out), usd(o.entry), usd(o.exit), o.why, c(o.pnl, usd)]);
  return wrap(`<h1>Тестовый крипто-бот</h1><p>Виртуальные деньги, реальные цены Binance. BTC ${usd(s.prices.BTCUSDT)}, ETH ${usd(s.prices.ETHUSDT)}. Обновлено ${dt(s.fetched)}.</p>${s.error ? `<p class="dn">Последнее обновление не удалось: ${esc(s.error)}</p>` : ''}
<h2>Счета с ${dt(s.liveStart)}</h2><div class="g">${s.live.map(r => `<div class="k">${r.title}<b>${usd(r.equity)}</b><span class="${cls(r.ret)}">${pct(r.ret)}</span> · сделок: ${r.trades.length + r.open.length}</div>`).join('')}</div><p>У каждой стратегии свой счёт, старт ${usd(START_CASH)}. Следующая проверка сигналов: ${dt(s.nextCandle)}.</p>
<h2>Открытые позиции</h2>${tbl(['Стратегия', 'Пара', 'Вход', 'Цена входа', 'Сейчас', 'Стоп', 'Вложено', 'Результат'], open, 'Пока нет. Бот ждёт сигнала.')}
<h2>Закрытые сделки</h2>${tbl(['Стратегия', 'Пара', 'Вход', 'Выход', 'Цена входа', 'Цена выхода', 'Причина', 'Результат'], done, 'Пока нет.')}
<h2>Проверка на истории</h2>${s.backtest.map(b => `<p>${dt(b.from).slice(0, 10)} – ${dt(b.to).slice(0, 10)}. Просто держать BTC и ETH поровну: ${pct(b.hold)}</p>` + tbl(['Стратегия', 'Итог', 'Макс. просадка', 'Сделок', 'Прибыльных'], b.results.map(r => [r.title, c(r.ret, pct), pct(-r.maxDD), r.tradeCount, r.winRate === null ? '–' : (r.winRate * 100).toFixed(0) + '%']), '')).join('')}
<p>Учтены комиссия 0,1% и проскальзывание 0,05% на каждую операцию. Риск до стопа около 2% счёта на сделку. Прошлый результат не гарантирует будущий.</p>`);
}
if (require.main === module) http.createServer(async (q, r) => {
  try {
    if (q.url === '/health') return r.end('ok');
    if (q.url !== '/' && q.url !== '/api/state') { r.statusCode = 404; return r.end('not found'); }
    const s = await state(), j = q.url === '/api/state';
    r.writeHead(s.ok ? 200 : 503, { 'content-type': j ? 'application/json' : 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    r.end(j ? JSON.stringify(s) : page(s));
  } catch (e) { console.error(e); r.statusCode = 500; r.end('error'); }
}).listen(process.env.PORT || 3000, () => { console.log('paper bot up'); state().then(s => console.log('SUMMARY ' + JSON.stringify(s))).catch(console.error); });
