(()=>{const TG='https://t.me/Tykhonov_Group',API='/api/chat';
const css='#cb{position:fixed;right:16px;bottom:16px;z-index:40;font:15px/1.45 system-ui,sans-serif}#cb *{box-sizing:border-box}#cbb{width:56px;height:56px;border-radius:50%;border:0;background:#e0a43a;color:#15120a;font-size:24px;cursor:pointer;box-shadow:0 6px 20px #0008}#cbw{display:none;position:absolute;right:0;bottom:68px;width:min(360px,calc(100vw - 32px));height:min(520px,70vh);background:#171a1f;color:#eceae4;border:1px solid #262b32;border-radius:16px;flex-direction:column;overflow:hidden;box-shadow:0 12px 40px #000a}#cbw.o{display:flex}#cbh{padding:12px 14px;border-bottom:1px solid #262b32;font-weight:700}#cbm{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px}.m{max-width:86%;padding:9px 12px;border-radius:12px;white-space:pre-wrap}.m.b{background:#242a32;align-self:flex-start}.m.u{background:#e0a43a;color:#15120a;align-self:flex-end}.m a{color:#e0a43a}.q{display:flex;gap:6px;flex-wrap:wrap}.q button{background:transparent;color:#eceae4;border:1px solid #3a414b;border-radius:999px;padding:6px 10px;cursor:pointer;font:inherit;font-size:13px}#cbf{display:flex;gap:6px;padding:10px;border-top:1px solid #262b32}#cbf input{flex:1;padding:10px;border-radius:10px;border:1px solid #262b32;background:#0f1114;color:#eceae4;font:inherit}#cbf button{border:0;border-radius:10px;background:#e0a43a;color:#15120a;font-weight:700;padding:0 14px;cursor:pointer}@media(max-width:760px){#cb{bottom:78px}}';
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const d=document.createElement('div');d.id='cb';d.innerHTML='<div id="cbw"><div id="cbh">Помічник Tykhonov Group</div><div id="cbm"></div><form id="cbf"><input id="cbi" placeholder="Напишіть питання…" autocomplete="off" maxlength="500" aria-label="Повідомлення"><button aria-label="Надіслати повідомлення">→</button></form></div><button id="cbb" aria-label="Чат">💬</button>';
document.body.appendChild(d);
const w=d.querySelector('#cbw'),m=d.querySelector('#cbm'),i=d.querySelector('#cbi'),H=[];let started=false;
function renderMessage(element, text, kind) {
  element.textContent = '';
  if (kind !== 'b') {
    element.textContent = text;
    return;
  }
  const links = /https:\/\/t\.me\/Tykhonov_Group|\/konstruktor\//g;
  let start = 0;
  for (const match of text.matchAll(links)) {
    element.append(text.slice(start, match.index));
    const link = document.createElement('a');
    link.href = match[0];
    link.textContent = match[0].replace('https://', '');
    if (match[0].startsWith('https://')) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    element.append(link);
    start = match.index + match[0].length;
  }
  element.append(text.slice(start));
}
function say(t,c) {
  const e = document.createElement('div');
  e.className = 'm ' + c;
  renderMessage(e, t, c);
  m.appendChild(e);
  m.scrollTop = m.scrollHeight;
  return e;
}
function quick(){const q=document.createElement('div');q.className='q';['Скільки коштує?','Меблі на замовлення','Ремонт','Залишити контакт'].forEach(t=>{const b=document.createElement('button');b.textContent=t;b.onclick=()=>{q.remove();send(t)};q.appendChild(b)});m.appendChild(q)}
function open(){w.classList.add('o');if(!started){started=true;say('Вітаю! Я помічник Tykhonov Group. Допоможу з питаннями про ремонт, меблі і дороги, а заявку передам менеджеру.','b');quick()}i.focus()}
d.querySelector('#cbb').onclick=()=>w.classList.contains('o')?w.classList.remove('o'):open();
const phone=s=>/(\+?\d[\d\s().-]{8,}\d)|@[a-z0-9_]{4,}/i.test(s);
async function sendLead(txt){try{const f=new FormData();f.append('service','Чат-бот');f.append('name','Чат');f.append('contact',txt);if(new URLSearchParams(location.search).get('test')==='1')f.append('test','1');f.append('msg',H.filter(x=>x.r=='user').map(x=>x.c).join(' | ').slice(0,900));const r=await fetch('/api/lead',{method:'POST',body:f});return r.ok}catch(e){return false}}
async function reply(t){
 if(phone(t)){const ok=await sendLead(t);return ok?'Дякую! Передав заявку менеджеру, він зв’яжеться з вами.':'Не вдалося передати заявку. Напишіть, будь ласка, у Telegram: '+TG}
 try{const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:H.slice(-10)})});if(r.ok){const j=await r.json();if(j&&j.reply)return j.reply}}catch(e){}
 return answerChatQuestion(t)}
const SID=Math.random().toString(36).slice(2,8);
let lastId=0,pt=null;function startPoll(){if(pt)return;let idle=0;pt=setInterval(async()=>{if(++idle>450){clearInterval(pt);pt=null;return}try{const r=await fetch('/api/chatpoll?sid='+SID+'&after='+lastId,{cache:'no-store'});const j=await r.json();for(const o of j.out||[]){lastId=Math.max(lastId,o.id);idle=0;say(o.t,'b');H.push({r:'assistant',c:o.t})}}catch(e){}},4000)}
function fwd(m,a){startPoll();try{fetch('/api/chatmsg',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sid:SID,m:m,a:a})})}catch(e){}}
async function send(t){say(t,'u');H.push({r:'user',c:t});const e=say('…','b');const a=await reply(t);if(!phone(t))fwd(t,a);renderMessage(e,a,'b');H.push({r:'assistant',c:a});m.scrollTop=m.scrollHeight}
d.querySelector('#cbf').onsubmit=ev=>{ev.preventDefault();const t=i.value.trim();if(!t)return;i.value='';send(t)}})();
