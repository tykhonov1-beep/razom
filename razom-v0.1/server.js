const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib');
const GZ=new Map();const crypto=require('crypto');
const DATA=process.env.DATA_DIR||path.join(__dirname,'data');try{fs.mkdirSync(DATA,{recursive:true})}catch{}
let DB={users:{},days:{}};try{DB=JSON.parse(fs.readFileSync(path.join(DATA,'db.json'),'utf8'))}catch{}
let saveT=null;const saveDB=()=>{clearTimeout(saveT);saveT=setTimeout(()=>{try{fs.writeFileSync(path.join(DATA,'db.json'),JSON.stringify(DB))}catch{}},1500)};
const dayKey=()=>new Date(Date.now()+2*3600e3).toISOString().slice(0,10);
const hp=(pin,salt)=>crypto.createHash('sha256').update(salt+'|'+pin).digest('hex');
const cleanName=n=>String(n||'').replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,14);
function auth(b){const name=cleanName(b.name),pin=String(b.pin||'').slice(0,12);if(name.length<2||pin.length<4)return{err:'bad'};const k=name.toLowerCase();let u=DB.users[k];
  if(!u){const salt=crypto.randomBytes(8).toString('hex');u=DB.users[k]={name,salt,hash:hp(pin,salt),total:0,created:Date.now()};saveDB();return{u,k,created:true}}
  if(u.hash!==hp(pin,u.salt))return{err:'pin'};return{u,k}}
function top(){const d=dayKey(),dd=DB.days[d]||{};
  const day=Object.values(dd).sort((a,b)=>b.letters-a.letters).slice(0,20).map(x=>({name:x.name,letters:x.letters,best:x.best,rounds:x.rounds}));
  const all=Object.values(DB.users).sort((a,b)=>b.total-a.total).slice(0,20).map(x=>({name:x.name,letters:x.total}));return{day:d,today:day,all}}
function api(req,res){const send=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(o))};
  if(req.method==='GET'&&req.url.startsWith('/api/top'))return send(200,top());
  if(req.method==='POST'&&(req.url==='/api/score'||req.url==='/api/login')){let body='';req.on('data',c=>{body+=c;if(body.length>4000)req.destroy()});req.on('end',()=>{let b;try{b=JSON.parse(body)}catch{return send(400,{err:'json'})}
    const a=auth(b);if(a.err)return send(a.err==='pin'?403:400,{err:a.err});
    if(req.url==='/api/score'){const l=Math.floor(+b.letters||0),w=Math.floor(+b.words||0);if(l>0&&l<=400&&w>0&&w<=150){const d=dayKey();const day=DB.days[d]||(DB.days[d]={});const r=day[a.k]||(day[a.k]={name:a.u.name,letters:0,best:0,rounds:0,words:0});r.letters+=l;r.best=Math.max(r.best,l);r.rounds++;r.words+=w;a.u.total+=l;
      for(const k of Object.keys(DB.days).sort().slice(0,-60))delete DB.days[k];saveDB()}}
    send(200,{ok:true,created:!!a.created,name:a.u.name,...top()})});return}
  send(404,{err:'nf'})}

