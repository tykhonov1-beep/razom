// Tykhonov Group: статичний сайт + /api/lead (заявки в Telegram). Без залежностей.
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 3000, ROOT = path.join(__dirname, 'public');
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '', CHAT = process.env.TELEGRAM_CHAT_ID || '';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const hits = new Map();
function limited(ip) { const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 600000); a.push(now); hits.set(ip, a); return a.length > 8; }
function readBody(req, max = 20000) { return new Promise((res, rej) => { let n = 0; const c = []; req.on('data', d => { n += d.length; if (n > max) { rej(new Error('big')); req.destroy(); } else c.push(d); }); req.on('end', () => res(Buffer.concat(c))); req.on('error', rej); }); }
function parseMultipart(buf, ct) { const m = /boundary=(.+)$/.exec(ct || ''); if (!m) return null; const out = {}; const parts = buf.toString('utf8').split('--' + m[1]); for (const p of parts) { const h = /name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n$/.exec(p.replace(/^\r\n/, '')); if (h) out[h[1]] = h[2]; } return out; }
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
async function lead(req, res) {
  try {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (limited(ip)) { res.writeHead(429); return res.end('rate'); }
    const raw = await readBody(req), ct = req.headers['content-type'] || '';
    let f = {};
    if (ct.startsWith('multipart/')) f = parseMultipart(raw, ct) || {};
    else if (ct.includes('json')) f = JSON.parse(raw.toString() || '{}');
    else f = Object.fromEntries(new URLSearchParams(raw.toString()));
    if (f.website) { res.writeHead(200); return res.end('ok'); } // honeypot
    const contact = clean(f.contact, 120); if (!contact) { res.writeHead(400); return res.end('contact'); }
    const text = (f.test ? 'TEST ' : '') + 'Нова заявка з сайту\n' + 'Послуга: ' + clean(f.service, 60) + '\nІм’я: ' + clean(f.name, 80) + '\nКонтакт: ' + contact + '\nМісто: ' + clean(f.city, 80) + '\nЗадача: ' + clean(f.msg, 900);
    if (!TOKEN || !CHAT) { console.error('LEAD (no telegram configured):', text.replace(/\n/g, ' | ')); res.writeHead(503); return res.end('not configured'); }
    const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: CHAT, text }) });
    if (!r.ok) { console.error('telegram', r.status, await r.text()); res.writeHead(502); return res.end('telegram'); }
    res.writeHead(200); res.end('ok');
  } catch (e) { console.error('lead error', e.message); res.writeHead(400); res.end('bad'); }
}
const chits = new Map();
async function chatMsg(req, res) {
  try {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const now = Date.now(), a = (chits.get(ip) || []).filter(t => now - t < 600000); a.push(now); chits.set(ip, a);
    if (a.length > 40) { res.writeHead(429); return res.end('rate'); }
    const f = JSON.parse((await readBody(req)).toString() || '{}');
    const m = clean(f.m, 500); if (!m) { res.writeHead(400); return res.end('m'); }
    const text = '💬 Чат на сайті [' + clean(f.sid, 8) + ']\nКлієнт: ' + m + (f.a ? '\nБот: ' + clean(f.a, 300) : '');
    if (!TOKEN || !CHAT) { res.writeHead(503); return res.end('not configured'); }
    const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: CHAT, text }) });
    res.writeHead(r.ok ? 200 : 502); res.end(r.ok ? 'ok' : 'telegram');
  } catch (e) { res.writeHead(400); res.end('bad'); }
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); let p = decodeURIComponent(u.pathname);
  if (p === '/api/lead' && req.method === 'POST') return lead(req, res);
  if (p === '/api/chatmsg' && req.method === 'POST') return chatMsg(req, res);
  if (p.startsWith('/api/')) { res.writeHead(p === '/api/lead' ? 405 : 404); return res.end(); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  let fp = path.normalize(path.join(ROOT, p)); if (!fp.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try { if (fs.statSync(fp).isDirectory()) { if (!p.endsWith('/')) { res.writeHead(301, { Location: p + '/' + u.search }); return res.end(); } fp = path.join(fp, 'index.html'); } } catch (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404'); }
  fs.readFile(fp, (e, d) => { if (e) { res.writeHead(404); return res.end('404'); } const ext = path.extname(fp); res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': (ext === '.html' || ext === '.css' || ext === '.js') ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }); res.end(d); });
}).listen(PORT, () => console.log('site on', PORT));
