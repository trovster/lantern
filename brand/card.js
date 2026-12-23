// The scene on the social card: lanterns on their way up past the bunting, in the assembly hall at dusk. y is 0 on the floor.
import '@fontsource/outfit/latin-600.css'
import { PointLight } from 'three'
import { description } from '../package.json'
import { Shapes, random, show, trail, turned, wall } from './kit.js'

document.querySelector('p').textContent = description
const eye = [-0.6, 2.1, 5.4], s = new Shapes(), glow = new Shapes()
// The colours of the other rooms, after sunset.
const D = { brick: '#6d4470', spots: ['#7a4d79', '#603b66'], paint: '#4a4c8c', side: '#3f4180', rail: '#8d83b4', beam: '#2c2450', roof: '#37316b', wood: '#4c3560' }
wall(s, { from: [-6, -4], to: [6, -4], rail: 1.5, high: 8, brick: D.brick, spots: D.spots, paint: D.paint, cream: D.rail })
wall(s, { from: [5.2, -4], to: [5.2, 6], rail: 1.5, high: 8, brick: D.brick, spots: D.spots, paint: D.side, cream: D.rail, seed: 4 })
s.face('#5a4468', [-6, 0, 6], [6, 0, 6], [6, 0, -4], [-6, 0, -4]).face(D.roof, [-6, 7.6, 6], [6, 7.6, 6], [6, 7.6, -4], [-6, 7.6, -4])
// Tall windows with the last of the light in them.
const sky = ['#ff9d6e', '#f9876f', '#d96f86', '#a95f97', '#7c579c']
for (const x of [1.25, 2.85, 4.45]) {
  const wide = 0.62
  sky.forEach((c, i) => glow.face(c, [x - wide, 2.2 + i * 0.66, -3.97], [x + wide, 2.2 + i * 0.66, -3.97], [x + wide, 2.86 + i * 0.66, -3.97], [x - wide, 2.86 + i * 0.66, -3.97]))
  for (const [a, b, c, d] of [[-wide - 0.07, wide + 0.07, 2.12, 2.2], [-wide - 0.07, wide + 0.07, 5.5, 5.58], [-wide - 0.07, -wide, 2.2, 5.5], [wide, wide + 0.07, 2.2, 5.5], [-0.03, 0.03, 2.2, 5.5], [-wide, wide, 3.3, 3.36], [-wide, wide, 4.4, 4.46]]) s.box([x + a, x + b, c, d, -3.99, -3.9], D.rail)
}
// Beams, and the struts that hold them.
for (const [y, z] of [[5.35, -2.4], [5.35, 1.2]]) {
  s.box([-6, 6, y, y + 0.2, z - 0.12, z + 0.12], D.beam).box([-6, 6, y + 1, y + 1.16, z - 0.1, z + 0.1], D.beam)
  for (let i = 0; i < 12; i++) s.bar([i - 6, i % 2 ? y + 1.05 : y + 0.15, z], [i - 5, i % 2 ? y + 0.15 : y + 1.05, z], 0.09, D.beam)
}
/** A string of flags that sags between two points. */
const FLAGS = ['#e4573f', '#f6cf4c', '#5fb87d', '#58a9dd', '#ee8fae', '#fbf3d8'], next = random(5)
const bunting = (a, b, sag, n, size) => {
  const p = u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u]
  for (let i = 0; i < n * 2; i++) s.bar(p(i / n / 2), p((i + 1) / n / 2), 0.012, '#d8cfe8')
  for (let i = 0; i < n; i++) { const l = p((i + 0.14) / n), r = p((i + 0.86) / n), t = (next() - 0.5) * 0.16; s.face(FLAGS[i % 6], l, r, [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2 - size, (l[2] + r[2]) / 2 + t]) }
}
bunting([-4.4, 5.2, 0.6], [4.9, 4.7, 0.2], 0.75, 22, 0.3); bunting([-0.5, 5.3, -2.3], [5.1, 4.6, -2.9], 0.5, 15, 0.28); bunting([0.2, 5.4, -1], [5.1, 3.6, 2.2], 0.45, 13, 0.27)

