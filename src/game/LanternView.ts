import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, Sprite, SpriteMaterial,
} from 'three'
import type { WebGLRenderer } from 'three'
import { FOOT } from '../sim/Lantern.ts'
import { clamp, lerp, smooth } from '../sim/Noise.ts'
import { corners, folds, SHAPES, SHAPE_IDS, SHEET } from '../sim/Shapes.ts'
import type { Shape, ShapeId, Vec } from '../sim/Shapes.ts'
import { PAPERS, texture } from './Papers.ts'
import type { PaperId } from './Papers.ts'
import { Solid } from './Solid.ts'

/** Seconds from a flat sheet to a lit lantern. */
export const BUILD = 4.4
/** How much a sheet glows before it's built, to show the colour of its light. */
const FAINT = 0.3

const inkOf = (id: PaperId) => { const paper = PAPERS[id]; return 'ink' in paper ? paper.ink : undefined }
/** The colour a paper gives its light, about as bright whichever it is. White paper gives a warm white. */
export function lightOf(id: PaperId) {
  const colour = new Color(inkOf(id) ?? '#ffdca6'), { r, g, b } = colour
  return colour.multiplyScalar(Math.sqrt(0.55 / (0.2126 * r + 0.7152 * g + 0.0722 * b)))
}

/** Paper that shows its own colour in the dark, by `bright`, and its folds, by `fold`. As `glow` goes up it turns palest near the bottom, where the light is, and the print shows against it. */
function paper(id: PaperId, glow: { value: number }, bright: { value: number }, fold: { value: number }) {
  const material = new MeshLambertMaterial({ map: texture(id), vertexColors: true, flatShading: true, side: DoubleSide })
  material.onBeforeCompile = shader => {
    shader.uniforms.uGlow = glow; shader.uniforms.uBright = bright; shader.uniforms.uFold = fold
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float aLow;\nvarying float vLow;\nvoid main() {\nvLow = aLow;')
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float uGlow;\nuniform float uBright;\nuniform float uFold;\nvarying float vLow;\nvoid main() {').replace('#include <color_fragment>', 'diffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, uFold );').replace('#include <emissivemap_fragment>', `
      vec3 sheet = diffuseColor.rgb;
      totalEmissiveRadiance = uBright * ( mix( sheet, vec3( 1.0, 0.86, 0.6 ) * ( 0.3 + 0.7 * max( sheet.r, max( sheet.g, sheet.b ) ) ), 0.62 * uGlow * vLow * vLow ) * ( 1.0 + uGlow * ( 0.4 * vLow - 0.2 ) ) );
      diffuseColor.rgb *= 1.0 - 0.85 * uBright;`)
  }
  return material
}

let spot: CanvasTexture | undefined
/** A soft round spot that fades out to nothing. */
export function soft() {
  if (spot) return spot
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!
  canvas.width = canvas.height = 128
  const fade = pen.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [at, a] of [[0, 1], [0.2, 0.62], [0.45, 0.24], [0.7, 0.07], [1, 0]] as const) fade.addColorStop(at, `rgb(255 255 255 / ${a})`)
  pen.fillStyle = fade; pen.fillRect(0, 0, 128, 128)
  return spot = new CanvasTexture(canvas)
}

/** One lantern: the flat sheet, the building of it, and the finished thing. */
export class LanternView {
  readonly root = new Group()
  readonly shape: ShapeId
  readonly paper: PaperId
  readonly light: Color
  /** 0 out to 1 lit. */
  readonly glow = { value: 0 }
  private bright = { value: 1 }
  private fold = { value: 1 }
  /** Rises when you touch it or choose it, and dies away. */
  pulse = 0
  /** Leaning, which follows how it moves. */
  private lean = { x: 0, z: 0 }
  private body = new Group()
  private geometry = new BufferGeometry()
  private material: MeshLambertMaterial
  private trim: Mesh
  private halo: Sprite

  constructor(shape: ShapeId, id: PaperId) {
    this.shape = shape; this.paper = id; this.light = lightOf(id)
    const design: Shape = SHAPES[shape], { sides, rings, handle, turned } = design, rows = folds(design), count = sides * (rows.length - 1) * 6, uv: number[] = [], paint: number[] = [], low: number[] = []
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < sides; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
      uv.push((i + a) / sides, rows[j + b]![2] / SHEET.high)
      // Every second panel is a little darker, so the folds show even when it glows.
      paint.push(...Array<number>(3).fill(i % 2 ? 0.84 : 1))
      // On its side, the middle of a star is nearest the light.
      low.push(turned ? (j + b === 2 ? 0.25 : 1) : 1 - clamp((j + b - 1) / (rings.length - 1), 0, 1))
    }
    this.geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
    // The shading comes from the triangles, but the shader still wants these.
    this.geometry.setAttribute('normal', new BufferAttribute(new Float32Array(count * 3).fill(0.577), 3))
    this.geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); this.geometry.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3)); this.geometry.setAttribute('aLow', new BufferAttribute(new Float32Array(low), 1))
    this.material = paper(id, this.glow, this.bright, this.fold)
    const sheet = new Mesh(this.geometry, this.material)
    sheet.frustumCulled = false

    // A strip of paper for a handle, and a hoop at each end to keep it open.
    const s = new Solid(), ink = inkOf(id) ?? '#c98d54', dark = `#${new Color(ink).multiplyScalar(0.42).getHexString()}`
    if (handle) {
      const arch = (k: number): Vec => { const a = k / 8 * Math.PI; return [-Math.cos(a) * handle[0], handle[1] + Math.sin(a) * 0.12 - 0.005, 0] }
      for (let k = 0; k < 8; k++) s.bar(arch(k), arch(k + 1), 0.016, ink)
    }
    if (!turned) for (const [r, y] of [rings[0]!, rings.at(-1)!]) for (let i = 0; i < sides; i++) {
      const p = (k: number): Vec => { const a = (k - sides / 2) / sides * Math.PI * 2; return [Math.sin(a) * (r + 0.004), y, Math.cos(a) * (r + 0.004)] }
      s.bar(p(i), p(i + 1), 0.018, dark)
    }
    this.trim = s.mesh(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }))
    this.halo = new Sprite(new SpriteMaterial({ map: soft(), color: this.light, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }))
    this.body.add(sheet, this.trim)
    this.root.add(this.body, this.halo)
    this.build(0)
  }

  /** Shows it part way through being built: 0 a sheet floating just above the mat, or lying on it as `flat` goes up to 1, and 1 lit and standing on the floor. */
  build(t: number, time = 0, flat = 0) {
    const shape = SHAPES[this.shape], form = smooth(0.5, 0.74, t), pop = form + Math.sin(form * Math.PI) * 0.07 * smooth(0.6, 0.74, t)
    const grid = corners(shape, { up: lerp(0.64 * (1 - flat), 1, smooth(0.03, 0.26, t)), roll: lerp(0.07 * (1 - flat), 1, smooth(0.08, 0.52, t)), form: pop }), position = this.geometry.attributes.position as BufferAttribute
    let n = 0, foot = Infinity
    for (let j = 0; j + 1 < grid.length; j++) for (let i = 0; i < shape.sides; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) position.setXYZ(n++, ...grid[j + b]![i + a]!)
    for (const ring of grid) for (const p of ring) foot = Math.min(foot, p[1])
    position.needsUpdate = true
    // Whatever it looks like, it ends up standing on the floor.
    this.body.position.y = -FOOT - foot + lerp(0.24 + 0.025 * Math.sin(time * 1.3), 0.02, flat) * (1 - smooth(0.55, 0.85, t))
    const done = smooth(0.72, 0.84, t)
    this.trim.visible = done > 0
    this.trim.scale.set(1, lerp(0.86, 1, done), 1)
    this.glow.value = lerp(FAINT * (1 - flat), 1, smooth(0.86, 1, t)); this.bright.value = lerp(lerp(0.62, 1, this.glow.value), 1, flat); this.fold.value = 1 - flat
  }
  /** Leans the way it's going and rocks as it falls. Call it every frame. */
  move(at: { x: number; y: number; z: number; turn: number }, going: { u: number; w: number; falling: number; resting: boolean }, time: number, dt: number) {
    const { root, lean, body } = this, k = 1 - Math.exp(-3.5 * dt), rock = going.falling ? Math.min(1, going.falling * 1.5) : 0, idle = going.resting ? 0 : 0.035
    lean.x += (clamp(going.w * 0.28, -0.4, 0.4) + rock * 0.42 * Math.sin(going.falling * 2.6) + idle * Math.sin(time * 1.1 + at.turn) - lean.x) * k
    lean.z += (clamp(-going.u * 0.28, -0.4, 0.4) + rock * 0.34 * Math.sin(going.falling * 2.1 + 1) + idle * Math.sin(time * 0.9 + at.turn * 2) - lean.z) * k
    this.pulse *= Math.exp(-3.2 * dt)
    root.position.set(at.x, at.y, at.z); root.rotation.set(lean.x, 0, lean.z)
    body.rotation.y = at.turn; body.scale.setScalar(1 + this.pulse * 0.1 * Math.cos(this.pulse * 9))
  }
  /** Goes out: 1 lit to 0 gone. */
  fade(left: number) { this.glow.value = this.bright.value = clamp(left * 1.6 - 0.6, 0, 1); this.root.scale.setScalar(Math.max(0.001, smooth(0, 0.5, left))) }
  /** The glow in the air around it. */
  shine() {
    const { halo, glow } = this
    halo.visible = glow.value > 0.01
    halo.scale.setScalar(1.25 + this.pulse * 0.7); halo.material.opacity = glow.value * (0.3 + this.pulse * 0.35)
  }
  dispose() {
    this.root.removeFromParent()
    this.geometry.dispose(); this.material.dispose(); this.trim.geometry.dispose(); (this.trim.material as MeshLambertMaterial).dispose(); this.halo.material.dispose()
  }
}

