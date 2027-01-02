// Capture Chrome's one-time install event before React hydration. The event can
// arrive while the games route is still loading, or during client navigation.
export type GameInstallPrompt = Event & {
  prompt: () => Promise<unknown>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

export type GameInstallWindow = Window & {
  __gameInstallPrompt?: GameInstallPrompt | null
  __gameInstallConfirmed?: boolean
}

export const GAME_INSTALL_CHANGE = "game-install-change"

export const GAME_INSTALL_BRIDGE_SCRIPT = `
(() => {
  window.addEventListener("beforeinstallprompt", event => {
    if (!location.pathname.match(/^\\/games(?:\\/|$)/)) return;
    event.preventDefault();
    window.__gameInstallPrompt = event;
    window.__gameInstallConfirmed = false;
    window.dispatchEvent(new Event("game-install-change"));
  });
  window.addEventListener("appinstalled", () => {
    if (!location.pathname.match(/^\\/games(?:\\/|$)/)) return;
    window.__gameInstallPrompt = null;
    window.__gameInstallConfirmed = true;
    window.dispatchEvent(new Event("game-install-change"));
  });
})();
`

export function gameInstallWindow() {
  return window as GameInstallWindow
}

export function isGameApp() {
  return typeof window !== "undefined" && (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function getGameInstallState(): "installed" | "ready" | "guide" {
  if (typeof window === "undefined") return "guide"
  if (isGameApp() || gameInstallWindow().__gameInstallConfirmed) return "installed"
  return gameInstallWindow().__gameInstallPrompt ? "ready" : "guide"
}

export function subscribeGameInstallState(notify: () => void) {
  window.addEventListener(GAME_INSTALL_CHANGE, notify)
  return () => window.removeEventListener(GAME_INSTALL_CHANGE, notify)
}

export type InstallGuide = "ios" | "huawei" | "android" | "edge" | "desktop"

export function detectInstallGuide(ua: string, platform: string, maxTouchPoints: number): InstallGuide {
  if (/iPhone|iPad|iPod/i.test(ua) || (platform === "MacIntel" && maxTouchPoints > 1)) return "ios"
  if (/EdgA/i.test(ua) || (/Edge|Edg\//i.test(ua) && /Android|HarmonyOS|OpenHarmony|ArkWeb|Mobile/i.test(ua))) return "edge"
  // Huawei's browser can report itself as Android or desktop, so always let the
  // visitor switch to this guide manually when its identifier is hidden.
  if (/HarmonyOS|OpenHarmony|HuaweiBrowser|HUAWEI|ArkWeb/i.test(ua)) return "huawei"
  return /Android/i.test(ua) ? "android" : "desktop"
}


// Distinguish the browser's response from actual installation. Some mobile
// browsers emit a prompt event but immediately dismiss it, or never resolve
// either promise. Neither means the operating system installed the app.
export type GameInstallOutcome = "accepted" | "dismissed" | "unconfirmed" | "error"
function installOutcome(value: unknown): "accepted" | "dismissed" | undefined {
  if (!value || typeof value !== "object" || !("outcome" in value)) return undefined
  return value.outcome === "accepted" || value.outcome === "dismissed" ? value.outcome : undefined
}
export function requestGameInstall(prompt: GameInstallPrompt, report: (result: GameInstallOutcome) => void, timeoutMs = 8000) {
  let stopped = false, finished = false
  // The timeout is informational: a late real choice can still arrive.
  const timer = setTimeout(() => { if (!stopped && !finished) report("unconfirmed") }, timeoutMs)
  const complete = (result: GameInstallOutcome) => {
    if (stopped || finished) return
    finished = true
    clearTimeout(timer)
    report(result)
  }
  try {
    // Invoke synchronously inside the user's click, before awaiting anything.
    const request = prompt.prompt()
    const choice = prompt.userChoice
    Promise.resolve(request).then(value => {
      const outcome = installOutcome(value)
      if (outcome) complete(outcome)
      else if (!choice || typeof choice.then !== "function") complete("unconfirmed")
    }, () => complete("error"))
    if (choice && typeof choice.then === "function") {
      Promise.resolve(choice).then(value => complete(installOutcome(value) ?? "unconfirmed"), () => complete("error"))
    }
  } catch { complete("error") }
  return () => { stopped = true; clearTimeout(timer) }
}
