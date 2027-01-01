'use client';

import { useEffect } from 'react';

const STORAGE_KEY = 'moke.resume.visit-id';

/** A random, same-site browser identifier, not a device/canvas fingerprint. */
function browserId(): string | null {
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing && /^[0-9a-f]{32}$/.test(existing)) return existing;
    const id = Array.from(window.crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(STORAGE_KEY, id);
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // No storage, no notification; never fall back to invasive fingerprinting.
    return null;
  }
}

async function visitId(): Promise<string | null> {
  try {
    if (navigator.locks) return await navigator.locks.request(STORAGE_KEY, browserId);
  } catch {
    // Some private browser contexts don't support the lock manager.
  }
  return browserId();
}

/** Visible, hydrated visits only. No layout, blocking request mask, or extra UI. */
export default function ResumeVisitNotice() {
  useEffect(() => {
    let submitted = false;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = async () => {
      if (stopped || submitted || document.visibilityState !== 'visible') return;
      const id = await visitId();
      if (stopped || submitted || !id || document.visibilityState !== 'visible') return;
      // sendBeacon bypasses the interactive fetch loading UI and never waits
      // for SMTP on the page. The server owns the actual once-per-day check.
      submitted = navigator.sendBeacon('/api/resume/visit/', id);
    };
    const update = () => {
      clearTimeout(timer);
      if (!submitted && document.visibilityState === 'visible') timer = setTimeout(() => { void send(); }, 1200);
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return null;
}
