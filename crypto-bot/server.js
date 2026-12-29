'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { STRATS, simulate, rotate, H4, START_CASH } = require('./engine');
const { get, klines, pool } = require('./market');
const LIVE = Date.parse(process.env.LIVE_START || '2026-12-30T00:00:00Z'), DAY = 864e5;
// Fixed history starts keep every recalculation identical after a restart.
const H4_FROM = Date.UTC(2026, 5, 1), D1_FROM = Date.UTC(2026, 0, 1);
const MAIN = ['BTCUSDT', 'ETHUSDT'];
const ROT = 'BTC ETH BNB XRP ADA DOGE LTC LINK DOT BCH XLM TRX XTZ ATOM UNI AAVE FIL'.split(' ').map(x => x + 'USDT');
const ROT_OPT = { look: 30, k: 5, trend: 100 };
const WATCH = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'];
const STABLE = /^(USDC|FDUSD|TUSD|USDP|DAI|BUSD|USD1|USDE|USDS|XUSD|BFUSD|RLUSD|PYUSD|USDD|U|EUR|EURI|AEUR|GBP|TRY|BRL|PAXG|XAUT|WBTC|WBETH|BNSOL)USDT$|(UP|DOWN|BULL|BEAR)USDT$/;
const h4 = {}, d1 = {}, h1 = {}, sd = {};
const jobs = {};
// Runs f at most once per ttl; a failure is recorded and the last good data stays in use.
async function every(k, ttl, f) {
  const j = jobs[k] ||= { at: 0, busy: null, err: null };
  if (Date.now() - j.at < ttl) return;
  await (j.busy ||= (async () => { try { await f(); j.at = Date.now(); j.err = null; } catch (e) { j.err = `${k}: ${e.message}`; console.error(j.err); } finally { j.busy = null; } })());
}
let scan = [];
async function refresh() {
  await Promise.all([
    every('цены', 10e3, () => pool(MAIN, 2, async p => { await klines(p, '4h', H4_FROM, h4[p] ||= []); })),
    every('монеты', 60e3, () => pool(ROT, 4, async p => { await klines(p, '1d', D1_FROM, d1[p] ||= []); })),
    every('скачки', 60e3, () => pool(WATCH, 3, async p => { await klines(p, '1h', Date.now() - 8 * DAY, h1[p] ||= []); })),
    every('сканер', 120e3, async () => {
      const all = await get('/api/v3/ticker/24hr?type=MINI');
      const top = all.filter(x => x.symbol.endsWith('USDT') && !STABLE.test(x.symbol) && +x.quoteVolume > 1e7).sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, 40);
      await every('сканер-история', 3600e3, () => pool(top, 4, async x => { sd[x.symbol] = await klines(x.symbol, '1d', Date.now() - 40 * DAY); }));
      scan = top.map(x => {
        const c = (sd[x.symbol] || []).slice(0, -1), n = c.length, px = +x.lastPrice, back = d => n >= d ? px / c[n - d].c - 1 : null;
        const avg = n >= 20 ? c.slice(-20).reduce((s, k) => s + k.v, 0) / 20 : null;
        return { symbol: x.symbol, price: px, d1: px / +x.openPrice - 1, d7: back(7), d30: back(30), volume: +x.quoteVolume, surge: avg ? +x.quoteVolume / avg : null, high: n >= 30 && px >= Math.max(...c.slice(-30).map(k => k.h)) * 0.97 };
      });
    }),
  ]);
}
function jumps(now) {
  return WATCH.flatMap(p => (h1[p] || []).map(k => ({ symbol: p, t: k.t, move: k.c / k.o - 1 }))).filter(x => Math.abs(x.move) >= (MAIN.includes(x.symbol) ? 0.015 : 0.025) && x.t > now - 7 * DAY).sort((a, b) => b.t - a.t);
}
async function state() {
  await refresh();
  const now = Date.now(), errors = Object.values(jobs).map(j => j.err).filter(Boolean);
  if (!jobs['цены'].at || !jobs['монеты'].at) return { ok: false, errors };
  const acc = Object.keys(STRATS).map(n => ({ step: H4, ...simulate(Object.fromEntries(MAIN.map(p => [p, h4[p]])), n, LIVE, Infinity, now) }));
  acc.push({ step: DAY, name: 'Rotation', title: 'Ротация монет', ...rotate(Object.fromEntries(ROT.map(p => [p, d1[p]])), ROT_OPT, LIVE, Infinity) });
  const ago = (r, ms) => { const c = r.curve.filter(([t]) => t + r.step <= now - ms); return r.equity / (c.length ? c[c.length - 1][1] : START_CASH) - 1; };
  const accounts = acc.map(r => ({ name: r.name, title: r.title, equity: r.equity, total: r.ret, day: ago(r, DAY), week: ago(r, 7 * DAY), maxDD: r.maxDD, winRate: r.winRate, open: r.open, trades: r.trades }));
  const px = Object.fromEntries(WATCH.map(p => [p, h1[p]?.length ? h1[p][h1[p].length - 1].c : null]));
  const chg = (p, h) => { const a = h1[p] || [], i = a.length - 1 - h; return i >= 0 ? a[a.length - 1].c / a[i].c - 1 : null; };
  return { ok: true, mode: 'paper', now, liveStart: LIVE, nextCandle: (Math.floor(now / H4) + 1) * H4, errors, accounts,
    market: WATCH.map(p => ({ symbol: p, price: px[p], d1: chg(p, 24), d7: chg(p, 168) })), jumps: jumps(now), scan };
}
const dt = t => new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const usd = v => { const a = Math.abs(v), d = a >= 1 ? 2 : a >= 0.01 ? 4 : 8; return (v < 0 ? '−' : '') + '$' + a.toLocaleString('ru-RU', { minimumFractionDigits: Math.min(d, 4), maximumFractionDigits: d }); };
const pct = v => v === null || v === undefined ? '–' : (v <= -0.0005 ? '−' : v >= 0.0005 ? '+' : '') + Math.abs(v * 100).toFixed(1).replace('.', ',') + '%';
const c = (v, f = pct) => `<span class="${v >= 0.0005 ? 'up' : v <= -0.0005 ? 'dn' : ''}">${f(v)}</span>`;
const esc = s => String(s).replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
const coin = s => s.replace(/USDT$/, '');
const tbl = (h, rows, none) => rows.length ? `<div class="w"><table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table></div>` : `<p>${none}</p>`;
function body(s) {
  if (!s.ok) return `<h1>Нет данных с биржи</h1><p>${s.errors.map(esc).join('<br>')}</p>`;
  const sum = s.accounts.reduce((a, r) => a + r.equity, 0), base = START_CASH * s.accounts.length;
  const open = s.accounts.flatMap(r => r.open.map(o => [r.title, coin(o.pair), dt(o.in), usd(o.entry), `<span data-p="${o.pair}">${usd(o.price)}</span>`, o.stop ? usd(o.stop) : '–', usd(o.cost), c(o.pnl, usd)]));
  const done = s.accounts.flatMap(r => r.trades.map(o => ({ ...o, title: r.title }))).sort((a, b) => b.out - a.out).slice(0, 50).map(o => [o.title, coin(o.pair), dt(o.in), dt(o.out), usd(o.entry), usd(o.exit), o.why, c(o.pnl, usd)]);
  const lead = [...s.scan].filter(x => x.d30 !== null).sort((a, b) => b.d30 - a.d30).slice(0, 12);
  return `<header><div><h1>Крипто-бот</h1><p>Виртуальные деньги, реальные цены Binance</p></div><div class="tot"><b>${usd(sum)}</b>${c(sum / base - 1)} с начала</div></header>
${s.errors.length ? `<p class="dn">Часть данных не обновилась: ${s.errors.map(esc).join('; ')}</p>` : ''}
<div class="g m">${s.market.map(x => `<div class="k"><span>${coin(x.symbol)}</span><b data-p="${x.symbol}">${x.price ? usd(x.price) : '–'}</b><small>сутки ${c(x.d1)} · неделя ${c(x.d7)}</small></div>`).join('')}</div>
<h2>Счета</h2><div class="g">${s.accounts.map(r => `<div class="k"><span>${r.title}</span><b>${usd(r.equity)}</b><small>сутки ${c(r.day)} · неделя ${c(r.week)}</small><small>сделок: ${r.trades.length + r.open.length}, просадка до ${pct(-r.maxDD)}</small></div>`).join('')}</div>
<p>На каждом счёте стартовали ${usd(START_CASH)}, отсчёт с ${dt(s.liveStart)}. Следующий сигнал возможен в ${dt(s.nextCandle)}.</p>
<h2>Открытые позиции</h2>${tbl(['Счёт', 'Монета', 'Вход', 'Цена входа', 'Сейчас', 'Стоп', 'Вложено', 'Результат'], open, 'Пока нет. Бот ждёт сигнала.')}
<h2>Закрытые сделки</h2>${tbl(['Счёт', 'Монета', 'Вход', 'Выход', 'Цена входа', 'Цена выхода', 'Причина', 'Результат'], done, 'Пока нет.')}
<h2>Резкие движения за неделю</h2>${tbl(['Когда', 'Монета', 'За час'], s.jumps.slice(0, 15).map(x => [dt(x.t), coin(x.symbol), c(x.move)]), 'Резких часовых движений не было.')}
<h2>Монеты под наблюдением</h2><p>Лидеры роста за 30 дней среди 40 самых торгуемых. Это список для наблюдения, а не совет покупать: такие монеты чаще всего и падают резче.</p>${tbl(['Монета', 'Цена', 'Сутки', '7 дней', '30 дней', 'Оборот за сутки', 'Оборот к среднему', 'У максимума'], lead.map(x => [coin(x.symbol), usd(x.price), c(x.d1), c(x.d7), c(x.d30), '$' + Math.round(x.volume / 1e6) + ' млн', x.surge ? '×' + x.surge.toFixed(1).replace('.', ',') : '–', x.high ? 'да' : '']), 'Данные загружаются.')}
<h2>Как бот решает</h2><ul><li><b>Пробой максимума.</b> Покупает BTC или ETH, когда цена выше максимума за 20 свечей и выше длинного тренда. Продаёт при падении ниже минимума за 10 свечей.</li><li><b>Покупка просадки.</b> Покупает сильное падение внутри растущего тренда, продаёт на отскоке.</li><li><b>Пересечение средних.</b> Покупает, когда быстрая средняя обгоняет медленную, продаёт при обратном.</li><li><b>Ротация монет.</b> Раз в неделю держит до 5 самых сильных монет из 17. Если биткоин ниже своей 100-дневной средней, сидит в долларах.</li></ul><p>В первых трёх стратегиях есть стоп-лосс 6–8%, на сделку рискуем около 2% счёта. Плеча нет нигде.</p>
<h2>Почему сигнал раз в 4 часа</h2><p>Одна и та же стратегия «пробой», 2025–2026, с комиссиями:</p>${tbl(['Свеча', 'Сделок', 'Итог'], [['5 минут', '4328', c(-.96)], ['15 минут', '1609', c(-.735)], ['1 час', '375', c(-.225)], ['4 часа', '85', c(.042)]], '')}<p>Прошлый результат не гарантирует будущий.</p>`;
}
const css = `:root{color-scheme:light dark;--b:#f4f6f5;--c:#fff;--t:#14201b;--m:#586860;--l:#dbe2de;--u:#08734a;--d:#b3261e}@media(prefers-color-scheme:dark){:root{--b:#0d1412;--c:#15201c;--t:#e9f0ec;--m:#93a59c;--l:#26342e;--u:#4cc48f;--d:#ff8a80}}*{box-sizing:border-box}body{margin:0;background:var(--b);color:var(--t);font:16px/1.5 system-ui,sans-serif}main{max-width:1000px;margin:auto;padding:max(24px,env(safe-area-inset-top)) 16px 60px}header{display:flex;justify-content:space-between;align-items:end;gap:16px;flex-wrap:wrap;margin-bottom:18px}h1{font-size:26px;margin:0}h2{font-size:19px;margin:34px 0 10px}p,li{margin:6px 0;color:var(--m)}li b{color:var(--t)}ul{padding-left:20px}.tot b{font-size:28px;margin-right:8px}.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}.m{grid-template-columns:repeat(auto-fit,minmax(165px,1fr))}.k{background:var(--c);border:1px solid var(--l);border-radius:10px;padding:14px}.k>span{color:var(--m)}.k b{display:block;font-size:22px}.k small{display:block;color:var(--m);font-size:13px}b,td{font-variant-numeric:tabular-nums}.up{color:var(--u)}.dn{color:var(--d)}.w{overflow-x:auto;background:var(--c);border:1px solid var(--l);border-radius:10px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:9px 12px;text-align:left;white-space:nowrap;border-bottom:1px solid var(--l)}tr:last-child td{border:0}th{color:var(--m);font-weight:500}`;
// Live prices come straight from Binance's public stream; accounts are recalculated on the server.
const js = `const f=v=>{const a=Math.abs(v),d=a>=1?2:a>=.01?4:8;return'$'+a.toLocaleString('ru-RU',{minimumFractionDigits:Math.min(d,4),maximumFractionDigits:d})};let ws,px={},key='';
const paint=()=>document.querySelectorAll('[data-p]').forEach(e=>{const v=px[e.dataset.p];if(v)e.textContent=f(v)});
function live(){const s=[...new Set([...document.querySelectorAll('[data-p]')].map(e=>e.dataset.p.toLowerCase()+'@miniTicker'))].sort(),k=s.join('/');if(!k||(k===key&&ws&&ws.readyState<2))return;key=k;if(ws)ws.close();ws=new WebSocket('wss://data-stream.binance.vision/stream?streams='+k);ws.onmessage=m=>{const d=JSON.parse(m.data).data;px[d.s]=+d.c;paint()}}
async function pull(){if(document.hidden)return;try{const r=await fetch('/part');if(r.ok){const t=await r.text(),y=scrollY;document.querySelector('main').innerHTML=t;paint();scrollTo(0,y)}}catch(e){}live()}
live();setInterval(pull,20000);document.addEventListener('visibilitychange',pull)`;
const page = s => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,viewport-fit=cover"><meta name="robots" content="noindex"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Крипто-бот"><meta name="theme-color" content="#0f2a22"><link rel="manifest" href="/manifest.json"><link rel="icon" href="/icon-180.png"><link rel="apple-touch-icon" href="/icon-180.png"><title>Крипто-бот</title><style>${css}</style></head><body><main>${body(s)}</main><script>${js}</script></body></html>`;
function report(s) {
  if (!s.ok) return 'НЕТ ДАННЫХ: ' + s.errors.join('; ');
  const y = s.now - DAY, L = [`ОТЧЁТ БОТА (виртуальные деньги), ${dt(s.now)} по Киеву, счета работают с ${dt(s.liveStart)}`];
  if (s.errors.length) L.push('Ошибки данных: ' + s.errors.join('; '));
  L.push('СЧЕТА (старт $1000 каждый):'); for (const r of s.accounts) L.push(`- ${r.title}: ${usd(r.equity)}; сутки ${pct(r.day)}; неделя ${pct(r.week)}; с начала ${pct(r.total)}; макс. просадка ${pct(-r.maxDD)}; закрытых сделок ${r.trades.length}, открытых ${r.open.length}`);
  L.push('ОТКРЫТО за сутки:', ...s.accounts.flatMap(r => [...r.open, ...r.trades].filter(o => o.in >= y).map(o => `- ${r.title}: ${o.pair} ${dt(o.in)} по ${usd(o.entry)}`)));
  L.push('ЗАКРЫТО за сутки:', ...s.accounts.flatMap(r => r.trades.filter(o => o.out >= y).map(o => `- ${r.title}: ${o.pair} ${dt(o.out)}, ${o.why}, результат ${usd(o.pnl)}`)));
  L.push('ОТКРЫТЫЕ ПОЗИЦИИ:', ...s.accounts.flatMap(r => r.open.map(o => `- ${r.title}: ${o.pair} вход ${usd(o.entry)}, сейчас ${usd(o.price)}, результат ${usd(o.pnl)}`)));
  L.push('РЫНОК:', ...s.market.map(x => `- ${x.symbol}: ${usd(x.price)}; сутки ${pct(x.d1)}; неделя ${pct(x.d7)}`));
  L.push('РЕЗКИЕ ЧАСОВЫЕ ДВИЖЕНИЯ за сутки:', ...s.jumps.filter(x => x.t >= y).map(x => `- ${x.symbol} ${dt(x.t)}: ${pct(x.move)}`));
  L.push('ЛИДЕРЫ ЗА 30 ДНЕЙ (наблюдение):', ...[...s.scan].filter(x => x.d30 !== null).sort((a, b) => b.d30 - a.d30).slice(0, 8).map(x => `- ${x.symbol}: сутки ${pct(x.d1)}, 7 дней ${pct(x.d7)}, 30 дней ${pct(x.d30)}, оборот к среднему ×${x.surge ? x.surge.toFixed(1) : '?'}`));
  return L.join('\n');
}
const ICONS = new Set(['/icon-180.png', '/icon-512.png']);
const MANIFEST = JSON.stringify({ name: 'Крипто-бот', short_name: 'Крипто-бот', start_url: '/', display: 'standalone', background_color: '#0d1412', theme_color: '#0f2a22', icons: [180, 512].map(n => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })) });
if (require.main === module) http.createServer(async (q, r) => {
  const send = (code, type, b) => { r.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); r.end(b); };
  try {
    const u = q.url.split('?')[0];
    if (u === '/health') return send(200, 'text/plain', 'ok');
    if (u === '/manifest.json') return send(200, 'application/manifest+json', MANIFEST);
    if (ICONS.has(u)) return send(200, 'image/png', fs.readFileSync(path.join(__dirname, 'public', u)));
    if (!['/', '/part', '/api/state', '/report'].includes(u)) return send(404, 'text/plain', 'not found');
    const s = await state(), code = s.ok ? 200 : 503;
    if (u === '/api/state') return send(code, 'application/json', JSON.stringify(s));
    if (u === '/report') return send(code, 'text/html; charset=utf-8', `<!doctype html><title>Отчёт бота</title><pre>${esc(report(s))}</pre>`);
    send(code, 'text/html; charset=utf-8', u === '/' ? page(s) : body(s));
  } catch (e) { console.error(e); send(500, 'text/plain', 'error'); }
}).listen(process.env.PORT || 3000, () => { console.log('paper bot v2 up'); state().then(s => console.log('REPORT ' + report(s).replace(/\n/g, ' | '))).catch(console.error); });
