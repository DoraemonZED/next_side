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
// Parametric galactic latitude plus turbulent, multi-scale dust. The
// galactic core is a wide mottled cloud, not a narrow glowing stripe.
function field(x,y) {
  const core = Math.exp(-Math.pow((x-.24)/.225,2))
  const cloudShape = fbm(x*7,y*7,7)
  const detail = fbm(x*42,y*42,91,5)
  const warp = .24*(fbm(x*7+3,y*5,27)-.5)
  const spine = .79 - .67*x + .045*Math.sin(x*9.3)
  const width = .125 + .125*core + .065*(cloudShape-.35)
  const d = (y-spine-warp)/width
  const band = Math.exp(-Math.pow(Math.abs(d),1.75))
  const ridge = Math.exp(-Math.pow((d+.26+.50*(detail-.5))/.62,2))
  const laneCenter = .01+.27*Math.sin(x*15+1)+1.10*(cloudShape-.5)
  const lane = Math.exp(-Math.pow((d-laneCenter)/(.10+.31*detail),2))
  const branch = Math.exp(-Math.pow((d+.43+.27*Math.sin(x*22)+.52*(detail-.5))/.145,2))
  const darkKnot = clamp((fbm(x*19+9,y*19,2,5)-.53)*3.4)
  const extinction = clamp(1-lane*(.64+.34*detail)-branch*.52-darkKnot*.64,.075,1)
  const filaments = clamp(.18 + 1.75*cloudShape + .80*detail-.53,0,1.20)
  const glow = band*(.21+.32*ridge+.53*core)*filaments*extinction*(.57+.87*detail)
  // Distinct emission complexes along the outer lane: the violet-pink
  // northern wisps and cooler blue-green reflected light near the core.
  const turbulent = fbm(x*13+17,y*13-8,119,6)
  const edge = clamp((turbulent-.27)*1.9)*(.60+.40*detail)
  const nebulaA = Math.exp(-Math.pow((x-.79)/.24,2)-Math.pow((y-(.20+.14*(cloudShape-.5)))/.15,2))*edge*extinction
  const nebulaB = Math.exp(-Math.pow((x-.11)/.22,2)-Math.pow((y-(.76+.22*(cloudShape-.5)))/.20,2))*edge*extinction
  const nebulaC = Math.exp(-Math.pow((x-.32)/.17,2)-Math.pow((y-.57)/.14,2))*edge*extinction
  const warm=band*core*clamp(.70+.70*(detail-.5)*2)*extinction
  return {glow,nebulaA,nebulaB,nebulaC,warm,band,extinction,core,cloudShape,detail}
}
for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const f=field(i/W,j/H)
  const grain=(hash(i,j,23)-.5)*.024
  // Accumulate three coloured, translucent radiance components. Dark
  // knots remain true dark dust rather than grey paint over the stars.
  const light = f.glow*.87
  const warm = f.warm*.17
  const magenta=f.nebulaA*.48+f.nebulaC*.19
  const cyan=f.nebulaB*.54
  const total=light+warm+magenta+cyan
  const alpha=clamp(total+grain*f.band,0,.78)
  const t=(j*W+i)*4
  pixels[t]=alpha*clamp((light*.72+warm*.99+magenta*.70+cyan*.29)/Math.max(total,.001))
  pixels[t+1]=alpha*clamp((light*.77+warm*.75+magenta*.33+cyan*.67)/Math.max(total,.001))
  pixels[t+2]=alpha*clamp((light*.88+warm*.51+magenta*.87+cyan*.87)/Math.max(total,.001))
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
for(let n=0;n<220000&&accepted<26000;n++){
  const x=rnd(),y=rnd(),f=field(x,y)
  if(rnd()>f.band*(.28+f.glow*.83)*f.extinction)continue
  accepted++
  const bright=rnd()**3.2, tint=rnd(), r=.53+bright*.66
  const c=tint<.58?[.86,.91,1]:tint<.83?[.73,.86,1]:[1,.87,.67]
  star(x*W,y*H,r,.23+bright*.60,c)
}
// Thousands of scattered field stars, visible even away from the band.
// A small fraction radiate a soft halo; only these are large.
for(let i=0;i<6800;i++){
  const x=rnd()*W,y=rnd()*H, bright=rnd()**4
  const c=rnd()<.77?[.79,.89,1]:rnd()<.67?[1,.88,.72]:[.80,.73,1]
  const r=.57+bright*1.22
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
