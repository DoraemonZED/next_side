'use client'

import { useEffect, useRef, useState } from 'react'
import { galaxyPoints, particleRandom } from './particleRandom'
import { mountPassiveGalaxy } from './passiveGalaxy'
import { FLIGHT_PARTICLES, REWARD_POINT_OFFSET, ParticleFlight, flightTargets } from './particleFlight'

const GAME_STARS = 1380

const vertex = `
attribute vec3 aPosition;
attribute float aSeed;
attribute float aIndex;
attribute vec4 aGame;
attribute vec4 aRandom0;
attribute vec4 aRandom1;
attribute vec4 aRandom2;
uniform float uTime;
uniform vec2 uPointer;
uniform float uAspect;
uniform float uPixelRatio;
uniform vec2 uOffset;
uniform float uScale;
uniform float uScroll;
uniform float uPointerActive;
uniform float uMorph;
uniform float uAssemblyEnd;
uniform vec4 uArena;
uniform float uGameTime;
varying mediump float vAlpha;
varying mediump float vSeed;
varying mediump float vInfluence;
varying mediump float vEnemy;
varying mediump float vObject;
varying mediump float vFlash;
varying mediump float vReward;
varying mediump float vDepth;

// Seed values are computed in JavaScript, avoiding low-precision sin/fract GPU clustering.
void main() {
  // The disk turns around its own axis, not around the camera.
  vec3 p = aPosition;
  float r = length(p.xz);
  float angle = uTime * (.006 + .010 * exp(-r * 3.0));
  p.xz = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * p.xz;
  float tilt = .84 + sin(uTime * .014) * .037 + uPointer.y * .027;
  p.yz = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * p.yz;
  float roll = -.28 + uPointer.x * .023;
  p.xy = mat2(cos(roll), -sin(roll), sin(roll), cos(roll)) * p.xy;
  float perspective = 3.4 / (3.4 - p.z);
  float depth = smoothstep(-.9, .9, p.z);
  vec2 orb = vec2(p.x / max(uAspect, 1.1), p.y) * perspective * .87 * uScale + uOffset;
  float isField = step(.88, aSeed);
  float i = aIndex;
  float depthSeed = aRandom0.x;
  float variation = aRandom0.y;
  // Apparent brightness, size and drift vary continuously; only a small
  // fraction of the field belongs to the close, brighter end of the curve.
  float rarity = pow(depthSeed, 5.0);
  vec2 dust = vec2(aRandom0.z, aRandom0.w) * 2.0 - 1.0;
  dust += vec2(uPointer.x, -uPointer.y) * (.004 + rarity * .018);
  dust += vec2(sin(uTime * .035 + i * 1.62), cos(uTime * .027 + i * 2.73)) * .004;
  vec2 clipPosition = mix(orb, dust, isField);
  vec2 cursor = vec2(uPointer.x, -uPointer.y);
  vec2 fromCursor = clipPosition - cursor;
  float influence = (1.0 - smoothstep(0.0, .22, length(fromCursor))) * uPointerActive;
  clipPosition += normalize(fromCursor + vec2(.0001)) * influence * (.003 + depth * .006);
  clipPosition.y += uScroll * .013 * (1.0 - isField);
  float core = exp(-r * 5.0);
  float shimmer = sin(uTime * (.45 + variation * .65) + i * 2.13);
  float twinkle = 1.0 - rarity * (.065 + .065 * shimmer);
  float initialSize = mix((.96 + variation * .42 + depth * .25 + rarity * 1.10) * perspective,
                          .95 + variation * .38 + rarity * 1.25, isField);
  float initialAlpha = mix((.21 + depth * .17 + core * .10 + rarity * .28) * twinkle,
                           (.16 + rarity * .55) * twinkle, isField);

  // A smooth depth distribution, not fixed near/far bands. Every particle
  // stays a distinct point instead of becoming a large cloudy sprite.
  float starDepth = pow(depthSeed, 4.4);
  float speed = .004 + variation * .005 + pow(starDepth, 1.12) * .027;
  float side = (aRandom1.x - .5) * (.002 + starDepth * .007);
  float initialY = aRandom1.y;
  float initialX = aRandom1.z;
  // A diffuse concentration of distant POINTS across the field; no large
  // sprites or painted fog. The nearest stars remain randomly scattered.
  float lane = .24 + initialY * .44 + .08 * sin(initialY * 6.0);
  float spread = (aRandom1.w + aRandom2.x - 1.0) * .43;
  initialX = mix(initialX, lane + spread,
                 step(.70, aRandom2.y) * (1.0 - smoothstep(.10, .55, starDepth)));
  vec2 rock = vec2(
    fract(initialX + uGameTime * side),
    1.0 - fract(initialY + uGameTime * speed)
  );
  float edgeFade = smoothstep(0.0, .09, rock.y) * smoothstep(0.0, .09, 1.0 - rock.y);
  float rockSize = 1.10 + variation * .46 + pow(starDepth, 1.05) * 1.55;
  float rockAlpha = (.30 + starDepth * .45) * edgeFade * twinkle;
  float gameStar = step(${FLIGHT_PARTICLES}.0, aIndex) * (1.0 - step(${FLIGHT_PARTICLES + GAME_STARS}.0, aIndex));
  rockAlpha *= gameStar;
  float isObject = step(.001, aGame.w);
  vec2 target = mix(rock, aGame.xy, isObject);
  float targetAlpha = mix(rockAlpha, max(0.0, aGame.w), step(0.0, aGame.w));
  targetAlpha *= step(0.0, target.x) * step(target.x, 1.0) * step(0.0, target.y) * step(target.y, 1.0);
  float reward = step(${REWARD_POINT_OFFSET}.0, aGame.z) * isObject;
  float diameter = abs(aGame.z) - reward * ${REWARD_POINT_OFFSET}.0;
  float targetSize = mix(rockSize, max(1.0, diameter), isObject);

  // Each visible game point owns one particle from the idle galaxy. The
  // thousands of unused positions stay where they are, gently fading
  // instead of collapsing onto the arena or the ship.
  float assigned = max(gameStar, isObject);
  float transient = step(uAssemblyEnd, i) * isObject;
  float stagger = aRandom2.z * .16;
  float progress = smoothstep(stagger, .96 + .04 * variation, uMorph);
  float travel = progress * assigned * (1.0 - transient);
  vec2 destination = uArena.xy + target * uArena.zw;
  vec2 path = destination - clipPosition;
  vec2 perpendicular = vec2(-path.y, path.x) / max(length(path), .001);
  float arc = (aRandom2.w * 2.0 - 1.0) * min(.07, length(path) * .15);
  float midway = sin(travel * 3.14159265);
  vec2 position = mix(clipPosition, destination, travel) + perpendicular * arc * midway;

  // Bullets and explosion debris do not fly in from arbitrary locations
  // when they spawn during assembly. Fade their source out first, then
  // reveal the live effect in place; this reverses cleanly on exit.
  float effectProgress = smoothstep(.66, 1.0, uMorph);
  float effectSwitch = step(.50, uMorph);
  position = mix(position, mix(clipPosition, destination, effectSwitch), transient);
  gl_Position = vec4(position, 0.0, 1.0);
  float visualProgress = mix(travel, effectProgress, transient);
  float idleFade = 1.0 - smoothstep(0.0, .86, uMorph);
  float movingAlpha = mix(initialAlpha, targetAlpha, travel) * (1.0 - .24 * midway);
  float effectAlpha = mix(initialAlpha * (1.0 - smoothstep(0.0, .40, uMorph)), targetAlpha * effectProgress, effectSwitch);
  vAlpha = mix(initialAlpha * idleFade, movingAlpha, assigned);
  vAlpha = mix(vAlpha, effectAlpha, transient);
  gl_PointSize = mix(initialSize, targetSize, visualProgress) * (1.0 - .12 * midway) * uPixelRatio;
  vSeed = variation;
  vInfluence = influence * (1.0 - uMorph);
  vEnemy = step(aGame.z, -.1) * visualProgress;
  vObject = isObject * visualProgress;
  vFlash = step(5.0, diameter) * vObject;
  vReward = reward * visualProgress;
  vDepth = mix(depth, starDepth, visualProgress);
}`
const fragment = `
precision mediump float;
varying mediump float vAlpha;
varying mediump float vSeed;
varying mediump float vInfluence;
varying mediump float vEnemy;
varying mediump float vObject;
varying mediump float vFlash;
varying mediump float vReward;
varying mediump float vDepth;

uniform float uDark;
void main() {
  float d = length(gl_PointCoord - .5) * 2.0;
  if (d > 1.0 || vAlpha < .001) discard;
  // Cool silver-blue and muted cyan, with occasional warmer stars. The
  // accents are restrained enough not to compete with the foreground ships.
  vec3 distant = mix(vec3(.37, .48, .75), vec3(.42, .68, .82), vSeed);
  vec3 nearColor = mix(vec3(.60, .79, .94), vec3(.72, .94, .89), vSeed);
  vec3 color = mix(distant, nearColor, vDepth);
  color = mix(color, vec3(.96, .83, .66), smoothstep(.90, .99, vSeed) * .66);
  vec3 friendly = mix(vec3(.73, .99, 1.0), vec3(.70, 1.0, .92), uDark);
  vec3 hostile = mix(vec3(.95, .56, .40), vec3(.95, .48, .34), uDark);
  color = mix(color, friendly, vObject);
  color = mix(color, hostile, vEnemy);
  color = mix(color, vec3(.96, .80, .49), vReward);
  // Hit particles may be warm and bright for an instant, but not a
  // broad white flash. Every other point has a compact antialiased core.
  color = mix(color, vec3(.98, .66, .34), vFlash * vEnemy);
  float shape = 1.0 - smoothstep(.28, .94, d);
  shape = mix(shape, 1.0 - smoothstep(.22, .84, d), vObject);
  gl_FragColor = vec4(color, shape * (vAlpha + vInfluence * .18));
}`

