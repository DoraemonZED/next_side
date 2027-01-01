import { readContentFile } from "@/lib/contentPaths"
import { runtimeDataDirectory } from "@/lib/runtimePaths"

export async function GET(_request: Request, { params }: { params: Promise<{ gameName: string }> }) {
  const { gameName } = await params
  try {
    await readContentFile(runtimeDataDirectory("game"), [gameName, "index.html"])
  } catch {
    return new Response("Game not found", { status: 404 })
  }
  const src = "/api/game/" + encodeURIComponent(gameName) + "/"
  return new Response(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0b1714"><meta name="apple-mobile-web-app-capable" content="yes"><link rel="manifest" href="/games/app.webmanifest"><title>墨客游戏</title>
<style>
*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#0b1714;color:#d8f2e5;font:14px system-ui,sans-serif}
body{height:100dvh;display:flex;flex-direction:column;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
header{display:flex;align-items:center;justify-content:space-between;min-height:39px;padding:4px 12px;border-bottom:1px solid #ffffff12;background:#12251e}
header a,header button{border:0;border-radius:6px;padding:6px 8px;color:#b5e3cd;background:transparent;cursor:pointer;text-decoration:none;font:inherit}
header button[hidden]{display:none}header button:hover,header a:hover{background:#ffffff12}
iframe{display:block;flex:1;width:100%;min-height:0;border:0;background:#0b1714}
</style></head><body>
<header><a href="/games/">‹ 游戏列表</a><button type="button" id="fullscreen" hidden>⛶ 全屏</button></header>
<iframe title="游戏" src="${src}" allow="fullscreen" allowfullscreen></iframe>
<script>
const btn=document.getElementById('fullscreen');
if(document.fullscreenEnabled&&document.documentElement.requestFullscreen){btn.hidden=false;btn.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}};document.addEventListener('fullscreenchange',()=>btn.textContent=document.fullscreenElement?'退出全屏':'⛶ 全屏')}
</script></body></html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  })
}