const {WebSocketServer}=require('ws');
const PORT=process.env.PORT||3000;
const LANGS=['uk','en','ru','es','pl'];
const W={};for(const l of LANGS)W[l]=JSON.parse(fs.readFileSync(path.join(__dirname,'words',l+'.json'),'utf8'));
for(const l of LANGS)W[l].set=new Set(W[l].valid);
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.txt':'text/plain; charset=utf-8'};
const srv=http.createServer((req,res)=>{
  if(req.url.startsWith('/api/'))return api(req,res);
  let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/'||p.startsWith('/p/'))p='/index.html';else if(p.startsWith('/r/'))p='/wordle.html';
  const f=path.join(__dirname,'public',path.normalize(p).replace(/^(\.\.[\/\\])+/,''));
  if(!f.startsWith(path.join(__dirname,'public'))){res.writeHead(403);return res.end();}
  const ext=path.extname(f),gz=/gzip/.test(req.headers['accept-encoding']||'')&&(ext==='.txt'||ext==='.json'||ext==='.html');
  const send=(d,enc)=>{const h={'Content-Type':MIME[ext]||'application/octet-stream'};if(enc)h['Content-Encoding']=enc;if(ext==='.txt'||ext==='.json')h['Cache-Control']='public, max-age=3600';res.writeHead(200,h);res.end(d);};
  if(gz&&GZ.has(f))return send(GZ.get(f),'gzip');
  fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);return res.end('not found');}if(!gz)return send(d);zlib.gzip(d,(e2,z)=>{if(e2)return send(d);if(ext==='.txt'||ext==='.json')GZ.set(f,z);send(z,'gzip');});});
});
const wss=new WebSocketServer({server:srv});
const rooms=new Map();const frooms=new Map();
function newRoom(code,lang){return{code,lang,secret:pick(lang),guesses:[],players:new Map(),done:false,won:false,max:6,wins:0};}
function pick(lang){const a=W[lang].answers;return a[Math.floor(Math.random()*a.length)];}
function score(g,s){const r=Array(5).fill('x'),u=s.split('');for(let i=0;i<5;i++)if(g[i]===s[i]){r[i]='g';u[i]=null;}
  for(let i=0;i<5;i++)if(r[i]==='x'){const k=u.indexOf(g[i]);if(k>=0){r[i]='y';u[k]=null;}}return r.join('');}
function state(room){return{t:'state',lang:room.lang,guesses:room.guesses,done:room.done,won:room.won,max:room.max,wins:room.wins,alphabet:W[room.lang].alphabet,
  secret:room.done?room.secret:null,players:[...room.players.values()].map(p=>({id:p.id,name:p.name,buf:p.buf}))};}
