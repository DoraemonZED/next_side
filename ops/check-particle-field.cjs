/* Local production preview only. Optional GALAXY_SCREENSHOTS dir for visual review. */
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const puppeteer = require('puppeteer-core');
const base = process.env.GALAXY_BASE_URL || 'http://127.0.0.1:18447';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const wait = ms => new Promise(r=>setTimeout(r,ms));
const shots = process.env.GALAXY_SCREENSHOTS;
if (shots) fs.mkdirSync(shots,{recursive:true});
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader','--no-proxy-server']});
 try {
  for (const theme of ['dark','light']) {
   const page=await browser.newPage();
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.setViewport({width:1440,height:900,deviceScaleFactor:1});
   await page.evaluateOnNewDocument(theme=>{
    localStorage.setItem('theme',theme);
    window.__galaxy={draws:0,vertices:0,flash:false,enemy:null,shaderErrors:[],morph:[]};
    const proto=WebGLRenderingContext.prototype;
    const locations=new WeakMap(), getLocation=proto.getUniformLocation, setFloat=proto.uniform1f;
    proto.getUniformLocation=function(program,name){const location=getLocation.call(this,program,name);if(location)locations.set(location,name);return location;};
    proto.uniform1f=function(location,value){if(locations.get(location)==='uMorph'&&value>0.01&&value<0.99)window.__galaxy.morph.push(value);return setFloat.call(this,location,value);};
    const compile=proto.compileShader;
    proto.compileShader=function(shader) {
     compile.call(this,shader);
     if(!this.getShaderParameter(shader,this.COMPILE_STATUS)) window.__galaxy.shaderErrors.push(this.getShaderInfoLog(shader));
    };
    const draw=proto.drawArrays;
    proto.drawArrays=function(...args) { window.__galaxy.draws++;window.__galaxy.vertices=args[2];return draw.apply(this,args); };
    const update=proto.bufferSubData;
    proto.bufferSubData=function(target,offset,data) {
     if(data?.length===9600 && offset===0){
      const v=window.__galaxy;
      v.enemy=null;
      for(let i=0;i<data.length;i+=4){
       if(data[i+3]>0 && Math.abs(data[i+2]+3.2)<.01) v.enemy=[data[i],data[i+1]];
       if(data[i+3]>.05 && data[i+2]<=-5) v.flash=true;
      }
     }
     return update.apply(this,arguments);
    };
   },theme);
   await page.goto(base+'/',{waitUntil:'networkidle0'});
   await page.waitForFunction(()=>window.__galaxy.draws>=4);
   assert.deepEqual(await page.evaluate(()=>window.__galaxy.shaderErrors),[]);
   await wait(500);
   const before=await page.evaluate(()=>window.__galaxy.draws);
   await wait(1000);
   const idle=await page.evaluate(before=>window.__galaxy.draws-before,before);
   assert.ok(idle<=35&&idle>=18,'idle decorative frame cap');
   if(shots) await page.screenshot({path:path.join(shots,theme+'-idle.png')});
   const arena=await page.$eval('.particle-arena',e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}});
   await page.mouse.move(arena.x+arena.w*.13,arena.y+arena.h*.78);
   await page.waitForFunction(()=>document.querySelector('.particle-canvas')?.dataset.gameState==='active');
   await page.waitForFunction(()=>window.__galaxy.enemy!==null,{timeout:12000});
   await page.waitForFunction(()=>window.__galaxy.vertices===3780,{timeout:5000});
   assert.ok(await page.evaluate(()=>window.__galaxy.morph.length>25),'enter must animate real intermediate particle assembly');
   const activeBefore=await page.evaluate(()=>window.__galaxy.draws);
   await wait(500);
   const active=2*(await page.evaluate(()=>window.__galaxy.draws)-activeBefore);
   assert.ok(active>=40,'gameplay should retain responsive animation');
   if(shots) await page.screenshot({path:path.join(shots,theme+'-flight.png')});
   // Aim with real mouse input at the enemy detected in the uploaded vertex buffer.
   const right=Date.now()+12000;
   while(Date.now()<right && !await page.evaluate(()=>window.__galaxy.flash)){
    const enemy=await page.evaluate(()=>window.__galaxy.enemy);
    if(enemy) await page.mouse.move(arena.x+enemy[0]*arena.w,arena.y+arena.h*.77);
    await wait(80);
   }
   assert.equal(await page.evaluate(()=>window.__galaxy.flash),true,'actual mouse-driven enemy hit must render flash');
   if(shots) await page.screenshot({path:path.join(shots,theme+'-burst.png')});
   const entering=await page.evaluate(()=>window.__galaxy.morph.length);
   await page.mouse.move(10,180);
   await page.waitForFunction(()=>document.querySelector('.particle-canvas')?.dataset.gameState==='idle',{timeout:10000});
   assert.deepEqual(errors,[]);
   assert.ok(await page.evaluate(n=>window.__galaxy.morph.length-n>25,entering),'exit must animate particles back to the galaxy');
   console.log(theme, {idle,active,gameVertices:3780,enemyExplosion:true, restored:true,vertices:await page.evaluate(()=>window.__galaxy.vertices)});
   await page.close();
  }
  for(const theme of ['dark','light']){
   const mobile=await browser.newPage();await mobile.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
   await mobile.evaluateOnNewDocument(theme=>{
     localStorage.setItem('theme',theme);
     window.__glAttempts=0;
     const getContext=HTMLCanvasElement.prototype.getContext;
     HTMLCanvasElement.prototype.getContext=function(type,...args){if(type==='webgl'||type==='webgl2'){window.__glAttempts++;return null}return getContext.call(this,type,...args)};
   },theme);
   await mobile.goto(base+'/',{waitUntil:'networkidle0'});
   await mobile.waitForSelector('.particle-canvas[data-renderer="canvas2d"]');
   assert.equal(await mobile.$eval('.particle-arena',e=>getComputedStyle(e).display),'none');
   await wait(250);
   const distribution=await mobile.$eval('.particle-canvas',c=>{
     const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data,tiles=new Set();let lit=0,opaque=0;
     for(let i=3;i<data.length;i+=4){if(data[i]>20){lit++;const n=(i-3)/4;tiles.add(Math.floor((n%c.width)/32)+'-'+Math.floor(Math.floor(n/c.width)/32))}if(data[i]>240)opaque++}
     return {lit,tiles:tiles.size,opaque,glAttempts:window.__glAttempts};
   });
   assert.ok(distribution.lit>1000&&distribution.tiles>100,'distributed visible stars when GPU rendering is not available');
   assert.equal(distribution.glAttempts,0,'handheld rendering does not depend on GL');
   assert.ok(distribution.opaque<distribution.lit*.1,'no dense overexposed particle field');
   if(shots)await mobile.screenshot({path:path.join(shots,theme+'-mobile-idle.png')});
   console.log(theme,'mobile compatibility',distribution);
   await mobile.close();
  }
  console.log('PARTICLE_FIELD_BROWSER_CHECKS_PASSED');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
