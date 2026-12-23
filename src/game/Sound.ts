import { lerp } from '../sim/Noise.ts'
import type { Happening } from '../sim/Lantern.ts'
import type { ShapeId } from '../sim/Shapes.ts'

const KEY = 'lantern:muted'
const LOUD = 1.1
export function readMuted() { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
export function saveMuted(muted: boolean) { try { localStorage.setItem(KEY, muted ? '1' : '0') } catch { /* Storage may be disabled. */ } }

/** Each shape has its own note. Together they are a chord, whichever you light. */
const NOTES: Record<ShapeId, number> = { box: 220, barrel: 293.66, star: 440 }

const between = (a: number, b: number) => a + Math.random() * (b - a)
/** A burst of filtered noise: how loud, how long, and the pitch it slides between. */
interface Burst { level: number; long: number; from: number; to?: number; q?: number; after?: number; attack?: number; type?: BiquadFilterType; dry?: boolean }

/** Paper, warm notes and a big empty room, all synthesised. There are no recordings to download. */
export class Sound {
  readonly ctx: AudioContext
  private master: GainNode
  private dry: GainNode
  private room: ConvolverNode
  private noise: AudioBuffer
  private next = 0

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(muted = false) {
    const ctx = this.ctx = new AudioContext()
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 6
    this.master.connect(limit).connect(ctx.destination)
    this.dry = ctx.createGain(); this.dry.connect(this.master)
    this.noise = this.makeNoise()
    // The echo is what makes it a school hall.
    this.room = ctx.createConvolver(); this.room.buffer = this.makeRoom()
    const wet = ctx.createGain(); wet.gain.value = 0.55
    this.room.connect(wet).connect(this.master)
    // The ventilation, far away.
    const hum = this.layer('lowpass', 130, 0.6, 0.6)
    hum.gain.gain.setTargetAtTime(0.1, ctx.currentTime, 2)
    this.next = ctx.currentTime + 6
  }

  private layer(type: BiquadFilterType, frequency: number, q: number, rate = 1) {
    const { ctx } = this, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = this.noise; source.loop = true; source.playbackRate.value = rate
    filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; gain.gain.value = 0
    source.connect(filter).connect(gain).connect(this.dry)
    source.start(0, Math.random() * 3)
    return { filter, gain }
  }
  private makeNoise() {
    const { ctx } = this, buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), data = buffer.getChannelData(0)
    // Between white and pink: papery, without the hiss.
    let last = 0
    for (let i = 0; i < data.length; i++) { const w = Math.random() * 2 - 1; last = last * 0.86 + w * 0.32; data[i] = last * 0.75 + w * 0.12 }
    const fade = Math.floor(ctx.sampleRate / 4)
    for (let i = 0; i < fade; i++) data[data.length - fade + i] = lerp(data[data.length - fade + i]!, data[i]!, i / fade)
    return buffer
  }
  private makeRoom() {
    const { ctx } = this, rate = ctx.sampleRate, buffer = ctx.createBuffer(2, Math.floor(rate * 1.9), rate)
    for (let side = 0; side < 2; side++) {
      const data = buffer.getChannelData(side)
      let dull = 0
      for (let i = 0; i < data.length; i++) {
        const t = i / rate, soft = Math.exp(-t * 1.5)
        dull += ((Math.random() * 2 - 1) - dull) * (0.12 + 0.6 * soft) // The far end of an echo is duller.
        data[i] = dull * Math.exp(-t * 3.4) * Math.min(1, t / 0.012) * 0.5
      }
      for (const [at, level] of [[0.021, 0.5], [0.037, 0.4], [0.058, 0.35], [0.094, 0.25]] as const) data[Math.floor((at + side * 0.004) * rate)]! += level
    }
    return buffer
  }

  private burst({ level, long, from, to = from, q = 0.8, after = 0, attack = 0.008, type = 'bandpass', dry }: Burst) {
    const { ctx } = this, t = ctx.currentTime + after, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = this.noise; filter.type = type; filter.Q.value = q
    filter.frequency.setValueAtTime(from, t); filter.frequency.exponentialRampToValueAtTime(to, t + long)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + attack); gain.gain.exponentialRampToValueAtTime(0.0008, t + long)
    source.connect(filter).connect(gain); gain.connect(this.dry)
    if (!dry) gain.connect(this.room)
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect() }
    source.start(t, Math.random() * 3); source.stop(t + long + 0.02)
  }
  private tone(from: number, to: number, long: number, level: number, after = 0, type: OscillatorType = 'sine') {
    const { ctx } = this, t = ctx.currentTime + after, osc = ctx.createOscillator(), gain = ctx.createGain()
    osc.type = type; osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + long)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + 0.006); gain.gain.exponentialRampToValueAtTime(0.0008, t + long)
    osc.connect(gain); gain.connect(this.dry); gain.connect(this.room)
    osc.onended = () => { osc.disconnect(); gain.disconnect() }
    osc.start(t); osc.stop(t + long + 0.02)
  }
  /** Lots of tiny crackles. */
  private rustle(count: number, over: number, level: number, dry = true) {
    for (let i = 0; i < count; i++) this.burst({ level: level * between(0.3, 1), long: between(0.015, 0.06), from: between(1800, 6500), q: 1.6, after: Math.random() * over, attack: 0.002, dry })
  }

  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.05) }
  /** Stops the clock too, so nothing piles up while the tab is hidden or the game is paused. */
  setActive(active: boolean) { void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }

  /** A choice, or a button. */
  tap() { this.rustle(3, 0.05, 0.16) }
  /** The sheet standing up and rolling, being pressed into shape, and its handle going on. */
  roll() { this.rustle(16, 0.9, 0.16); this.burst({ level: 0.15, long: 0.9, from: 500, to: 1400, q: 0.7, attack: 0.3, dry: true }) }
  form() { this.rustle(12, 0.5, 0.2); this.burst({ level: 0.26, long: 0.3, from: 800, to: 2400, q: 1, attack: 0.1, dry: true }) }
  crease() { this.rustle(5, 0.12, 0.18); this.burst({ level: 0.24, long: 0.1, from: 1100, to: 2600, q: 1.1, dry: true }) }
  /** The light coming on: a soft bell. */
  lit(shape: ShapeId) { this.note(shape, 0.13, 3.2) }
  out() { this.burst({ level: 0.16, long: 0.5, from: 900, to: 260, q: 0.7, attack: 0.04 }) }
  private note(shape: ShapeId, level: number, long: number) {
    const f = NOTES[shape]
    this.tone(f, f, long, level); this.tone(f * 2, f * 2, long * 0.6, level * 0.35); this.tone(f * 3.01, f * 3, long * 0.25, level * 0.12)
  }

  happen(what: Happening, strength: number, shape: ShapeId) {
    if (what === 'push') { this.tone(170, 95, 0.12, 0.2); this.burst({ level: 0.2, long: 0.1, from: 1500, to: 700, q: 0.8 }); this.note(shape, 0.035, 1.4) }
    else if (what === 'wall') { this.tone(130, 70, 0.15, 0.2 * strength); this.burst({ level: 0.4 * strength, long: 0.16, from: 1900, to: 700, q: 0.6 }); this.rustle(12, 0.4, 0.2 * strength, false) }
    else if (what === 'nudge') { this.burst({ level: 0.2 * strength, long: 0.1, from: 1700, to: 900, q: 0.8 }); this.rustle(4, 0.12, 0.12, false) }
    else { this.burst({ level: 0.1, long: 0.14, from: 1100, to: 500, q: 0.8 }); this.rustle(3, 0.1, 0.08) }
  }

  /** Something outside or along the corridor, now and then. */
  update() {
    const t = this.ctx.currentTime
    if (t < this.next) return
    this.next = t + between(10, 28)
    if (Math.random() < 0.4) { this.tone(95, 60, 0.3, 0.08); this.burst({ level: 0.045, long: 0.25, from: 400, to: 200, q: 0.7 }) } // A door, somewhere.
    else { const f = between(1900, 2500), n = Math.floor(between(3, 6)); for (let i = 0; i < n; i++) this.tone(f * between(0.85, 1.2), f * between(0.8, 1.25), between(0.08, 0.2), 0.009, i * between(0.18, 0.26)) } // A blackbird outside.
  }
  dispose() { void this.ctx.close() }
}
