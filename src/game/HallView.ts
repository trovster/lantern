import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, HemisphereLight, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, PlaneGeometry, PointLight, RepeatWrapping, SRGBColorSpace, Sprite, SpriteMaterial,
} from 'three'
import { HALL, LINTEL, SILL, SOLIDS, START, WINDOWS } from '../sim/Hall.ts'
import { MOST } from '../sim/Lantern.ts'
import { mulberry32, smooth } from '../sim/Noise.ts'
import { SHEET } from '../sim/Shapes.ts'
import type { Vec } from '../sim/Shapes.ts'
import { soft } from './LanternView.ts'
import { PAPERS } from './Papers.ts'
import { Solid } from './Solid.ts'

const X = HALL.long / 2, Z = HALL.wide / 2
/** Whoosh's paint. Dusk comes from the light, or a red lantern couldn't turn a wall red. */
const C = {
  boards: ['#d9a15c', '#d49a54', '#dda765', '#cf944f'], mint: '#a9d8c4', mintDark: '#8fc5b0', brick: '#c96f55', brickDark: '#b9614a', cream: '#f3ead2', wood: '#b57b46', woodLight: '#c98d54', woodDark: '#94602f',
  roof: '#e6efe2', steel: '#6f9d93', white: '#fbf7ea', slate: '#33454d', velvet: '#a8324a', velvetDark: '#8a2740', teal: '#4a9c8c',
}
export const SKY = '#3d3270'
/** What's outside, from the horizon up. */
const DUSK = [['#ffb37a', 0], ['#ff9468', 0.22], ['#e8748a', 0.42], ['#a95f97', 0.64], ['#6a4f98', 0.84], ['#453a80', 1]] as const
const INKS = Object.values(PAPERS).flatMap(p => 'ink' in p ? [p.ink] : [])

function structure() {
  const s = new Solid(), { high } = HALL, out = 0.3, random = mulberry32(8)
  // The window wall: brick below, mint above, and holes for the sky.
  s.box([-X, X, 0, 1.5, -Z - out, -Z], C.brick).box([-X, X, 1.5, 1.6, -Z - out, -Z + 0.03], C.cream).box([-X, X, 1.6, SILL, -Z - out, -Z], C.mint).box([-X, X, LINTEL, high, -Z - out, -Z], C.mint)
  const edges = [-X, ...WINDOWS.flatMap(w => [w.from, w.to]), X]
  for (let i = 0; i < edges.length; i += 2) s.box([edges[i]!, edges[i + 1]!, SILL, LINTEL, -Z - out, -Z], C.mint)
  for (const { from, to } of WINDOWS) {
    const middle = (from + to) / 2, bar = [-Z - 0.2, -Z - 0.13] as const
    s.box([from - 0.07, to + 0.07, SILL - 0.08, SILL, -Z - 0.1, -Z + 0.12], C.cream).box([middle - 0.03, middle + 0.03, SILL, LINTEL, ...bar], C.cream)
    for (const y of [2.95, 3.85]) s.box([from, to, y - 0.025, y + 0.025, ...bar], C.cream)
  }
  // The other three walls.
  s.box([-X, X, 0, 1.5, Z, Z + out], C.brick).box([-X, X, 1.5, 1.6, Z - 0.03, Z + out], C.cream).box([-X, X, 1.6, high, Z, Z + out], C.mint)
  for (const side of [-1, 1]) {
    const a = side < 0 ? -X - out : X, b = a + out, rail = side < 0 ? [a, b + 0.03] as const : [a - 0.03, b] as const
    s.box([a, b, 0, 1.5, -Z, Z], C.brickDark).box([...rail, 1.5, 1.6, -Z, Z], C.cream).box([a, b, 1.6, high, -Z, Z], C.mintDark)
  }
  // A few bricks in another shade, so the walls aren't blank.
  for (let i = 0; i < 90; i++) {
    const y = Math.floor(random() * 10) * 0.15 + 0.012, x = Math.floor(random() * 30) * 0.4 - X, z = random() < 0.5 ? Z - 0.006 : -Z - 0.02
    s.box([x, x + 0.37, y, y + 0.126, z, z + 0.026], random() < 0.5 ? '#d4806a' : '#bd644c')
  }
  for (let i = 0; i < 40; i++) {
    const y = Math.floor(random() * 10) * 0.15 + 0.012, z = Math.floor(random() * 24) * 0.4 - Z, x = random() < 0.5 ? -X - 0.02 : X - 0.006
    s.box([x, x + 0.026, y, y + 0.126, z, z + 0.37], random() < 0.5 ? '#c67059' : '#ab5640')
  }
  // The roof, and the steel that holds it up.
  s.box([-X, X, high, high + 0.2, -Z, Z], C.roof)
  for (const x of BEAMS) {
    s.box([x - 0.07, x + 0.07, 5.36, 5.48, -Z, Z], C.steel).box([x - 0.07, x + 0.07, 6.12, 6.24, -Z, Z], C.steel)
    for (let i = 0; i < 10; i++) s.bar([x, i % 2 ? 6.14 : 5.46, i - Z], [x, i % 2 ? 5.46 : 6.14, i + 1 - Z], 0.05, C.steel)
    s.box([x - 0.12, x + 0.12, 0, high, Z - 0.05, Z], C.mintDark)
  }
  return s
}
const BEAMS = [-3.6, 0, 3.6]

