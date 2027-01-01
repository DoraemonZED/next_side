// Pixel-space simulation, independent of React and the rendering frame rate.
export type Shot = { x: number; y: number; vx: number; vy: number; hostile: boolean }
type EnemyKind = 'scout' | 'weaver' | 'carrier'
type Enemy = { x: number; y: number; phase: number; fireIn: number; kind: EnemyKind; hp: number; hit: number }
type Spark = { x: number; y: number; vx: number; vy: number; life: number; duration: number; size: number; hostile: boolean }
type Explosion = { x: number; y: number; age: number; hostile: boolean }
type Energy = { x: number; y: number; kind: 'weapon' | 'shield' }

const ENEMY = {
  scout: { speed: 29, sway: 18, fire: 1.65, hp: 1, radius: 13, score: 100 },
  weaver: { speed: 38, sway: 54, fire: 1.50, hp: 1, radius: 13, score: 150 },
  carrier: { speed: 19, sway: 9, fire: 2.25, hp: 3, radius: 18, score: 300 },
} as const
const WAVES: EnemyKind[][] = [
  ['scout'], ['weaver'], ['scout', 'scout'], ['carrier'],
  ['weaver', 'scout'], ['scout', 'carrier'], ['weaver', 'weaver'],
  ['scout', 'weaver', 'scout'], ['carrier', 'weaver'], ['weaver', 'carrier', 'weaver'],
]
const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value))

export class ParticleFlight {
  running = false
  score = 0
  width = 1
  height = 1
  player = { x: 0, y: 0 }
  target = { x: 0, y: 0 }
  shots: Shot[] = []
  enemies: Enemy[] = []
  sparks: Spark[] = []
  explosions: Explosion[] = []
  energy: Energy[] = []
  wave = 0
  kills = 0
  power = 0
  shield = false
  chain = 0
  private chainTime = 0
  private shieldGrace = 0
  age = 0
  get exploding() { return this.explosions.length > 0 || this.sparks.length > 0 }
  private spawnIn = .7
  private fireIn = 0

  constructor(private random: () => number = Math.random) {}

  start(width: number, height: number, x: number, y: number) {
    this.width = width
    this.height = height
    this.player = { x, y }
    this.target = { x, y }
    this.shots = []
    this.enemies = []
    this.sparks = []
    this.explosions = []
    this.energy = []
    this.score = this.wave = this.kills = this.power = this.chain = this.chainTime = this.shieldGrace = 0
    this.shield = false
    this.spawnIn = 1.8
    this.fireIn = this.age = 0
    this.running = true
  }

  stop() { this.running = false }

