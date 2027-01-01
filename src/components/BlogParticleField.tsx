"use client"

import { useEffect, useRef } from "react"

// The Milky Way, including the thousands of distant stars, is a single
// original pre-rendered texture. Only selected foreground stars need GPU animation.
const vertexShader = `
  attribute float aIndex;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vBrightness;
  varying float vFlash;
  float hash(float n) { return fract(sin(n * 91.271) * 43758.5453123); }
  void main() {
    vec2 position = vec2(hash(aIndex * 1.71 + 3.0), hash(aIndex * 4.13 + 8.0));
    float phase = hash(aIndex * 2.89) * 6.2831853;
    float speed = mix(.9, 1.85, hash(aIndex * 6.31));
    // The sky stands still; individual stars brighten briefly and fade
    // asynchronously, rather than all points pulsing or flying past.
    float flash = pow(max(0.0, sin(uTime * speed + phase)), 8.0);
    float brightness = .26 + hash(aIndex * 8.7) * .22;
    float size = mix(1.5, 2.9, pow(hash(aIndex * 9.17), 3.0));
    vColor = mix(vec3(.68,.82,1.0), vec3(1.0,.88,.72), step(.85, hash(aIndex * 3.97)));
    vBrightness = brightness + flash * .78;
    vFlash = flash;
    gl_PointSize = (size + flash * 4.5) * uPixelRatio;
    gl_Position = vec4(position * 2.0 - 1.0, 0.0, 1.0);
  }
`
const fragmentShader = `
  precision mediump float;
  varying vec3 vColor;
  varying float vBrightness;
  varying float vFlash;
  void main() {
    vec2 p = gl_PointCoord - vec2(.5);
    float d = length(p);
    float halo = exp(-d*d*20.0) * .30;
    float core = 1.0 - smoothstep(.065, .26, d);
    float edge = 1.0 - smoothstep(.39, .5, d);
    float alpha = ((core * .91 + halo) * vBrightness + halo * vFlash * .30) * edge;
    gl_FragColor = vec4(vColor, alpha);
  }
`

function createShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

/** A fixed, quiet Earth-view night sky behind the blog and article reader. */
export function BlogParticleField() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, powerPreference: "low-power" })
    if (!gl) return // The static Milky Way is still visible through CSS.
    const vertex = createShader(gl, gl.VERTEX_SHADER, vertexShader)
    const fragment = createShader(gl, gl.FRAGMENT_SHADER, fragmentShader)
    if (!vertex || !fragment) {
      if (vertex) gl.deleteShader(vertex)
      if (fragment) gl.deleteShader(fragment)
      return
    }
    const program = gl.createProgram()
    if (!program) { gl.deleteShader(vertex); gl.deleteShader(fragment); return }
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program); gl.deleteShader(vertex); gl.deleteShader(fragment); return
    }

    const mobile = window.matchMedia("(max-width: 767px), (pointer: coarse)").matches
    const particleCount = mobile ? 64 : 180
    const indices = Float32Array.from({ length: particleCount }, (_, index) => index + 1)
    const buffer = gl.createBuffer()
    if (!buffer) { gl.deleteProgram(program); gl.deleteShader(vertex); gl.deleteShader(fragment); return }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, indices, gl.STATIC_DRAW)
    gl.useProgram(program)
    const indexLocation = gl.getAttribLocation(program, "aIndex")
    gl.enableVertexAttribArray(indexLocation)
    gl.vertexAttribPointer(indexLocation, 1, gl.FLOAT, false, 0, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
    gl.clearColor(0, 0, 0, 0)

    const timeLocation = gl.getUniformLocation(program, "uTime")
    const pixelRatioLocation = gl.getUniformLocation(program, "uPixelRatio")
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    let frame = 0
    let nextFrameTimer: ReturnType<typeof setTimeout> | undefined
    const interval = 1000 / (mobile ? 6 : 18)
    let scrolling = false
    let scrollTimer: ReturnType<typeof setTimeout> | undefined
    const start = performance.now()
    const resize = () => {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1 : 1.25)
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio))
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio))
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform1f(pixelRatioLocation, pixelRatio)
    }
    const canRender = () => !document.hidden && !scrolling && !document.documentElement.hasAttribute("data-site-transition")
    const cancelFrame = () => {
      if (frame) cancelAnimationFrame(frame)
      if (nextFrameTimer) clearTimeout(nextFrameTimer)
      frame = 0
      nextFrameTimer = undefined
    }
    const render = (now: number) => {
      frame = 0
      if (!canRender()) return
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(timeLocation, reduceMotion.matches ? 0 : (now - start) / 1000)
      gl.drawArrays(gl.POINTS, 0, particleCount)
      // Schedule one RAF per update, not a 60Hz polling loop. The static cloud
      // texture stays visible when animation is paused.
      if (!reduceMotion.matches) nextFrameTimer = setTimeout(() => {
        nextFrameTimer = undefined
        if (canRender()) frame = requestAnimationFrame(render)
      }, interval)
    }
    const wake = () => {
      cancelFrame()
      if (canRender()) frame = requestAnimationFrame(render)
    }
    const onResize = () => { resize(); wake() }
    const onScroll = () => {
      scrolling = true
      cancelFrame()
      if (scrollTimer) clearTimeout(scrollTimer)
      scrollTimer = setTimeout(() => { scrolling = false; wake() }, 120)
    }

    resize()
    window.addEventListener("resize", onResize)
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("site-transition-change", wake)
    document.addEventListener("visibilitychange", wake)
    reduceMotion.addEventListener("change", wake)
    wake()
    return () => {
      cancelFrame()
      if (scrollTimer) clearTimeout(scrollTimer)
      window.removeEventListener("resize", onResize)
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("site-transition-change", wake)
      document.removeEventListener("visibilitychange", wake)
      reduceMotion.removeEventListener("change", wake)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      gl.deleteShader(vertex)
      gl.deleteShader(fragment)
    }
  }, [])

  return <canvas ref={canvasRef} className="blog-particle-field" aria-hidden="true" />
}
