import { HALL, SOLIDS, START } from './Hall.ts'
import { clamp, lerp } from './Noise.ts'
import { SHAPES } from './Shapes.ts'
import type { ShapeId } from './Shapes.ts'

export const STEP = 1 / 60
/** The most that can be lit at once. Each one is a light, and every light makes every pixel dearer to draw. */
export const MOST = 12
/** From the middle of a lantern to its side, and to its foot. */
export const SIZE = 0.25
export const FOOT = 0.26
/** Warmth lifts a lantern, and fades in this many seconds. A tap adds 1, and lighting it adds more. */
const FADE = 1.5
const LIT = 2.6
/** How fast it comes down after hitting a wall, in metres a second. */
const FALL = 0.3
/** How fast the hardest push is, and how soon the air gets hold of it. */
const PUSH = 1.5
const GRIP = 1.8
/** How much of a push goes away from the wall when you catch a lantern. */
const CATCH = 0.4
/** Touching a wall more slowly than this only stops it. */
const BRUSH = 0.15
/** How far lanterns keep from you. */
const ROOM = 1.1
/** Seconds from a flat sheet to a lit lantern. */
export const BUILD = 4.4
/** Where lanterns are made: this far round the sheet, and up to this high. */
export const BED = { round: 1, high: 1.5 }
/** How fast one drifts out of the way of the sheet, in metres a second. */
const ASIDE = 0.7
/** Lanterns nearer than this drift apart before they can touch. */
const APART = 0.8
const fromBed = ({ x, z }: { x: number; z: number }) => Math.hypot(x - START.x, z - START.z)

export interface Spot { x: number; y: number; z: number }
/** floating → resting on the floor, or off a wall: floating → falling → resting. A push sets it floating again from any of them. */
export type State = 'floating' | 'falling' | 'resting'
export interface Lantern extends Spot {
  shape: ShapeId
  state: State
  /** Seconds in this state. */
  since: number
  u: number; v: number; w: number
  warm: number
  /** Points away from the last thing it hit. */
  off: { x: number; z: number }
  /** Which way it faces, and how fast it's turning. */
  turn: number; spin: number
  was: Spot & { turn: number }
}
export type Happening = 'push' | 'wall' | 'land' | 'nudge'

/** All the lanterns in the hall. */
export class Play {
  lanterns: Lantern[] = []
  /** What has happened since the last look, for the sounds. */
  private news: { type: Happening; strength: number; lantern: Lantern }[] = []
  private tell(type: Happening, lantern: Lantern, strength = 1) { this.news.push({ type, strength, lantern }) }
  /** Everything that has happened since this was last called. */
  read() { const news = this.news; this.news = []; return news }

  /** Lights a lantern on the floor, and it floats up. */
  light(shape: ShapeId, { x, z } = START) {
    const l: Lantern = { shape, state: 'floating', since: 0, x, y: FOOT, z, u: 0, v: 0, w: 0, warm: LIT, off: { x: 0, z: 0 }, turn: 0, spin: 0.25, was: { x, y: FOOT, z, turn: 0 } }
    this.lanterns.push(l)
    return l
  }
  /** Makes room for one more, by taking out the one that has rested longest, or the oldest. */
  room() {
    if (this.lanterns.length < MOST) return
    const out = this.lanterns.filter(l => l.state === 'resting').sort((a, b) => b.since - a.since)[0] ?? this.lanterns[0]!
    this.lanterns = this.lanterns.filter(l => l !== out)
    return out
  }
  clear() { this.lanterns = [] }
  /** Whether a new lantern can be built without one in the way. */
  get free() { return !this.lanterns.some(l => l.y < BED.high && fromBed(l) < BED.round) }

