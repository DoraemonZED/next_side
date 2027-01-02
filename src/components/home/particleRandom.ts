// A deterministic integer mixer avoids device-dependent GLSL sin/fract random values.
export function particleRandom(index: number, channel: number) {
  let n = Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(channel + 17, 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
export function galaxyPoints(count: number) {
  const data = new Float32Array(count * 5)
  let state = 41729
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const noise = () => random() + random() + random() - 1.5
  for (let i = 0; i < count; i++) {
    const bulge = random() < .08
    const r = bulge ? Math.pow(random(), .63) * .32 : Math.pow(random(), .69)
    const arm = random() < .54 ? 0 : Math.PI
    const theta = bulge || random() < .28
      ? random() * Math.PI * 2
      : arm + r * 5.3 + .14 * Math.sin(r * 9 + arm) + noise() * (.27 + .25 * r)
    const thickness = bulge ? .19 : .024 + .10 * Math.exp(-r * 4)
    data.set([Math.cos(theta) * r, noise() * thickness, Math.sin(theta) * r, random(), i], i * 5)
  }
  return data
}
