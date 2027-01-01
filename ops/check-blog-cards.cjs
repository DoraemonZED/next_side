/* Exercise the new row-major blog grid using the isolated real article index. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const puppeteer=require('puppeteer-core');
const base=process.env.GALAXY_BASE_URL||'http://127.0.0.1:18447';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const out=process.env.GALAXY_SCREENSHOTS;
if(out)fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader','--no-proxy-server']});
 try {
  for(const [width,height,theme] of [[1440,900,'dark'],[1440,900,'light'],[1024,768,'dark'],[390,844,'light']]){
   const page=await browser.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.setViewport({width,height,deviceScaleFactor:width<1100?2:1,isMobile:width===390,hasTouch:width<1100});
   await page.evaluateOnNewDocument(theme=>localStorage.setItem('theme',theme),theme);
   assert.equal((await page.goto(base+'/blog/web-development/',{waitUntil:'networkidle0'})).status(),200);
   await page.waitForSelector('.blog-post-card');
   if(width===390)await page.$eval('.blog-post-card',el=>el.scrollIntoView({block:'start',behavior:'instant'}));
   const metrics=await page.evaluate(()=>{
     const g=document.querySelector('.blog-feed__list'),feed=document.querySelector('.blog-feed');
     const cards=[...g.querySelectorAll('.blog-post-card')];
     const cols=getComputedStyle(g).gridTemplateColumns.split(' ').length;
     const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};
     return {cols,feed:feed.clientWidth,font:parseFloat(getComputedStyle(cards[0].querySelector('.blog-post-card__title')).fontSize),
       boxes:cards.slice(0,3).map(box),count:cards.length,overflow:document.documentElement.scrollWidth-innerWidth,
       dates:cards.map(c=>c.querySelector('time')?.dateTime),tags:cards[0].querySelectorAll('.blog-post-card__tag').length};
   });
   assert.equal(metrics.cols,metrics.feed>=680?2:1);
   assert.ok(metrics.font<=21&&metrics.font>=14,'title size must be compact yet readable');
   assert.ok(metrics.overflow<=1&&metrics.count>=3);
   assert.ok(metrics.dates.every((d,i)=>i===0||metrics.dates[i-1]>=d),'chronological display order retained');
   if(metrics.cols===2){assert.ok(metrics.boxes[1].x>metrics.boxes[0].x&&Math.abs(metrics.boxes[1].y-metrics.boxes[0].y)<1);assert.ok(metrics.boxes[2].y>metrics.boxes[0].y);}
   if(out)await page.screenshot({path:path.join(out,width+'-'+theme+'.png')});
   console.log(width,theme,metrics);
   if(width===1440&&theme==='dark'){
    const search=await page.$('.blog-filters__search');
    await search.type('Vue',{delay:60});
    await page.waitForFunction(()=>new URL(location.href).searchParams.get('q')==='Vue');
    await page.waitForFunction(()=>[...document.querySelectorAll('.blog-post-card')].every(c=>c.querySelector('.blog-post-card__title')?.textContent.toLowerCase().includes('vue')||[...c.querySelectorAll('.blog-post-card__tag')].some(t=>t.textContent.toLowerCase().includes('vue'))));
    await page.click('[data-sort-order]');
    await page.waitForFunction(()=>new URL(location.href).searchParams.get('sortOrder')==='asc');
    const href=await page.$eval('.blog-post-card__title a',a=>a.href);
    await page.click('.blog-post-card__title a');
    await page.waitForSelector('.article-markdown');
    assert.ok(page.url().replace(/\/$/,'')===href.replace(/\/$/,''));
   }
   assert.deepEqual(errors,[]);await page.close();
  }
  console.log('BLOG_CARD_GRID_CHECKS_PASSED');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
