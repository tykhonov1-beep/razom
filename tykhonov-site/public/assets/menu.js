(()=>{const h=document.querySelector('header');if(!h)return;const row=h.querySelector('.w,.shw');if(!row)return;
const here=location.pathname;const on=p=>here.indexOf(p)===0?' class="on"':'';
const b=document.createElement('button');b.className='burger';b.type='button';b.setAttribute('aria-label','Меню');b.setAttribute('aria-expanded','false');b.innerHTML='<i></i><i></i><i></i>';
const nav=row.querySelector('nav');if(nav)nav.appendChild(b);else row.appendChild(b);
const p=document.createElement('div');p.className='mnav';p.hidden=true;
p.innerHTML='<div class="mw"><div class="ml">Напрями</div>'+
'<a'+on('/budivnytstvo/')+' href="/budivnytstvo/">Будівництво і ремонт<small>Квартири, будинки, офіси</small></a>'+
'<a'+on('/mebli/')+' href="/mebli/">Меблі на замовлення<small>Кухні, шафи, спальні</small></a>'+
'<a'+on('/dorohy/')+' href="/dorohy/">Ремонт доріг<small>Майданчики, покриття</small></a>'+
'<div class="ml">Онлайн-інструменти</div>'+
'<a class="tool"'+on('/konstruktor/')+' href="/konstruktor/">3D-конструктор<small>Кухня, шафа, спальня: орієнтовна ціна одразу</small></a>'+
'<a class="tool"'+on('/planuvalnyk/')+' href="/planuvalnyk/">Планувальник квартири<small>Розставте меблі у своєму плануванні</small></a>'+
'<a class="mcta" href="/#zayavka">Отримати розрахунок</a>'+
'<div class="mcon"><a href="tel:+380999278725">+380 99 927 87 25</a><a href="https://t.me/Tykhonov_Group" target="_blank" rel="noopener">Telegram</a></div></div>';
h.appendChild(p);
const q=document.createElement('nav');q.className='qn';q.setAttribute('aria-label','Розділи');
q.innerHTML=[['/budivnytstvo/','Будівництво'],['/mebli/','Меблі'],['/dorohy/','Дороги'],['/konstruktor/','3D-конструктор'],['/planuvalnyk/','Планувальник']].map(x=>'<a'+(here.indexOf(x[0])===0?' class="on"':'')+' href="'+x[0]+'">'+x[1]+'</a>').join('');
h.appendChild(q);const on0=q.querySelector('.on');if(on0)q.scrollLeft=Math.max(0,on0.offsetLeft-24);
const set=o=>{p.hidden=!o;b.setAttribute('aria-expanded',o);document.documentElement.classList.toggle('mopen',o)};
b.onclick=()=>set(p.hidden);p.addEventListener('click',e=>{if(e.target.closest('a'))set(false)});
addEventListener('keydown',e=>{if(e.key==='Escape')set(false)});addEventListener('resize',()=>{if(innerWidth>900)set(false)});})();