function floor() {
  const s = new Solid(), random = mulberry32(2)
  for (let z = -Z; z < Z; z += 0.4) for (let x = -X - random() * 2.4; x < X;) {
    const end = x + 1.8 + random() * 1.5, a = Math.max(-X, x), b = Math.min(X, end)
    if (b > a) s.face(C.boards[Math.floor(random() * 4)]!, [a, 0, z + 0.4], [b, 0, z + 0.4], [b, 0, z], [a, 0, z])
    x = end
  }
  return s
}
function props() {
  const s = new Solid(), random = mulberry32(12)
  for (const { prop, box: [a, b, c, d, e, f] } of SOLIDS) {
    if (prop === 'stage') {
      s.box([a + 0.06, b, c, d - 0.07, e + 0.06, f - 0.06], C.woodDark).box([a, b, d - 0.07, d, e, f], C.wood, C.woodLight)
      for (let z = e + 0.6; z < f; z += 0.72) s.box([a + 0.045, a + 0.06, 0.05, d - 0.12, z - 0.32, z + 0.32], '#86562a')
      // Curtains, drawn back, and a strip along the top.
      for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
        const z = side * (3.5 - i * 0.13), deep = i % 2 ? 0.07 : 0
        s.box([5.62 + deep, 5.75 + deep, d, 4.7, z - 0.066, z + 0.066], i % 2 ? C.velvetDark : C.velvet)
      }
      for (let i = 0; i < 28; i++) { const z = -3.51 + i * 0.26; s.box([5.55 + (i % 2) * 0.05, 5.7, 4.25 + (i % 2) * 0.05, 4.8, z - 0.13, z + 0.13], i % 2 ? C.velvetDark : C.velvet) }
      s.box([5.5, 5.8, 4.8, 4.9, -3.7, 3.7], C.cream)
      // The scenery for the school play: a night sky, some hills, and a moon and stars on strings.
      const back = 5.93, disc = (r: number, n: number, y: number, z: number, colour: string, x = back - 0.02) => s.add(new CircleGeometry(r, n).rotateY(-Math.PI / 2).translate(x, y, z), colour)
      s.box([back, 6, d, 4.7, -3, 3], '#5a6fae')
      for (const [z, r, colour] of [[-2, 1.5, '#6f9f86'], [1.7, 1.75, '#6f9f86'], [0, 1.35, '#86b894']] as const) s.add(new CircleGeometry(r, 14, 0, Math.PI).scale(1.25, 0.72, 1).rotateY(-Math.PI / 2).translate(back - 0.01 - (r < 1.4 ? 0.01 : 0), d, z), colour)
      disc(0.42, 20, 3.45, 0.95, '#ffe9a8'); disc(0.36, 20, 3.55, 0.76, '#5a6fae', back - 0.025)
      for (const [y, z, r] of [[3.9, -1.5, 0.15], [3.1, -0.7, 0.11], [3.75, 0.05, 0.1], [2.75, -2.1, 0.12], [2.7, 2.1, 0.13]] as const) { disc(r, 3, y, z, '#ffe9a8'); s.add(new CircleGeometry(r, 3).rotateZ(Math.PI / 3).rotateY(-Math.PI / 2).translate(back - 0.022, y, z), '#ffe9a8') }
    } else if (prop === 'piano') {
      s.box([a, b, 0.08, d - 0.05, e + 0.2, f], C.woodDark).box([a - 0.03, b + 0.03, d - 0.05, d, e + 0.16, f], C.wood).box([a, b, 0.62, 0.72, e, e + 0.2], C.wood)
      s.box([a + 0.08, b - 0.08, 0.72, 0.745, e + 0.02, e + 0.17], C.white)
      for (let i = 0; i < 24; i++) if (![2, 6].includes(i % 7)) s.box([a + 0.12 + i * 0.054, a + 0.145 + i * 0.054, 0.745, 0.76, e + 0.08, e + 0.17], C.slate)
      for (const x of [a, b - 0.08]) s.box([x, x + 0.08, 0, 0.62, e, e + 0.1], C.woodDark)
      s.box([a + 0.45, b - 0.45, 0.4, 0.46, e - 0.55, e - 0.2], C.velvet)
      for (const x of [a + 0.5, b - 0.55]) for (const z of [e - 0.52, e - 0.27]) s.box([x, x + 0.05, 0, 0.4, z, z + 0.05], C.woodDark)
      s.box([a + 0.5, a + 0.95, d, d + 0.3, e + 0.35, e + 0.37], C.white)
    } else {
      for (let i = 0; i < 6; i++) s.box([a + 0.03, b - 0.03, 0.42 + i * 0.1, 0.45 + i * 0.1, e + 0.05, f - 0.06], i % 2 ? '#e07a45' : '#ef8d55').box([a + 0.05, b - 0.05, 0.6 + i * 0.1, 0.66 + i * 0.1, f - 0.08, f - 0.04], i % 2 ? '#e07a45' : '#ef8d55')
      for (const x of [a + 0.03, b - 0.06]) for (const z of [e + 0.06, f - 0.1]) s.box([x, x + 0.03, 0, z > e + 0.1 ? d : 0.95, z, z + 0.03], C.slate)
    }
  }
  // The doors, and a clock that says ten to seven.
  s.box([-X, -X + 0.05, 0, 2.35, -1.3, 1.3], C.slate)
  for (const z of [-0.61, 0.61]) s.box([-X, -X + 0.08, 0.04, 2.27, z - 0.57, z + 0.57], C.teal).box([-X, -X + 0.09, 1.3, 1.95, z - 0.16, z + 0.16], C.cream).box([-X, -X + 0.13, 1, 1.05, z - 0.36, z + 0.36], C.cream)
  s.add(new CircleGeometry(0.36, 20).rotateY(Math.PI / 2).translate(-X + 0.03, 3.3, 0), C.slate).add(new CircleGeometry(0.31, 20).rotateY(Math.PI / 2).translate(-X + 0.04, 3.3, 0), C.white)
  s.bar([-X + 0.05, 3.3, 0], [-X + 0.05, 3.17, 0.08], 0.03, C.slate).bar([-X + 0.05, 3.3, 0], [-X + 0.05, 3.42, 0.21], 0.02, C.slate)
  // Notice boards, full of paintings.
  for (const x of [-2.6, 1.9]) {
    s.box([x - 1.15, x + 1.15, 2, 3.5, Z - 0.04, Z], C.woodDark).box([x - 1.1, x + 1.1, 2.05, 3.45, Z - 0.05, Z], '#c9b48c')
    for (let i = 0; i < 8; i++) {
      const a = x - 0.98 + (i % 4) * 0.52, y = 2.14 + Math.floor(i / 4) * 0.66 + random() * 0.05, ink = INKS[Math.floor(random() * 6)]!, more = INKS[Math.floor(random() * 6)]!
      s.box([a, a + 0.4, y, y + 0.52, Z - 0.06, Z], C.white).box([a + 0.04, a + 0.36, y + 0.04, y + 0.2, Z - 0.066, Z], ink)
      s.add(new CircleGeometry(0.08, 7).rotateY(Math.PI).translate(a + 0.12 + random() * 0.16, y + 0.35, Z - 0.066), more)
    }
  }
  // Radiators below the windows.
  for (const { from, to } of WINDOWS.slice(0, 3)) for (let x = from + 0.1; x < to - 0.1; x += 0.13) s.box([x, x + 0.1, 0.15, 0.85, -Z, -Z + 0.1], C.cream)
  return s
}

