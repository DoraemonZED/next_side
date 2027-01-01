/* Run on a local production build + populated test DB only. */
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const base = process.env.PERF_BASE_URL || 'http://127.0.0.1:18445';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const wait = ms => new Promise(r => setTimeout(r,ms));
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader','--no-proxy-server']});
 const results=[];
 try {
  for(const mobile of [true,false]){
   const p=await browser.newPage(); const c=await p.createCDPSession();
   await p.setViewport(mobile?{width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}:{width:1280,height:800,deviceScaleFactor:2});
   await c.send('Emulation.setCPUThrottlingRate',{rate:6});
   await c.send('Performance.enable');
   await p.evaluateOnNewDocument(()=>{
    window.__interaction={frames:[],tasks:[],draws:0,maskStart:0,maskEnd:0,mask:false};
    let last=performance.now();
    function frame(t){window.__interaction.frames.push([t,t-last]);last=t;requestAnimationFrame(frame)}
    requestAnimationFrame(frame);
    new PerformanceObserver(l=>{for(const e of l.getEntries())window.__interaction.tasks.push([e.startTime,e.duration])}).observe({type:'longtask',buffered:true});
    const draw=WebGLRenderingContext.prototype.drawArrays;WebGLRenderingContext.prototype.drawArrays=function(...args){window.__interaction.draws++;return draw.apply(this,args)};
    new MutationObserver(()=>{const visible=!!document.querySelector('[aria-label="页面切换中"]');if(visible&&!window.__interaction.mask)window.__interaction.maskStart=performance.now();if(!visible&&window.__interaction.mask)window.__interaction.maskEnd=performance.now();window.__interaction.mask=visible;}).observe(document,{childList:true,subtree:true});
   });
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   async function sample(name,doIt){
    const metric=async()=>Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    const m0=await metric(),start=await p.evaluate(()=>({t:performance.now(),draws:window.__interaction.draws}));
    await doIt();
    const m1=await metric();
    const value=await p.evaluate(({t,draws})=>{const now=performance.now(),v=window.__interaction,frames=v.frames.filter(r=>r[0]>t+30&&r[0]<now).map(r=>r[1]).sort((a,b)=>a-b),tasks=v.tasks.filter(r=>r[0]>=t);const animationFrames=v.frames.filter(r=>v.maskEnd>v.maskStart&&((r[0]>=v.maskStart&&r[0]<=v.maskStart+400)||(r[0]>=v.maskEnd-400&&r[0]<=v.maskEnd))).map(r=>r[1]);return {animationMax:animationFrames.length?Math.round(Math.max(...animationFrames)):0,animationOver33:animationFrames.filter(x=>x>33.5).length,duration:Math.round(now-t),samples:frames.length,p95:Math.round(frames[Math.floor(frames.length*.95)]||0),max:Math.round(frames.at(-1)||0),over33:frames.filter(x=>x>33.5).length,longMs:Math.round(tasks.reduce((s,x)=>s+x[1],0)),draws:v.draws-draws,maskMs:Math.round(v.maskEnd-v.maskStart)}} ,start);
    for(const k of ['LayoutCount','RecalcStyleCount','LayoutDuration','RecalcStyleDuration','ScriptDuration','TaskDuration'])value[k]=Math.round((m1[k]-m0[k])*(k.endsWith('Duration')?1000:1));
    results.push({device:mobile?'touch':'desktop',name,...value});console.log(JSON.stringify(results.at(-1)));
   }
   await p.goto(base+'/',{waitUntil:'networkidle0'});await wait(400);
   // Scroll real wheel/touch input, keeping the fixed decorative field in view.
   await sample('home-scroll',async()=>{if(mobile){await c.send('Input.synthesizeScrollGesture',{x:195,y:675,yDistance:-750,speed:750,gestureSourceType:'touch'})}else{for(let i=0;i<18;i++){await p.mouse.wheel({deltaY:55});await wait(35)}}await wait(250)});
   assert.ok(await p.evaluate(()=>scrollY>100),'scroll must move page');
   assert.ok(results.at(-1).draws <= Math.ceil(results.at(-1).duration / 1000 * 18), 'decorative particles must yield to scrolling');
   const cards=await p.$$('.portal-card'); assert.ok(cards.length>=3);
   if(!mobile){
    await p.evaluate(()=>document.querySelector('.portal-grid').scrollIntoView({block:'center',behavior:'instant'}));await wait(250);
    await sample('card-hover',async()=>{for(const card of cards){const b=await card.boundingBox();await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:3});await wait(260)}await p.mouse.move(35,100);await wait(250)});
   }
   await p.evaluate(()=>document.querySelector('.portal-card').scrollIntoView({block:'center',behavior:'instant'}));await wait(250);
   await sample('home-card-transition',async()=>{await p.click('.portal-card');await p.waitForSelector('[aria-label="页面切换中"]',{timeout:5000});await p.waitForSelector('.blog-post-card');await p.waitForFunction(()=>!document.querySelector('[aria-label="页面切换中"]'),{timeout:10000});await wait(100)});
   assert.ok(results.at(-1).maskMs>800&&results.at(-1).maskMs<5000,'page transitions should remain visibly ~1s, except actual slow loads');
   assert.ok(results.at(-1).animationOver33<=3, 'entrance/exit animation has excessive missed frames');
   await p.goto(base+'/blog/agent-development/agent-loop/',{waitUntil:'networkidle0'});await wait(250);
   await sample('article-scroll',async()=>{if(mobile){await c.send('Input.synthesizeScrollGesture',{x:195,y:700,yDistance:-900,speed:900,gestureSourceType:'touch'})}else{for(let i=0;i<18;i++){await p.mouse.wheel({deltaY:55});await wait(35)}}await wait(250)});
   assert.ok(await p.evaluate(()=>scrollY>100));
   await p.goto(base+'/blog/',{waitUntil:'networkidle0'});await wait(250);
   await p.evaluate(()=>document.querySelector('.blog-post-card__title a').scrollIntoView({block:'center',behavior:'instant'}));await wait(250);
   await sample('article-card-transition',async()=>{await p.click('.blog-post-card__title a');await p.waitForSelector('[aria-label="页面切换中"]',{timeout:5000});await p.waitForSelector('.article-markdown');await p.waitForFunction(()=>!document.querySelector('[aria-label="页面切换中"]'),{timeout:10000});await wait(100)});
   assert.ok(results.at(-1).maskMs>800&&results.at(-1).maskMs<5000);
   assert.ok(results.at(-1).animationOver33<=3, 'article transition has excessive missed animation frames');
   assert.deepEqual(errors,[]);
   await p.close();
  }
  console.log('INTERACTION_CHECKS_PASSED');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
