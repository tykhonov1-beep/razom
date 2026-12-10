
const io=new IntersectionObserver(e=>e.forEach(x=>{if(x.isIntersecting){x.target.classList.add('in');io.unobserve(x.target)}}),{threshold:.12});
document.querySelectorAll('.rv').forEach(n=>io.observe(n));
const f=document.getElementById('lead');if(f){f.addEventListener('submit',async ev=>{ev.preventDefault();const b=f.querySelector('button');b.disabled=true;b.textContent='Надсилаю…';
try{const body=new FormData(f);if(new URLSearchParams(location.search).get('test')==='1')body.append('test','1');const r=await fetch(f.action,{method:'POST',body});if(!r.ok)throw 0;f.innerHTML='<h3>Дякуємо! Заявку отримано.</h3><p class="note">Ми зв’яжемося з вами найближчим часом.</p>'}
catch(e){b.disabled=false;b.textContent='Надіслати заявку';alert('Не вдалося надіслати. Напишіть нам у Telegram: '+'https://t.me/Tykhonov_Group')}})}

/* desktop: дзвінок і Telegram без «глухих» посилань */
(function(){try{
var mob=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);if(mob)return;
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a');if(!a)return;var h=a.getAttribute('href')||'';
if(h.indexOf('tel:')===0){e.preventDefault();var n=h.slice(4);var old=a.textContent;
try{navigator.clipboard.writeText(n)}catch(x){}
a.textContent='Номер '+n+' скопійовано';setTimeout(function(){a.textContent=old},3500)}
else if(/^https:\/\/t\.me\/Tykhonov_Group\/?$/.test(h)){e.preventDefault();var done=false;
function seen(){done=true}window.addEventListener('blur',seen,{once:true});
location.href='tg://resolve?domain=Tykhonov_Group';
setTimeout(function(){window.removeEventListener('blur',seen);if(!done)window.open(h,'_blank','noopener')},1500)}
})}catch(e){}})();

/* v5: підбір послуги, галерея, лічильники */
(function(){try{
document.querySelectorAll('.pick button').forEach(function(b){b.addEventListener('click',function(){var f=document.getElementById('lead');if(f){var s=f.querySelector('select[name=service]');if(s)s.value=b.dataset.s;var m=f.querySelector('textarea[name=msg]');if(m&&!m.value)m.value=b.dataset.m}document.getElementById('zayavka').scrollIntoView({behavior:'smooth'})})});
var gal=document.getElementById('gal');if(gal){var links=[].slice.call(gal.querySelectorAll('a'));
document.querySelectorAll('.chips button').forEach(function(c){c.addEventListener('click',function(){document.querySelectorAll('.chips button').forEach(function(x){x.classList.remove('on')});c.classList.add('on');links.forEach(function(a){a.classList.toggle('hide',c.dataset.f!=='Усе'&&a.dataset.c!==c.dataset.f)})})});
var lb=document.createElement('div');lb.className='lb';lb.innerHTML='<button class="x" aria-label="Закрити">×</button><button class="p" aria-label="Назад">‹</button><img alt=""><button class="n" aria-label="Далі">›</button><div class="c"></div>';document.body.appendChild(lb);
var cur=0,vis=function(){return links.filter(function(a){return!a.classList.contains('hide')})};
function show(i){var v=vis();if(!v.length)return;cur=(i+v.length)%v.length;var a=v[cur];lb.querySelector('img').src=a.getAttribute('href');lb.querySelector('.c').textContent=a.dataset.t+' · '+(cur+1)+' / '+v.length}
links.forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();var v=vis();show(v.indexOf(a));lb.classList.add('on')})});
lb.querySelector('.x').onclick=function(){lb.classList.remove('on')};lb.querySelector('.p').onclick=function(){show(cur-1)};lb.querySelector('.n').onclick=function(){show(cur+1)};
lb.addEventListener('click',function(e){if(e.target===lb)lb.classList.remove('on')});
document.addEventListener('keydown',function(e){if(!lb.classList.contains('on'))return;if(e.key==='Escape')lb.classList.remove('on');if(e.key==='ArrowLeft')show(cur-1);if(e.key==='ArrowRight')show(cur+1)})}
document.querySelectorAll('[data-count]').forEach(function(el){var to=+el.dataset.count,from=+el.dataset.from||0,done=false;var o=new IntersectionObserver(function(en){if(en[0].isIntersecting&&!done){done=true;var t0=performance.now();(function st(t){var p=Math.min((t-t0)/1400,1);el.textContent=Math.round(from+(to-from)*(1-Math.pow(1-p,3)));if(p<1)requestAnimationFrame(st)})(t0)}},{threshold:.5});o.observe(el)});
}catch(e){}})();

/* карусель */
(function(){try{document.querySelectorAll('.car').forEach(function(c){var t=c.querySelector('.ct');var step=function(){return Math.max(240,t.clientWidth*0.8)};c.querySelector('.p').onclick=function(){t.scrollBy({left:-step(),behavior:'smooth'})};c.querySelector('.n').onclick=function(){t.scrollBy({left:step(),behavior:'smooth'})}})}catch(e){}})();

/* home gallery arrows */
(function(){var g=document.getElementById('gal');if(!g)return;var w=g.parentNode;
w.querySelectorAll('.gb').forEach(function(b){b.addEventListener('click',function(){g.scrollBy({left:(b.classList.contains('l')?-1:1)*340,behavior:'smooth'});});});
document.querySelectorAll('.chips button').forEach(function(b){b.addEventListener('click',function(){g.scrollTo({left:0});});});})();