/** The sky, some roofs and trees against it, and a few early stars. */
function outside() {
  const s = new Solid(), z = -Z - 7, low = -0.6, tall = 10, random = mulberry32(21), group = new Group(), g = new BufferGeometry(), at: number[] = [], paint: number[] = [], colour = new Color()
  for (let i = 0; i + 1 < DUSK.length; i++) {
    const [a, b] = [DUSK[i]!, DUSK[i + 1]!], y = (v: number) => low + v * tall
    for (const [x, [c, v]] of [[-26, a], [26, a], [26, b], [-26, a], [26, b], [-26, b]] as const) { at.push(x, y(v), z); colour.set(c); paint.push(colour.r, colour.g, colour.b) }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3))
  const far = '#7a4a80', near = '#4c3568'
  for (let x = -24; x < 24;) {
    const wide = 1.6 + random() * 1.8, y = 1.5 + random() * 0.9
    s.face(far, [x, -1, z + 0.6], [x + wide, -1, z + 0.6], [x + wide, y, z + 0.6], [x, y, z + 0.6]).face(far, [x - 0.12, y, z + 0.6], [x + wide + 0.12, y, z + 0.6], [x + wide / 2, y + 0.8, z + 0.6])
    if (random() < 0.6) s.face(far, [x + 0.3, y, z + 0.6], [x + 0.55, y, z + 0.6], [x + 0.55, y + 0.95, z + 0.6], [x + 0.3, y + 0.95, z + 0.6])
    if (random() < 0.7) s.face('#ffd08a', [x + 0.5, y - 0.5, z + 0.62], [x + 0.8, y - 0.5, z + 0.62], [x + 0.8, y - 0.18, z + 0.62], [x + 0.5, y - 0.18, z + 0.62])
    x += wide + 0.2 + random() * 1.2
  }
  for (let x = -20; x < 20; x += 2.2 + random() * 3) { const y = 2.3 + random() * 1.1, r = 0.5 + random() * 0.4; s.add(new CircleGeometry(r, 7).translate(x, y, z + 1.4), near).face(near, [x - 0.09, -1, z + 1.4], [x + 0.09, -1, z + 1.4], [x + 0.09, y, z + 1.4], [x - 0.09, y, z + 1.4]) }
  for (let i = 0; i < 26; i++) s.add(new CircleGeometry(0.022 + random() * 0.025, 5).translate(random() * 36 - 18, 6 + random() * 3, z + 0.1), '#fff3dc')
  group.add(new Mesh(g, new MeshBasicMaterial({ vertexColors: true })), s.mesh(new MeshBasicMaterial({ vertexColors: true })))
  return group
}

