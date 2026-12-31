/* Static generated pages: local interactions only. */
(()=> {
 // Navigation is outside the paper. No per-code copy controls or size switching.
 const catalog=document.querySelector('.catalog-menu');
 if(catalog){
   const menu=catalog.querySelector('.catalog-dropdown'),summary=catalog.querySelector('summary');
   catalog.addEventListener('toggle',()=>{if(catalog.open){const current=menu.querySelector('[aria-current="page"]');if(current)menu.scrollTop=Math.max(0,current.offsetTop-menu.clientHeight/2);}});
   document.addEventListener('click',event=>{if(catalog.open&&!catalog.contains(event.target))catalog.open=false;});
   document.addEventListener('keydown',event=>{if(event.key==='Escape'&&catalog.open){catalog.open=false;summary.focus();}});
 }
 const detail=document.querySelector('.side details');
 if(detail && matchMedia('(max-width:1279px)').matches)detail.removeAttribute('open');
 const links=[...document.querySelectorAll('.side a[href^="#"]')];
 const targets=links.map(a=>document.getElementById(a.hash.slice(1))).filter(Boolean);
 if(targets.length && 'IntersectionObserver' in window){
   const observer=new IntersectionObserver(entries=>{for(const x of entries){if(x.isIntersecting){links.forEach(a=>a.classList.toggle('active',a.hash==='#'+x.target.id));}}},{rootMargin:'-20% 0px -65% 0px'});
   targets.forEach(t=>observer.observe(t));
 }
 const search=document.getElementById('search');
 if(search){const count=document.getElementById('count');const rows=[...document.querySelectorAll('.row')];const groups=[...document.querySelectorAll('.stage')];
   search.addEventListener('input',()=>{const key=search.value.toLowerCase().trim();for(const row of rows){row.hidden=!!key&&!row.textContent.toLowerCase().includes(key);}for(const g of groups){g.hidden=![...g.querySelectorAll('.row')].some(r=>!r.hidden);}count.textContent=rows.filter(r=>!r.hidden).length+' / '+rows.length+' 课';});
 }
})();