  private fragments(x: number, y: number, hostile: boolean, count: number) {
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2
      const fast = i < count * .3
      const speed = fast ? 95 + this.random() * 120 : 24 + this.random() * 86
      const duration = .32 + this.random() * .68
      this.sparks.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: duration, duration, size: fast ? 3.0 : 2.0 + this.random() * 2.0, hostile
      })
    }
  }
  private burst(x: number, y: number, hostile: boolean) {
    this.explosions.push({ x, y, age: 0, hostile })
    this.fragments(x, y, hostile, 64)
  }

  private spawnWave() {
    const kinds = WAVES[this.wave % WAVES.length]
    const room = Math.max(0, 7 - this.enemies.length)
    const group = kinds.slice(0, room)
    if (!group.length) return
    this.wave++
    // Center each formation inside the arena, rather than clipping
    // multiple wingmen onto the same edge.
    const spacing = Math.min(61, (this.width - 52) / Math.max(1, group.length))
    const margin = 26 + (group.length - 1) * spacing / 2
    const center = margin + this.random() * Math.max(0, this.width - margin * 2)
    group.forEach((kind, index) => {
      const flank = index - (group.length - 1) / 2
      const offset = flank * spacing
      this.enemies.push({
        x: clamp(center + offset, 24, this.width - 24), y: 24 - Math.abs(flank) * 14,
        kind, hp: ENEMY[kind].hp, phase: this.random() * Math.PI * 2,
        hit: 0, fireIn: .9 + index * .32
      })
    })
    this.spawnIn = Math.max(.9, 2.0 - this.wave * .035) + (group.length > 1 ? .45 : 0)
  }

  update(dt: number) {
    this.explosions = this.explosions.filter(e => { e.age += dt; return e.age < .62 })
    this.sparks = this.sparks.filter(s => {
      s.x += s.vx * dt; s.y += s.vy * dt
      const drag = Math.exp(-2.3 * dt)
      s.vx *= drag; s.vy *= drag; s.life -= dt
      return s.life > 0
    })
    if (!this.running) return
    this.age += dt
    this.power = Math.max(0, this.power - dt)
    this.shieldGrace = Math.max(0, this.shieldGrace - dt)
    this.chainTime = Math.max(0, this.chainTime - dt)
    if (!this.chainTime) this.chain = 0
    const follow = 1 - Math.exp(-18 * dt)
    this.player.x += (clamp(this.target.x, 18, this.width - 18) - this.player.x) * follow
    this.player.y += (clamp(this.target.y, 24, this.height - 18) - this.player.y) * follow
    this.fireIn -= dt
    this.spawnIn -= dt
    if (this.fireIn <= 0) {
      const offsets = this.power > 0 ? [-6, 6] : [0]
      offsets.forEach(offset => this.shots.push({
        x: this.player.x + offset, y: this.player.y - 17, vx: offset * 2, vy: -340, hostile: false
      }))
      this.fireIn = this.power > 0 ? .17 : .23
    }
    if (this.spawnIn <= 0) this.spawnWave()
    // The opening is forgiving; later formations move and fire a little
    // faster without suddenly turning the decorative scene into bullet hell.
    const difficulty = 1 + Math.min(.38, Math.max(0, this.wave - 4) * .028)
    for (const enemy of this.enemies) {
      const spec = ENEMY[enemy.kind]
      enemy.hit = Math.max(0, enemy.hit - dt)
      enemy.y += spec.speed * dt * difficulty
      enemy.x = clamp(enemy.x + Math.sin(this.age * (enemy.kind === 'weaver' ? 2.0 : 1.3) + enemy.phase) * spec.sway * dt, 20, this.width - 20)
      enemy.fireIn -= dt
      if (enemy.fireIn <= 0) {
        const aim = Math.atan2(this.player.y - enemy.y, this.player.x - enemy.x)
        const angles = enemy.kind === 'carrier' ? [-.22, 0, .22] : [0]
        for (const angle of angles) {
          const speed = (enemy.kind === 'weaver' ? 120 : 107) * difficulty
          this.shots.push({ x: enemy.x, y: enemy.y + 11, vx: Math.cos(aim + angle) * speed, vy: Math.sin(aim + angle) * speed, hostile: true })
        }
        enemy.fireIn = (spec.fire + this.random() * .45) / difficulty
      }
    }
    const lose = () => {
      if (!this.running || this.shieldGrace > 0) return
      if (this.shield) {
        this.shield = false
        this.shieldGrace = .75
        this.fragments(this.player.x, this.player.y, false, 24)
        return
      }
      this.running = false
      this.burst(this.player.x, this.player.y, false)
    }
    if (this.age > 2.8 && this.enemies.some(enemy => Math.hypot(this.player.x - enemy.x, this.player.y - enemy.y) < ENEMY[enemy.kind].radius + 6)) lose()
    this.shots = this.shots.filter(shot => {
      const oldX = shot.x, oldY = shot.y
      shot.x += shot.vx * dt; shot.y += shot.vy * dt
      // Segment collision prevents fast shots from passing through a plane.
      const hit = (x: number, y: number, radius: number) => {
        const dx = shot.x - oldX, dy = shot.y - oldY
        const t = clamp(((x - oldX) * dx + (y - oldY) * dy) / Math.max(.001, dx * dx + dy * dy), 0, 1)
        return Math.hypot(x - oldX - dx * t, y - oldY - dy * t) < radius
      }
      if (shot.hostile && this.running && this.age > 2.2 && hit(this.player.x, this.player.y, 10)) {
        lose()
        return false
      }
      if (!shot.hostile) {
        const index = this.enemies.findIndex(enemy => hit(enemy.x, enemy.y, ENEMY[enemy.kind].radius))
        if (index >= 0) {
          const enemy = this.enemies[index]
          enemy.hp--
          enemy.hit = .16
          if (enemy.hp <= 0) {
            this.enemies.splice(index, 1)
            this.burst(enemy.x, enemy.y, true)
            this.chain = Math.min(3, this.chain + 1)
            this.chainTime = 3.8
            this.score += ENEMY[enemy.kind].score * this.chain
            if (++this.kills % 3 === 0) {
              this.energy.push({ x: enemy.x, y: enemy.y, kind: this.kills % 6 === 0 ? 'shield' : 'weapon' })
            }
          } else this.fragments(shot.x, shot.y, true, 8)
          return false
        }
      }
      return shot.y > -15 && shot.y < this.height + 15 && shot.x > 0 && shot.x < this.width
    })
    this.enemies = this.enemies.filter(enemy => enemy.y < this.height + 20)
    this.energy = this.energy.filter(core => {
      core.y += 31 * dt
      const dx = this.player.x - core.x, dy = this.player.y - core.y
      const distance = Math.hypot(dx, dy)
      // A short collection radius eases precise pickups on touchscreens.
      if (this.running && distance < 72 && distance >= 19) {
        const pull = Math.min(distance - 18, (72 - distance) * 3.2 * dt)
        core.x += dx / distance * pull
        core.y += dy / distance * pull
      }
      if (this.running && Math.hypot(this.player.x - core.x, this.player.y - core.y) < 19) {
        if (core.kind === 'weapon') this.power = 7
        else if (this.shield) this.score += 100
        else this.shield = true
        this.fragments(core.x, core.y, false, 18)
        return false
      }
      return core.y < this.height + 15
    })
  }
}

