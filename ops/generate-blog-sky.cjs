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
// The Milky Way seen edge-on from Earth: two main luminous streams
// and a fainter tributary, following the same diagonal galactic plane.
// Long dark dust lanes divide the streams without breaking them into blobs.
function field(x,y) {
  // The central Galactic bulge is broad and uneven, not a set of parallel bars.
  const core = Math.exp(-(((x-.59)/.27)**2))
  const cloudShape = fbm(x*7,y*9,7,5)
  const detail = fbm(x*48,y*48,91,5)
  const spine=.10+.80*x+.025*Math.sin(x*8)
  const width=.082+.107*core+.046*(fbm(x*5,9,81)-.38)
  // Small correlated bends keep all three streams visually related.
  const warp=.072*(fbm(x*5+3,y*6,27)-.5)+.034*(fbm(x*15,y*16,29)-.5)
  const d=(y-spine-warp)/width
  const band=Math.exp(-((Math.abs(d)/1.12)**2))
  const bend=.17*Math.sin(x*15)+.35*(cloudShape-.5)
  const ripple=.31*(fbm(x*15,y*11,63)-.5)+.12*Math.sin(x*26)
  const r1=Math.exp(-(((d+.54+bend+ripple)/(.28+.18*cloudShape+.12*core))**2))
  const r2=Math.exp(-(((d-.43+.7*bend-.7*ripple)/(.23+.28*cloudShape+.12*core))**2))
  const r3=Math.exp(-(((d-1.0+.45*bend+ripple)/(.18+.13*detail))**2))
  const river=.02+.15*Math.sin(x*22)+.75*(cloudShape-.5)+.22*ripple
  // The central dust lane meanders and occasionally opens into a gap;
  // its branch fades in and out rather than tracing a second hard line.
  const laneWidth=.065+.13*cloudShape+.05*core
  const lanePresence=.67+.33*fbm(x*13+7,y*9,161,4)
  const lane=Math.exp(-(((d-river)/laneWidth)**2))*lanePresence
  const branchPresence=.28+.70*fbm(x*8+13,y*11,169,4)
  const branch=Math.exp(-(((d-.78+.15*Math.sin(x*29)+.30*(detail-.5))/(.075+.075*cloudShape))**2))*branchPresence
  // Stretch fine turbulent dust along the plane instead of making round knots.
  const u=x*.82+y*.57, v=y-.80*x
  const veins=fbm(u*15+9,v*48,2,5)
  const darkKnot=clamp((veins-.51)*3.4)
  const micro=fbm(u*62,v*96,71,4)
  const fineDust=clamp((micro-.56)*2.5)
  const extinction=clamp(1-lane*.76-branch*.56-darkKnot*.65-fineDust*.39,.045,1)
  const filaments=clamp(.26+cloudShape*.45+detail*.55,0,1)*(.52+.65*clamp((fbm(u*16,v*30,81,5)-.23)*1.7))
  const streams=(r1*.53+r2*.47+r3*.13)*filaments*extinction
  const glow=streams*(.22+.49*core)+band*.18*extinction
  // Wide, diffuse unresolved starlight lies behind the structured clouds.
  // The broadest layer avoids the hard edge of the narrow ridges; a more
  // textured second layer merges them into the surrounding sky.
  const broadDistance=(y-spine-.25*warp)/(.22+.064*core)
  const diffuse=Math.exp(-((broadDistance*.88)**2))
  const hazeNoise=fbm(u*7+11,v*13,177,5)
  const haloWide=diffuse*(.035+.064*hazeNoise+.025*core)
  const innerDistance=(y-spine-warp)/(.15+.075*core)
  const haloShape=Math.exp(-((innerDistance*.95)**2))
  const mist=fbm(u*12+4,v*28-2,191,5)
  const middle=haloShape*(.033+.12*mist+.040*core)*(.48+.52*extinction)
  // Feather light beyond each ridge with a faint, dusty shoulder.
  const shoulder=(
    Math.exp(-(((d+.64+bend+ripple)/.82)**2))*.65+
    Math.exp(-(((d-.73+.5*bend-.55*ripple)/.85)**2))*.58
  )*(.018+.063*hazeNoise)*(.45+.55*extinction)
  const halo=haloWide+middle+shoulder
  // Tempered astronomical tint along connected streams: cooler blue
  // at the ends, rose/violet nearby and a dusty golden galactic centre.
  const blueWeight=.28+.52*Math.exp(-(((x-.15)/.25)**2))+.44*Math.exp(-(((x-.96)/.25)**2))
  const redWeight=.21+.39*Math.exp(-(((x-.38)/.22)**2))
  const violetWeight=.15+.34*Math.exp(-(((x-.78)/.26)**2))
  const warmWeight=.20+.58*core
  const blue=(r1+.20*r2+.43*r3)*filaments*extinction*blueWeight
  const red=(r2+.35*r1)*filaments*extinction*redWeight
  const violet=(r1*.48+r2*.32+r3*.58)*filaments*extinction*violetWeight
  const warm=(r1*.62+r2*.70)*filaments*extinction*warmWeight
  return {glow,red,blue,violet,warm,band,extinction,core,cloudShape,detail,halo,diffuse,haloShape}
}
for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const f=field(i/W,j/H)
  const grain=(hash(i,j,23)-.5)*.019
  // Dim the diffuse unresolved light ONLY. Resolved star points are added
  // in the later passes at their original brightness, so they remain the
  // main visual subject instead of a bright ribbon of cloud.
  const silver=f.glow*.32, warm=f.warm*.22
  const red=f.red*.19, blue=f.blue*.275, violet=f.violet*.165
  const haze=f.halo*.60
  const total=silver+warm+red+blue+violet+haze
  const alpha=clamp(total+grain*f.band,0,.46)
  const t=(j*W+i)*4
  pixels[t]=alpha*clamp((silver*.66+warm*.95+red*.88+blue*.24+violet*.55+haze*.43)/Math.max(total,.001))
  pixels[t+1]=alpha*clamp((silver*.72+warm*.63+red*.31+blue*.51+violet*.30+haze*.48)/Math.max(total,.001))
  pixels[t+2]=alpha*clamp((silver*.85+warm*.36+red*.45+blue*.96+violet*.83+haze*.69)/Math.max(total,.001))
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
// Faint stars in the extended galactic halo spill beyond the bright dust
// ridges. Their density and visibility fall smoothly with distance from
// the plane, joining the galactic stars to the scattered field population.
const mainSeed=state;
state=0x9e514da7;
let haloStars=0
for(let n=0;n<95000&&haloStars<11000;n++){
  const x=rnd(),y=rnd(),f=field(x,y)
  const density=f.diffuse*.26+f.haloShape*.12
  if(rnd()>density*(.62+.38*f.extinction))continue
  haloStars++
  const bright=rnd()**3.5, r=.39+bright*.55
  const c=rnd()<.74?[.70,.79,.94]:[.91,.79,.67]
  star(x*W,y*H,r,.085+bright*.37,c)
}
state=mainSeed;
// Thousands of scattered field stars, visible even away from the band.
// A small fraction radiate a soft halo; only these are large.
for(let i=0;i<10500;i++){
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
  source().webp({quality:79,alphaQuality:78}).toFile('public/blog-milky-way.webp'),
  // Same detailed sky, portrait crop centred on the bright galactic core.
  // Phones download fewer pixels without downscaling the individual stars.
  source().extract({left:400,top:0,width:800,height:H})
    .webp({quality:78,alphaQuality:76}).toFile('public/blog-milky-way-portrait.webp')
]).then(async results=>{console.log('Generated Milky Way (wide / portrait):',results.map(r=>r.size).join(' / '),'bytes');await require('./generate-blog-sky-compat.cjs')()})
  .catch(e=>{console.error(e);process.exitCode=1})