/** Small pictures of every shape in one paper, for the chooser. They are drawn in a corner of the game's own canvas, just before the next frame covers them. */
export function portraits(renderer: WebGLRenderer, id: PaperId, width = 132, height = 92) {
  const scene = new Scene(), camera = new PerspectiveCamera(24, width / height, 0.01, 5), sun = new DirectionalLight('#fff3da', 1.4), canvas = renderer.domElement
  sun.position.set(-0.6, 1, 0.9)
  scene.add(sun, new HemisphereLight('#dfeaf5', '#b9a5c8', 1.4))
  camera.position.set(0, 0.34, 1.95); camera.lookAt(0, 0.045, 0)
  const ratio = renderer.getPixelRatio(), pictures = {} as Record<ShapeId, string>, full = canvas.clientHeight, w = clamp(width, 1, canvas.clientWidth), h = clamp(height, 1, full)
  const clear = renderer.getClearAlpha()
  renderer.setClearAlpha(0); renderer.setScissorTest(true)
  for (const shape of SHAPE_IDS) {
    const view = new LanternView(shape, id)
    view.build(1); view.glow.value = 0.8; view.shine(); view.root.children[1]!.visible = false
    view.root.rotation.y = shape === 'star' ? 0.35 : shape === 'box' ? 0.5 : 0.2
    scene.add(view.root)
    renderer.setViewport(0, 0, w, h); renderer.setScissor(0, 0, w, h)
    renderer.render(scene, camera)
    const copy = document.createElement('canvas')
    copy.width = w * ratio; copy.height = h * ratio
    copy.getContext('2d')!.drawImage(canvas, 0, canvas.height - copy.height, copy.width, copy.height, 0, 0, copy.width, copy.height)
    pictures[shape] = copy.toDataURL()
    view.dispose()
  }
  renderer.setClearAlpha(clear); renderer.setScissorTest(false)
  renderer.setViewport(0, 0, canvas.clientWidth, full)
  return pictures
}