export const FLIGHT_PARTICLES = 2400
// Packed game attribute: negative diameter denotes a hostile point; the
// reward band adds this offset so the shader can give pickups a warm accent.
export const REWARD_POINT_OFFSET = 8
const digits = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111']

// The same points that form the background become planes, shots and score digits.
export function flightTargets(game: ParticleFlight, output: Float32Array) {
  output.fill(0)
  let index = 0
  const dot = (x: number, y: number, size = 1.5, alpha = .8) => {
    if (index >= FLIGHT_PARTICLES) return
    output.set([x / game.width, 1 - y / game.height, size, alpha], index++ * 4)
  }
  const line = (x1: number, y1: number, x2: number, y2: number, hostile = false, size = 2, alpha = .75, spacing = 2.05) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / spacing))
    for (let i = 0; i <= steps; i++) dot(x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps, hostile ? -size : size, alpha)
  }
  const plane = (x: number, y: number, enemy?: Enemy) => {
    const hostile = Boolean(enemy)
    // A faint but stable particle silhouette. Damage feedback is handled
    // by the sparks, not by pulsing the entire aircraft every frame.
    const opacity = hostile ? .47 : .45
    const lines = (points: number[][], size: number) => {
      for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1], [bx, by] = points[i]
        line(x + ax, y + ay, x + bx, y + by, hostile, size * .78, opacity, 2.45)
      }
    }
    if (enemy) {
      if (enemy.kind === 'carrier') {
        lines([[0, 17], [-12, 9], [-21, -5], [-16, -12], [0, -7],
          [16, -12], [21, -5], [12, 9], [0, 17]], 2.7)
        lines([[-14, 1], [-5, -3], [0, 10], [5, -3], [14, 1]], 2.2)
        for (let i = 0; i < enemy.hp; i++) dot(x + (i-1)*5, y-6, -2.8, .64)
      } else if (enemy.kind === 'weaver') {
        lines([[0, 14], [-9, 1], [-19, 5], [-9, -7], [0, -4],
          [9, -7], [19, 5], [9, 1], [0, 14]], 2.6)
        lines([[-8, -3], [0, 9], [8, -3]], 2.2)
      } else {
        lines([[0, 14], [-6, 4], [-18, -7], [-14, -12], [-4, -5], [0, -9],
          [4, -5], [14, -12], [18, -7], [6, 4], [0, 14]], 2.7)
        lines([[-14, -7], [-5, -1], [0, 8], [5, -1], [14, -7]], 2.2)
      }
      dot(x, y - 1, -3.2, opacity + .07)
      return
    }
    lines([[0, -21], [5, -5], [19, 10], [8, 7], [4, 13], [0, 9], [-4, 13],
      [-8, 7], [-19, 10], [-5, -5], [0, -21]], 2.7)
    lines([[-14, 7], [-4, 0], [0, -12], [4, 0], [14, 7]], 2.2)
    lines([[0, -8], [0, 8]], 2.6)
    dot(x, y - 4, 3.2, opacity + .09)
    for (let i = 0; i < 7; i++) {
      const alpha = .30 * (1 - i / 7)
      dot(x + Math.sin(i * 1.9) * 1.7, y + 12 + i * 2.7, 2.0 - i * .12, alpha)
    }
  }
  const drawDigit = (digit: number, x: number, y: number, spacing = 4, size = 3, alpha = .95) => {
    const pattern = digits[digit]
    for (let i = 0; i < 15; i++) if (pattern[i] === '1') {
      dot(x + (i % 3) * spacing, y + Math.floor(i / 3) * spacing, size, alpha)
    }
  }
  const score = String(game.score).padStart(5, '0')
  for (let d = 0; d < score.length; d++) {
    drawDigit(Number(score[d]), game.width - 20 - (score.length - d) * 17, 20)
  }
  const rewardDot = (x: number, y: number, size = 2, alpha = .78) => dot(x, y, REWARD_POINT_OFFSET + size, alpha)
  const rewardStroke = (x: number, y: number, points: number[][], alpha = .84) => {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i]
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2.5))
      for (let j = 0; j < steps; j++) rewardDot(x + ax + (bx - ax) * j / steps, y + ay + (by - ay) * j / steps, 2.3, alpha)
    }
    const end = points[points.length - 1]
    rewardDot(x + end[0], y + end[1], 2.3, alpha)
  }
  const pickupGlyph = (x: number, y: number, kind: Energy['kind']) => {
    if (kind === 'weapon') {
      // Two upward arrows: immediately distinguish twin-fire from a plane.
      for (const offset of [-4, 4]) {
        rewardStroke(x + offset, y, [[-3, -3], [0, -7], [3, -3]])
        rewardStroke(x + offset, y, [[0, -7], [0, 7]])
      }
    } else {
      rewardStroke(x, y, [[0, -8], [-6, -5], [-5, 3], [0, 7], [5, 3], [6, -5], [0, -8]])
      rewardStroke(x, y, [[-3, 0], [-1, 3], [3, -2]])
    }
  }
  if (game.chain > 1) {
    rewardStroke(20, 27, [[-3, -3], [3, 3]])
    rewardStroke(20, 27, [[3, -3], [-3, 3]])
    drawDigit(game.chain, 28, 20, 3.5, REWARD_POINT_OFFSET + 2, .82)
  }
  if (game.running) {
    plane(game.player.x, game.player.y)
    if (game.shield) {
      // A fine broken circle, visible only while the one-hit shield exists.
      for (let i = 0; i < 32; i++) {
        if (i % 8 === 0) continue
        const a = i * Math.PI / 16
        rewardDot(game.player.x + 25 * Math.cos(a), game.player.y + 25 * Math.sin(a), 1.6, .39)
      }
    }
  }
  game.enemies.forEach(enemy => plane(enemy.x, enemy.y, enemy))
  // Fixed, clean symbols in a four-corner particle frame, not a spinning
  // blob. The hue separates pickups from friendly fire and hostile bullets.
  game.energy.forEach(({x, y, kind}) => {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      rewardStroke(x, y, [[sx * 8, sy * 12], [sx * 12, sy * 12], [sx * 12, sy * 8]], .56)
    }
    pickupGlyph(x, y, kind)
  })
  if (game.power > 0) {
    pickupGlyph(game.width - 104, 44, 'weapon')
    for (let i = 0; i < 7; i++) rewardDot(game.width - 90 + i * 9, 44, 2.2, game.power > i ? .75 : .16)
  }
  if (game.shield) pickupGlyph(game.width - 21, 44, 'shield')
  // A stable prefix for outlines and indicators. Transient projectiles
  // and debris after this boundary fade in place during scene assembly.
  const assemblyEnd = index
  game.shots.forEach(shot => {
    const length = shot.hostile ? .032 : .030
    line(shot.x, shot.y, shot.x - shot.vx * length, shot.y - shot.vy * length, shot.hostile, shot.hostile ? 3.7 : 4.2)
    dot(shot.x, shot.y, shot.hostile ? -4.2 : 3.9, 1)
  })
  game.explosions.forEach(explosion => {
    const { x, y, age, hostile } = explosion
    const sign = hostile ? -1 : 1
    // A compact hot center and expanding ring keep the blast readable.
    // Avoid large fuzzy sprites, even in the moment of impact.
    if (age < .15) {
      dot(x, y, sign * 5.2, (1 - age / .15) * .92)
    }
    const progress = age / .62
    const radius = 4 + 45 * (1 - Math.exp(-age * 5))
    for (let i = 0; i < 28; i++) {
      const a = i * Math.PI * 2 / 28
      dot(x + Math.cos(a) * radius, y + Math.sin(a) * radius,
        sign * (3.8 - progress * 1.6), .86 * (1 - progress) ** 1.4)
    }
  })
  game.sparks.forEach(spark => {
    const fade = spark.life / spark.duration
    dot(spark.x, spark.y, (spark.hostile ? -1 : 1) * spark.size, fade ** .8)
  })
  return assemblyEnd
}