/** The cutting mat you build on, as in Whoosh, in this game's purple. */
function mat() {
  const wide = 1.8, deep = 1.2, dots = 1000, canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!, w = canvas.width = wide * dots, h = canvas.height = deep * dots, edge = 0.05 * dots
  pen.fillStyle = '#8a78d8'; pen.fillRect(0, 0, w, h)
  const line = (a: number, b: number, c: number, d: number, strong: boolean) => { pen.strokeStyle = `rgb(255 250 255 / ${strong ? 0.5 : 0.24})`; pen.lineWidth = strong ? 2.6 : 1.3; pen.beginPath(); pen.moveTo(a, b); pen.lineTo(c, d); pen.stroke() }
  for (let i = 0; i <= 85; i++) line(edge + i * 20, edge, edge + i * 20, h - edge, i % 5 === 0)
  for (let i = 0; i <= 55; i++) line(edge, edge + i * 20, w - edge, edge + i * 20, i % 5 === 0)
  pen.fillStyle = 'rgb(240 234 255 / 0.8)'; pen.font = '600 17px Outfit, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle'
  for (let i = 0; i <= 17; i++) for (const y of [edge / 2, h - edge / 2]) pen.fillText(String(i * 10), edge + i * 100, y)
  for (let i = 0; i <= 11; i++) for (const x of [edge / 2, w - edge / 2]) pen.fillText(String(i * 10), x, h - edge - i * 100)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8
  const top = new Mesh(new PlaneGeometry(wide, deep).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map }))
  top.position.set(START.x, 0.008, START.z)
  return top
}

