// Local/approved public deployment PWA feedback regression, no actual OS installation.
const pp=require('puppeteer-core'),assert=require('node:assert/strict')
const base=process.env.GAME_BASE_URL||'http://127.0.0.1:3146'
assert.ok(['127.0.0.1','localhost','aw2433.top'].includes(new URL(base).hostname))
;(async()=>{
 const browser=await pp.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-first-run']})
 try{
  for(const kind of ['dismissed','error','accepted','unconfirmed','manual']){
   const page=await browser.newPage(),errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true})
   await page.setUserAgent('Mozilla/5.0 (Linux; Android 14; HarmonyOS) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0')
   await page.evaluateOnNewDocument(()=>{
    // Control the event in these tests. A separate test checks real Chrome eligibility.
    window.addEventListener('beforeinstallprompt',e=>{if(e.isTrusted){e.preventDefault();e.stopImmediatePropagation()}},true)
   })
   await page.goto(base+'/games/',{waitUntil:'networkidle2',timeout:45000})
   await page.waitForSelector('.game-install-entry')
   if(kind!=='manual'){
    await page.evaluate(kind=>{
     const e=new Event('beforeinstallprompt',{cancelable:true})
     const never=new Promise(()=>{})
     const choice=kind==='unconfirmed'?never:kind==='error'?never:Promise.resolve({outcome:kind})
     e.prompt=()=>kind==='error'?Promise.reject(new DOMException('not allowed','NotAllowedError')):choice
     e.userChoice=choice
     window.dispatchEvent(e)
    },kind)
    await page.waitForFunction(()=>document.querySelector('.game-install-entry button')?.innerText==='安装小游戏')
   }
   await page.click('.game-install-entry > button')
   await page.waitForSelector('[data-install-result="'+kind+'"]',{timeout:15000})
   const text=await page.$eval('[data-install-result]',e=>e.innerText)
   assert(text.length>10&&text!=='如浏览器未提供安装入口，请查看对应设备的添加方法')
   if(kind==='accepted'){
    assert(!text.includes('安装成功'))
    await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')))
    await page.waitForSelector('[data-install-result="installed"]')
    assert.match(await page.$eval('[data-install-result]',e=>e.innerText),/安装成功/)
   }else if(kind==='manual'){
    await page.waitForSelector('[role="dialog"]')
    assert.match(await page.$eval('[role="dialog"]',e=>e.innerText),/卓易通/)
   }else {
    const buttons=await page.$$('.game-install-entry button')
    await buttons[1].click()
    await page.waitForSelector('[role="dialog"]')
    assert.match(await page.$eval('[role="dialog"]',e=>e.innerText),/卓易通/)
   }
   assert.deepEqual(errors,[])
   console.log(kind,text)
   await page.close()
  }
  const page=await browser.newPage();await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});await page.goto(base+'/games/',{waitUntil:'networkidle2',timeout:45000})
  const cdp=await page.createCDPSession();await cdp.send('Page.enable')
  const eligibility=await cdp.send('Page.getInstallabilityErrors')
  assert.deepEqual(eligibility.installabilityErrors,[])
  console.log('Chrome eligibility',eligibility,'PASS')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
