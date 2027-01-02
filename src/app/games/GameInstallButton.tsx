"use client"

import { useEffect, useRef, useState } from "react"
import { Download, Smartphone, MonitorDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type InstallPrompt = Event & {
  prompt: () => Promise<unknown>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

export function isGameApp() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function GameInstallButton() {
  const promptRef = useRef<InstallPrompt | null>(null)
  const [guide, setGuide] = useState<"ios" | "android" | "desktop" | null>(null)
  const [installed, setInstalled] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const offer = (event: Event) => {
      event.preventDefault()
      promptRef.current = event as InstallPrompt
    }
    const done = () => {
      promptRef.current = null
      setInstalled(true)
    }
    window.addEventListener("beforeinstallprompt", offer)
    window.addEventListener("appinstalled", done)
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/games/sw.js", { scope: "/games/" }).catch(() => { /* Installation guide still works. */ })
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", offer)
      window.removeEventListener("appinstalled", done)
    }
  }, [])

  const openGuide = () => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    setGuide(ios ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "desktop")
  }

  const install = async () => {
    if (isGameApp()) return
    const prompt = promptRef.current
    if (!prompt) {
      openGuide()
      return
    }
    promptRef.current = null
    setBusy(true)
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice.outcome === "accepted") setInstalled(true)
    } catch {
      openGuide()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="game-install-entry flex flex-col items-center gap-2">
      <Button variant="outline" onClick={install} disabled={busy || installed}>
        <Download className="mr-2 h-4 w-4" />
        {installed ? "小游戏已安装" : "安装小游戏"}
      </Button>
      <p className="text-xs text-muted-foreground">独立窗口畅玩 · iPhone 无法直接添加，需手动添加到主屏幕</p>
      <Dialog open={guide !== null} onOpenChange={open => !open && setGuide(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {guide === "desktop" ? <MonitorDown className="h-5 w-5" /> : <Smartphone className="h-5 w-5" />}
              安装小游戏
            </DialogTitle>
            <DialogDescription>{guide === "ios" ? "iPhone 无法通过网页直接添加到主屏幕，请按以下步骤手动添加。" : "安装到主屏幕或桌面，不需要下载原生 App。"}</DialogDescription>
          </DialogHeader>
          {guide === "ios" ? (
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
              <li>使用 Safari 打开当前游戏列表。</li>
              <li>点击分享按钮，选择<strong>添加到主屏幕</strong>。</li>
              <li>如有“打开为网页 App”开关，请保持开启，然后点击添加。</li>
              <li>从主屏幕打开“小游戏”，即可独立畅玩，不显示浏览器地址栏。</li>
              <li>横屏游戏请横握设备；iPhone 的网页 App 可能仍显示系统状态栏和底部手势条。</li>
            </ol>
          ) : guide === "android" ? (
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
              <li>打开 Chrome 的右上角菜单。</li>
              <li>选择<strong>安装应用</strong>或添加到主屏幕。</li>
              <li>确认后，从桌面图标打开小游戏。</li>
            </ol>
          ) : (
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
              <li>Chrome / Edge：点击地址栏安装图标，或菜单中的安装应用。</li>
              <li>Mac Safari：打开文件菜单，选择<strong>添加到程序坞</strong>。</li>
              <li>安装完成后，即可从桌面或程序坞打开。</li>
            </ol>
          )}
          <Button onClick={() => setGuide(null)}>知道了</Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}
