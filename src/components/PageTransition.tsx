"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const ENTER_MS = 400;
const SETTLE_MS = 80;
const MIN_VISIBLE_MS = 600;
const EXIT_MS = 400;
const TIMEOUT_MS = 10000;
const TRANSITION_EVENT = "site-transition-change";

type Phase = "visible" | "leaving" | "hidden";
type Pending = {
  from: string;
  started: number;
  native: boolean;
  navigation?: ReturnType<typeof setTimeout>;
  timeout?: ReturnType<typeof setTimeout>;
  exit?: ReturnType<typeof setTimeout>;
  cleanup?: ReturnType<typeof setTimeout>;
};

function routeKey(url: URL) {
  return (url.pathname.replace(/\/+$/, "") || "/") + url.search;
}

function currentRoute() {
  return routeKey(new URL(window.location.href));
}

function setTransitionActive(active: boolean) {
  if (active) document.documentElement.dataset.siteTransition = "active";
  else delete document.documentElement.dataset.siteTransition;
  window.dispatchEvent(new Event(TRANSITION_EVENT));
}

/** Only page routes qualify. Asset URLs, hashes, downloads, other tabs,
 * external URLs and the standalone course retain their native behavior. */
function isAppPage(path: string) {
  const parts = path.split("/").filter(Boolean);
  return parts.length === 0 || (
    parts[0] === "blog" && parts.length <= 3
  ) || (parts[0] === "games" && parts.length === 1) ||
    (parts[0] === "resume" && (parts.length === 1 || (parts.length === 2 && parts[1] === "edit")));
}

function clearTimers(pending: Pending) {
  for (const timer of [pending.navigation, pending.timeout, pending.exit, pending.cleanup]) {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function PageTransition() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [phase, setPhase] = useState<Phase>("hidden");
  const pending = useRef<Pending | null>(null);

  const reset = useRef<() => void>(() => {});
  const finish = useRef<() => void>(() => {});

  useEffect(() => {
    reset.current = () => {
      if (pending.current) clearTimers(pending.current);
      pending.current = null;
      setPhase("hidden");
      setTransitionActive(false);
    };
    finish.current = () => {
      const current = pending.current;
      if (!current || current.exit !== undefined || current.cleanup !== undefined) return;
      if (current.timeout !== undefined) clearTimeout(current.timeout);
      current.exit = setTimeout(() => {
        if (pending.current !== current) return;
        setPhase("leaving");
        current.cleanup = setTimeout(() => reset.current(), EXIT_MS);
      }, Math.max(SETTLE_MS, MIN_VISIBLE_MS - (performance.now() - current.started)));
    };

    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download") || link.hasAttribute("data-no-page-transition")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== location.origin || url.hash || routeKey(url) === currentRoute()) return;
      const native = /^\/llm-learning(?:\/|$)/.test(url.pathname);
      if (!native && !isAppPage(url.pathname)) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      event.preventDefault();
      if (pending.current) return;

      const current: Pending = { from: currentRoute(), started: performance.now(), native };
      pending.current = current;
      setPhase("visible");
      setTransitionActive(true);
      // Keep the designed entrance and one-second transition. Mount the destination while the opaque cover is fully visible,
      // not in the middle of its entrance. Leave 80ms after the commit
      // for layout/presentation before the exit animation.
      current.navigation = setTimeout(() => {
        if (pending.current !== current) return;
        if (native) window.location.assign(url.href);
        else router.push(url.pathname + url.search);
      }, native ? MIN_VISIBLE_MS : ENTER_MS);
      current.timeout = setTimeout(() => finish.current(), TIMEOUT_MS);
    };

    // Next Link's own handler sees defaultPrevented, so it does not navigate
    // a second time. Other click handlers (e.g. closing the sidebar) still run.
    document.addEventListener("click", handleClick, true);
    // A native navigation may return from the browser's back-forward cache
    // with the old overlay still mounted.
    const restore = () => reset.current();
    window.addEventListener("pageshow", restore);
    window.addEventListener("popstate", restore);
    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("popstate", restore);
      if (pending.current) clearTimers(pending.current);
      pending.current = null;
      setTransitionActive(false);
    };
  }, [router]);

  useEffect(() => {
    if (pending.current && !pending.current.native && currentRoute() !== pending.current.from) finish.current();
  }, [pathname, search]);

  if (phase === "hidden") return null;
  return (
    <div className={`request-mask page-transition ${phase === "leaving" ? "is-leaving" : ""}`} role="status" aria-live="polite" aria-label="页面切换中">
      <div className="request-mask__panel">
        <div className="request-mask__mark" aria-hidden="true"><i /><i /><i /></div>
        <div><strong><span className="request-mask__activity" aria-hidden="true"><i /><i /><i /></span>PAGE TRANSITION</strong></div>
      </div>
    </div>
  );
}