function bcast(room){const s=JSON.stringify(state(room));for(const ws of room.players.keys())if(ws.readyState===1)ws.send(s);}
let nid=1;
wss.on('connection',ws=>{
  let room=null,me=null,fr=null,fme=null;
  const fall=(o)=>{if(!fr)return;const s=JSON.stringify(o);for(const [w] of fr.peers)if(w.readyState===1)w.send(s);};
  const frel=(o)=>{if(!fr)return;const s=JSON.stringify(o);for(const [w] of fr.peers)if(w!==ws&&w.readyState===1)w.send(s);};
  ws.on('pong',()=>{ws.alive=true;});
  ws.on('message',raw=>{
    let m;try{m=JSON.parse(raw);}catch{return;}
    if(m.t==='fjoin'){
      const code=String(m.room||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);if(!code)return;
      const tok=String(m.tok||'').slice(0,40),nm=String(m.name||'?').slice(0,14);
      if(fr&&fme&&fr.code===code){fme.name=nm;frel({t:'fpeer',id:fme.id,name:nm,on:true});return;}
      let r=frooms.get(code);if(!r){r={code,st:null,peers:new Map()};frooms.set(code,r);}
      for(const [w,p] of [...r.peers])if(w.readyState!==1||(tok&&p.tok===tok)){r.peers.delete(w);if(w!==ws)try{w.terminate();}catch{}}
      if(r.peers.size>=2){ws.send(JSON.stringify({t:'ffull'}));return;}
      fr=r;fme={id:nid++,tok,name:nm};r.peers.set(ws,fme);
      ws.send(JSON.stringify({t:'fhello',id:fme.id,key:fme.tok.slice(0,6),now:Date.now(),st:r.st,peers:[...r.peers.values()].filter(p=>p!==fme).map(p=>({id:p.id,name:p.name}))}));
      frel({t:'fpeer',id:fme.id,name:nm,on:true});
      if(r.st&&r.st.t0==null&&r.peers.size>=2){r.st.t0=Date.now();fall({t:'fst',st:r.st,now:Date.now()});}return;
    }
    if(m.t==='fst'&&fr){const x=m.st||{};const cfg={round:+x.round||1,lang:LANGS.includes(x.lang)?x.lang:'uk',diff:Math.min(10,Math.max(1,+x.diff||3)),size:Math.min(6,Math.max(1,+x.size||3)),tm:[1,2,3,5].includes(+x.tm)?+x.tm:3,mode:['mix','animals','food','home','nature'].includes(x.mode)?x.mode:'mix'};
      const o=fr.st;const same=o&&o.round===cfg.round&&o.lang===cfg.lang&&o.diff===cfg.diff&&o.size===cfg.size&&o.tm===cfg.tm&&o.mode===cfg.mode;
      if(!same){fr.st={...cfg,found:{},t0:fr.peers.size>=2?Date.now():null};}fall({t:'fst',st:fr.st,now:Date.now()});return;}
    if(m.t==='fclaim'&&fr){const w=String(m.w||'').toLowerCase().replace(/[^\p{L}]/gu,'').slice(0,12);if(!w||!fr.st||fr.st.t0==null)return;
      if(fr.st.found[w]){ws.send(JSON.stringify({t:'fdup',w,by:fr.st.found[w]}));return;}
      fr.st.found[w]=fme.tok.slice(0,6);fall({t:'fclaim',w,by:fme.tok.slice(0,6)});return;}
    if(m.t==='ftr'&&fr){frel({t:'ftr',cells:Array.isArray(m.cells)?m.cells.slice(0,12):[]});return;}
    if(m.t==='frx'&&fr){frel({t:'frx',e:String(m.e||'').slice(0,4)});return;}
    if(m.t==='ping')return;
    if(m.t==='join'){
      const code=String(m.room||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);if(!code)return;
      room=rooms.get(code);
      if(!room){room=newRoom(code,LANGS.includes(m.lang)?m.lang:'uk');rooms.set(code,room);}
      const tok=String(m.tok||'').slice(0,40);
      let old=null;for(const [w,p] of room.players)if(tok&&p.tok===tok){old=w;break;}
      if(old){me=room.players.get(old);room.players.delete(old);try{old.terminate();}catch{}me.name=String(m.name||me.name).slice(0,16);room.players.set(ws,me);}
      else{
        for(const [w,p] of [...room.players])if(w.readyState!==1){room.players.delete(w);}
        if(room.players.size>=2){ws.send(JSON.stringify({t:'full'}));room=null;return;}
        me={id:nid++,tok,name:String(m.name||'?').slice(0,16),buf:''};room.players.set(ws,me);
      }ws.send(JSON.stringify({t:'hello',id:me.id}));
      bcast(room);
    }else if(!room)return;
    else if(m.t==='buf'){me.buf=String(m.buf||'').toLowerCase().slice(0,5);bcast(room);}
    else if(m.t==='react'){for(const w of room.players.keys())if(w.readyState===1)w.send(JSON.stringify({t:'react',from:me.id,e:String(m.e||'').slice(0,4)}));}
    else if(m.t==='lang'&&LANGS.includes(m.lang)&&m.lang!==room.lang){room.lang=m.lang;room.secret=pick(m.lang);room.guesses=[];room.done=false;room.won=false;for(const p of room.players.values())p.buf='';bcast(room);}
    else if(m.t==='submit'&&!room.done){
      const g=me.buf.toLowerCase();
      if(g.length!==5)return ws.send(JSON.stringify({t:'err',e:'short'}));
      if(!W[room.lang].set.has(g))return ws.send(JSON.stringify({t:'err',e:'unknown'}));
      room.guesses.push({w:g,r:score(g,room.secret),by:me.id});
      for(const p of room.players.values())p.buf='';
      if(g===room.secret){room.done=true;room.won=true;room.wins++;}else if(room.guesses.length>=room.max)room.done=true;
      bcast(room);
    }else if(m.t==='again'&&room.done){room.secret=pick(room.lang);room.guesses=[];room.done=false;room.won=false;bcast(room);}
  });
  ws.on('close',()=>{if(fr&&fr.peers.has(ws)){fr.peers.delete(ws);frel({t:'fpeer',id:fme.id,on:false});if(fr.peers.size===0){const x=fr;setTimeout(()=>{if(x.peers.size===0)frooms.delete(x.code);},3600000);}}
  if(!room||!room.players.has(ws))return;room.players.delete(ws);if(room.players.size===0)setTimeout(()=>{if(room.players.size===0)rooms.delete(room.code);},600000);else bcast(room);});
});
setInterval(()=>{for(const ws of wss.clients){if(ws.alive===false){ws.terminate();continue;}ws.alive=false;try{ws.ping();ws.send('{"t":"ping"}');}catch{}}},20000);
srv.listen(PORT,()=>console.log('razom on',PORT));
