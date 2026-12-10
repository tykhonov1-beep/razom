(function(){
  function init(){
    var sel=['.ct','#gal','.gal','.grid.dir'];
    sel.forEach(function(s){document.querySelectorAll(s).forEach(function(el){
      if(el.dataset.arw)return;el.dataset.arw='1';
      var wrap=document.createElement('div');wrap.className='arw-wrap';el.parentNode.insertBefore(wrap,el);wrap.appendChild(el);
      function mk(dir){var b=document.createElement('button');b.type='button';b.className='arw arw-'+(dir<0?'l':'r');b.setAttribute('aria-label',dir<0?'Назад':'Далі');b.innerHTML=dir<0?'&#8249;':'&#8250;';
        b.addEventListener('click',function(){el.scrollBy({left:dir*Math.max(240,el.clientWidth*0.8),behavior:'smooth'})});wrap.appendChild(b);return b}
      var l=mk(-1),r=mk(1);
      function upd(){var m=el.scrollWidth-el.clientWidth-4;l.style.opacity=el.scrollLeft>4?'1':'0';l.style.pointerEvents=el.scrollLeft>4?'auto':'none';r.style.opacity=el.scrollLeft<m?'1':'0';r.style.pointerEvents=el.scrollLeft<m?'auto':'none';}
      el.addEventListener('scroll',upd,{passive:true});window.addEventListener('resize',upd);setTimeout(upd,300);setTimeout(upd,1200);
    })});
    document.querySelectorAll('.fb input[type=file]').forEach(function(i){i.addEventListener('change',function(){var n=i.parentNode.querySelector('.fbn');if(n)n.textContent=i.files&&i.files[0]?i.files[0].name:'PDF, фото, креслення, до 5 МБ';});});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
