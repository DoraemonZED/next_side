// Pixel-space simulation, independent of React and the rendering frame rate.
export type Shot = { x: number; y: number; vx: number; vy: number; hostile: boolean }
type Enemy = { x: number; y: number; phase: number; fireIn: number }
type Spark = { x: number; y: number; vx: number; vy: number; life: number; duration: number; size: number; hostile: boolean }
type Explosion = { x: number; y: number; age: number; hostile: boolean }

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
  get exploding() { return this.explosions.length > 0 || this.sparks.length > 0 }
  private spawnIn = .7
  private fireIn = 0
  private age = 0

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
    this.score = 0
    this.spawnIn = 2
    this.fireIn = 0
    this.age = 0
    this.running = true
  }

  stop() { this.running = false }

  private burst(x: number, y: number, hostile: boolean) {
    this.explosions.push({ x, y, age: 0, hostile })
    // Fast fragments and slower incandescent dust have different lifetimes.
    for (let i = 0; i < 64; i++) {
      const angle = this.random() * Math.PI * 2
      const speed = i < 20 ? 95 + this.random() * 120 : 24 + this.random() * 86
      const duration = .32 + this.random() * .68
      this.sparks.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: duration, duration, size: i < 20 ? 3.0 : 2.0 + this.random() * 2.0, hostile
      })
    }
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
    const follow = 1 - Math.exp(-18 * dt)
    this.player.x += (Math.max(18, Math.min(this.width - 18, this.target.x)) - this.player.x) * follow
    this.player.y += (Math.max(24, Math.min(this.height - 18, this.target.y)) - this.player.y) * follow
    this.fireIn -= dt
    this.spawnIn -= dt
    if (this.fireIn <= 0) {
      this.shots.push({ x: this.player.x, y: this.player.y - 17, vx: 0, vy: -340, hostile: false })
      this.fireIn = .22
    }
    if (this.spawnIn <= 0 && this.enemies.length < 7) {
      this.enemies.push({ x: 25 + this.random() * (this.width - 50), y: 22, phase: this.random() * 6.28, fireIn: .6 })
      this.spawnIn = Math.max(.65, 1.5 - this.score * .001)
    }
    for (const enemy of this.enemies) {
      enemy.y += 26 * dt
      enemy.x = Math.max(20, Math.min(this.width - 20, enemy.x + Math.sin(this.age * 1.4 + enemy.phase) * 19 * dt))
      enemy.fireIn -= dt
      if (enemy.fireIn <= 0) {
        const dx = this.player.x - enemy.x, dy = this.player.y - enemy.y
        const length = Math.max(1, Math.hypot(dx, dy))
        this.shots.push({ x: enemy.x, y: enemy.y + 11, vx: dx / length * 135, vy: dy / length * 135, hostile: true })
        enemy.fireIn = 1.3 + this.random() * .6
      }
    }
    this.shots = this.shots.filter(shot => {
      const oldX = shot.x, oldY = shot.y
      shot.x += shot.vx * dt; shot.y += shot.vy * dt
      // Segment collision prevents fast bullets from passing through a plane.
      const hit = (x: number, y: number, radius: number) => {
        const dx = shot.x - oldX, dy = shot.y - oldY
        const t = Math.max(0, Math.min(1, ((x - oldX) * dx + (y - oldY) * dy) / Math.max(.001, dx * dx + dy * dy)))
        return Math.hypot(x - oldX - dx * t, y - oldY - dy * t) < radius
      }
      if (shot.hostile && this.running && this.age > 2.2 && hit(this.player.x, this.player.y, 10)) {
        this.running = false
        this.burst(this.player.x, this.player.y, false)
        return false
      }
      if (!shot.hostile) {
        const index = this.enemies.findIndex(enemy => hit(enemy.x, enemy.y, 13))
        if (index >= 0) {
          const enemy = this.enemies.splice(index, 1)[0]
          this.burst(enemy.x, enemy.y, true)
          this.score += 100
          return false
        }
      }
      return shot.y > -15 && shot.y < this.height + 15 && shot.x > 0 && shot.x < this.width
    })
    this.enemies = this.enemies.filter(enemy => enemy.y < this.height + 20)
  }
}

export const FLIGHT_PARTICLES = 2400
const digits = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111']

// The same points that form the background become planes, shots and score digits.
export function flightTargets(game: ParticleFlight, output: Float32Array) {
  output.fill(0)
  let index = 0
  const dot = (x: number, y: number, size = 1.5, alpha = .8) => {
    if (index >= FLIGHT_PARTICLES) return
    output.set([x / game.width, 1 - y / game.height, size, alpha], index++ * 4)
  }
  const line = (x1: number, y1: number, x2: number, y2: number, hostile = false, size = 2) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 1.85))
    for (let i = 0; i <= steps; i++) dot(x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps, hostile ? -size : size)
  }
  const plane = (x: number, y: number, hostile = false) => {
    const lines = (points: number[][], size: number) => {
      for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1], [bx, by] = points[i]
        line(x + ax, y + ay, x + bx, y + by, hostile, size)
      }
    }
    if (hostile) {
      // Swept, downward-pointing enemy wings with a luminous central cockpit.
      lines([[0, 14], [-6, 4], [-18, -7], [-14, -12], [-4, -5], [0, -9],
        [4, -5], [14, -12], [18, -7], [6, 4], [0, 14]], 3.3)
      lines([[-14, -7], [-5, -1], [0, 8], [5, -1], [14, -7]], 2.6)
      dot(x, y - 1, -4.6, 1)
      return
    }
    // A pointed hull, back-swept wings, cockpit and a tapered engine trail.
    lines([[0, -21], [5, -5], [19, 10], [8, 7], [4, 13], [0, 9], [-4, 13],
      [-8, 7], [-19, 10], [-5, -5], [0, -21]], 3.3)
    lines([[-14, 7], [-4, 0], [0, -12], [4, 0], [14, 7]], 2.6)
    lines([[0, -8], [0, 8]], 3.3)
    dot(x, y - 4, 4.6, 1)
    for (let i = 0; i < 7; i++) {
      const alpha = .58 * (1 - i / 7)
      dot(x + Math.sin(i * 1.9) * 2.4, y + 12 + i * 2.7, 2.8 - i * .25, alpha)
    }
  }
  const score = String(game.score).padStart(5, '0')
  for (let d = 0; d < score.length; d++) {
    const pattern = digits[Number(score[d])]
    for (let i = 0; i < 15; i++) if (pattern[i] === '1') {
      dot(game.width - 20 - (score.length - d) * 17 + (i % 3) * 4, 20 + Math.floor(i / 3) * 4, 3.0, .95)
    }
  }
  if (game.running) plane(game.player.x, game.player.y)
  game.enemies.forEach(enemy => plane(enemy.x, enemy.y, true))
  game.shots.forEach(shot => {
    const length = shot.hostile ? .032 : .030
    line(shot.x, shot.y, shot.x - shot.vx * length, shot.y - shot.vy * length, shot.hostile, shot.hostile ? 3.7 : 4.2)
    dot(shot.x, shot.y, shot.hostile ? -4.2 : 3.9, 1)
  })
  game.explosions.forEach(explosion => {
    const { x, y, age, hostile } = explosion
    const sign = hostile ? -1 : 1
    // Initial flash lasts just a fraction of a second; a distinct expanding
    // shock ring remains after the flash and fades into the fragments.
    if (age < .15) {
      dot(x, y, sign * (13 + age * 48), (1 - age / .15) * .97)
      dot(x, y, sign * 6, 1 - age / .15)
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
}
