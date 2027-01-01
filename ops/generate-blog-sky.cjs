// Deterministic original Milky Way texture, offline only. Run from repository root.
// No screenshots, photographs, external assets or per-frame cloud filters.
const { createRequire } = require('node:module')
const sharp = createRequire(require.resolve('next/package.json'))('sharp')
const W = 1600, H = 1000
const pixels = new Float32Array(W * H * 4)
const fade = t => t*t*(3-2*t)
const clamp = (n, a=0, b=1) => Math.max(a, Math.min(b,n))
const hash = (x,y,s=0) => {
  let n = Math.imul(x+1013, 374761393) ^ Math.imul(y+719,668265263) ^ Math.imul(s+193, 1274126177)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const lerp = (a,b,t) => a + (b-a)*t
function noise(x,y,s) {
  const X=Math.floor(x), Y=Math.floor(y), u=fade(x-X), v=fade(y-Y)
  return lerp(lerp(hash(X,Y,s),hash(X+1,Y,s),u),lerp(hash(X,Y+1,s),hash(X+1,Y+1,s),u),v)
}
function fbm(x,y,s,oct=5) {
  let n=0, scale=1, weight=.52, norm=0
  for(let k=0;k<oct;k++) { n+=noise(x*scale,y*scale,s+k*13)*weight; norm+=weight; scale*=2.03; weight*=.52 }
  return n/norm
}
function field(x,y) {
  // A wide irregular sky band: broad Galactic core, broken dusty branch
  // near the center, gently tapering into the distant northern Milky Way.
  const spine = .82 - .65*x + .035*Math.sin(x*7.4)
  const core = Math.exp(-Math.pow((x-.28)/.24,2))
  const n = fbm(x*6,y*6,7), detail=fbm(x*28,y*28,91,4)
  const warp = .19*(fbm(x*7+3,y*4,27)-.5)
  const d = (y-spine-warp)/(.10+.115*core+.05*(n-.30))
  const band = Math.exp(-Math.pow(Math.abs(d),1.6))
  const ridge = Math.exp(-Math.pow((d+.18+.35*(detail-.5))/.64,2))
  const lane = Math.exp(-Math.pow((d-(.04+.33*Math.sin(x*13+1)+1.1*(n-.5)))/(.12+.27*detail),2))
  const filament = clamp(.25+1.7*n+(.7*detail-.46),0,1.2)
  const branching = Math.exp(-Math.pow((d+.40+.23*Math.sin(x*18)+.36*(detail-.5))/.17,2))*clamp((n-.32)*3)*(.4+.6*core)
  const extinction = clamp(1-lane*(.35+.65*detail)-branching*.48-Math.max(0,.48-detail)*1.3,.12,1)
  const glow=band*(.27+.28*ridge+.30*core)*filament*extinction*(.66+.58*detail)
  const nebula=band*Math.exp(-Math.pow((x-.68)/.18,2))*Math.max(0,n-.36)*1.25
  const warm=band*core*Math.max(0,.55-detail)*.35
  return {glow,nebula,warm,band,extinction,core,n,detail}
}
for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const x=i/W,y=j/H,f=field(x,y), grain=(hash(i,j,23)-.5)*.012
  const alpha=clamp(f.glow*.78+f.nebula*.35+f.warm*.38+grain*f.band,0,.60)
  const tone = f.core*.72 + f.warm*1.6
  const t=(j*W+i)*4
  pixels[t]=alpha*clamp(.49+tone*.40+f.nebula*.55)
  pixels[t+1]=alpha*clamp(.63+tone*.19-f.nebula*.33)
  pixels[t+2]=alpha*clamp(.83-tone*.10+f.nebula*.13)
  pixels[t+3]=alpha
}
let state=0x3a84b21
const rnd=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
function star(x,y,r,a,col) {
  if(x<0||y<0||x>=W||y>=H)return
  const spread=Math.max(1,Math.ceil(r*2))
  for(let j=Math.max(0,Math.floor(y)-spread);j<Math.min(H,Math.ceil(y)+spread);j++)
    for(let i=Math.max(0,Math.floor(x)-spread);i<Math.min(W,Math.ceil(x)+spread);i++){
      const distance=((i+.5-x)**2+(j+.5-y)**2)/(r*r)
      const opacity=a*Math.exp(-distance*1.75)
      if(opacity<.002)continue
      const k=(j*W+i)*4, old=pixels[k+3]
      for(let c=0;c<3;c++)pixels[k+c]=pixels[k+c]*(1-opacity)+col[c]*opacity
      pixels[k+3]=old*(1-opacity)+opacity
    }
}
// Innumerable pinpoints embedded inside the cloudy band: much smaller than
// the isolated foreground stars, with nonuniform cluster density.
let accepted=0
for(let n=0;n<72000&&accepted<13000;n++){
  const x=rnd(),y=rnd(),f=field(x,y)
  if(rnd()>f.band*(.22+f.glow*.92)*f.extinction)continue
  accepted++
  const bright=rnd()**4, tint=rnd(), r=.38+bright*.62
  const c=tint<.68?[.83,.9,1]:tint<.89?[.70,.83,1]:[1,.88,.66]
  star(x*W,y*H,r,.13+bright*.51,c)
}
// Sparse stars in the entire sky, with a continuous brightness distribution.
for(let i=0;i<2450;i++){
  const x=rnd()*W,y=rnd()*H, bright=rnd()**5
  const c=rnd()<.84?[.78,.86,1]:[1,.87,.70]
  const r=.39+bright*1.25
  if(bright>.70)star(x,y,r*2.2,.035+bright*.042,c)
  star(x,y,r,.18+bright*.64,c)
}
const out=Buffer.alloc(W*H*4)
for(let i=0;i<W*H;i++){
  const k=i*4,a=pixels[k+3]
  for(let c=0;c<3;c++)out[k+c]=Math.round(clamp(a>0?pixels[k+c]/a:0)*255)
  out[k+3]=Math.round(clamp(a)*255)
}
sharp(out,{raw:{width:W,height:H,channels:4}}).webp({quality:84,alphaQuality:85}).toFile('public/blog-milky-way.webp')
  .then(({size})=>console.log('Generated static Milky Way:',size,'bytes'))
  .catch(e=>{console.error(e);process.exitCode=1})