  /** Sends it along (x, z), which is at most 1 long, and lifts it. Catching one that's falling brings it away from the wall, or it would only hit it again. */
  push(l: Lantern, x: number, z: number) {
    if (l.state === 'falling') { const short = Math.max(0, CATCH - x * l.off.x - z * l.off.z); x += l.off.x * short; z += l.off.z * short }
    l.warm = Math.min(LIT, l.warm + 1)
    l.u += x * PUSH; l.w += z * PUSH
    l.spin = clamp(l.spin + (x - z) * 0.5, -0.9, 0.9)
    this.go(l, 'floating'); this.tell('push', l)
  }
  private go(l: Lantern, state: State) { l.state = state; l.since = 0 }

  /** `clear` is where lanterns keep away from: you. While one is being made, they keep out of its way too. */
  step(clear: Spot[] = [], making = false, dt = STEP) {
    for (const l of this.lanterns) this.move(l, clear, making, dt)
    const pairs = this.lanterns.flatMap((a, i) => this.lanterns.slice(i + 1).map((b, j) => [a, b, (i + j) * 2.4] as const))
    // Two that come close drift apart, to the side. One straight above another has to pick a side.
    for (const [a, b, turn] of pairs) {
      const x = b.x - a.x, z = b.z - a.z, flat = Math.hypot(x, z), d = Math.hypot(x, b.y - a.y, z)
      if (d >= APART || (a.state === 'resting' && b.state === 'resting')) continue
      const push = (APART - d) * 3 * dt, px = (flat > 0.02 ? x / flat : Math.cos(turn)) * push, pz = (flat > 0.02 ? z / flat : Math.sin(turn)) * push
      a.u -= px; a.w -= pz; b.u += px; b.w += pz
    }
    // Two that meet push each other apart. A few goes, because that can push them into a wall, or a third.
    for (let go = 0; go < 8; go++) {
      for (const [a, b, turn] of pairs) {
        const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, d = Math.hypot(x, y, z)
        if (d >= SIZE * 2) continue
        const [nx, ny, nz] = d > 1e-6 ? [x / d, y / d, z / d] : [Math.cos(turn), 0, Math.sin(turn)], into = (a.u - b.u) * nx + (a.v - b.v) * ny + (a.w - b.w) * nz, apart = (SIZE * 2 - d) / 2
        a.x -= nx * apart; a.y -= ny * apart; a.z -= nz * apart; b.x += nx * apart; b.y += ny * apart; b.z += nz * apart
        if (into > 0) { const k = into * 0.8; a.u -= nx * k; a.v -= ny * k; a.w -= nz * k; b.u += nx * k; b.v += ny * k; b.w += nz * k }
        if (into > BRUSH) this.tell('nudge', a, clamp(into, 0.2, 1))
      }
      for (const l of this.lanterns) {
        if (making) this.keepOut(l)
        l.y = Math.min(l.y, HALL.rafters - FOOT - 0.1)
        this.inside(l)
      }
    }
  }
  /** While one is being made, nothing else comes into its space, from the side or from above. */
  private keepOut(l: Lantern) {
    const d = fromBed(l)
    if (d >= BED.round || l.y >= BED.high) return
    if (fromBed(l.was) >= BED.round) {
      const k = (BED.round + 1e-6) / (d || 1)
      l.x = START.x + (l.x - START.x) * k; l.z = START.z + (l.z - START.z) * k
    } else if (l.was.y >= BED.high) { l.y = BED.high; l.v = Math.max(0, l.v) }
  }
  private move(l: Lantern, clear: Spot[], making: boolean, dt: number) {
    const { climb, sink, drag } = SHAPES[l.shape]
    l.was = { x: l.x, y: l.y, z: l.z, turn: l.turn }
    l.since += dt
    l.warm *= Math.exp(-dt / FADE)
    l.v += (climb * l.warm - (l.state === 'falling' ? FALL : sink) - l.v) * GRIP * dt
    const slow = Math.exp(-(l.state === 'resting' ? 6 : drag) * dt)
    l.u *= slow; l.w *= slow
    if (making && l.y < BED.high + 0.6 && fromBed(l) < BED.round + 0.05) {
      // One that's right in the middle goes the way it faces.
      const d = fromBed(l), x = d > 0.02 ? (l.x - START.x) / d : Math.cos(l.turn), z = d > 0.02 ? (l.z - START.z) / d : Math.sin(l.turn), more = Math.max(0, ASIDE - l.u * x - l.w * z) * Math.min(1, 20 * dt)
      l.u += x * more; l.w += z * more
    }
    l.spin *= Math.exp(-(l.state === 'resting' ? 3 : 0.12) * dt)
    l.x += l.u * dt; l.y += l.v * dt; l.z += l.w * dt; l.turn += l.spin * dt
    // From side to side, like a dropped sheet.
    if (l.state === 'falling') { l.x += Math.cos(l.since * 2.6) * 0.3 * dt; l.z += Math.sin(l.since * 2.1) * 0.2 * dt }
    for (const p of clear) {
      const x = l.x - p.x, z = l.z - p.z, d = Math.hypot(x, z)
      if (d < ROOM && Math.abs(l.y - p.y) < ROOM) { const k = (ROOM - d) * 2.5 * dt / (d || 1); l.x += (d ? x : 1) * k; l.z += z * k }
    }
    if (l.y > HALL.rafters - FOOT - 0.1) { l.y = HALL.rafters - FOOT - 0.1; l.v = Math.min(0, l.v) }
    const hit = this.inside(l)
    if (hit > BRUSH && l.state === 'floating') { l.warm = 0; l.v = Math.min(l.v, 0.1); this.go(l, 'falling'); this.tell('wall', l, clamp(hit, 0.3, 1)) }
  }
  /** Keeps it off the walls, the floor and the furniture. Returns how fast it hit something on its side. */
  private inside(l: Lantern) {
    let hit = 0, floor = FOOT
    const stop = (at: 'x' | 'z', way: 'u' | 'w', to: number, out: number) => {
      l[at] = to
      const into = -l[way] * out
      if (into > 0) { if (into > hit) l.off = at === 'x' ? { x: out, z: 0 } : { x: 0, z: out }; hit = Math.max(hit, into); l[way] = into * 0.3 * out }
    }
    const walls = () => {
      const x = HALL.long / 2 - SIZE, z = HALL.wide / 2 - SIZE
      if (Math.abs(l.x) > x) stop('x', 'u', Math.sign(l.x) * x, -Math.sign(l.x))
      if (Math.abs(l.z) > z) stop('z', 'w', Math.sign(l.z) * z, -Math.sign(l.z))
    }
    walls()
    for (const { box: [x0, x1, , y1, z0, z1] } of SOLIDS) {
      // How deep it is behind each face. The shallowest one is the face it came through, unless there's no room on that side.
      const deep = [l.x - x0 + SIZE, x1 + SIZE - l.x, l.z - z0 + SIZE, z1 + SIZE - l.z, y1 + FOOT - l.y]
      if (deep.some(d => d <= 1e-9)) continue
      const room = [x0 - SIZE * 2 > -HALL.long / 2, x1 + SIZE * 2 < HALL.long / 2, z0 - SIZE * 2 > -HALL.wide / 2, z1 + SIZE * 2 < HALL.wide / 2, true]
      const face = deep.reduce((best, d, i) => room[i] && d < deep[best]! ? i : best, 4)
      if (face === 4) floor = y1 + FOOT
      else if (face < 2) stop('x', 'u', face ? x1 + SIZE : x0 - SIZE, face ? 1 : -1)
      else stop('z', 'w', face === 3 ? z1 + SIZE : z0 - SIZE, face === 3 ? 1 : -1)
    }
    walls()
    if (l.y <= floor) {
      l.y = floor
      if (l.v <= 0) { l.v = 0; if (l.state !== 'resting') { this.go(l, 'resting'); this.tell('land', l) } }
    } else if (l.state === 'resting' && l.y > floor + 0.02) this.go(l, 'floating')
    return hit
  }

  /** Where it was between the last two steps, for screens that don't refresh at 60 Hz. */
  between({ was, x, y, z, turn }: Lantern, t: number) { return { x: lerp(was.x, x, t), y: lerp(was.y, y, t), z: lerp(was.z, z, t), turn: lerp(was.turn, turn, t) } }
}
