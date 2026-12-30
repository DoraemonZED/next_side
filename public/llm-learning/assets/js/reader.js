/* Static generated pages: local interactions only. */
(()=> {
 const progress=document.querySelector('#progress');
 const update=()=>{if(progress){let max=document.documentElement.scrollHeight-innerHeight;progress.style.width=(max>0?100*scrollY/max:100)+'%';}};
 addEventListener('scroll',update,{passive:true});addEventListener('resize',update);update();
 const size=document.querySelector('#size');
 if(size){size.addEventListener('click',()=>{document.body.classList.toggle('big-reader');size.setAttribute('aria-pressed',document.body.classList.contains('big-reader'));});}
 const detail=document.querySelector('.side details');
 if(detail && matchMedia('(max-width:860px)').matches)detail.removeAttribute('open');
 document.querySelectorAll('.copy-code').forEach(button=>button.addEventListener('click',async()=>{
   const code=button.closest('.code-box').querySelector('code').textContent;
   try{await navigator.clipboard.writeText(code);}catch(e){const el=document.createElement('textarea');el.value=code;document.body.appendChild(el);el.select();document.execCommand('copy');el.remove();}
   const prior=button.textContent;button.textContent='已复制';setTimeout(()=>button.textContent=prior,1200);
 }));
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