/** What's behind the first sheet: the same mat, in line with the real one but as far as you can see, and the sheet's shadow. */
function flat() {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!, root = new Group(), dots = 1024 / 5
  canvas.width = canvas.height = 1024
  pen.fillStyle = SKY; pen.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 25; i++) {
    const strong = i % 5 === 2, at = (i + 0.5) * dots / 5
    pen.strokeStyle = `rgb(214 204 255 / ${strong ? 0.42 : 0.15})`; pen.lineWidth = strong ? 5 : 2.5
    pen.beginPath(); pen.moveTo(at, 0); pen.lineTo(at, 1024); pen.moveTo(0, at); pen.lineTo(1024, at); pen.stroke()
  }
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8; map.wrapS = map.wrapT = RepeatWrapping; map.repeat.set(28, 28)
  const dark = document.createElement('canvas'), brush = dark.getContext('2d')!, spread = 1.06
  dark.width = 256; dark.height = 192
  brush.shadowBlur = 7; brush.shadowColor = '#000'; brush.shadowOffsetX = 256
  brush.fillRect(128 - 128 / spread - 256, 96 - 96 / spread, 256 / spread, 192 / spread)
  const layer = (wide: number, high: number, y: number, map: CanvasTexture, opacity: number) => {
    const mesh = new Mesh(new PlaneGeometry(wide, high).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity }))
    mesh.position.set(START.x, y, START.z); mesh.userData.opacity = opacity; mesh.renderOrder = y
    root.add(mesh)
  }
  layer(14, 14, 0.012, map, 1); layer(SHEET.wide * spread, SHEET.high * spread, 0.015, new CanvasTexture(dark), 0.55)
  return root
}

/** Strings of flags between the beams, which stir when something warm goes by. */
class Bunting {
  readonly root = new Group()
  private flags: { at: Vec; tip: Vec; along: Vec; late: number; stir: number }[] = []
  private geometry = new BufferGeometry()
  private still = false
  constructor() {
    const at: number[] = [], paint: number[] = [], string: number[] = [], colour = new Color(), colours = [...INKS, C.white], y = 5.85
    const hang = (a: Vec, b: Vec, sag: number, n: number, first: number) => {
      const p = (u: number): Vec => [a[0] + (b[0] - a[0]) * u, a[1] - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u]
      for (let i = 0; i < n * 2; i++) string.push(...p(i / n / 2), ...p((i + 1) / n / 2))
      for (let i = 0; i < n; i++) {
        const l = p((i + 0.12) / n), r = p((i + 0.88) / n), middle = p((i + 0.5) / n), tip: Vec = [middle[0], middle[1] - 0.28, middle[2]], long = Math.hypot(b[0] - a[0], b[2] - a[2])
        at.push(...l, ...tip, ...r); colour.set(colours[(i + first) % colours.length]!)
        for (let k = 0; k < 3; k++) paint.push(colour.r, colour.g, colour.b)
        // It swings across its string.
        this.flags.push({ at: middle, tip, along: [-(b[2] - a[2]) / long, 0, (b[0] - a[0]) / long], late: i * 0.7 + first, stir: 0 })
      }
    }
    hang([-X, y, -Z], [BEAMS[0]!, y, Z], 0.3, 26, 0); hang([BEAMS[0]!, y, -Z], [-X, y, Z], 0.42, 26, 3)
    BEAMS.slice(1).forEach((x, i) => { hang([BEAMS[i]!, y, -Z], [x, y, Z], 0.3, 26, i); hang([x, y, -Z], [BEAMS[i]!, y, Z], 0.42, 26, i + 4) })
    this.geometry.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); this.geometry.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3)); this.geometry.setAttribute('normal', new BufferAttribute(new Float32Array(at.length).fill(0.577), 3))
    const flags = new Mesh(this.geometry, new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide })), strings = new BufferGeometry()
    strings.setAttribute('position', new BufferAttribute(new Float32Array(string), 3))
    flags.frustumCulled = false
    this.root.add(flags, new LineSegments(strings, new LineBasicMaterial({ color: '#b9adcf' })))
  }
  sway(near: { x: number; y: number; z: number }[], time: number, dt: number, calm: boolean) {
    if (calm && this.still) return
    this.still = calm
    const position = this.geometry.attributes.position as BufferAttribute
    this.flags.forEach((f, i) => {
      let warm = 0
      for (const l of near) warm = Math.max(warm, smooth(2, 0.6, Math.hypot(l.x - f.at[0], (l.y - f.at[1]) * 0.8, l.z - f.at[2])))
      f.stir += (warm - f.stir) * (1 - Math.exp(-(warm > f.stir ? 2.5 : 0.8) * dt))
      const d = calm ? 0.02 * Math.sin(f.late * 3) : (0.014 + 0.085 * f.stir) * Math.sin(time * (1.3 + f.stir * 0.6) + f.late)
      position.setXYZ(i * 3 + 1, f.tip[0] + f.along[0] * d, f.tip[1] + d * d, f.tip[2] + f.along[2] * d)
    })
    position.needsUpdate = true
  }
}

