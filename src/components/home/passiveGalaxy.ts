import { galaxyPoints, particleRandom } from './particleRandom'

/** Handheld decorative renderer: no GL shader, additive blending or blurred sprites. */
export function mountPassiveGalaxy(canvas: HTMLCanvasElement, home: HTMLElement) {
  const ctx = canvas.getContext('2d', { alpha: true })
  if (!ctx) return
  canvas.dataset.renderer = 'canvas2d'
  canvas.dataset.gameState = 'idle'
  home.dataset.touchLayout = 'false'
  const count = 3200, data = galaxyPoints(count)
  const random = Float32Array.from({length: count * 4}, (_, i) => particleRandom(Math.floor(i/4), i%4))
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let width = 1, height = 1, dpr = 1, time = 0, last = 0, frame = 0
  let scrolling = false, visible = true, next: ReturnType<typeof setTimeout> | undefined
  function resize() {
    const b = canvas.getBoundingClientRect()
    if (!b.width || !b.height) return
    width = b.width; height = b.height; dpr = Math.min(devicePixelRatio || 1, 1.5)
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr)
    wake()
  }
  function canDraw() { return visible && !document.hidden && !scrolling && !document.documentElement.hasAttribute('data-site-transition') }
  function cancel() { if (frame) cancelAnimationFrame(frame); if (next) clearTimeout(next); frame = 0; next = undefined }
  function draw(now: number) {
    frame = 0
    if (!canDraw()) { last = 0; return }
    if (!reduced.matches) time += last ? Math.min((now-last)/1000, .08) : 0
    last = now
    ctx!.setTransform(dpr,0,0,dpr,0,0)
    ctx!.clearRect(0,0,width,height)
    ctx!.globalCompositeOperation='source-over'
    const tilt=.84+Math.sin(time*.014)*.037,roll=-.28,ct=Math.cos(tilt),st=Math.sin(tilt),cr=Math.cos(roll),sr=Math.sin(roll)
    const narrow=width<768, aspect=Math.max(width/height,1.1),scale=(narrow?.95:1.02)*.87,ox=narrow?0:.39,oy=narrow?-.34:.02
    for(let i=0;i<count;i++){
      const k=i*5,j=i*4, x0=data[k],y0=data[k+1],z0=data[k+2],field=data[k+3]>=.88
      const depthSeed=random[j],variation=random[j+1],rarity=depthSeed**5,r=Math.hypot(x0,z0)
      const a=time*(.006+.010*Math.exp(-r*3)),ca=Math.cos(a),sa=Math.sin(a)
      const x1=x0*ca+z0*sa,z1=-x0*sa+z0*ca,y2=y0*ct+z1*st,z2=-y0*st+z1*ct
      const x3=x1*cr+y2*sr,y3=-x1*sr+y2*cr,perspective=3.4/(3.4-z2)
      const u=Math.min(1,Math.max(0,(z2+.9)/1.8)),depth=u*u*(3-2*u)
      const twinkle=1-rarity*(.065+.065*Math.sin(time*(.45+variation*.65)+i*2.13))
      const clipX=field?random[j+2]*2-1+Math.sin(time*.035+i*1.62)*.004:x3/aspect*perspective*scale+ox
      const clipY=field?random[j+3]*2-1+Math.cos(time*.027+i*2.73)*.004:y3*perspective*scale+oy
      const alpha=Math.min(.69,(field?.16+rarity*.55:.21+depth*.17+Math.exp(-r*5)*.10+rarity*.28)*twinkle)
      const size=Math.min(2.65,field?.95+variation*.38+rarity*1.25:(.96+variation*.42+depth*.25+rarity*1.10)*perspective)
      const x=(clipX+1)*width/2,y=(1-clipY)*height/2
      if(x<-3||x>width+3||y<-3||y>height+3) continue
      ctx!.globalAlpha=alpha
      ctx!.fillStyle=variation>.92?'#e6cda8':depth>.65?'#a5d5eb':variation>.45?'#78a5c9':'#7893c4'
      if(size>1.75){ctx!.beginPath();ctx!.arc(x,y,size*.42,0,Math.PI*2);ctx!.fill()}else ctx!.fillRect(x-size*.34,y-size*.34,size*.68,size*.68)
    }
    ctx!.globalAlpha=1
    if(!reduced.matches)next=setTimeout(()=>{next=undefined;if(canDraw())frame=requestAnimationFrame(draw)},50)
  }
  function wake(){cancel();last=0;if(canDraw()) frame=requestAnimationFrame(draw)}
  let scrollTimer: ReturnType<typeof setTimeout> | undefined
  function onScroll(){scrolling=true;cancel();if(scrollTimer)clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{scrolling=false;wake()},120)}
  const ro=new ResizeObserver(resize);ro.observe(canvas)
  const io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;wake()});io.observe(canvas)
  const theme=new MutationObserver(wake);theme.observe(document.documentElement,{attributes:true,attributeFilter:['class']})
  window.addEventListener('resize',resize);window.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('site-transition-change',wake);document.addEventListener('visibilitychange',wake);reduced.addEventListener('change',wake)
  resize()
  return ()=>{cancel();if(scrollTimer)clearTimeout(scrollTimer);ro.disconnect();io.disconnect();theme.disconnect();window.removeEventListener('resize',resize);window.removeEventListener('scroll',onScroll);window.removeEventListener('site-transition-change',wake);document.removeEventListener('visibilitychange',wake);reduced.removeEventListener('change',wake);delete canvas.dataset.renderer}
}
