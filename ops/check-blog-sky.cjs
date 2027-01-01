/* Visually verify the backdrop on actual blog pages and both night themes. */
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const puppeteer=require('puppeteer-core');
const base=process.env.GALAXY_BASE_URL||'http://127.0.0.1:18447';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out=process.env.GALAXY_SCREENSHOTS;
if(out)fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader','--no-proxy-server']});
 try{
  for(const [theme,mobile] of [['dark',false],['light',false],['dark',true],['light',true]]){
   const page=await browser.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.setViewport(mobile?{width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}:{width:1440,height:900,deviceScaleFactor:1});
   await page.evaluateOnNewDocument(theme=>{
    localStorage.setItem('theme',theme);
    window.__sky={draws:0,count:0,errors:[]};
    const p=WebGLRenderingContext.prototype,compile=p.compileShader,draw=p.drawArrays;
    p.compileShader=function(s){compile.call(this,s);if(!this.getShaderParameter(s,this.COMPILE_STATUS))window.__sky.errors.push(this.getShaderInfoLog(s))};
    p.drawArrays=function(...args){window.__sky.draws++;window.__sky.count=args[2];return draw.apply(this,args)};
   },theme);
   for(const [name,route,selector] of [['list','/blog/','.blog-post-card'],['article','/blog/agent-development/agent-loop/','.article-markdown']]){
    assert.equal((await page.goto(base+route,{waitUntil:'networkidle0'})).status(),200);
    await page.waitForSelector(selector);
    await page.waitForFunction(()=>window.__sky.draws>1);
    const bg=await page.$eval('.blog-particle-field',e=>getComputedStyle(e).backgroundImage);
    const asset = mobile ? '/blog-milky-way-portrait.webp' : '/blog-milky-way.webp';
    assert.ok(bg.includes(asset));
    const info=await page.evaluate(async(asset)=>{
      const pic=new Image();pic.src=asset;await pic.decode();
      const start=window.__sky.draws;await new Promise(r=>setTimeout(r,1000));
      return {width:pic.naturalWidth,height:pic.naturalHeight,draws:window.__sky.draws-start,count:window.__sky.count,errors:window.__sky.errors};
    },asset);
    assert.ok(info.width>=(mobile?800:1000)&&info.height>=600);
    assert.ok(info.draws>0&&info.draws<=(mobile?7:19));
    assert.ok(info.count<=(mobile?24:68));assert.deepEqual(info.errors,[]);
    if(out)await page.screenshot({path:path.join(out,theme+'-'+(mobile?'mobile':'desktop')+'-'+name+'.png')});
    console.log(theme,mobile?'mobile':'desktop',name,info);
    if(name==='article'){
      // A real continuous scroll burst must suspend the decorative renderer.
      const start=await page.evaluate(()=>window.__sky.draws);
      await page.evaluate(async()=>{for(let i=0;i<20;i++){window.scrollBy({top:24,behavior:'instant'});await new Promise(r=>setTimeout(r,30));}});
      const end=await page.evaluate(()=>({draws:window.__sky.draws,y:scrollY}));
      assert.ok(end.y>100,'reading scroll works');
      assert.ok(end.draws-start<=2,'twinkle loop pauses while scrolling');
    }
   }
   assert.deepEqual(errors,[]);await page.close();
  }
  console.log('MILKY_WAY_READER_CHECKS_PASSED');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
