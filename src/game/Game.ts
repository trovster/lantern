import { NoToneMapping, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { EYE, START } from '../sim/Hall.ts'
import { BUILD, FOOT, MOST, Play, SIZE, STEP } from '../sim/Lantern.ts'
import type { Lantern } from '../sim/Lantern.ts'
import { clamp, lerp, smooth } from '../sim/Noise.ts'
import { SHAPES, SHAPE_IDS, SHEET } from '../sim/Shapes.ts'
import type { ShapeId } from '../sim/Shapes.ts'
import { HallView, SKY } from './HallView.ts'
import type { Glow } from './HallView.ts'
import { Haptics } from './Haptics.ts'
import { Input } from './Input.ts'
import type { Spot } from './Input.ts'
import { LanternView, portraits } from './LanternView.ts'
import { PAPERS, PAPER_IDS, sheet } from './Papers.ts'
import type { PaperId } from './Papers.ts'
import { Sound, readMuted, saveMuted } from './Sound.ts'

export interface Options { shape?: ShapeId; paper?: PaperId; /** How many are lit already. */ lanterns: number; stats: boolean }
type State = 'making' | 'building' | 'playing' | 'paused'
/** Where the camera is, what it looks at, and where that sits on the screen. */
interface Shot { eye: Vector3; at: Vector3; fov: number; /** The middle of the picture, in pixels from the middle of the screen. */ dx: number; dy: number }

const KEY = 'lantern:choice'
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** Where you stand on the ring to begin with, looking across to the windows and the stage. */
const FIRST = 2.3
/** Seconds for the camera to move between scenes. */
const MOVE = 1.6
/** Seconds for the first sheet's mat to give way to the hall. */
const REVEAL = 1.2
/** Seconds before the buttons fade. */
const QUIET = 3
/** The smallest area you can tap, in pixels from the middle of a lantern. */
const FINGER = 26
/** Seconds for one that makes room for another to go out. */
const LEAVE = 0.9
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const v = new Vector3()

export class Game {
  readonly renderer: WebGLRenderer
  readonly play = new Play()
  readonly views = new Map<Lantern, LanternView>()
  state: State = 'making'
  sound?: Sound
  /** The sheet on the mat, and then the lantern it's turning into. */
  making?: LanternView
  private scene = new Scene()
  private camera = new PerspectiveCamera(40, 1, 0.08, 60)
  private hall = new HallView()
  private input: Input
  private haptics: Haptics
  private root: HTMLElement
  private shape: ShapeId
  private paper: PaperId
  private muted = readMuted()
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private coarse = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch')

  /** Seconds since the building began. */
  private built = 0
  /** How flat everything is: 1 is the first sheet seen from above, on nothing but a mat, and 0 is the hall. */
  private flat = 0
  private leaving: { view: LanternView; time: number }[] = []
  /** The lantern under your finger, and where on it: from -1 to 1 each way. */
  private under?: { lantern: Lantern; x: number }
  /** The one the camera keeps in the picture, which is also the one the keys push. */
  private chosen?: Lantern
  private following = false
  /** Where you stand on the ring, and how far you look to the side and up from straight across. */
  private look = { round: FIRST, side: 0, up: 0.1, speed: 0 }
  private done = { pushes: 0, looked: 0, caught: false }

  private from?: Shot
  private moving = 1
  private shot?: Shot
  private free = { x: 0, y: 0, wide: 1, high: 1 }
  private pictured?: PaperId
  private shown = false
  private accumulator = 0
  private last = 0
  private clock = 0
  private quiet = 0
  private width = 1
  private height = 1
  private ratio: number
  private slow = { time: 0, frames: 0 }
  private stats?: HTMLElement
  private lock?: WakeLockSentinel
  private controller = new AbortController()

  constructor(root: HTMLElement, options: Options) {
    this.root = root
    const canvas = root.querySelector('canvas')!, surface = byId('hall')
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = NoToneMapping
    this.renderer.setClearColor(SKY, 1)
    this.ratio = Math.min(devicePixelRatio, 2)
    if (this.coarse) root.classList.add('touched')
    this.scene.add(this.hall.root)

    const kept = readChoice()
    this.shape = options.shape ?? kept.shape ?? 'barrel'; this.paper = options.paper ?? kept.paper ?? 'orange'
    this.choices()

    const { signal } = this.controller, on = (id: string, act: () => void) => byId(id).addEventListener('click', e => {
      // Or the space bar would press it again.
      if (e.detail) byId(id).blur()
      this.wake(); act()
    }, { signal })
    byId('choose').addEventListener('submit', e => { e.preventDefault(); this.wake(); this.build() }, { signal })
    on('back', () => this.back()); on('add', () => this.make()); on('next', () => this.next()); on('pause', () => this.pause()); on('resume', () => this.pause()); on('out', () => this.allOut())
    on('mute', () => this.mute()); on('photo', () => this.photo())
    this.haptics = new Haptics(surface)
    for (const id of ['add', 'next', 'pause', 'photo', 'mute', 'back', 'resume', 'out']) this.haptics.button(byId(id))
    this.input = new Input(surface, {
      press: at => { this.wake(); this.under = this.state === 'playing' ? this.pick(at) : undefined },
      tap: () => { if (this.under) this.push(this.under.lantern, -this.under.x, Math.sqrt(1 - this.under.x ** 2)); this.under = undefined },
      drag: (x, y) => { this.under = undefined; this.turn(x, y) },
      push: (x, away) => { const l = this.chosen ?? this.play.lanterns.at(-1); this.wake(); if (this.state === 'playing' && l) this.push(l, x, away) },
      next: () => this.next(),
      go: () => { this.wake(); if (this.state === 'making') this.build(); else if (this.state === 'paused') this.pause(); else this.make() },
      pause: () => { if (this.state === 'making') this.back(); else this.pause() }, mute: () => this.mute(), photo: () => { if (this.state === 'playing' || this.state === 'paused') this.photo() },
      add: () => { if (this.state === 'playing' || this.state === 'paused') this.make() },
    })
    for (const type of ['pointermove', 'pointerdown', 'keydown'] as const) addEventListener(type, e => {
      this.quiet = 0
      if (e instanceof PointerEvent && e.pointerType === 'touch' && !this.coarse) { this.coarse = true; root.classList.add('touched') }
    }, { signal, passive: true })
    document.addEventListener('visibilitychange', () => {
      this.sound?.setActive(!document.hidden && this.state !== 'paused')
      if (document.hidden && this.state === 'playing') this.pause()
      if (!document.hidden) this.stayAwake()
    }, { signal })
    if (options.stats) { this.stats = document.createElement('output'); this.stats.className = 'stats'; root.append(this.stats) }
    byId('mute').setAttribute('aria-pressed', String(this.muted))

    const sizer = new ResizeObserver(() => { this.resize(); if (this.state === 'paused') this.draw(0) })
    sizer.observe(canvas); signal.addEventListener('abort', () => sizer.disconnect())
    if (options.lanterns) this.fill(options.lanterns); else { this.lay(); this.flat = 1 }
    this.go(options.lanterns ? 'playing' : 'making')
    this.resize()
    this.last = performance.now()
    this.renderer.setAnimationLoop(now => this.frame(now))
  }

  // Making

  private choices() {
    const papers = this.root.querySelector('.papers div')!, shapes = this.root.querySelector('.designs div')!
    const option = (group: string, id: string, name: string, checked: boolean, body: HTMLElement) => {
      const label = document.createElement('label'), input = Object.assign(document.createElement('input'), { type: 'radio', name: group, value: id, checked })
      label.append(input, body)
      if (group === 'paper') { input.setAttribute('aria-label', name); label.title = name } else label.append(name)
      input.addEventListener('change', () => { if (group === 'paper') this.paper = id as PaperId; else this.shape = id as ShapeId; this.wake(); this.sound?.tap(); this.lay() }, { signal: this.controller.signal })
      return label
    }
    for (const id of PAPER_IDS) {
      const swatch = document.createElement('span'), paper = PAPERS[id]
      if ('ink' in paper) swatch.style.background = paper.ink
      else {
        // A corner of the real thing.
        const crop = document.createElement('canvas'), size = id === 'news' ? 420 : 190
        crop.width = 96; crop.height = 96
        crop.getContext('2d')!.drawImage(sheet(id), id === 'news' ? 245 : id === 'lined' ? 70 : 10, id === 'news' ? 180 : 110, size, size, 0, 0, 96, 96)
        swatch.style.backgroundImage = `url(${crop.toDataURL()})`
      }
      papers.append(option('paper', id, paper.name, id === this.paper, swatch))
    }
    for (const id of SHAPE_IDS) shapes.append(option('shape', id, SHAPES[id].name, id === this.shape, Object.assign(new Image(), { alt: '', width: 132, height: 92 })))
  }
  /** Lays a fresh sheet of the chosen paper on the mat. */
  private lay() {
    this.making?.dispose()
    this.making = new LanternView(this.shape, this.paper)
    this.making.root.position.set(START.x, FOOT, START.z)
    this.scene.add(this.making.root)
    this.built = 0
    byId('about').textContent = `${SHAPES[this.shape].about}.`
    try { localStorage.setItem(KEY, `${this.shape},${this.paper}`) } catch { /* Storage may be disabled. */ }
  }
  /** Whether it's the first lantern, or the first since they were all put out. */
  private get first() { return this.state === 'making' && !this.play.lanterns.length }
  /** Back to the paper and the shapes. The lanterns that are lit stay lit. */
  private make() {
    if (this.state === 'making' || this.state === 'building') return
    this.sound?.setActive(true); this.sound?.tap()
    byId('back').hidden = !this.play.lanterns.length
    this.lay()
    this.go('making', true)
    this.root.querySelector<HTMLElement>('.papers :checked')!.focus({ preventScroll: true }) // For the arrow keys.
  }
  /** Changes your mind about another one. */
  private back() {
    if (this.state !== 'making' || !this.play.lanterns.length) return
    this.making?.dispose(); this.making = undefined
    this.go('playing', true)
  }
  private build() {
    if (this.state !== 'making') return
    ;(document.activeElement as HTMLElement | null)?.blur()
    const out = this.play.room()
    if (out) this.remove(out)
    this.go('building', true)
  }
  private building(dt: number) {
    // The sheet waits until the last lantern is out of the way.
    if (!this.built && !this.play.free) { this.making!.build(0, this.calm.matches ? 0 : this.clock); return }
    const before = this.built / BUILD, now = Math.min(1, (this.built += dt) / BUILD), at = (t: number) => before < t && now >= t
    if (!before) this.sound?.roll()
    this.making!.build(now, this.calm.matches ? 0 : this.clock, smooth(0, 1, this.flat))
    if (at(0.52)) this.sound?.form()
    if (at(0.74)) this.sound?.crease()
    if (at(0.88)) { this.sound?.lit(this.shape); this.making!.pulse = 1 }
    if (now < 1) return
    this.chosen = this.release(this.making!)
    this.making = undefined; this.following = true
    this.go('playing', true)
  }
  /** Lets a finished lantern go. */
  private release(view: LanternView) {
    const l = this.play.light(view.shape)
    this.views.set(l, view)
    return l
  }
  private remove(l: Lantern) {
    const view = this.views.get(l)!
    this.views.delete(l); this.leaving.push({ view, time: 0 })
    if (this.chosen === l) this.chosen = undefined
    this.sound?.out()
  }
  private allOut() {
    for (const l of this.play.lanterns) this.remove(l)
    this.play.clear()
    this.look = { round: FIRST, side: 0, up: 0.1, speed: 0 }
    this.make()
  }

  // Touching

  /** The lantern at a point on the screen, with at least a fingertip's room around it. */
  private pick(at: Spot) {
    const box = this.renderer.domElement.getBoundingClientRect(), x = at.x - box.left, y = at.y - box.top, scale = this.height / 2 / Math.tan(this.camera.fov * Math.PI / 360)
    let best: { lantern: Lantern; x: number } | undefined, least = 1
    for (const [lantern, { root }] of this.views) {
      const depth = -v.copy(root.position).applyMatrix4(this.camera.matrixWorldInverse).z
      if (depth < 0.1) continue
      v.copy(root.position).project(this.camera)
      const size = Math.max(FINGER, SIZE * 1.25 * scale / depth), dx = (x - (v.x + 1) / 2 * this.width) / size, dy = (y - (1 - v.y) / 2 * this.height) / size, away = Math.hypot(dx, dy)
      if (away < least) { least = away; best = { lantern, x: clamp(dx, -1, 1) } }
    }
    return best
  }
  /** Sends a lantern to the right of the picture and away from you. */
  private push(l: Lantern, right: number, away: number) {
    const e = this.camera.matrixWorld.elements, x = e[0]!, z = e[2]!, long = Math.hypot(x, z) || 1
    if (l.state === 'falling') this.done.caught = true
    this.play.push(l, (right * x + away * z) / long, (right * z - away * x) / long)
    this.views.get(l)!.pulse = 1
    this.chosen = l; this.following = true; this.done.pushes++
    this.haptics.play([18]) // Here, because an iPhone only ticks while the finger is lifting.
    this.sounds()
  }
  private next() {
    const { lanterns } = this.play
    if (this.state !== 'playing' || !lanterns.length) return
    this.chosen = lanterns[(lanterns.indexOf(this.chosen!) + 1) % lanterns.length]!
    this.following = true; this.views.get(this.chosen)!.pulse = 1
  }
  /** The hall follows your finger. */
  private turn(x: number, y: number) {
    if (this.state !== 'playing') return
    const { look } = this, k = 1.9 / clamp(this.width, 420, 1100)
    look.speed = -x * k * 60
    look.round -= x * k; look.up = clamp(look.up + y * k * 0.6, -0.35, 0.75)
    this.following = false; this.done.looked += Math.abs(x)
  }

  // Everything around the game

  private go(state: State, travel = false) {
    this.state = state; this.root.dataset.state = state; this.root.classList.toggle('flat', this.first)
    if (travel && this.shot) { this.from = { ...this.shot, eye: this.shot.eye.clone(), at: this.shot.at.clone() }; this.moving = 0 }
    this.quiet = 0
    byId('next').hidden = this.play.lanterns.length < 2
    this.space()
    this.hint()
    this.stayAwake()
  }
  /** Starts the sound. iOS only allows it during a press. */
  private wake() {
    try { this.sound ??= new Sound(this.muted); if (this.state !== 'paused') this.sound.setActive(true) } catch { /* Sound is optional. */ }
  }
  private pause() {
    if (this.state === 'paused') { this.go('playing'); this.sound?.setActive(true); return }
    if (this.state !== 'playing') return
    this.input.drop(); this.haptics.stop()
    this.go('paused')
    this.root.classList.remove('quiet')
    this.sound?.setActive(false)
    void this.lock?.release()
    byId('resume').focus({ preventScroll: true })
  }
  private mute() {
    this.muted = !this.muted
    saveMuted(this.muted); this.sound?.setMuted(this.muted); byId('mute').setAttribute('aria-pressed', String(this.muted))
  }
  /** Saves the view. The lettering and buttons aren't on the canvas, so they stay out of the picture. */
  private photo() {
    // Draw the same frame again, because the browser empties the canvas once it has been shown.
    this.renderer.render(this.scene, this.camera)
    this.renderer.domElement.toBlob(blob => { if (blob) void save(blob) })
    const flash = this.root.querySelector('.flash')!
    flash.classList.add('on'); setTimeout(() => flash.classList.remove('on'), 60)
  }
  private stayAwake() {
    if (this.state !== 'playing' || (this.lock && !this.lock.released)) return
    navigator.wakeLock?.request('screen').then(lock => { this.lock = lock }, () => {})
  }
  private hint() {
    const { done, play } = this, tap = this.coarse ? 'Tap' : 'Click'
    let text = ''
    if (this.state === 'playing' && this.moving >= 1) {
      if (!done.caught && done.pushes && play.lanterns.some(l => l.state === 'falling' && l.since > 0.4)) text = `It’s falling. ${tap} it to catch it`
      else if (!done.pushes) text = `${tap} the lantern to push it`
      else if (done.pushes < 3) text = `${tap} its left side and it goes right`
      else if (done.looked < 80) text = 'Drag to look round'
      else if (play.lanterns.length < 2) text = this.coarse ? 'Tap + to light another' : 'Press Space to light another'
    }
    const hint = byId('hint')
    if (text && hint.textContent !== text) hint.textContent = text
    hint.classList.toggle('off', !text)
  }
  private sounds() { for (const { type, strength, lantern } of this.play.read()) this.sound?.happen(type, strength, lantern.shape) }

  /** The part of the screen that's free for the sheet. */
  private space() {
    const box = this.renderer.domElement.getBoundingClientRect(), panel = this.root.querySelector('.make .panel')!.getBoundingClientRect(), title = this.root.querySelector('.make header')!.getBoundingClientRect()
    if (this.state === 'building') this.free = { x: 0, y: this.height * 0.12, wide: this.width, high: this.height * 0.76 }
    // On a short screen the title is beside the sheet instead of above the panel.
    else if (this.width > this.height) { const x = this.height < 520 ? title.right - box.left : 0; this.free = { x, y: 0, wide: panel.left - box.left - x, high: this.height } }
    else this.free = { x: 0, y: title.bottom - box.top, wide: this.width, high: panel.top - title.bottom }
  }
  private resize() {
    const { clientWidth, clientHeight } = this.renderer.domElement
    if (!clientWidth || !clientHeight) return
    this.width = clientWidth; this.height = clientHeight
    this.renderer.setPixelRatio(Math.min(this.ratio, 2560 / this.width))
    this.renderer.setSize(this.width, this.height, false)
    this.camera.aspect = this.width / this.height
    this.space()
  }
  /** Draws fewer pixels if the device can't keep up. */
  private pace(ms: number) {
    const s = this.slow
    if (ms > 250) { s.time = s.frames = 0; return }
    s.time += ms; s.frames++
    if (s.time < 2000) return
    if (s.time / s.frames > 20 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.25); this.resize() }
    s.time = s.frames = 0
  }

  // Every frame

  private frame(now: number) {
    const ms = now - this.last, dt = Math.min(0.1, ms / 1000)
    this.last = now
    if (this.state === 'paused') return
    this.pace(ms)
    if (this.state === 'building') this.building(dt)
    this.accumulator += dt
    const making = this.state === 'making' || this.state === 'building', eye = this.shot?.eye
    // Lanterns keep off the mat while you're using it, and out of your face the rest of the time.
    const clear = !making && eye ? [eye] : []
    while (this.accumulator >= STEP) { this.accumulator -= STEP; this.play.step(clear, making) }
    this.sounds(); this.sound?.update()
    this.quiet += dt
    this.root.classList.toggle('quiet', this.state === 'playing' && this.quiet > QUIET)
    this.hint()
    this.draw(dt)
    if (this.stats) {
      const { triangles, calls } = this.renderer.info.render
      this.stats.textContent = `${(1000 / ms).toFixed(0)} fps  ${this.renderer.domElement.width}×${this.renderer.domElement.height}  ${(triangles / 1000).toFixed(0)}k tris  ${calls} calls\n`
        + this.play.lanterns.map(l => `${l.shape} ${l.state} ${l.y.toFixed(1)} m`).join('\n')
    }
  }

  private draw(dt: number) {
    const { play, camera } = this, t = this.accumulator / STEP
    this.clock += dt
    if (this.pictured !== this.paper) {
      this.pictured = this.paper
      const pictures = portraits(this.renderer, this.paper), images = this.root.querySelectorAll<HTMLImageElement>('.designs img')
      SHAPE_IDS.forEach((id, i) => { images[i]!.src = pictures[id] })
    }
    this.flat = clamp(this.flat + (this.first ? dt : -dt) / REVEAL, 0, 1)
    this.hall.cover(smooth(0, 1, this.flat))
    // The lanterns, and the light they give.
    const glows: Glow[] = [], glow = (view: LanternView) => { if (view.glow.value > 0.01) glows.push({ at: view.root.position, colour: view.light, power: view.glow.value }) }
    for (const [l, view] of this.views) {
      view.move(play.between(l, t), { u: l.u, w: l.w, falling: l.state === 'falling' ? l.since : 0, resting: l.state === 'resting' }, this.clock, dt)
      view.shine(); glow(view)
    }
    // A new sheet only shows once the last lantern is out of its way, and then it grows into place.
    if (this.making) { const { scale } = this.making.root; scale.setScalar(this.play.free ? Math.min(1, scale.x + dt * 4) : 0.001) }
    if (this.making) { if (this.state === 'making') this.making.build(0, this.calm.matches ? 0 : this.clock, smooth(0, 1, this.flat)); this.making.pulse *= Math.exp(-3.2 * dt); this.making.shine(); glow(this.making) }
    for (const out of this.leaving) {
      const { view } = out, left = 1 - (out.time += dt) / LEAVE
      view.fade(left); view.shine(); glow(view)
      if (left <= 0) view.dispose()
    }
    this.leaving = this.leaving.filter(o => o.time < LEAVE)
    this.hall.shine(glows, this.clock, dt, this.calm.matches)

    // The camera.
    const target = this.state === 'making' || this.state === 'building' ? this.over() : this.inside(dt)
    this.moving = Math.min(1, this.moving + dt / (this.calm.matches ? 0.01 : MOVE))
    if (this.from && this.moving < 1) {
      const k = smooth(0, 1, this.moving), { from } = this
      target.eye.lerpVectors(from.eye, target.eye, k); target.at.lerpVectors(from.at, target.at, k)
      for (const key of ['fov', 'dx', 'dy'] as const) target[key] = lerp(from[key], target[key], k)
    }
    this.shot = target
    camera.position.copy(target.eye); camera.lookAt(target.at)
    camera.fov = target.fov
    camera.setViewOffset(this.width, this.height, -target.dx, -target.dy, this.width, this.height)
    camera.updateMatrixWorld()
    this.renderer.render(this.scene, camera)
    if (!this.shown) { this.shown = true; window.loaded(1); byId('splash').classList.add('gone') }
  }

  /** In front of the sheet, with the hall behind it, or straight above the first one. */
  private over(): Shot {
    const { free } = this, dx = free.x + free.wide / 2 - this.width / 2, dy = free.y + free.high / 2 - this.height / 2
    if (this.first) {
      // Always from the same height, below the rafters, so it zooms instead.
      const at = new Vector3(START.x, 0, START.z), high = 4, tall = Math.max(SHEET.wide * 1.16 / free.wide, SHEET.high * 1.16 / free.high) * this.height
      return { eye: new Vector3(0, high, 0.3).add(at), at, fov: Math.atan(tall / 2 / high) * 360 / Math.PI, dx, dy }
    }
    // A sheet standing up is twice as tall as the lantern it becomes.
    const fov = 50, building = this.state === 'building', up = building ? smooth(0.4, 0.76, this.built / BUILD) : 0, tilt = lerp(0.2, 0.14, up)
    const each = Math.max(SHEET.wide * lerp(free.wide > free.high ? 1.7 : 1.3, 0.95, up) / free.wide, (building ? lerp(1.5, 1.3, up) : 1.1) / free.high), back = Math.min(4.2, each * this.height / 2 / Math.tan(fov * Math.PI / 360))
    const at = new Vector3(START.x, building ? lerp(0.64, 0.36, up) : 0.5, START.z), a = 1.95
    return { eye: new Vector3(Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt)).multiplyScalar(back).add(at), at, fov, dx, dy }
  }
  /** Standing in the hall, looking across it. It turns to keep the lantern you last touched in the picture. */
  private inside(dt: number): Shot {
    const { look, camera, input } = this, narrow = smooth(1.1, 0.5, camera.aspect), fov = 54 + narrow * 14, tall = Math.tan(fov * Math.PI / 360), half = { side: Math.atan(tall * camera.aspect), up: fov * Math.PI / 360 }
    look.round += input.turn * dt * 1.1
    if (input.turn) this.following = false
    // It glides on a little when you let go.
    if (!input.dragging && Math.abs(look.speed) > 0.01) { look.round += look.speed * dt * 0.5; look.speed *= Math.exp(-5 * dt) }
    const eye = new Vector3(Math.cos(look.round) * EYE.x, EYE.y, Math.sin(look.round) * EYE.z), across = Math.atan2(-eye.z, -eye.x), l = this.chosen
    if (this.following && l && !this.calm.matches) {
      const x = l.x - eye.x, z = l.z - eye.z, side = wrap(Math.atan2(z, x) - across - look.side), up = Math.atan2(l.y - eye.y, Math.hypot(x, z)) - look.up
      const over = (d: number, most: number) => Math.sign(d) * Math.max(0, Math.abs(d) - most)
      look.side = wrap(look.side + over(side, half.side * 0.5) * ease(1.8, dt)); look.up = clamp(look.up + over(up, half.up * 0.5) * ease(1.8, dt), -0.35, 0.75)
    } else if (!this.following) look.side *= 1 - ease(1.5, dt)
    const a = across + look.side
    return { eye, at: new Vector3(Math.cos(a) * Math.cos(look.up), Math.sin(look.up), Math.sin(a) * Math.cos(look.up)).multiplyScalar(4).add(eye), fov, dx: 0, dy: 0 }
  }

  /** Lights a few at once, for development. */
  private fill(count: number) {
    for (let i = 0; i < Math.min(count, MOST); i++) {
      const view = new LanternView(count > 1 ? SHAPE_IDS[i % 3]! : this.shape, count > 1 ? PAPER_IDS[(i * 4 + 3) % 9]! : this.paper), a = i * 2.4, r = Math.sqrt(i / count)
      view.build(1); this.scene.add(view.root)
      this.chosen = this.release(view)
      Object.assign(this.chosen, count > 1 ? { x: Math.cos(a) * r * 4.4, y: 0.8 + (i * 0.61 % 1) * 3.2, z: Math.sin(a) * r * 3.4, warm: 0.5 } : {})
    }
  }

  dispose() {
    this.controller.abort(); this.renderer.setAnimationLoop(null)
    this.input.dispose(); this.sound?.dispose(); void this.lock?.release(); this.stats?.remove(); this.making?.dispose(); this.renderer.dispose()
    for (const view of this.views.values()) view.dispose()
    for (const group of this.root.querySelectorAll('fieldset div')) group.replaceChildren()
  }
}

function readChoice(): { shape?: ShapeId; paper?: PaperId } {
  try {
    const [shape, paper] = (localStorage.getItem(KEY) ?? '').split(',')
    return { shape: SHAPE_IDS.find(id => id === shape), paper: PAPER_IDS.find(id => id === paper) }
  } catch { return {} }
}
async function save(blob: Blob) {
  const file = new File([blob], 'lantern.png', { type: blob.type })
  // On an iPhone or iPad only the share sheet can save to Photos.
  if ('standalone' in navigator && navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }) } catch (error) { if ((error as Error).name === 'AbortError') return }
  }
  const url = URL.createObjectURL(file)
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
