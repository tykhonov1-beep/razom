// Tykhonov Group: статичний сайт + /api/lead (заявки в Telegram). Без залежностей.
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 3000, ROOT = path.join(__dirname, 'public');
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '', CHAT = process.env.TELEGRAM_CHAT_ID || '';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const API = process.env.TG_API || 'https://api.telegram.org';
const hits = new Map();
function limited(ip) { const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 600000); a.push(now); hits.set(ip, a); return a.length > 8; }
function readBody(req, max = 20000) { return new Promise((res, rej) => { let n = 0; const c = []; req.on('data', d => { n += d.length; if (n > max) { rej(new Error('big')); req.destroy(); } else c.push(d); }); req.on('end', () => res(Buffer.concat(c))); req.on('error', rej); }); }
function parseFile(buf, ct) { const m = /boundary=(.+)$/.exec(ct || ''); if (!m) return null; const b = Buffer.from('--' + m[1]); let i = 0; while ((i = buf.indexOf(b, i)) >= 0) { const he = buf.indexOf('\r\n\r\n', i); if (he < 0) break; const head = buf.slice(i + b.length, he).toString('utf8'); const fm = /name="file"; filename="([^"]*)"/.exec(head); const next = buf.indexOf(b, he); if (fm && fm[1] && next > he) { const data = buf.slice(he + 4, next - 2); const ctm = /Content-Type: ([^\r\n]+)/i.exec(head); return data.length ? { name: fm[1].replace(/[^\w.\- ()а-яіїєґА-ЯІЇЄҐ]/g, '_').slice(0, 80), data, type: ctm ? ctm[1] : 'application/octet-stream' } : null; } i = he; } return null; }
function parseMultipart(buf, ct) { const m = /boundary=(.+)$/.exec(ct || ''); if (!m) return null; const out = {}; const parts = buf.toString('utf8').split('--' + m[1]); for (const p of parts) { const h = /name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n$/.exec(p.replace(/^\r\n/, '')); if (h) out[h[1]] = h[2]; } return out; }
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
async function lead(req, res) {
  try {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (limited(ip)) { res.writeHead(429); return res.end('rate'); }
    const raw = await readBody(req, 6 * 1024 * 1024), ct = req.headers['content-type'] || '';
    let f = {}; const file = ct.startsWith('multipart/') ? parseFile(raw, ct) : null;
    if (ct.startsWith('multipart/')) f = parseMultipart(raw, ct) || {};
    else if (ct.includes('json')) f = JSON.parse(raw.toString() || '{}');
    else f = Object.fromEntries(new URLSearchParams(raw.toString()));
    if (f.website) { res.writeHead(200); return res.end('ok'); } // honeypot
    const contact = clean(f.contact, 120); if (!contact) { res.writeHead(400); return res.end('contact'); }
    const text = (f.test ? 'TEST ' : '') + 'Нова заявка з сайту\n' + 'Послуга: ' + clean(f.service, 60) + '\nІм’я: ' + clean(f.name, 80) + '\nКонтакт: ' + contact + '\nМісто: ' + clean(f.city, 80) + '\nЗадача: ' + clean(f.msg, 900);
    if (!TOKEN || !CHAT) { console.error('LEAD (no telegram configured):', text.replace(/\n/g, ' | ')); res.writeHead(503); return res.end('not configured'); }
    const r = await fetch('' + API + '/bot' + TOKEN + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: CHAT, text }) });
    if (!r.ok) { console.error('telegram', r.status, await r.text()); res.writeHead(502); return res.end('telegram'); }
    if (file) { try { const fd = new FormData(); fd.append('chat_id', String(CHAT)); fd.append('caption', 'Файл до заявки від ' + (clean(f.name, 40) || contact)); fd.append('document', new Blob([file.data], { type: file.type }), file.name); const r2 = await fetch(API + '/bot' + TOKEN + '/sendDocument', { method: 'POST', body: fd }); if (!r2.ok) console.error('telegram doc', r2.status); } catch (e) { console.error('doc error', e.message); } }
    res.writeHead(200); res.end('ok');
  } catch (e) { console.error('lead error', e.message); res.writeHead(400); res.end('bad'); }
}
async function chanPost(req, res) {
  try {
    const KEY = process.env.POST_KEY || '';
    if (!KEY || !TOKEN || req.headers['x-post-key'] !== KEY) { res.writeHead(403); return res.end('no'); }
    const f = JSON.parse((await readBody(req, 20000)).toString() || '{}');
    const chat_id = process.env.CHANNEL || '@TykhonovGroup_Build';
    let r;
    if (f.photo) {
      r = await fetch(API + '/bot' + TOKEN + '/sendPhoto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id, photo: String(f.photo), caption: String(f.text || '').slice(0, 1000) }) });
    } else if (f.poll && f.poll.q && Array.isArray(f.poll.o)) {
      r = await fetch(API + '/bot' + TOKEN + '/sendPoll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id, question: String(f.poll.q).slice(0, 300), options: f.poll.o.slice(0, 10).map(x => ({ text: String(x).slice(0, 100) })), is_anonymous: true }) });
    } else {
      const text = String(f.text || '').slice(0, 4000); if (!text) { res.writeHead(400); return res.end('text'); }
      r = await fetch(API + '/bot' + TOKEN + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id, text }) });
    }
    const j = await r.json().catch(() => ({}));
    res.writeHead(r.ok ? 200 : 502, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: r.ok, d: j.description || '' }));
  } catch (e) { res.writeHead(400); res.end('bad'); }
}
const chits = new Map(), sess = new Map(); let lastSid = '', seq = 0;
function sessOf(id) { let x = sess.get(id); if (!x) { x = { out: [], t: Date.now() }; sess.set(id, x); if (sess.size > 500) { const k = sess.keys().next().value; sess.delete(k); } } return x; }
function pushReply(sid, text) { const x = sessOf(sid); x.out.push({ id: ++seq, t: text.slice(0, 1500) }); if (x.out.length > 50) x.out.shift(); }
async function tg(method, body) { const r = await fetch(API + '/bot' + TOKEN + '/' + method, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return r.json().catch(() => ({})); }
async function pollTelegram() {
  if (!TOKEN || !CHAT) return;
  let offset = 0; try { await tg('deleteWebhook', {}); } catch (e) {}
  for (;;) {
    try {
      const j = await tg('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
      if (!j.ok) { if (j.error_code === 409) console.error('getUpdates conflict (another consumer of this bot token?)'); await new Promise(r => setTimeout(r, 5000)); continue; }
      for (const u of j.result || []) {
        offset = u.update_id + 1; const m = u.message; if (!m || !m.text || String(m.chat.id) !== String(CHAT)) continue;
        const rt = m.reply_to_message && m.reply_to_message.text; const mm = rt && /\[([a-z0-9]{6})\]/.exec(rt);
        const sid = mm ? mm[1] : lastSid;
        if (sid && !m.text.startsWith('/')) { pushReply(sid, m.text); tg('sendMessage', { chat_id: CHAT, text: '✓ Надіслано клієнту [' + sid + ']', reply_to_message_id: m.message_id }).catch(() => {}); }
      }
    } catch (e) { await new Promise(r => setTimeout(r, 5000)); }
  }
}
function chatPoll(u, res) {
  const sid = clean(u.searchParams.get('sid'), 8), after = +u.searchParams.get('after') || 0;
  const x = sess.get(sid); const out = x ? x.out.filter(o => o.id > after) : [];
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ out }));
}
async function chatMsg(req, res) {
  try {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const now = Date.now(), a = (chits.get(ip) || []).filter(t => now - t < 600000); a.push(now); chits.set(ip, a);
    if (a.length > 40) { res.writeHead(429); return res.end('rate'); }
    const f = JSON.parse((await readBody(req)).toString() || '{}');
    const m = clean(f.m, 500); if (!m) { res.writeHead(400); return res.end('m'); }
    const sid = clean(f.sid, 6).toLowerCase().replace(/[^a-z0-9]/g, ''); if (sid.length !== 6) { res.writeHead(400); return res.end('sid'); } lastSid = sid; sessOf(sid);
    const text = '💬 Чат на сайті [' + sid + '] (відповідайте реплаєм)\nКлієнт: ' + m + (f.a ? '\nБот: ' + clean(f.a, 300) : '');
    if (!TOKEN || !CHAT) { res.writeHead(503); return res.end('not configured'); }
    const r = await fetch('' + API + '/bot' + TOKEN + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: CHAT, text }) });
    res.writeHead(r.ok ? 200 : 502); res.end(r.ok ? 'ok' : 'telegram');
  } catch (e) { res.writeHead(400); res.end('bad'); }
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); let p = decodeURIComponent(u.pathname);
  if (p === '/api/post' && req.method === 'POST') return chanPost(req, res);
  if (p === '/api/lead' && req.method === 'POST') return lead(req, res);
  if (p === '/api/chatpoll' && req.method === 'GET') return chatPoll(u, res);
  if (p === '/api/chatmsg' && req.method === 'POST') return chatMsg(req, res);
  if (p.startsWith('/api/')) { res.writeHead(p === '/api/lead' ? 405 : 404); return res.end(); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  let fp = path.normalize(path.join(ROOT, p)); if (!fp.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try { if (fs.statSync(fp).isDirectory()) { if (!p.endsWith('/')) { res.writeHead(301, { Location: p + '/' + u.search }); return res.end(); } fp = path.join(fp, 'index.html'); } } catch (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404'); }
  fs.readFile(fp, (e, d) => { if (e) { res.writeHead(404); return res.end('404'); } const ext = path.extname(fp); res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': (ext === '.html' || ext === '.css' || ext === '.js') ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }); res.end(d); });
}).listen(PORT, () => { console.log('site on', PORT); pollTelegram(); });
