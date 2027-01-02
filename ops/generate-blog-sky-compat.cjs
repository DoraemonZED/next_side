// Use opaque theme-matched JPEGs on handheld browsers with unreliable alpha-WebP composition.
// The original sky is retained; only the transparent base is composited offline.
const {createRequire}=require('node:module')
const sharp=createRequire(require.resolve('next/package.json'))('sharp')
const themes={
  dark:[[0,[2,5,13]],[.51,[4,11,24]],[1,[7,19,38]]],
  blue:[[0,[6,22,47]],[.53,[10,39,80]],[.76,[20,45,84]],[1,[50,43,76]]]
}
async function run(){
  for(const variant of ['','-portrait']){
    const asset='public/blog-milky-way'+variant+'.webp'
    const {width,height}=await sharp(asset).metadata()
    for(const [theme,stops] of Object.entries(themes)){
      const bg=Buffer.alloc(width*height*3)
      for(let y=0;y<height;y++){
        const t=y/(height-1),i=stops.findIndex(([pos])=>pos>=t),a=stops[Math.max(0,i-1)],b=stops[Math.max(0,i)]
        const f=(t-a[0])/((b[0]-a[0])||1)
        const rgb=a[1].map((v,j)=>Math.round(v+(b[1][j]-v)*f))
        for(let x=0;x<width;x++){let k=(y*width+x)*3;bg.set(rgb,k)}
      }
      const file='public/blog-milky-way'+variant+'-'+theme+'.jpg'
      const info=await sharp(bg,{raw:{width,height,channels:3}}).composite([{input:asset}]).flatten().jpeg({quality:86,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile(file)
      console.log(file,info.size)
    }
  }
}
module.exports=run
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1})
