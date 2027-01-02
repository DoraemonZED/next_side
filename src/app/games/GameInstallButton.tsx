"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { Download, Smartphone, MonitorDown, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  GAME_INSTALL_CHANGE, detectInstallGuide, gameInstallWindow, getGameInstallState,
  isGameApp, subscribeGameInstallState, type InstallGuide,
} from "@/lib/gameInstall"

export { isGameApp } from "@/lib/gameInstall"

const guideLabels: Record<InstallGuide, string> = {
  ios: "iPhone / iPad",
  huawei: "鸿蒙 / 华为浏览器",
  android: "Android / Chrome",
  desktop: "电脑浏览器",
}

export function GameInstallButton() {
  const installState = useSyncExternalStore(subscribeGameInstallState, getGameInstallState, () => "guide")
  const [guide, setGuide] = useState<InstallGuide | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [copyStatus, setCopyStatus] = useState("")
  const [gameURL, setGameURL] = useState("/games/")

  useEffect(() => {
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/games/sw.js", { scope: "/games/" }).catch(() => { /* Installation guide still works. */ })
    }
  }, [])

  const openGuide = () => {
    setGameURL(new URL("/games/", location.origin).href)
    setGuide(detectInstallGuide(navigator.userAgent, navigator.platform, navigator.maxTouchPoints))
  }

  const install = async () => {
    if (isGameApp()) return
    const gameWindow = gameInstallWindow()
    const prompt = gameWindow.__gameInstallPrompt
    if (!prompt) {
      openGuide()
      return
    }
    // Consume this handle once and call prompt() during the user's click.
    gameWindow.__gameInstallPrompt = null
    window.dispatchEvent(new Event(GAME_INSTALL_CHANGE))
    setBusy(true)
    setGuide(null)
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice.outcome === "accepted") setConfirmed(true)
    } catch {
      openGuide()
    } finally {
      setBusy(false)
    }
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(gameURL)
      setCopyStatus("链接已复制")
    } catch {
      setCopyStatus("长按下方地址复制")
    }
  }

  const installed = installState === "installed"
  const available = installState === "ready"
  return (
    <div className="game-install-entry flex flex-col items-center gap-2">
      <Button variant="outline" onClick={install} disabled={busy || installed || confirmed}>
        <Download className="mr-2 h-4 w-4" />
        {installed ? "小游戏已安装" : confirmed ? "已确认安装" : available ? "安装小游戏" : "安装 / 添加到桌面"}
      </Button>
      <p className="text-xs text-muted-foreground">
        {installed || confirmed ? "从主屏幕图标打开小游戏" : available ? "点击即可打开浏览器安装确认" : "如浏览器未提供安装入口，请查看对应设备的添加方法"}
      </p>
      <Dialog open={guide !== null} onOpenChange={open => !open && setGuide(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {guide === "desktop" ? <MonitorDown className="h-5 w-5" /> : <Smartphone className="h-5 w-5" />}
              安装小游戏
            </DialogTitle>
            <DialogDescription>选择正在使用的浏览器。只有浏览器开放安装接口，网页才能直接唤起安装。</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(guideLabels) as InstallGuide[]).map(key => (
              <Button key={key} variant={guide === key ? "default" : "outline"} size="sm"
                aria-pressed={guide === key} onClick={() => setGuide(key)}>{guideLabels[key]}</Button>
            ))}
          </div>
          {guide === "ios" ? (
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
              <li>用 Safari 打开游戏列表。</li>
              <li>点击分享按钮，选择<strong>添加到主屏幕</strong>。</li>
              <li>如有“打开为网页 App”选项，保持开启，再点击添加。</li>
              <li>从主屏幕打开小游戏。网页 App 可能仍显示系统状态栏和底部手势条。</li>
            </ol>
          ) : guide === "huawei" ? (
            <div className="space-y-2 text-sm leading-6">
              <ol className="list-decimal space-y-2 pl-5">
                <li>用华为浏览器打开游戏列表。</li>
                <li>打开网页右下角的 ∷ 菜单。鸿蒙 5.0 及以上选<strong>添加至桌面</strong>；旧版本选<strong>添加至 → 桌面</strong>。</li>
                <li>确认名称，从桌面快捷图标进入游戏列表。</li>
              </ol>
              <p className="text-muted-foreground">华为浏览器提供的是网站桌面快捷方式，不一定像原生应用一样独立全屏。若菜单没有该选项，也没有安装弹窗，当前浏览器不能通过本网页安装。</p>
              <a className="text-xs underline" href="https://consumer.huawei.com/cn/support/content/zh-cn16032141/" target="_blank" rel="noreferrer">华为官方操作图示</a>
            </div>
          ) : guide === "android" ? (
            <div className="space-y-2 text-sm leading-6">
              <ol className="list-decimal space-y-2 pl-5">
                <li>使用 Chrome 的正常浏览模式打开游戏列表，不要在其他 App 的内置网页内安装。</li>
                <li>点击地址栏右侧 ⋮ 菜单，选择<strong>安装并创建快捷方式 → 安装</strong>（旧版可能叫“安装应用”或“添加到主屏幕”）。</li>
                <li>确认后，从桌面图标打开小游戏。</li>
              </ol>
              <p className="text-muted-foreground">若安装选项没出现，先等待页面加载完成并与页面交互，也可能是已安装、浏览器版本限制或不支持安装。</p>
              <a className="text-xs underline" href="https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=zh-Hans" target="_blank" rel="noreferrer">Chrome 官方操作说明</a>
            </div>
          ) : (
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
              <li>Chrome / Edge：点击地址栏安装图标，或在菜单中选择安装应用。</li>
              <li>Mac Safari：打开文件菜单，选择<strong>添加到程序坞</strong>。</li>
              <li>完成后，从桌面或程序坞打开。</li>
            </ol>
          )}
          {available && <Button onClick={install} disabled={busy}>打开浏览器安装确认</Button>}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <span className="break-all text-xs text-muted-foreground select-all">{gameURL}</span>
            <Button variant="outline" size="sm" onClick={copyLink}><Copy className="mr-1 h-3.5 w-3.5" />复制链接</Button>
            {copyStatus && <span className="w-full text-xs text-muted-foreground" role="status">{copyStatus}</span>}
          </div>
          <Button variant="outline" onClick={() => setGuide(null)}>知道了</Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}
