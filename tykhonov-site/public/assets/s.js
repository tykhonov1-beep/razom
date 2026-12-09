
const io=new IntersectionObserver(e=>e.forEach(x=>{if(x.isIntersecting){x.target.classList.add('in');io.unobserve(x.target)}}),{threshold:.12});
document.querySelectorAll('.rv').forEach(n=>io.observe(n));
const f=document.getElementById('lead');if(f){f.addEventListener('submit',async ev=>{ev.preventDefault();const b=f.querySelector('button');b.disabled=true;b.textContent='Надсилаю…';
try{const body=new FormData(f);if(new URLSearchParams(location.search).get('test')==='1')body.append('test','1');const r=await fetch(f.action,{method:'POST',body});if(!r.ok)throw 0;f.innerHTML='<h3>Дякуємо! Заявку отримано.</h3><p class="note">Ми зв’яжемося з вами найближчим часом.</p>'}
catch(e){b.disabled=false;b.textContent='Надіслати заявку';alert('Не вдалося надіслати. Напишіть нам у Telegram: '+'https://t.me/Tykhonov_Group')}})}
