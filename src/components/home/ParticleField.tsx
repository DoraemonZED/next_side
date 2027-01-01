'use client'

import { useEffect, useRef } from 'react'
import { FLIGHT_PARTICLES, ParticleFlight, flightTargets } from './particleFlight'

const GAME_STARS = 1380

const vertex = `
attribute vec3 aPosition;
attribute float aSeed;
attribute float aIndex;
attribute vec4 aGame;
uniform float uTime;
uniform vec2 uPointer;
uniform float uAspect;
uniform float uPixelRatio;
uniform vec2 uOffset;
uniform float uScale;
uniform float uScroll;
uniform float uPointerActive;
uniform float uGameMix;
uniform vec4 uArena;
uniform float uGameTime;
varying float vAlpha;
varying float vSeed;
varying float vInfluence;
varying float vEnemy;
varying float vObject;
varying float vFlash;
varying float vDepth;
varying float vNebula;
float hash(float n) { return fract(sin(n) * 43758.5453123); }
void main() {
  // The disk turns around its own axis, not around the camera.
  vec3 p = aPosition;
  float r = length(p.xz);
  float angle = uTime * (.035 + .045 * exp(-r * 3.0));
  p.xz = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * p.xz;
  float tilt = .84 + sin(uTime * .045) * .13 + uPointer.y * .10;
  p.yz = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * p.yz;
  float roll = -.28 + uPointer.x * .07;
  p.xy = mat2(cos(roll), -sin(roll), sin(roll), cos(roll)) * p.xy;
  float perspective = 3.4 / (3.4 - p.z);
  float depth = smoothstep(-.9, .9, p.z);
  vec2 orb = vec2(p.x / max(uAspect, 1.1), p.y) * perspective * .87 * uScale + uOffset;
  float isField = step(.94, aSeed);
  vec2 dust = vec2(hash(aIndex * 8.13), hash(aIndex * 21.37)) * 2.0 - 1.0;
  float rarity = pow(hash(aIndex * 1.83 + .4), 7.0);
  dust += vec2(uPointer.x, -uPointer.y) * (.008 + rarity * .035);
  dust += vec2(sin(uTime * .08 + aSeed * 80.0), cos(uTime * .07 + aSeed * 53.0)) * .004;
  vec2 clipPosition = mix(orb, dust, isField);
  vec2 cursor = vec2(uPointer.x, -uPointer.y);
  vec2 fromCursor = clipPosition - cursor;
  float influence = (1.0 - smoothstep(0.0, .22, length(fromCursor))) * uPointerActive;
  clipPosition += normalize(fromCursor + vec2(.0001)) * influence * (.012 + depth * .025);
  clipPosition.y += uScroll * .013 * (1.0 - isField);
  float core = exp(-r * 4.5);
  float twinkle = .83 + .17 * sin(uTime * (.5 + aSeed) + aSeed * 73.0);
  // Soft luminous dust traces the arms, without hiding the individual stars.
  // A warmer central bulge and cooler outskirts give the galaxy more depth.
  float idleHaze = step(.91, hash(aIndex * 2.93 + .7)) * (1.0 - isField);
  float initialSize = mix((1.05 + depth * .65 + rarity * 1.75) * perspective, .95 + rarity * 2.1, isField);
  initialSize = mix(initialSize, (9.0 + core * 15.0 + rarity * 6.0) * perspective, idleHaze);
  float initialAlpha = mix((.25 + depth * .22 + core * .31) * twinkle, .20 + rarity * .48, isField);
  initialAlpha = mix(initialAlpha, .037 + core * .059, idleHaze);

  // Continuous depth, not discrete layers: a skewed distribution leaves
  // many small distant stars and increasingly fewer, larger foreground ones.
  float i = aIndex;
  float distanceSeed = hash(i * 5.73 + 2.1);
  float variation = hash(i * 7.37 + 3.8);
  float starDepth = pow(distanceSeed, 4.4);
  float speed = .008 + variation * .008 + pow(starDepth, 1.15) * .062;
  float side = (hash(i * 3.91 + 8.4) - .5) * (.003 + starDepth * .009);
  vec2 rock = vec2(
    fract(hash(i * 11.3) + uGameTime * side),
    1.0 - fract(hash(i * 17.7) + uGameTime * speed)
  );
  float edgeFade = smoothstep(0.0, .08, rock.y) * smoothstep(0.0, .08, 1.0 - rock.y);
  float rockSize = .78 + variation * .46 + pow(starDepth, 1.05) * 3.8;
  float rockAlpha = (.22 + starDepth * .48) * edgeFade * twinkle;
  // Two diffuse, uneven filaments drift behind the stars. Still individual
  // point sprites; no bitmap or expensive fullscreen post-processing.
  float cloudIndex = i - ${FLIGHT_PARTICLES}.0;
  float cloud = step(850.0, cloudIndex) * (1.0 - step(${GAME_STARS}.0, cloudIndex));
  float cloudBand = step(.58, hash(i * 8.41));
  float cloudX = hash(i * 1.71 + 8.0);
  float cloudNoise = hash(i * 2.48) + hash(i * 9.73) + hash(i * 12.37) - 1.5;
  float cloudRidge = mix(.16 + .66 * cloudX + .085 * sin(cloudX * 9.0),
                         .84 - .56 * cloudX + .10 * sin(cloudX * 8.0 + 2.0), cloudBand);
  vec2 cloudPosition = vec2(cloudX, fract(cloudRidge + cloudNoise * .24 - uGameTime * (.004 + .003 * cloudBand)));
  float cloudFade = smoothstep(0.0, .12, cloudPosition.y) * smoothstep(0.0, .12, 1.0-cloudPosition.y);
  rock = mix(rock, cloudPosition, cloud);
  rockSize = mix(rockSize, 5.5 + variation * 22.0, cloud);
  rockAlpha = mix(rockAlpha, (.05 + variation * .075) * cloudFade, cloud);
  rockAlpha *= step(${FLIGHT_PARTICLES}.0, aIndex) * (1.0 - step(${FLIGHT_PARTICLES + GAME_STARS}.0, aIndex));
  float isObject = step(.001, aGame.w);
  vec2 target = mix(rock, aGame.xy, isObject);
  float targetAlpha = mix(rockAlpha, max(0.0, aGame.w), step(0.0, aGame.w));
  targetAlpha *= step(0.0, target.x) * step(target.x, 1.0) * step(0.0, target.y) * step(target.y, 1.0);
  float blend = smoothstep(0.0, 1.0, uGameMix);
  gl_Position = vec4(mix(clipPosition, uArena.xy + target * uArena.zw, blend), 0.0, 1.0);
  // Fade unneeded particles during the morph rather than compressing a
  // whole galaxy into one opaque rectangle.
  float targetSize = mix(rockSize, max(1.0, abs(aGame.z)), isObject);
  gl_PointSize = mix(initialSize, targetSize, blend) * uPixelRatio;
  vAlpha = mix(initialAlpha, targetAlpha, blend);
  vSeed = mix(aSeed, .12 + variation * .32 + cloudBand * .50, cloud * blend * (1.0 - isObject));
  vInfluence = influence * (1.0 - blend);
  vEnemy = step(aGame.z, -.1) * blend;
  vObject = isObject * blend;
  vFlash = step(5.0, abs(aGame.z)) * vObject;
  vDepth = mix(depth, starDepth, blend);
  vNebula = mix(idleHaze * (1.0 - core * .60), cloud * (1.0 - isObject), blend);
}`
const fragment = `
precision mediump float;
varying float vAlpha;
varying float vSeed;
varying float vInfluence;
varying float vEnemy;
varying float vObject;
varying float vFlash;
varying float vDepth;
varying float vNebula;
uniform float uDark;
void main() {
  float d = length(gl_PointCoord - .5) * 2.0;
  if (d > 1.0) discard;
  vec3 lightColor = mix(vec3(.36, .65, .89), vec3(.68, .93, .91), vDepth);
  vec3 darkColor = mix(vec3(.37, .58, .85), vec3(.68, .96, .88), vDepth);
  float gold = smoothstep(.81, .96, vSeed);
  darkColor = mix(darkColor, vec3(.97, .88, .71), gold * .43);
  vec3 color = mix(lightColor, darkColor, uDark);
  vec3 nebula = mix(vec3(.24, .60, .69), vec3(.57, .38, .86), smoothstep(.28, .79, vSeed));
  color = mix(color, nebula, vNebula * .78);
  vec3 friendly = mix(vec3(.73, .99, 1.0), vec3(.70, 1.0, .92), uDark);
  vec3 hostile = mix(vec3(.95, .56, .40), vec3(.95, .48, .34), uDark);
  color = mix(color, friendly, vObject);
  color = mix(color, hostile, vEnemy);
  // A fading broad flash around a bright core; no large post-process pass.
  color = mix(color, mix(vec3(1.0, .89, .60), vec3(1.0, .88, .55), uDark), vFlash * vEnemy);
  float core = 1.0 - smoothstep(.14, .85, d);
  float halo = pow(max(0.0, 1.0 - d), 2.8);
  float shape = mix(halo * .35 + core * .65, 1.0 - smoothstep(.3, 1.0, d), vObject);
  shape = mix(shape, halo * .70 + core * .30, vFlash);
  shape = mix(shape, pow(max(0.0, 1.0 - d), 2.0), vNebula);
  gl_FragColor = vec4(color, shape * (vAlpha + vInfluence * .18));
}`

