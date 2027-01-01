/* Verify tablet touch input; original phone responsive layout must remain untouched. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const base = process.env.GALAXY_BASE_URL || 'http://127.0.0.1:18447';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const wait = ms => new Promise(r=>setTimeout(r,ms));
const screenshots=process.env.GALAXY_SCREENSHOTS;
if(screenshots) fs.mkdirSync(screenshots,{recursive:true});
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--enable-unsafe-swiftshader','--no-proxy-server']});
 try {
  for(const [desktop,width,height] of [[false,1180,820],[true,1024,768]]){
   const page=await browser.newPage();
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.setViewport({width,height,deviceScaleFactor:2,isMobile:!desktop,hasTouch:true,isLandscape:true});
   if(!desktop) await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1');
   await page.evaluateOnNewDocument(()=>{
    localStorage.setItem('theme','dark');
    window.__scene={draws:0,cockpit:null,flash:false,enemy:null,errors:[]};
    const proto=WebGLRenderingContext.prototype;
    const compile=proto.compileShader;
    proto.compileShader=function(shader){
      compile.call(this,shader);
      if(!this.getShaderParameter(shader,this.COMPILE_STATUS))window.__scene.errors.push(this.getShaderInfoLog(shader));
    };
    const draw=proto.drawArrays;
    proto.drawArrays=function(...args){window.__scene.draws++;return draw.apply(this,args)};
    const update=proto.bufferSubData;
    proto.bufferSubData=function(target,offset,data){
      if(data?.length===9600){
        const s=window.__scene;s.cockpit=null;s.enemy=null;
        for(let i=0;i<data.length;i+=4){
          if(data[i+3]>.05 && Math.abs(data[i+2]-4.6)<.01)s.cockpit=[data[i],data[i+1]];
          if(data[i+3]>.05 && Math.abs(data[i+2]+4.6)<.01)s.enemy=[data[i],data[i+1]];
          if(data[i+3]>.05 && data[i+2]<=-5)s.flash=true;
        }
      }
      return update.apply(this,arguments);
    };
   });
   await page.goto(base+'/',{waitUntil:'networkidle0'});
   await page.waitForFunction(()=>document.querySelector('.lab-home')?.dataset.touchLayout==='true' && window.__scene.draws>=3);
   const geometry=await page.evaluate(()=>{
    const r=sel=>{const {left,top,right,bottom,width,height}=document.querySelector(sel).getBoundingClientRect();return {left,top,right,bottom,width,height}};
    return {copy:r('.hero-copy'),arena:r('.particle-arena'),button:r('.particle-touch-controls button'),vw:innerWidth,vh:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth};
   });
   assert.ok(geometry.copy.left<geometry.arena.left,'existing wide layout stays side-by-side');
   assert.ok(geometry.arena.height>100 && geometry.button.bottom<=geometry.vh+1,'tablet can reach game controls');
   assert.ok(geometry.overflow<=1,'no horizontal page overflow');
   if(screenshots) await page.screenshot({path:path.join(screenshots,(desktop?'desktop-request':'mobile-request')+'-'+width+'x'+height+'-idle.png')});
   const b=geometry.button,a=geometry.arena;
   await page.touchscreen.tap(b.left+b.width/2,b.top+b.height/2);
   await page.waitForFunction(()=>document.querySelector('.particle-arena')?.dataset.touchActive==='true' && window.__scene.cockpit!==null);
   const client=await page.createCDPSession();
   const original=await page.evaluate(()=>window.__scene.cockpit);
   const startX=a.left+a.width*.35,startY=a.top+a.height*.45;
   const endX=a.left+a.width*.81,endY=a.top+a.height*.82;
   await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:startX,y:startY}]});
   for(let i=1;i<=8;i++){
     await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:startX+(endX-startX)*i/8,y:startY+(endY-startY)*i/8}]});
     await wait(45);
   }
   await wait(300);
   await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   const moved=await page.evaluate(()=>({cockpit:window.__scene.cockpit,y:scrollY,playing:document.querySelector('.lab-home').dataset.touchPlaying}));
   assert.ok(moved.cockpit && moved.cockpit[0]-original[0]>.20,'slide actually moved the particle ship');
   assert.equal(moved.y,0,'game drag must not scroll or pull to refresh');
   assert.equal(moved.playing,'true','lifting the finger must not end game');
   await page.waitForFunction(()=>window.__scene.enemy!==null,{timeout:7500});
   if(screenshots) await page.screenshot({path:path.join(screenshots,(desktop?'desktop-request':'mobile-request')+'-'+width+'x'+height+'-flight.png')});
   const deadline=Date.now()+7500;
   while(Date.now()<deadline && !await page.evaluate(()=>window.__scene.flash)){
     const enemy=await page.evaluate(()=>window.__scene.enemy);
     if(enemy){
       const x=a.left+enemy[0]*a.width,y=a.top+a.height*.82;
       await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
       await wait(25);
       await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     }
     await wait(70);
   }
   assert.equal(await page.evaluate(()=>window.__scene.flash),true,'enemy hit actually rendered a flash');
   await page.touchscreen.tap(b.left+b.width/2,b.top+b.height/2);
   await page.waitForFunction(()=>document.querySelector('.particle-arena')?.dataset.touchActive==='false');
   // Rotation back to portrait restores normal mobile layout and browsing.
   await page.setViewport({width:667,height:300,deviceScaleFactor:2,isMobile:!desktop,hasTouch:true,isLandscape:true});
   await page.waitForFunction(()=>document.querySelector('.lab-home')?.dataset.touchLayout==='false');
   assert.equal(await page.$eval('.particle-touch-controls',e=>getComputedStyle(e).display),'none');
   assert.equal(await page.$eval('.particle-arena',e=>getComputedStyle(e).display),'none');
   assert.equal(await page.$eval('.hero-copy',e=>getComputedStyle(e).textAlign),'center');
   assert.equal(await page.$eval('.portal-grid',e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),1);
   await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:!desktop,hasTouch:true,isLandscape:false});
   assert.equal(await page.$eval('.particle-touch-controls',e=>getComputedStyle(e).display),'none');
   assert.deepEqual(errors,[]);
   assert.deepEqual(await page.evaluate(()=>window.__scene.errors),[]);
   console.log(desktop?'desktop request with touch':'ordinary mobile landscape', {geometry,moved,portraitRestored:true});
   await page.close();
  }
  console.log('TABLET_TOUCH_AND_PHONE_LAYOUT_CHECKS_PASSED');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