/** A paper lantern, 1 high: eight folded sides, brighter towards the light at the bottom, and a paper handle. */
const lantern = (hot, warm, cool) => {
  const g = new Shapes(), rings = [[0.17, -0.44], [0.36, -0.12], [0.37, 0.14], [0.19, 0.46]], paint = [hot, warm, cool], n = 10
  const p = (r, y, i) => { const a = i / n * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r] }
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) {
    const [r0, y0] = rings[k], [r1, y1] = rings[k + 1], tone = `#${paint[k].match(/\w\w/g).map(h => Math.round(parseInt(h, 16) * (i % 2 ? 0.9 : 1)).toString(16).padStart(2, '0')).join('')}`
    g.face(tone, p(r0, y0, i), p(r0, y0, i + 1), p(r1, y1, i + 1), p(r1, y1, i))
  }
  for (const [r, y] of [[0.18, -0.45], [0.2, 0.46]]) for (let i = 0; i < n; i++) g.bar(p(r, y, i), p(r, y, i + 1), 0.035, '#8c3f4d')
  g.face('#fff6cf', ...Array.from({ length: n }, (_, i) => p(0.16, -0.44, i)))
  return g.bar([-0.15, 0.46, 0], [0, 0.66, 0], 0.03, '#ffd9a0').bar([0.15, 0.46, 0], [0, 0.66, 0], 0.03, '#ffd9a0').mesh({ lit: false })
}
const orange = ['#fff0b0', '#ffc861', '#f98f45'], pink = ['#ffe9c2', '#ffb08a', '#ee6f82'], gold = ['#fffbd6', '#ffe07a', '#f6b13f']
const all = [[orange, [1.5, 2.72, 1.2], 0.13, 1.06], [pink, [3.35, 3.45, -0.6], -0.1, 0.78], [gold, [0.62, 4.05, -1.4], 0.08, 0.66], [orange, [0.2, 2.05, -1.8], 0.1, 0.5], [pink, [2.2, 3.3, -2.9], 0.05, 0.46]]
/** The fan: a sheet of paper in pleats, pinched at the bottom, and the breeze from it. */
const fan = new Shapes(), pleats = 16
for (let i = 0; i < pleats; i++) { const p = (k, r) => { const a = -1.15 + k / pleats * 2.3; return [Math.sin(a) * r, Math.cos(a) * r, k % 2 ? 0.07 * r : -0.07 * r] }; fan.face(i % 2 ? '#fff4da' : '#e8c9b4', p(i, 0.2), p(i + 1, 0.2), p(i + 1, 0.86), p(i, 0.86)).face(i % 2 ? '#ee6f82' : '#d0576f', p(i, 0.86), p(i + 1, 0.86), p(i + 1, 1), p(i, 1)) }
fan.bar([0, -0.42, 0], [0, 0.24, 0], 0.07, '#b57b46')
const breeze = [0, 1, 2].map(i => trail(Array.from({ length: 40 }, (_, k) => { const t = k / 39; return [2.3 - t * (0.42 + i * 0.1) - i * 0.03, 1.62 + i * 0.24 + t * 0.26 + Math.sin(t * 5 + i) * 0.035, 1.5] }), eye, 0.0017, 0.55))
const path = Array.from({ length: 60 }, (_, i) => { const t = i / 59; return [1.0 + Math.sin(t * 5.2) * 0.2 * (1 - t * 0.4) + 0.5 * t, 0.6 + 1.62 * t, 1.2] })

show({
  add: [s.mesh(), glow.mesh({ lit: false }), turned(fan.mesh(), [2.78, 1.42, 1.5], 0, -0.35, 0.8, 0.72), ...breeze, trail(path, eye, 0.002, 0.45), ...all.map(([c, at, tilt, k]) => turned(lantern(...c), at, 0, 0.3, tilt, k))],
  extra: all.map(([, [x, y, z], , k]) => { const l = new PointLight('#ffa95c', 9 * k * k, 0, 1.9); l.position.set(x, y - 0.1, z + 0.1); return l }),
  eye, look: [-0.1, 3.18, 0], fov: 44, sky: '#2c2450', sun: { from: [-3, 7, -6], at: [0, 2, 0], colour: '#ff9d7a', power: 0.5, wide: 8 }, air: ['#8f8fe0', '#c07a8a', 1.75],
})
