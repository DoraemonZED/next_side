"use client"

import { useEffect, useRef } from "react"
import { particleRandom } from "./home/particleRandom"

/** The original Milky Way texture stays still. Small, independently twinkling
 * foreground stars are drawn with ordinary Canvas 2D, never additive GL blending. */
export function BlogParticleField() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d", { alpha: true })
    if (!ctx) return
    canvas.dataset.renderer = "canvas2d"
    const mobile = matchMedia("(max-width: 767px), (pointer: coarse)").matches
    const count = mobile ? 64 : 180
    const stars = Array.from({ length: count }, (_, i) => ({
      x: particleRandom(i, 0), y: particleRandom(i, 1),
      phase: particleRandom(i, 2) * Math.PI * 2,
      speed: .9 + particleRandom(i, 3) * .95,
      brightness: .26 + particleRandom(i, 4) * .22,
      size: .65 + particleRandom(i, 5) ** 3 * .65,
      color: particleRandom(i, 6) > .85 ? "#ffdeb8" : "#b8d7ff",
    }))
    const reduced = matchMedia("(prefers-reduced-motion: reduce)")
    let frame=0, next: ReturnType<typeof setTimeout> | undefined
    let scrollTimer: ReturnType<typeof setTimeout> | undefined, scrolling=false
    let width=1,height=1,ratio=1
    const start=performance.now(), interval=1000/(mobile?6:18)
    const canRender=()=>!document.hidden&&!scrolling&&!document.documentElement.hasAttribute("data-site-transition")
    function cancel(){if(frame)cancelAnimationFrame(frame);if(next)clearTimeout(next);frame=0;next=undefined}
    function render(now:number) {
      frame=0
      if(!canRender())return
      ctx!.setTransform(ratio,0,0,ratio,0,0)
      ctx!.clearRect(0,0,width,height)
      ctx!.globalCompositeOperation="source-over"
      const t=reduced.matches?0:(now-start)/1000
      for(const star of stars){
        const flash=Math.max(0,Math.sin(t*star.speed+star.phase))**8
        const x=star.x*width,y=star.y*height,r=star.size*(1+flash*.6)
        ctx!.fillStyle=star.color
        if(flash>.3){ctx!.globalAlpha=.12*flash;ctx!.beginPath();ctx!.arc(x,y,r*1.8,0,2*Math.PI);ctx!.fill()}
        ctx!.globalAlpha=Math.min(.91,star.brightness+flash*.54)
        ctx!.beginPath();ctx!.arc(x,y,r,0,2*Math.PI);ctx!.fill()
      }
      ctx!.globalAlpha=1
      if(!reduced.matches)next=setTimeout(()=>{next=undefined;if(canRender())frame=requestAnimationFrame(render)},interval)
    }
    function wake(){cancel();if(canRender())frame=requestAnimationFrame(render)}
    function resize(){width=Math.max(1,canvas!.clientWidth);height=Math.max(1,canvas!.clientHeight);ratio=Math.min(devicePixelRatio||1,mobile?1.5:1.5);canvas!.width=Math.round(width*ratio);canvas!.height=Math.round(height*ratio);wake()}
    function onScroll(){scrolling=true;cancel();if(scrollTimer)clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{scrolling=false;wake()},120)}
    resize()
    window.addEventListener("resize",resize)
    window.addEventListener("scroll",onScroll,{passive:true})
    window.addEventListener("site-transition-change",wake)
    document.addEventListener("visibilitychange",wake)
    reduced.addEventListener("change",wake)
    return ()=>{cancel();if(scrollTimer)clearTimeout(scrollTimer);window.removeEventListener("resize",resize);window.removeEventListener("scroll",onScroll);window.removeEventListener("site-transition-change",wake);document.removeEventListener("visibilitychange",wake);reduced.removeEventListener("change",wake);delete canvas.dataset.renderer}
  }, [])
  return <canvas ref={canvasRef} className="blog-particle-field" aria-hidden="true" />
}
