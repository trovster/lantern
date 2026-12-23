const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>
const TURN = { KeyA: -1, KeyD: 1 } as Record<string, number>
/** A press that moves less than this many pixels is a tap. */
const STILL = 10

export interface Spot { x: number; y: number }
export interface Actions {
  /** A finger or the mouse goes down. */
  press(at: Spot): void
  /** It came up again without going anywhere. */
  tap(): void
  /** It moved this far since the last time. */
  drag(x: number, y: number): void
  /** An arrow key: right and away from you are positive. */
  push(x: number, away: number): void
  next(): void
  /** The space bar: whatever the main button does. */
  go(): void
  pause(): void
  mute(): void
  photo(): void
  add(): void
}

/** Tap to push, drag to look round, and the keys. */
export class Input {
  private keys = new Set<string>()
  private pointer?: { id: number; from: Spot; last: Spot; dragging: boolean }
  private controller = new AbortController()

  /** `surface` holds the canvas and the switches that make iPhones tick, so it has to be their parent. */
  constructor(surface: HTMLElement, act: Actions) {
    const options = { signal: this.controller.signal }, once = { KeyP: act.pause, Escape: act.pause, KeyM: act.mute, KeyC: act.photo, KeyN: act.add, KeyE: act.next } as Record<string, () => void>
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (once[e.code]) { if (!e.repeat) once[e.code]!() }
      else if (TURN[e.code]) this.keys.add(e.code)
      // The space bar already works whichever button has the focus, and the arrows work the choices.
      else if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); if (!e.repeat) act.go() }
      else if (ARROWS[e.code] && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); if (!e.repeat) act.push(...ARROWS[e.code]!) }
    }, options)
    addEventListener('keyup', e => this.keys.delete(e.code), options)
    addEventListener('blur', () => this.drop(), options)
    document.addEventListener('visibilitychange', () => document.hidden && this.drop(), options)

    surface.addEventListener('pointerdown', e => {
      if (this.pointer || e.button) return
      try { surface.setPointerCapture(e.pointerId) } catch { /* It has already gone. */ }
      const at = { x: e.clientX, y: e.clientY }
      this.pointer = { id: e.pointerId, from: at, last: at, dragging: false }
      act.press(at)
    }, options)
    surface.addEventListener('pointermove', e => {
      const p = this.pointer
      if (p?.id !== e.pointerId) return
      p.dragging ||= Math.hypot(e.clientX - p.from.x, e.clientY - p.from.y) > STILL
      if (p.dragging) { act.drag(e.clientX - p.last.x, e.clientY - p.last.y); p.last = { x: e.clientX, y: e.clientY } }
    }, options)
    surface.addEventListener('pointerup', e => {
      const p = this.pointer
      if (p?.id !== e.pointerId) return
      this.pointer = undefined
      if (!p.dragging) act.tap()
    }, options)
    for (const type of ['pointercancel', 'lostpointercapture'] as const) surface.addEventListener(type, e => { if (this.pointer?.id === e.pointerId) this.pointer = undefined }, options)
    surface.addEventListener('contextmenu', e => e.preventDefault(), options)
    // iPad Safari ignores user-scalable=no.
    for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, e => e.preventDefault(), { ...options, passive: false })
  }
  /** Which way the keys turn you: 1 is to the right. */
  get turn() { return [...this.keys].reduce((sum, k) => sum + TURN[k]!, 0) }
  get dragging() { return !!this.pointer?.dragging }
  /** Lets go of everything. */
  drop() { this.keys.clear(); this.pointer = undefined }
  dispose() { this.controller.abort() }
}
