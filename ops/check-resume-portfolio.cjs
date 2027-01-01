/* Isolated visual and privacy regression for the resume. Never run against production. */
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const puppeteer=require('puppeteer-core');
const base=process.env.RESUME_BASE_URL||'http://127.0.0.1:18447';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const out=process.env.RESUME_SCREENSHOTS;
if(out)fs.mkdirSync(out,{recursive:true});
const forbidden=['HIDDEN_NAME_SENTINEL','HIDDEN_ENGLISH_SENTINEL','hidden-sentinel@example.invalid','18800000000','HIDDEN_LOCATION_SENTINEL'];
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-proxy-server']});
 try{
  for(const [width,height,theme] of [[1440,900,'dark'],[1440,900,'light'],[1024,768,'dark'],[390,844,'light']]){
   const page=await browser.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.setViewport({width,height,deviceScaleFactor:width===390?2:1,isMobile:width===390,hasTouch:width===390});
   await page.evaluateOnNewDocument(theme=>localStorage.setItem('theme',theme),theme);
   const response=await page.goto(base+'/resume/',{waitUntil:'networkidle0'});
   assert.equal(response.status(),200);
   const raw=await response.text();
   for(const secret of forbidden)assert.ok(!raw.includes(secret),'hidden profile field leaked');
   await page.waitForSelector('.resume-hero');
   const state=await page.evaluate(()=>{
     const visible=sel=>getComputedStyle(document.querySelector(sel)).display!=='none';
     return {overflow:document.documentElement.scrollWidth-innerWidth,hero:visible('.resume-hero'),
      console:visible('.resume-console'),stats:document.querySelectorAll('.resume-hero-stats>div').length,
      sections:[...document.querySelectorAll('.resume-section h2')].map(e=>e.textContent),
      projects:document.querySelectorAll('.resume-project').length,skills:document.querySelectorAll('.resume-skill-row').length,
      printSections:[...document.querySelectorAll('.rp-section h2')].map(e=>e.textContent),
      printVisible:visible('.resume-print-only'),edit:document.querySelectorAll('.resume-edit-link').length,printButtons:document.querySelectorAll('.resume-screen .cv-print').length,navPrint:document.querySelectorAll('.resume-nav .cv-print').length};
   });
   assert.ok(state.overflow<=1&&state.hero&&state.console&&!state.printVisible&&state.edit===0);
   assert.equal(state.navPrint,0);assert.equal(state.printButtons,2);assert.equal(state.stats,4);assert.equal(state.projects,5);assert.equal(state.sections.length,5);
   assert.ok(state.skills>=16);assert.equal(state.printSections.length,5);
   if(out){
     await page.screenshot({path:path.join(out,width+'-'+theme+'-hero.png')});
     for(const section of ['projects','stack','experience']){
       await page.$eval('#'+section,e=>e.scrollIntoView({block:'start',behavior:'instant'}));
       await new Promise(r=>setTimeout(r,650));
       await page.screenshot({path:path.join(out,width+'-'+theme+'-'+section+'.png')});
     }
   }
   // Restored original 3D carousel, keyboard navigation, and project detail.
   await page.$eval('#projects',e=>e.scrollIntoView({block:'start',behavior:'instant'}));
   await page.waitForSelector('.resume-project-gallery[data-entered]');
   await new Promise(r=>setTimeout(r,650));
   const activeTitle=()=>page.$eval('.carousel-3d__slide[data-position="0"] h3',e=>e.textContent);
   const first=await activeTitle();
   await page.click('[aria-label="下一个项目"]');
   await page.waitForFunction(first=>document.querySelector('.carousel-3d__slide[data-position="0"] h3').textContent!==first,{},first);
   await new Promise(r=>setTimeout(r,800));
   const second=await activeTitle();
   await page.click('.carousel-3d__slide[data-position="0"] .resume-project-open');
   await page.waitForSelector('.resume-project-dialog[open]');
   assert.equal(await page.$eval('.resume-project-dialog h2',e=>e.textContent),second);
   if(out)await page.screenshot({path:path.join(out,width+'-'+theme+'-dialog.png')});
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('.resume-project-dialog[open]'));
   if(width>900) {
     const side=await page.$eval('.resume-profile',e=>({height:e.getBoundingClientRect().height,top:e.getBoundingClientRect().top,sticky:getComputedStyle(e).position}));
     assert.equal(side.sticky,'sticky');assert.ok(side.height<360,'profile must be compact');
     assert.ok(side.top>=65&&side.top<220,'profile must remain pinned');
   }
   const before=await activeTitle();
   await page.focus('.carousel-3d');
   await page.keyboard.press('ArrowLeft');
   await page.waitForFunction(before=>document.querySelector('.carousel-3d__slide[data-position="0"] h3').textContent!==before,{},before);
   await page.emulateMediaType('print');
   const print=await page.evaluate(()=>({screen:getComputedStyle(document.querySelector('.resume-screen')).display,print:getComputedStyle(document.querySelector('.resume-print-only')).display,pages:document.querySelectorAll('.rp-page').length,content:getComputedStyle(document.querySelector('.rp-paper')).display}));
   assert.equal(print.screen,'none');assert.equal(print.print,'block');assert.equal(print.content,'block');assert.equal(print.pages,2);
   if(out&&width===1440&&theme==='dark')await page.pdf({path:path.join(out,'resume-test-a4.pdf'),preferCSSPageSize:true,printBackground:true});
   assert.deepEqual(errors,[]);
   console.log(width,theme,state,print);
   await page.close();
  }
  const guest=await browser.newPage();
  await guest.goto(base+'/resume/edit/',{waitUntil:'networkidle0'});
  assert.ok((await guest.$eval('body',e=>e.innerText)).includes('需要管理员登录'));
  const guestApi=await guest.goto(base+'/api/resume/content/',{waitUntil:'networkidle0'});assert.equal(guestApi.status(),401);
  await guest.close();
  // Synthetic isolated login proves the original authenticated editor remains reachable.
  const {SignJWT}=await import('jose');
  const token=await new SignJWT({user:{id:1,username:'admin'}}).setProtectedHeader({alg:'HS256'}).setIssuedAt().setExpirationTime('10m').sign(new TextEncoder().encode('preview-only-resume-secret'));
  const admin=await browser.newPage();
  await admin.setViewport({width:1440,height:900});
  await admin.browserContext().setCookie({name:'session',value:token,url:base+'/',httpOnly:true});
  await admin.goto(base+'/resume/',{waitUntil:'networkidle0'});assert.ok(await admin.$('.resume-nav .resume-edit-link'));assert.equal(await admin.$('.resume-nav .cv-print'),null);
  await admin.click('.resume-nav .resume-edit-link');await admin.waitForSelector('.cv-editor');
  await admin.waitForFunction(()=>!document.querySelector('[aria-label="页面切换中"]'));
  assert.ok(await admin.$('.cv-privacy'));
  assert.ok(await admin.$eval('.cv-privacy input:not([type=checkbox])',e=>e.getBoundingClientRect().width>100));
  const blocks=await admin.evaluate(()=>Object.fromEntries(['metrics','engineering','projects','skills','tools','work','education'].map(name=>[name,document.querySelectorAll('#edit-'+name+' .cv-edit-entry').length])));
  assert.deepEqual(blocks,{metrics:4,engineering:8,projects:5,skills:16,tools:17,work:4,education:1});
  assert.equal(await admin.$eval('#edit-metrics .cv-edit-entry',e=>e.querySelectorAll('input,textarea').length),3);
  assert.equal(await admin.$eval('#edit-tools .cv-edit-entry',e=>e.querySelectorAll('input,textarea').length),2);
  assert.equal(await admin.$eval('#edit-skills .cv-edit-entry',e=>e.querySelectorAll('input,textarea').length),5);
  if(out)await admin.screenshot({path:path.join(out,'editor-template.png')});
  // On the synthetic fixture only: make a real UI edit and save compact payload.
  const metric=await admin.$('#edit-metrics .cv-edit-entry input:nth-of-type(1)');
  await metric.focus();await admin.keyboard.press('End');await admin.keyboard.type('X');
  await admin.waitForFunction(()=>!document.querySelector('.cv-editor-head button').disabled);
  const saving=admin.waitForResponse(r=>new URL(r.url()).pathname==='/api/resume/content/'&&r.request().method()==='PUT');
  await admin.$eval('.cv-editor-head button',e=>e.scrollIntoView({block:'center'}));await admin.click('.cv-editor-head button');
  const saved=await saving;assert.equal(saved.status(),200);
  const payload=JSON.parse(saved.request().postData());
  assert.ok(!Object.hasOwn(payload.content.skills.find(e=>e.title&&e.subtitle&&!e.description&&!e.result),'period'));
  const savedDoc=await saved.json();assert.ok(savedDoc.snapshotSynced);
  await admin.waitForFunction(()=>document.querySelector('.cv-message')?.textContent.includes('已保存'));

  await admin.goto(base+'/api/resume/content/',{waitUntil:'networkidle0'});assert.equal(await admin.$eval('body',e=>JSON.parse(e.innerText).document?.content?.profile?.email||JSON.parse(e.innerText).content?.profile?.email),'hidden-sentinel@example.invalid');
  console.log('RESUME_VISUAL_PRIVACY_PRINT_EDITOR_CHECKS_PASSED');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