export interface Glow { at: { x: number; y: number; z: number }; colour: Color; power: number }

/** The hall at dusk: flat colours and few shapes, so the lanterns and their light are what you look at. */
export class HallView {
  readonly root = new Group()
  private bunting = new Bunting()
  private flat = flat()
  // All of them from the start, turned down: a change in how many there are makes three.js rebuild its shaders, and the game would stutter.
  // ponytail: every light is worked out for every pixel. If phones struggle, paint the corner lamps onto the walls, then lower MOST.
  private lights = Array.from({ length: MOST }, () => new PointLight('#fff', 0, 0, 1.8))

  constructor() {
    const corner = new Solid(), shades = new Solid()
    for (const x of [-X + 0.55, X - 0.45]) for (const z of [-Z + 0.55, Z - 0.55]) {
      corner.add(new CylinderGeometry(0.17, 0.2, 0.04, 10).translate(x, 0.02, z), C.woodDark).bar([x, 0, z], [x, 1.5, z], 0.035, C.woodDark)
      shades.add(new CylinderGeometry(0.12, 0.19, 0.3, 8).translate(x, 1.62, z), '#ffd9a0')
      const light = new PointLight('#ffa860', 0.85, 0, 1.8), halo = new Sprite(new SpriteMaterial({ map: soft(), color: '#ffa860', blending: AdditiveBlending, transparent: true, opacity: 0.26, depthWrite: false }))
      light.position.set(x, 1.75, z); halo.position.set(x, 1.62, z); halo.scale.setScalar(1.3)
      this.root.add(light, halo)
    }
    this.root.add(structure().mesh(), props().mesh(), floor().mesh(), corner.mesh(), shades.mesh(new MeshBasicMaterial({ vertexColors: true })), outside(), mat(), this.flat, this.bunting.root, ...this.lights, new HemisphereLight('#8a83e0', '#94627f', 0.85))
    // A little warmth on the sills, from the last of the sun.
    for (const { from, to } of WINDOWS) {
      const s = new Sprite(new SpriteMaterial({ map: soft(), color: '#ff8a66', blending: AdditiveBlending, transparent: true, opacity: 0.13, depthWrite: false }))
      s.position.set((from + to) / 2, (SILL + LINTEL) / 2, -Z + 0.3); s.scale.set(3.6, 4.6, 1)
      this.root.add(s)
    }
  }
  /** Covers the hall with a plain mat: 1 is all you can see, and 0 is gone. */
  cover(k: number) {
    this.flat.visible = k > 0
    for (const { material, userData } of this.flat.children as Mesh<PlaneGeometry, MeshBasicMaterial>[]) material.opacity = k * userData.opacity
  }
  /** Lights the hall with whatever is glowing, and stirs the bunting above it. */
  shine(glows: Glow[], time: number, dt: number, calm: boolean) {
    // Your eyes get used to the light, so the first lantern counts for more than the twelfth.
    const each = 9.5 - 4 * Math.min(1, glows.reduce((sum, g) => sum + g.power, 0) / MOST)
    this.lights.forEach((light, i) => {
      const g = glows[i]
      light.intensity = g ? g.power * each : 0
      if (g) { light.color.copy(g.colour); light.position.set(g.at.x, g.at.y, g.at.z) }
    })
    this.bunting.sway(glows.map(g => g.at), time, dt, calm)
  }
}