export function ParticleField() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const arena = canvas.parentElement?.querySelector<HTMLElement>('.particle-arena')
    const home = canvas.parentElement
    const touchButton = home?.querySelector<HTMLButtonElement>('.particle-touch-controls button')
    if (!arena || !home || !touchButton) return
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' })
    if (!gl) return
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
    if (!vs || !fs || !program) { shaders.forEach(s => gl.deleteShader(s)); return }
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      shaders.forEach(s => gl.deleteShader(s)); gl.deleteProgram(program); return
    }
    gl.useProgram(program)
    const touchDevice = navigator.maxTouchPoints > 0 || window.matchMedia('(any-pointer: coarse)').matches
    const touchWide = window.matchMedia('(min-width: 768px) and (min-height: 600px)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const finePointer = window.matchMedia('(any-hover: hover) and (any-pointer: fine)')
    const mobileDevice = touchDevice || window.matchMedia('(max-width: 767px)').matches
    home.dataset.touchLayout = String(touchDevice && touchWide.matches && !reducedMotion.matches)
    const count = mobileDevice ? 4600 : 12500
    const data = new Float32Array(count * 5)
    // Seeded spiral arms with a thicker central bulge and scattered clusters.
    // The independent point seeds drive size, warmth and twinkling in the GPU.
    let state = 41729
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 4294967296
    }
    const noise = () => random() + random() + random() - 1.5
    for (let i = 0; i < count; i++) {
      const bulge = random() < .13
      const r = bulge ? Math.pow(random(), .8) * .29 : Math.pow(random(), .66)
      const arm = Math.floor(random() * 3) * Math.PI * 2 / 3
      const theta = bulge || random() < .12
        ? random() * Math.PI * 2
        : arm + r * 5.6 + noise() * (.22 + .19 * r)
      const thickness = bulge ? .26 : .025 + .13 * Math.exp(-r * 4.0)
      data.set([Math.cos(theta) * r, noise() * thickness, Math.sin(theta) * r, random(), i], i * 5)
    }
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
    const uniforms = Object.fromEntries(['uTime', 'uPointer', 'uAspect', 'uPixelRatio', 'uOffset', 'uScale', 'uScroll', 'uPointerActive', 'uDark', 'uArena', 'uGameMix', 'uGameTime'].map(key => [key, gl.getUniformLocation(program, key)]))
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
      const dpr = Math.min(window.devicePixelRatio || 1, mobileDevice && home.dataset.touchLayout !== 'true' ? 1 : 1.5)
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
    let lastState = ''
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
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
        const morphRate = targetMix ? 1.7 : .9
        gameMix += (targetMix - gameMix) * (1 - Math.exp(-delta * morphRate))
        if (frozen) gameMix = 0
        if (gameMix > .001) gameTime += delta
        if (gameMix > .001) {
          flightTargets(game, targetData)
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
        gl.uniform1f(uniforms.uGameMix, gameMix)
        gl.uniform1f(uniforms.uGameTime, gameTime)
        // Once the transition is almost complete, all other decorative
        // points are invisible. Avoid drawing them during gameplay.
        gl.drawArrays(gl.POINTS, 0, gameMix > .975 ? FLIGHT_PARTICLES + GAME_STARS : count)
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
      gl.deleteBuffer(buffer)
      gl.deleteBuffer(gameBuffer)
      shaders.forEach(s => gl.deleteShader(s))
      gl.deleteProgram(program)
    }
  }, [])
  return <canvas ref={canvasRef} className="particle-canvas" aria-hidden="true" />
}
