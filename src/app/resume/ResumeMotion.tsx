"use client"

import { useEffect } from 'react'

/** Viewport-entry effects; no per-frame scroll handler and no hidden content if JS is unavailable. */
export default function ResumeMotion() {
  useEffect(() => {
    const root = document.querySelector('.resume-screen')
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof IntersectionObserver === 'undefined') return
    const elements = root.querySelectorAll('[data-reveal]')
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) entry.target.setAttribute('data-entered','')
        else entry.target.removeAttribute('data-entered')
      }
    }, { threshold:.07 })
    elements.forEach(el=>observer.observe(el))
    const sections = root.querySelectorAll<HTMLElement>('.resume-section')
    const links = root.querySelectorAll<HTMLAnchorElement>('.resume-nav-links a')
    const active = new IntersectionObserver(entries=>{
      for(const entry of entries) if(entry.isIntersecting) links.forEach(link=>{
        if(link.hash === '#' + (entry.target as HTMLElement).id) link.setAttribute('aria-current','location')
        else link.removeAttribute('aria-current')
      })
    },{rootMargin:'-15% 0px -55% 0px'})
    sections.forEach(section=>active.observe(section))
    return ()=>{observer.disconnect();active.disconnect();elements.forEach(el=>el.removeAttribute('data-entered'))}
  },[])
  return null
}
