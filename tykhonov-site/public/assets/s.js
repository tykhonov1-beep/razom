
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
