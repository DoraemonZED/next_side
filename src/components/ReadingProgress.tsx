'use client'

import { useEffect, useRef } from 'react'

export function ReadingProgress() {
  const bar = useRef<HTMLElement>(null)

  useEffect(() => {
    let frame = 0
    let maximum = 0
    const measure = () => { maximum = Math.max(0, document.documentElement.scrollHeight - window.innerHeight) }
    const update = () => {
      frame = 0
      const progress = maximum > 0 ? Math.min(1, Math.max(0, window.scrollY / maximum)) : 0
      if (bar.current) bar.current.style.transform = `scaleX(${progress})`
    }
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(update) }
    const resize = () => { measure(); onScroll() }
    const observer = new ResizeObserver(resize)
    observer.observe(document.body)
    measure()
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', resize)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', resize); observer.disconnect(); if (frame) window.cancelAnimationFrame(frame) }
  }, [])

  return <div className="reading-progress" aria-hidden="true"><i ref={bar} style={{ transform: "scaleX(0)" }} /></div>
}
