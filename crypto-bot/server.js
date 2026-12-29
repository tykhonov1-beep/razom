'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { STRATS, simulate, rotate, H4, START_CASH } = require('./engine');
const { get, klines, pool } = require('./market');
const M = require('./models'), arb = require('./arb'), LIST = require('./known.json');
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
let scan = [], arbNow = null, mood = new Map(), moodNow = null; const fund = { BTCUSDT: [], ETHUSDT: [] }, fresh = {}, seen = new Map();
// 2025-2026 history test of the exact rules running here (not used for choosing them).
const PAST = { TrendBreakout: .042, RsiDip: .002, EmaCross: -.048, Rotation: -.266, Carry: .039, VolTrend: -.089, Pairs: -.204, Mood: -.065 };
const isStock = s => /B$/.test(coin(s)) && (coin(s).length > 3 || coin(s) === 'NUB'); // Binance tokenised shares end in B
async function refresh() {
  await Promise.all([
    every('цены', 10e3, () => pool(MAIN, 2, async p => { await klines(p, '4h', H4_FROM, h4[p] ||= []); })),
    every('монеты', 60e3, () => pool(ROT, 4, async p => { await klines(p, '1d', D1_FROM, d1[p] ||= []); })),
    every('скачки', 60e3, () => pool(WATCH, 3, async p => { await klines(p, '1h', Date.now() - 8 * DAY, h1[p] ||= []); })),
    every('фьючерсы', 300e3, () => pool(MAIN, 2, async p => {
      const a = fund[p]; for (;;) { const from = a.length ? a[a.length - 1].t + 1 : Date.UTC(2026, 11, 1), x = await (await fetch(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=${p}&startTime=${from}&limit=1000`, { signal: AbortSignal.timeout(20000) })).json(); if (!Array.isArray(x)) throw new Error(x.msg || 'нет данных'); a.push(...x.map(k => ({ t: k.fundingTime, r: +k.fundingRate }))); if (x.length < 1000) return; }
    })),
    every('настроение', 1800e3, async () => { const x = (await (await fetch('https://api.alternative.me/fng/?limit=0', { signal: AbortSignal.timeout(20000) })).json()).data; mood = new Map(x.map(k => [k.timestamp * 1000, +k.value])); moodNow = +x[0].value; }),
    every('арбитраж', 60e3, async () => { const a = await arb.scan(1000); for (const x of a.best) { const k = x.coin + x.buy + x.sell; x.since = seen.get(k)?.since || a.at; seen.set(k, { since: x.since, at: a.at }); } for (const [k, v] of seen) if (a.at - v.at > 300e3) seen.delete(k); arbNow = a; }),
    every('новые монеты', 600e3, async () => {
      const old = new Set(LIST.known), all = (await get('/api/v3/exchangeInfo?permissions=SPOT')).symbols.filter(x => x.quoteAsset === 'USDT' && !old.has(x.baseAsset) && !STABLE.test(x.symbol)).map(x => x.symbol);
      await pool(all, 4, async p => { await klines(p, '1d', Date.UTC(2026, 9, 1), fresh[p] ||= []); });
    }),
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
// $100 into every new listing at the open of its second day, sold after 30 days, at most 10 at a time.
function listings(from) {
  const all = Object.entries(fresh).filter(([p, c]) => c.length > 1 && !isStock(p)).map(([p, c]) => ({ p, c })), times = [...new Set(all.flatMap(x => x.c.map(k => k.t)))].filter(t => t >= from).sort((a, b) => a - b);
  let cash = START_CASH, dd = 0, peak = START_CASH; const pos = {}, trades = [], curve = [];
  for (const t of times) {
    for (const { p, c } of all) { const i = c.findIndex(k => k.t === t); if (i < 0) continue;
      if (pos[p] && t - pos[p].t >= 30 * DAY) { const got = pos[p].qty * c[i].o * .9985; cash += got; trades.push({ pair: p, in: pos[p].t, out: t, entry: pos[p].entry, exit: c[i].o, pnl: got - 100, why: '30 дней' }); delete pos[p]; }
      if (i === 1 && !pos[p] && Object.keys(pos).length < 10 && cash >= 100) { cash -= 100; pos[p] = { t, entry: c[i].o, qty: 100 * .9985 / c[i].o }; }
      if (pos[p]) pos[p].last = c[i].c; }
    const e = cash + Object.values(pos).reduce((s, x) => s + x.qty * x.last, 0); peak = Math.max(peak, e); dd = Math.max(dd, 1 - e / peak); curve.push([t, e]);
  }
  const e = curve.length ? curve[curve.length - 1][1] : START_CASH;
  return { equity: e, ret: e / START_CASH - 1, maxDD: dd, curve, trades, winRate: null, open: Object.entries(pos).map(([p, x]) => ({ pair: p, in: x.t, entry: x.entry, stop: null, cost: 100, price: x.last, pnl: x.qty * x.last * .9985 - 100 })) };
}
const newCoins = () => Object.entries(fresh).filter(([, c]) => c.length).map(([p, c]) => { const at = d => c[d + 1] ? 100 * c[d + 1].c / c[1].o : null; return { symbol: p, listed: c[0].t, stock: isStock(p), price: c[c.length - 1].c, now: c.length > 1 ? 100 * c[c.length - 1].c / c[1].o : null, d1: at(0), d7: at(6), d30: at(29) }; }).sort((a, b) => b.listed - a.listed);
const asAccount = (name, title, r) => ({ step: DAY, name, title, winRate: null, ...r, trades: [], events: r.trades.map(x => ({ ...x, title })), open: r.holdings.map(h => ({ pair: h.pair, in: null, entry: null, stop: null, cost: h.usd, price: h.price, pnl: null })) });
function jumps(now) {
  return WATCH.flatMap(p => (h1[p] || []).map(k => ({ symbol: p, t: k.t, move: k.c / k.o - 1 }))).filter(x => Math.abs(x.move) >= (MAIN.includes(x.symbol) ? 0.015 : 0.025) && x.t > now - 7 * DAY).sort((a, b) => b.t - a.t);
}
async function state() {
  await refresh();
  const now = Date.now(), errors = Object.values(jobs).map(j => j.err).filter(Boolean);
  if (!jobs['цены'].at || !jobs['монеты'].at) return { ok: false, errors };
  const acc = Object.keys(STRATS).map(n => ({ step: H4, ...simulate(Object.fromEntries(MAIN.map(p => [p, h4[p]])), n, LIVE, Infinity, now) }));
  acc.push({ step: DAY, name: 'Rotation', title: 'Ротация монет', ...rotate(Object.fromEntries(ROT.map(p => [p, d1[p]])), ROT_OPT, LIVE, Infinity) });
  const two = Object.fromEntries(MAIN.map(p => [p, d1[p]]));
  if (MAIN.every(p => fund[p].length)) { // two halves, BTC and ETH; the first counted payment is the one after launch
    const a = MAIN.map(p => M.carry(fund[p], -9, -99, LIVE + 36e5, Infinity)), n = Math.min(...a.map(x => x.curve.length)), curve = Array.from({ length: n }, (_, i) => [a[0].curve[i][0], (a[0].curve[i][1] + a[1].curve[i][1]) / 2]), equity = n ? curve[n - 1][1] : START_CASH;
    acc.push({ step: 0, name: 'Carry', title: 'Спот + фьючерс', equity, ret: equity / START_CASH - 1, maxDD: Math.max(...a.map(x => x.maxDD)), winRate: null, curve, trades: [], open: n ? MAIN.map((p, i) => ({ pair: p, in: null, entry: null, stop: null, cost: a[i].equity / 2, price: d1[p][d1[p].length - 1].c, pnl: null })) : [], note: 'ставка сейчас ' + pct(MAIN.reduce((s, p) => s + fund[p].slice(-21).reduce((x, k) => x + k.r, 0) / 21 * 1095, 0) / 4) + ' годовых' });
  }
  acc.push(asAccount('VolTrend', 'Тренд с умной ставкой', M.portfolio(two, M.volTrend(.3), LIVE, Infinity)), asAccount('Pairs', 'Пара ETH/BTC', M.portfolio(two, M.pairs(90, 2), LIVE, Infinity)));
  if (mood.size) acc.push(asAccount('Mood', 'Настроение рынка', M.portfolio({ BTCUSDT: d1.BTCUSDT }, M.crowd(mood, 50, 40, true), LIVE, Infinity)));
  acc.push({ step: DAY, name: 'Listings', title: 'Новинки по $100', ...listings(LIVE) });
  const ago = (r, ms) => { const c = r.curve.filter(([t]) => t + r.step <= now - ms); return r.equity / (c.length ? c[c.length - 1][1] : START_CASH) - 1; };
  const accounts = acc.map(r => ({ name: r.name, title: r.title, equity: r.equity, total: r.ret, day: ago(r, DAY), week: ago(r, 7 * DAY), maxDD: r.maxDD, winRate: r.winRate, open: r.open, trades: r.trades, events: r.events || [], past: PAST[r.name] ?? null, note: r.note || null }));
  const px = Object.fromEntries(WATCH.map(p => [p, h1[p]?.length ? h1[p][h1[p].length - 1].c : null]));
  const chg = (p, h) => { const a = h1[p] || [], i = a.length - 1 - h; return i >= 0 ? a[a.length - 1].c / a[i].c - 1 : null; };
  return { ok: true, mode: 'paper', now, liveStart: LIVE, nextCandle: (Math.floor(now / H4) + 1) * H4, errors, accounts,
    market: WATCH.map(p => ({ symbol: p, price: px[p], d1: chg(p, 24), d7: chg(p, 168) })), jumps: jumps(now), scan, arb: arbNow, mood: moodNow, newCoins: newCoins() };
}
const dt = t => new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const usd = v => { const a = Math.abs(v), d = a >= 1 ? 2 : a >= 0.01 ? 4 : 8; return (v < 0 ? '−' : '') + '$' + a.toLocaleString('ru-RU', { minimumFractionDigits: Math.min(d, 4), maximumFractionDigits: d }); };
const pct = v => v === null || v === undefined ? '–' : (v <= -0.0005 ? '−' : v >= 0.0005 ? '+' : '') + Math.abs(v * 100).toFixed(1).replace('.', ',') + '%';
const c = (v, f = pct) => `<span class="${v >= 0.0005 ? 'up' : v <= -0.0005 ? 'dn' : ''}">${f(v)}</span>`;
const esc = s => String(s).replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
const coin = s => s.replace(/USDT$/, '');
const tbl = (h, rows, none) => rows.length ? `<div class="w"><table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table></div>` : `<p>${none}</p>`;
const secs = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'только что' : m < 90 ? m + ' мин' : Math.round(m / 60) + ' ч'; };
function arbBlock(a) {
  if (!a) return '<h2>Арбитраж между биржами</h2><p>Данные загружаются.</p>';
  return `<h2>Арбитраж между биржами</h2><p>Сравниваю ${a.compared} монет на ${a.exchanges.length} биржах: ${a.exchanges.join(', ')}. Прибыль с $1000 уже за вычетом двух комиссий и перевода по сети.</p>${tbl(['Монета', 'Купить', 'Продать', 'Разница', 'Объём', 'Комиссии', 'Перевод', 'Чистыми', 'Держится'], a.best.filter(x => x.profit > 0).slice(0, 10).map(x => [esc(x.coin), `${x.buy} ${usd(x.ask)}`, `${x.sell} ${usd(x.bid)}`, pct(x.gross), usd(x.use), usd(x.fees), `${usd(x.network)} ${esc(x.chain)}`, c(x.profit, usd), secs(x.since)]), 'Сейчас нет ни одной пары, где остаётся прибыль после комиссий.')}<p>Это подсказка, а не готовая сделка. Пока монета идёт между биржами, разница может исчезнуть. Перед сделкой проверь, что ввод и вывод монеты открыты на обеих биржах: большая разница часто держится именно потому, что вывод закрыт. Стоимость перевода оценена по тарифам KuCoin.</p>${a.uah.length ? `<p>USDT за гривну: ${a.uah.map(x => `${x.ex} купить ${x.buy.toFixed(2)}, продать ${x.sell.toFixed(2)}`).join('; ')} ₴, комиссия биржи около 0,1%.</p>` : ''}`;
}
function body(s) {
  if (!s.ok) return `<h1>Нет данных с биржи</h1><p>${s.errors.map(esc).join('<br>')}</p>`;
  const sum = s.accounts.reduce((a, r) => a + r.equity, 0), base = START_CASH * s.accounts.length;
  const open = s.accounts.flatMap(r => r.open.map(o => [r.title, coin(o.pair), o.in ? dt(o.in) : '–', o.entry ? usd(o.entry) : '–', `<span data-p="${o.pair}">${usd(o.price)}</span>`, o.stop ? usd(o.stop) : '–', usd(o.cost), o.pnl === null ? '–' : c(o.pnl, usd)]));
  const done = s.accounts.flatMap(r => r.trades.map(o => ({ ...o, title: r.title }))).sort((a, b) => b.out - a.out).slice(0, 50).map(o => [o.title, coin(o.pair), dt(o.in), dt(o.out), usd(o.entry), usd(o.exit), o.why, c(o.pnl, usd)]);
  const lead = [...s.scan].filter(x => x.d30 !== null).sort((a, b) => b.d30 - a.d30).slice(0, 12);
  return `<header><div><h1>Крипто-бот</h1><p>Виртуальные деньги, реальные цены Binance</p></div><div class="tot"><b>${usd(sum)}</b>${c(sum / base - 1)} с начала</div></header>
${s.errors.length ? `<p class="dn">Часть данных не обновилась: ${s.errors.map(esc).join('; ')}</p>` : ''}
<div class="g m">${s.market.map(x => `<div class="k"><span>${coin(x.symbol)}</span><b data-p="${x.symbol}">${x.price ? usd(x.price) : '–'}</b><small>сутки ${c(x.d1)} · неделя ${c(x.d7)}</small></div>`).join('')}</div>
<h2>Счета</h2><div class="g">${s.accounts.map(r => `<div class="k"><span>${r.title}</span><b>${usd(r.equity)}</b><small>сутки ${c(r.day)} · неделя ${c(r.week)}</small><small>сделок: ${r.trades.length + (r.events.length || r.open.length)}, просадка до ${pct(-r.maxDD)}</small><small>на истории 2025–26: ${r.past === null ? 'нет' : c(r.past)}${r.note ? ' · ' + r.note : ''}</small></div>`).join('')}</div>
<p>На каждом счёте стартовали ${usd(START_CASH)}, отсчёт с ${dt(s.liveStart)}. Следующий сигнал возможен в ${dt(s.nextCandle)}.</p>
<h2>Открытые позиции</h2>${tbl(['Счёт', 'Монета', 'Вход', 'Цена входа', 'Сейчас', 'Стоп', 'Вложено', 'Результат'], open, 'Пока нет. Бот ждёт сигнала.')}
<h2>Закрытые сделки</h2>${tbl(['Счёт', 'Монета', 'Вход', 'Выход', 'Цена входа', 'Цена выхода', 'Причина', 'Результат'], done, 'Пока нет.')}
${s.accounts.some(r => r.events.length) ? '<h2>Изменения долей</h2>' + tbl(['Счёт', 'Монета', 'Когда', 'Что', 'Цена', 'Сумма'], s.accounts.flatMap(r => r.events).sort((a, b) => b.t - a.t).slice(0, 25).map(x => [x.title, coin(x.pair), dt(x.t), x.side, usd(x.price), usd(x.usd)]), '') : ''}
${arbBlock(s.arb)}
<h2>Новые монеты Binance: что стало со $100</h2><p>Покупка на второй день торгов. По 97 новинкам 2025 года: через 30 дней от $100 обычно оставалось $59, в плюсе была каждая пятая-шестая, утроилась одна.</p>${tbl(['Монета', 'Появилась', 'Через день', '7 дней', '30 дней', 'Сейчас'], s.newCoins.filter(x => !x.stock).slice(0, 25).map(x => [coin(x.symbol), dt(x.listed).slice(0, 5), ...[x.d1, x.d7, x.d30, x.now].map(v => v === null ? '–' : `<span class="${v > 100 ? 'up' : 'dn'}">${usd(v)}</span>`)]), 'Новых монет нет.')}
<h2>Резкие движения за неделю</h2>${tbl(['Когда', 'Монета', 'За час'], s.jumps.slice(0, 15).map(x => [dt(x.t), coin(x.symbol), c(x.move)]), 'Резких часовых движений не было.')}
<h2>Монеты под наблюдением</h2><p>Лидеры роста за 30 дней среди 40 самых торгуемых. Это список для наблюдения, а не совет покупать: такие монеты чаще всего и падают резче.</p>${tbl(['Монета', 'Цена', 'Сутки', '7 дней', '30 дней', 'Оборот за сутки', 'Оборот к среднему', 'У максимума'], lead.map(x => [coin(x.symbol), usd(x.price), c(x.d1), c(x.d7), c(x.d30), '$' + Math.round(x.volume / 1e6) + ' млн', x.surge ? '×' + x.surge.toFixed(1).replace('.', ',') : '–', x.high ? 'да' : '']), 'Данные загружаются.')}
<h2>Как решает каждый счёт</h2><ul><li><b>Пробой максимума.</b> Покупает BTC или ETH, когда цена выше максимума за 20 свечей и выше длинного тренда. Продаёт при падении ниже минимума за 10 свечей.</li><li><b>Покупка просадки.</b> Покупает сильное падение внутри растущего тренда, продаёт на отскоке.</li><li><b>Пересечение средних.</b> Покупает, когда быстрая средняя обгоняет медленную, продаёт при обратном.</li><li><b>Ротация монет.</b> Раз в неделю держит до 5 самых сильных монет из 17. Если биткоин ниже своей 100-дневной средней, сидит в долларах.</li><li><b>Спот + фьючерс.</b> Держит монету и такую же ставку на её падение. Цена почти не важна, доход идёт от выплат на фьючерсном рынке.</li><li><b>Тренд с умной ставкой.</b> Чем спокойнее рынок, тем больше доля BTC и ETH.</li><li><b>Пара ETH/BTC.</b> Когда монеты сильно расходятся, ставит на то, что они сойдутся.</li><li><b>Настроение рынка.</b> Держит BTC, пока индекс страха и жадности выше 50, выходит ниже 40.${s.mood === null ? '' : ' Сейчас индекс ' + s.mood + '.'} Источник: alternative.me.</li><li><b>Новинки.</b> По $100 в каждую новую монету Binance на 30 дней.</li></ul><p>В первых трёх стратегиях есть стоп-лосс 6–8%, на сделку рискуем около 2% счёта. Плечо не используется.</p>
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
  L.push('ОТКРЫТЫЕ ПОЗИЦИИ:', ...s.accounts.flatMap(r => r.open.map(o => `- ${r.title}: ${o.pair} ${o.entry ? 'вход ' + usd(o.entry) + ', ' : ''}сейчас ${usd(o.price)}, в позиции ${usd(o.cost)}${o.pnl === null ? '' : ', результат ' + usd(o.pnl)}`)));
  L.push('ИЗМЕНЕНИЯ ДОЛЕЙ за сутки:', ...s.accounts.flatMap(r => r.events.filter(x => x.t >= y).map(x => `- ${x.title}: ${x.side} ${x.pair} на ${usd(x.usd)}`)));
  if (s.arb) L.push(`АРБИТРАЖ сейчас, чистыми с $1000 (${s.arb.compared} монет, ${s.arb.exchanges.length} бирж; с прибылью больше $1: ${s.arb.overDollar}):`, ...s.arb.best.filter(x => x.profit > 0).slice(0, 5).map(x => `- ${x.coin}: купить ${x.buy}, продать ${x.sell}, разница ${pct(x.gross)}, объём ${usd(x.use)}, чистыми ${usd(x.profit)}`), ...s.arb.uah.map(x => `- USDT/UAH ${x.ex}: купить ${x.buy}, продать ${x.sell}`));
  L.push('НОВЫЕ МОНЕТЫ (что стало со $100):', ...s.newCoins.filter(x => !x.stock).slice(0, 8).map(x => `- ${x.symbol}, с ${dt(x.listed).slice(0, 5)}: сейчас ${x.now === null ? '–' : usd(x.now)}`));
  L.push('Индекс страха и жадности: ' + s.mood);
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
