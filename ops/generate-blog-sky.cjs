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
// A broad diagonal galactic plane, interrupted by a genuine dark river,
// narrow smoky filaments, and separate red/blue reflection complexes.
function field(x,y) {
  const core = Math.exp(-(((x-.23)/.25)**2))
  const cloudShape = fbm(x*8,y*9,7,5)
  const detail = fbm(x*48,y*48,91,5)
  const warpX = .12*(fbm(x*7+3,y*8,27)-.5)
  const warpY = .13*(fbm(x*9-4,y*7,28)-.5)
  const nx=x+warpX, ny=y+warpY
  const spine=.86-.79*x+.035*Math.sin(x*13)
  const width=.067+.115*core
  const d=(ny-spine)/width
  const band=Math.exp(-(Math.abs(d)**1.9))
  const ridge=Math.exp(-(((d+.32+.4*(detail-.5))/.49)**2))
  const river=.05+.22*Math.sin(nx*17)+1.3*(cloudShape-.5)
  const lane=Math.exp(-(((d-river)/(.10+.20*detail))**2))
  const branch=Math.exp(-(((d+.50+.22*Math.sin(nx*27)+.62*(detail-.5))/.115)**2))
  const veins=fbm(nx*31+9,ny*36,2,6)
  const darkKnot=clamp((veins-.44)*4.5)
  const micro=fbm(nx*72,ny*94,71,5)
  const fineDust=clamp((micro-.49)*2.9)
  const extinction=clamp(1-lane*.92-branch*.74-darkKnot*.79-fineDust*.43,.018,1)
  const fragments=clamp((cloudShape*.58+detail*.42-.25)*2.35)**1.9
  const glow=band*(.10+.23*ridge+.25*core)*fragments*extinction
  // Distinct compact, irregular hydrogen and reflection nebulae rather than
  // covering much of the screen in a featureless white cloud.
  const turbulence=fbm(nx*20+17,ny*23-8,119,6)
  const filaments=clamp((turbulence-.31)*2.2)**1.55
  function knot(cx,cy,rx,ry,seed) {
    const dx=(nx-cx)/rx, dy=(ny-cy)/ry
    const edge=fbm(nx*34+seed,ny*37-seed,seed,5)
    return Math.exp(-((dx*dx+dy*dy)*1.3))*filaments*(.25+.75*clamp(edge*1.5))*extinction
  }
  const red=knot(.72,.18,.17,.091,61)+knot(.88,.29,.089,.07,77)+knot(.19,.60,.105,.089,31)+knot(.41,.44,.072,.045,14)
  const blue=knot(.62,.12,.18,.075,101)+knot(.85,.19,.11,.14,42)+knot(.13,.73,.12,.13,51)+knot(.49,.49,.095,.075,9)
  const violet=knot(.79,.12,.19,.105,121)+knot(.31,.66,.14,.07,44)+knot(.60,.28,.085,.066,11)
  const warm=band*core*fragments*extinction*(.45+.52*ridge)
  return {glow,red,blue,violet,warm,band,extinction,core,cloudShape,detail}
}
for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const f=field(i/W,j/H)
  const grain=(hash(i,j,23)-.5)*.025
  const silver=f.glow*.65, warm=f.warm*.76
  const red=f.red*1.37, blue=f.blue*1.52, violet=f.violet*1.20
  const total=silver+warm+red+blue+violet
  const alpha=clamp(total+grain*f.band,0,.83)
  const t=(j*W+i)*4
  pixels[t]=alpha*clamp((silver*.71+warm*1.0+red*.98+blue*.16+violet*.62)/Math.max(total,.001))
  pixels[t+1]=alpha*clamp((silver*.77+warm*.58+red*.17+blue*.48+violet*.18)/Math.max(total,.001))
  pixels[t+2]=alpha*clamp((silver*.91+warm*.25+red*.35+blue*1.0+violet*.98)/Math.max(total,.001))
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
// Tens of thousands of resolved galactic stars. Their cluster density
// follows the gas and dust, and a nonuniform luminosity distribution keeps
// the sky photographic rather than a mechanically uniform dot pattern.
let accepted=0
for(let n=0;n<400000&&accepted<32000;n++){
  const x=rnd(),y=rnd(),f=field(x,y)
  if(rnd()>f.band*(.39+f.glow*.90)*f.extinction)continue
  accepted++
  const bright=rnd()**3.2, tint=rnd(), r=.53+bright*.66
  const c=tint<.58?[.86,.91,1]:tint<.83?[.73,.86,1]:[1,.87,.67]
  star(x*W,y*H,r,.23+bright*.60,c)
}
// Thousands of scattered field stars, visible even away from the band.
// A small fraction radiate a soft halo; only these are large.
for(let i=0;i<8000;i++){
  const x=rnd()*W,y=rnd()*H, bright=rnd()**4
  const c=rnd()<.77?[.79,.89,1]:rnd()<.67?[1,.88,.72]:[.80,.73,1]
  const r=.61+bright*1.19
  if(bright>.55)star(x,y,r*2.25,.036+bright*.055,c)
  star(x,y,r,.27+bright*.59,c)
}
// A few close brilliant stars form recognisable light points among the
// dense pinpricks, with a restrained warm/cool chromatic range.
for(let i=0;i<100;i++){
  const x=rnd()*W,y=rnd()*H,r=.93+rnd()*.95
  const c=rnd()<.8?[.82,.91,1]:[1,.88,.73]
  star(x,y,r*3.1,.065,c)
  star(x,y,r,.70+rnd()*.20,c)
}
const out=Buffer.alloc(W*H*4)
for(let i=0;i<W*H;i++){
  const k=i*4,a=pixels[k+3]
  for(let c=0;c<3;c++)out[k+c]=Math.round(clamp(a>0?pixels[k+c]/a:0)*255)
  out[k+3]=Math.round(clamp(a)*255)
}
const source = () => sharp(out,{raw:{width:W,height:H,channels:4}})
Promise.all([
  source().webp({quality:81,alphaQuality:82}).toFile('public/blog-milky-way.webp'),
  // Same detailed sky, portrait crop centred on the bright galactic core.
  // Phones download fewer pixels without downscaling the individual stars.
  source().extract({left:172,top:0,width:800,height:H})
    .webp({quality:79,alphaQuality:78}).toFile('public/blog-milky-way-portrait.webp')
]).then(results=>console.log('Generated Milky Way (wide / portrait):',results.map(r=>r.size).join(' / '),'bytes'))
  .catch(e=>{console.error(e);process.exitCode=1})
