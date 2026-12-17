(()=>{
const lb=document.createElement('div');lb.id='sclb';lb.setAttribute('role','dialog');lb.setAttribute('aria-modal','true');
lb.innerHTML='<button class="x" aria-label="Закрити">×</button><button class="pv" aria-label="Попереднє">‹</button><img alt=""><p></p><button class="nx" aria-label="Наступне">›</button>';
document.body.appendChild(lb);const im=lb.querySelector('img'),cp=lb.querySelector('p');let cur=[],i=0,sx=0;
function show(){const a=cur[i];im.src=a.href;im.alt=a.dataset.cap;cp.innerHTML='';cp.append(a.dataset.cap);const s=document.createElement('small');s.textContent=a.dataset.z+' · '+(i+1)+' / '+cur.length;cp.appendChild(s)}
function go(d){i=(i+d+cur.length)%cur.length;show()}
function close(){lb.classList.remove('on');document.body.style.overflow='';im.src=''}
document.addEventListener('click',e=>{
 const a=e.target.closest('.sci');if(a){e.preventDefault();cur=[...a.closest('.scp').querySelectorAll('.sci')];i=cur.indexOf(a);show();lb.classList.add('on');document.body.style.overflow='hidden';return}
 const t=e.target.closest('.sct button');if(t){const sc=t.closest('.sc');sc.querySelectorAll('.sct button').forEach(b=>b.classList.toggle('on',b===t));sc.querySelectorAll('.scp').forEach(p=>p.hidden=p.dataset.t!==t.dataset.t);return}
 const m=e.target.closest('.scm');if(m){m.closest('.scp').classList.add('open');return}
});
lb.addEventListener('click',e=>{if(e.target.closest('.x')||e.target===lb)close();else if(e.target.closest('.pv'))go(-1);else if(e.target.closest('.nx'))go(1)});
addEventListener('keydown',e=>{if(!lb.classList.contains('on'))return;if(e.key==='Escape')close();if(e.key==='ArrowLeft')go(-1);if(e.key==='ArrowRight')go(1)});
lb.addEventListener('touchstart',e=>{sx=e.touches[0].clientX},{passive:true});lb.addEventListener('touchend',e=>{const d=e.changedTouches[0].clientX-sx;if(Math.abs(d)>50)go(d<0?1:-1)});
if(location.hash){const el=document.querySelector(location.hash);if(el)setTimeout(()=>el.scrollIntoView(),300)}
})();
