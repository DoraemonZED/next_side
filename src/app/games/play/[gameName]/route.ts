import { readContentFile } from "@/lib/contentPaths"
import { isLandscapeGame } from "@/lib/gamePresentation"
import { runtimeDataDirectory } from "@/lib/runtimePaths"

const landscapeStyles = `
/* The canvas keeps a landscape viewport even when a phone's OS locks portrait.
   Rotating the iframe as a whole lets the browser map pointer events to its
   landscape coordinate system, without rewriting game hit testing. */
body.landscape{padding:0}
.landscape .game-screen{position:absolute;inset:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.landscape iframe{min-width:0}
.landscape header{position:absolute;z-index:2;left:max(8px,env(safe-area-inset-left));bottom:max(8px,env(safe-area-inset-bottom));min-height:0;border:0;background:#0b1714bd;backdrop-filter:blur(8px);border-radius:10px;padding:2px 3px;gap:3px}
.landscape header a,.landscape header button{font-size:12px;white-space:nowrap;min-height:36px;display:inline-flex;align-items:center}
.landscape header button[hidden]{display:none}
.landscape .screen-help{position:absolute;inset:0;z-index:3;display:grid;place-items:center;padding:18px;background:#0b1714a8}
.screen-help[hidden]{display:none!important}
.screen-help section{max-width:400px;background:#15312a;border:1px solid #b5e3cd55;border-radius:14px;padding:18px;box-shadow:0 10px 30px #0007}
.screen-help h2{font-size:18px;margin:0 0 8px}.screen-help p{color:#d8f2e5;line-height:1.6;margin:8px 0 12px}
.screen-help button{border:1px solid #b5e3cd44;border-radius:7px;padding:8px 12px;background:#24483d;color:inherit;font:inherit;cursor:pointer}
@media(pointer:coarse){.landscape header{left:50%;bottom:max(4px,env(safe-area-inset-bottom));transform:translateX(-50%)}}
@media(orientation:portrait){
  .landscape.touch-device .game-screen{inset:auto;left:50%;top:50%;width:100vh;height:100vw;width:100dvh;height:100dvw;transform:translate(-50%,-50%) rotate(90deg);padding:env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left) env(safe-area-inset-top)}
  .landscape.touch-device header{left:50%;bottom:max(4px,env(safe-area-inset-left));transform:translateX(-50%)}
}
`

const landscapeScript = `
const touchDevice=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches;
if(touchDevice)document.body.classList.add('touch-device');
const standalone=matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches||navigator.standalone===true;
const help=document.getElementById('screen-help');
const helpText=document.getElementById('screen-help-text');
const helpClose=document.getElementById('screen-help-close');
function showHelp(){
  helpText.textContent=(standalone?'当前已在独立网页 App 中，没有浏览器地址栏。设备的状态栏或底部手势条可能仍存在。':'若浏览器无法原生全屏，请用 Safari 打开小游戏列表，选择分享 → 添加到主屏幕，再从桌面图标进入。')+' 游戏始终采用横屏布局；请横握设备。若系统锁定竖屏，画面仍会自动横向显示。';
  help.hidden=false;helpClose.focus();
}
function closeHelp(){ help.hidden=true;btn.focus() }
helpClose.onclick=closeHelp;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!help.hidden)closeHelp()});
const fullElement=()=>document.fullscreenElement||document.webkitFullscreenElement;
const requestFull=document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen;
const exitFull=document.exitFullscreen||document.webkitExitFullscreen;
const nativeFullscreen=Boolean((document.fullscreenEnabled||document.webkitFullscreenEnabled)&&requestFull&&exitFull);
const orientation=screen.orientation;
async function lockLandscape(){if(touchDevice&&orientation&&typeof orientation.lock==='function'){try{await orientation.lock('landscape')}catch{/* CSS fallback */}}}
function unlockLandscape(){try{orientation?.unlock?.()}catch{}}
function updateFullscreen(){btn.textContent=fullElement()?'退出全屏':nativeFullscreen?'⛶ 全屏':'全屏说明';if(!fullElement()&&!standalone)unlockLandscape()}
btn.hidden=false;updateFullscreen();
btn.onclick=async()=>{
  if(!nativeFullscreen){showHelp();return}
  try{
    if(fullElement()){await exitFull.call(document);unlockLandscape()}
    else{await requestFull.call(document.documentElement);await lockLandscape()}
  }catch{showHelp()}
};
document.addEventListener('fullscreenchange',updateFullscreen);
document.addEventListener('webkitfullscreenchange',updateFullscreen);
window.addEventListener('pagehide',unlockLandscape);
if(standalone)lockLandscape();
`

export async function GET(_request: Request, { params }: { params: Promise<{ gameName: string }> }) {
  const { gameName } = await params
  try {
    await readContentFile(runtimeDataDirectory("game"), [gameName, "index.html"])
  } catch {
    return new Response("Game not found", { status: 404 })
  }
  const src = "/api/game/" + encodeURIComponent(gameName) + "/"
  const landscape = isLandscapeGame(gameName)
  return new Response(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0b1714"><meta name="apple-mobile-web-app-capable" content="yes"><link rel="manifest" href="/games/app.webmanifest"><title>小游戏</title>
<style>
*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#0b1714;color:#d8f2e5;font:14px system-ui,sans-serif}
body{height:100dvh;display:flex;flex-direction:column;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.game-screen{display:flex;flex-direction:column;flex:1;min-height:0}
header{display:flex;align-items:center;justify-content:space-between;min-height:39px;padding:4px 12px;border-bottom:1px solid #ffffff12;background:#12251e}
header a,header button{border:0;border-radius:6px;padding:6px 8px;color:#b5e3cd;background:transparent;cursor:pointer;text-decoration:none;font:inherit}
header button[hidden]{display:none}header button:hover,header a:hover{background:#ffffff12}
iframe{display:block;flex:1;width:100%;min-height:0;border:0;background:#0b1714}
${landscape ? landscapeStyles : ""}
</style></head><body${landscape ? ' class="landscape"' : ""}>
<main class="game-screen">
<header><a href="/games/">‹ 游戏列表</a><button type="button" id="fullscreen" hidden>⛶ 全屏</button></header>
<iframe title="游戏" src="${src}" allow="fullscreen" allowfullscreen></iframe>
${landscape ? '<div class="screen-help" id="screen-help" role="dialog" aria-modal="true" aria-labelledby="screen-help-title" hidden><section><h2 id="screen-help-title">全屏与横屏</h2><p id="screen-help-text"></p><button id="screen-help-close">继续游戏</button></section></div>' : ""}
</main>
<script>
const btn=document.getElementById('fullscreen');
${landscape ? landscapeScript : "if(document.fullscreenEnabled&&document.documentElement.requestFullscreen){btn.hidden=false;btn.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}};document.addEventListener('fullscreenchange',()=>btn.textContent=document.fullscreenElement?'退出全屏':'⛶ 全屏')}"}
</script></body></html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  })
}