export function ParticleField() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [mode, setMode] = useState<'pending' | 'passive' | 'interactive'>('pending')
  useEffect(() => {
    const media = matchMedia('(min-width: 768px) and (min-height: 600px)')
    const choose = () => {
      const touch = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches
      setMode(touch && (Math.min(screen.width, screen.height) < 600 || !media.matches) ? 'passive' : 'interactive')
    }
    choose()
    media.addEventListener('change', choose)
    window.addEventListener('resize', choose)
    return () => { media.removeEventListener('change', choose); window.removeEventListener('resize', choose) }
  }, [])

  useEffect(() => {
    if (mode === 'pending') return
    const canvas = canvasRef.current
    if (!canvas) return
    const arena = canvas.parentElement?.querySelector<HTMLElement>('.particle-arena')
    const home = canvas.parentElement
    const touchButton = home?.querySelector<HTMLButtonElement>('.particle-touch-controls button')
    if (!arena || !home || !touchButton) return
    const touchDevice = navigator.maxTouchPoints > 0 || window.matchMedia('(any-pointer: coarse)').matches
    const touchWide = window.matchMedia('(min-width: 768px) and (min-height: 600px)')
    // Phones never run the hover/flight game. Avoid GPU-driver issues entirely
    // for their decorative field, without touching desktop/tablet game behavior.
    if (mode === 'passive') {
      return mountPassiveGalaxy(canvas, home)
    }
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power', premultipliedAlpha: true })
    if (!gl) return mountPassiveGalaxy(canvas, home)
    canvas.dataset.renderer = 'webgl'
    const fallback = () => {
      // A canvas that already acquired GL cannot acquire 2D. Use a fresh sibling
      // and remove it on teardown rather than leaving a blank screen.
      const replacement = document.createElement('canvas')
      replacement.className = canvas.className
      replacement.setAttribute('aria-hidden','true')
      canvas.style.display = 'none'
      canvas.after(replacement)
      const cleanup = mountPassiveGalaxy(replacement, home)
      return () => { cleanup?.(); replacement.remove(); canvas.style.removeProperty('display') }
    }
    const shaders: WebGLShader[] = []
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)
      if (!shader) return null
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      shaders.push(shader)
      return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null
    }
    const vs = compile(gl.VERTEX_SHADER, vertex)
    const fs = compile(gl.FRAGMENT_SHADER, fragment)
    const program = gl.createProgram()
    if (!vs || !fs || !program) { shaders.forEach(s => gl.deleteShader(s)); if(program)gl.deleteProgram(program); return fallback() }
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      shaders.forEach(s => gl.deleteShader(s)); gl.deleteProgram(program); return fallback()
    }
    gl.useProgram(program)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const finePointer = window.matchMedia('(any-hover: hover) and (any-pointer: fine)')
    const mobileDevice = touchDevice || window.matchMedia('(max-width: 767px)').matches
    home.dataset.touchLayout = String(touchDevice && touchWide.matches && !reducedMotion.matches)
    const count = mobileDevice ? 4600 : 12500
    const data = galaxyPoints(count)
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'aPosition')
    const seed = gl.getAttribLocation(program, 'aSeed')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 20, 0)
    gl.enableVertexAttribArray(seed)
    gl.vertexAttribPointer(seed, 1, gl.FLOAT, false, 20, 12)
    const indexAttribute = gl.getAttribLocation(program, 'aIndex')
    gl.enableVertexAttribArray(indexAttribute)
    gl.vertexAttribPointer(indexAttribute, 1, gl.FLOAT, false, 20, 16)
    const noiseBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, noiseBuffer)
    const randomValues = Float32Array.from({length: count * 12}, (_, i) => particleRandom(Math.floor(i / 12), i % 12))
    gl.bufferData(gl.ARRAY_BUFFER, randomValues, gl.STATIC_DRAW)
    for (let i = 0; i < 3; i++) {
      const location = gl.getAttribLocation(program, 'aRandom' + i)
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 48, i * 16)
    }
    const game = new ParticleFlight()
    const gameData = new Float32Array(count * 4)
    for (let i = FLIGHT_PARTICLES; i < count; i++) gameData[i * 4 + 3] = -1
    const targetData = gameData.subarray(0, FLIGHT_PARTICLES * 4)
    const gameBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, gameBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, gameData, gl.DYNAMIC_DRAW)
    const gameAttribute = gl.getAttribLocation(program, 'aGame')
    gl.enableVertexAttribArray(gameAttribute)
    gl.vertexAttribPointer(gameAttribute, 4, gl.FLOAT, false, 16, 0)
    const uniforms = Object.fromEntries(['uTime', 'uPointer', 'uAspect', 'uPixelRatio', 'uOffset', 'uScale', 'uScroll', 'uPointerActive', 'uDark', 'uArena', 'uMorph', 'uAssemblyEnd', 'uGameTime'].map(key => [key, gl.getUniformLocation(program, key)]))
    gl.clearColor(0, 0, 0, 0)
    gl.enable(gl.BLEND)
    let canvasBounds = canvas.getBoundingClientRect()
    let arenaBounds = arena.getBoundingClientRect()
    let inside = false, touchPlaying = false
    let activeTouch: number | null = null
    const setTouchPlaying = (playing: boolean) => {
      touchPlaying = playing
      home.dataset.touchPlaying = String(playing)
      arena.dataset.touchActive = String(playing)
      touchButton.setAttribute('aria-pressed', String(playing))
      touchButton.textContent = playing ? '退出试玩' : '触屏试玩'
      if (!playing && activeTouch !== null) {
        if (arena.hasPointerCapture(activeTouch)) arena.releasePointerCapture(activeTouch)
        activeTouch = null
      }
    }
    const stop = () => { game.stop(); inside = false; if (touchPlaying) setTouchPlaying(false) }
    const measure = () => {
      canvasBounds = canvas.getBoundingClientRect()
      arenaBounds = arena.getBoundingClientRect()
      game.width = Math.max(1, arenaBounds.width)
      game.height = Math.max(1, arenaBounds.height)
      gl.uniform4f(uniforms.uArena,
        (arenaBounds.left - canvasBounds.left) / canvasBounds.width * 2 - 1,
        1 - (arenaBounds.bottom - canvasBounds.top) / canvasBounds.height * 2,
        arenaBounds.width / canvasBounds.width * 2, arenaBounds.height / canvasBounds.height * 2)
    }
    const resize = () => {
      home.dataset.touchLayout = String(touchDevice && touchWide.matches && !reducedMotion.matches)
      const bounds = canvas.getBoundingClientRect()
      // Keep the individual stars crisp on Retina displays instead of
      // resampling a low-resolution canvas into fuzzy patches. Limit
      // handheld passive rendering to 1.5x and desktop/tablet to 2x.
      const dpr = Math.min(window.devicePixelRatio || 1, mobileDevice && home.dataset.touchLayout !== 'true' ? 1.5 : 2)
      canvas.width = Math.max(1, Math.round(bounds.width * dpr))
      canvas.height = Math.max(1, Math.round(bounds.height * dpr))
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform1f(uniforms.uAspect, canvas.width / canvas.height)
      gl.uniform1f(uniforms.uPixelRatio, dpr)
      const mobile = bounds.width < 768
      gl.uniform2f(uniforms.uOffset, mobile ? 0 : .39, mobile ? -.34 : .02)
      gl.uniform1f(uniforms.uScale, mobile ? .95 : 1.02)
      stop()
      measure()
    }
    const observer = new ResizeObserver(() => { resize(); wake() })
    observer.observe(canvas)
    observer.observe(arena)
    resize()
    let isDark = document.documentElement.classList.contains('dark')
    const pointer = { x: 0, y: 0, active: 0 }
    let lastPointerAt = -Infinity
    const onPointer = (event: PointerEvent) => {
      if (scrolling || document.documentElement.hasAttribute("data-site-transition")) return
      if (event.pointerType !== 'mouse') {
        if (touchPlaying && activeTouch === event.pointerId) {
          game.target = { x: event.clientX - arenaBounds.left, y: event.clientY - arenaBounds.top - 27 }
        }
        return
      }
      if (touchPlaying) return
      pointer.x = (event.clientX - canvasBounds.left) / canvasBounds.width * 2 - 1
      pointer.y = (event.clientY - canvasBounds.top) / canvasBounds.height * 2 - 1
      pointer.active = 1
      lastPointerAt = performance.now()
      const eligible = finePointer.matches && !reducedMotion.matches && canvasBounds.width >= 768
      const within = eligible && event.clientX >= arenaBounds.left && event.clientX <= arenaBounds.right
        && event.clientY >= Math.max(canvasBounds.top, arenaBounds.top) && event.clientY <= Math.min(window.innerHeight, arenaBounds.bottom)
        && !(event.target instanceof Element && event.target.closest('a, button, [role="dialog"], [role="menu"]'))
      if (within && !inside) game.start(arenaBounds.width, arenaBounds.height, event.clientX - arenaBounds.left, event.clientY - arenaBounds.top)
      if (!within && inside) game.stop()
      inside = within
      game.target = { x: event.clientX - arenaBounds.left, y: event.clientY - arenaBounds.top }
    }
    const onPointerLeave = () => { pointer.active = 0; stop() }
    const onMouseLeave = () => { if (!touchPlaying) onPointerLeave() }
    const onContact = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && !touchPlaying) onPointerLeave()
    }
    const onToggleTouch = () => {
      if (touchPlaying) { stop(); return }
      if (home.dataset.touchLayout !== 'true' || scrolling || reducedMotion.matches) return
      measure()
      if (arenaBounds.width < 100 || arenaBounds.height < 100) return
      game.start(arenaBounds.width, arenaBounds.height, arenaBounds.width / 2, arenaBounds.height * .76)
      setTouchPlaying(true)
      inside = true
      wake()
    }
    const onTouchStart = (event: PointerEvent) => {
      if (!touchPlaying || event.pointerType === 'mouse' || activeTouch !== null) return
      activeTouch = event.pointerId
      arena.setPointerCapture(event.pointerId)
      game.target = { x: event.clientX - arenaBounds.left, y: event.clientY - arenaBounds.top - 27 }
    }
    const onTouchEnd = (event: PointerEvent) => {
      if (activeTouch !== event.pointerId) return
      if (arena.hasPointerCapture(event.pointerId)) arena.releasePointerCapture(event.pointerId)
      activeTouch = null
    }
    touchButton.addEventListener('click', onToggleTouch)
    arena.addEventListener('pointerdown', onTouchStart)
    arena.addEventListener('pointerup', onTouchEnd)
    arena.addEventListener('pointercancel', onTouchEnd)
    arena.addEventListener('lostpointercapture', onTouchEnd)
    let scrollTimer: ReturnType<typeof setTimeout> | undefined
    let scrolling = false
    const onScroll = () => {
      // Do not read viewport geometry or update GL uniforms on every scroll
      // event. Cache the geometry once the scrolling burst has ended.
      onPointerLeave()
      scrolling = true
      if (scrollTimer) clearTimeout(scrollTimer)
      scrollTimer = setTimeout(() => {
        scrolling = false
        measure()
        wake()
      }, 120)
    }
    const onVisibility = () => { if (document.hidden) onPointerLeave() }
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onContact, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('blur', onPointerLeave)
    document.addEventListener('visibilitychange', onVisibility)
    document.documentElement.addEventListener('mouseleave', onMouseLeave)
    let visible = true
    const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting })
    intersection.observe(canvas)
    let frame = 0, time = 0, last = 0, lastDraw = -Infinity, px = 0, py = 0, pointerActive = 0, gameMix = 0, gameTime = 0
    let lastState = '', assemblyEnd = 0
    // Canvas uses premultiplied alpha. Source-over compositing prevents
    // overlapping stars and endpoints from accumulating into white blobs.
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const draw = (now: number) => {
      frame = 0
      if (document.hidden || scrolling || document.documentElement.hasAttribute("data-site-transition")) { last = 0; return }
      // From 60/120 Hz to 30 Hz for passive art; retain full rate in gameplay
      // or active desktop pointer interaction. Cap delta after background tabs.
      const interactive = game.running || gameMix > .02 || (!mobileDevice && inside && pointer.active > 0 && now - lastPointerAt < 300)
      const interval = interactive ? 1000 / 60 : 1000 / 30
      if (now - lastDraw < interval - 1) {
        frame = requestAnimationFrame(draw)
        return
      }
      const delta = last ? Math.min((now - last) / 1000, .05) : 0
      last = now
      lastDraw = now
      if (visible) {
        const frozen = reducedMotion.matches
        if (!frozen) time += delta
        if (frozen) stop()
        if (touchPlaying && !game.running && !game.exploding) stop()
        if (game.running || gameMix > .001) game.update(frozen ? 0 : delta)
        const targetMix = game.running || (inside && game.exploding) ? 1 : 0
        const transition = delta / (targetMix ? 1.35 : 1.55)
        gameMix = Math.max(0, Math.min(1, gameMix + (targetMix ? transition : -transition)))
        if (frozen) gameMix = 0
        if (gameMix > .001) gameTime += delta
        // During recovery retain the last visible positions of the plane
        // and other game silhouettes. They then really travel back to
        // their galaxy positions, even after game.stop() hides the ship.
        if (targetMix && gameMix > .001) {
          assemblyEnd = flightTargets(game, targetData)
          gl.bindBuffer(gl.ARRAY_BUFFER, gameBuffer)
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, targetData)
        }
        const gameState = (game.running || (inside && game.exploding)) ? 'active' : gameMix > .02 ? 'recovering' : 'idle'
        if (gameState !== lastState) { canvas.dataset.gameState = gameState; lastState = gameState }
        px += ((frozen ? 0 : pointer.x) - px) * .04
        py += ((frozen ? 0 : pointer.y) - py) * .04
        pointerActive += ((frozen ? 0 : pointer.active) - pointerActive) * .08
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.uniform1f(uniforms.uTime, time)
        gl.uniform2f(uniforms.uPointer, px, py)
        gl.uniform1f(uniforms.uPointerActive, pointerActive)
        gl.uniform1f(uniforms.uScroll, window.scrollY / Math.max(window.innerHeight, 1))
        gl.uniform1f(uniforms.uDark, isDark ? 1 : 0)
        gl.uniform1f(uniforms.uGameTime, gameTime)
        gl.uniform1f(uniforms.uMorph, gameMix)
        gl.uniform1f(uniforms.uAssemblyEnd, assemblyEnd)
        // A single draw for the entire transition: each vertex keeps its
        // identity, and stable gameplay still uses the smaller draw range.
        gl.drawArrays(gl.POINTS, 0, gameMix === 1 ? FLIGHT_PARTICLES + GAME_STARS : count)
      }
      if (!reducedMotion.matches) frame = requestAnimationFrame(draw)
    }
    const wake = () => {
      if (!frame && !document.hidden && !scrolling && !document.documentElement.hasAttribute("data-site-transition")) {
        last = 0
        lastDraw = -Infinity
        frame = requestAnimationFrame(draw)
      }
    }
    const onTransition = () => {
      if (document.documentElement.hasAttribute("data-site-transition")) {
        onPointerLeave()
        if (frame) cancelAnimationFrame(frame)
        frame = 0
        last = 0
      } else wake()
    }
    window.addEventListener("site-transition-change", onTransition)
    document.addEventListener('visibilitychange', wake)
    const onTouchLayoutChange = () => { resize(); wake() }
    reducedMotion.addEventListener('change', onTouchLayoutChange)
    touchWide.addEventListener('change', onTouchLayoutChange)
    window.addEventListener('resize', wake)
    const renderTheme = new MutationObserver(() => {
      isDark = document.documentElement.classList.contains('dark')
      wake()
    })
    renderTheme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    wake()
    return () => {
      cancelAnimationFrame(frame)
      if (scrollTimer) clearTimeout(scrollTimer)
      window.removeEventListener("site-transition-change", onTransition)
      observer.disconnect()
      intersection.disconnect()
      renderTheme.disconnect()
      document.removeEventListener('visibilitychange', wake)
      reducedMotion.removeEventListener('change', onTouchLayoutChange)
      touchWide.removeEventListener('change', onTouchLayoutChange)
      window.removeEventListener('resize', wake)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onContact)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('blur', onPointerLeave)
      document.removeEventListener('visibilitychange', onVisibility)
      document.documentElement.removeEventListener('mouseleave', onMouseLeave)
      touchButton.removeEventListener('click', onToggleTouch)
      arena.removeEventListener('pointerdown', onTouchStart)
      arena.removeEventListener('pointerup', onTouchEnd)
      arena.removeEventListener('pointercancel', onTouchEnd)
      arena.removeEventListener('lostpointercapture', onTouchEnd)
      gl.deleteBuffer(noiseBuffer)
      gl.deleteBuffer(buffer)
      gl.deleteBuffer(gameBuffer)
      shaders.forEach(s => gl.deleteShader(s))
      gl.deleteProgram(program)
    }
  }, [mode])
  return <canvas key={mode} ref={canvasRef} className="particle-canvas" aria-hidden="true" />
}
