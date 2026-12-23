// Draws public/assets/ui/logo.svg and brand/icon.svg from the same lantern: node brand/make.mjs
import { writeFileSync } from 'node:fs'
const CREAM = '#fff8e8', PAGE = '#3d3270'
const line = (...p) => 'M' + p.map(([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`).join('L')
/** Moves, scales and turns a drawing's points. */
const at = (x, y, k = 1, turn = 0) => (...p) => p.map(([a, b]) => [x + (a * Math.cos(turn) - b * Math.sin(turn)) * k, y + (a * Math.sin(turn) + b * Math.cos(turn)) * k])
// Letters folded out of one long strip, on a grid from 0 to 1, as in Whoosh and Crumple Zone.
const LETTERS = {
  L: [54, [[0, 0], [0, 1], [1, 1]]],
  A: [84, [[0, 1], [0.5, 0], [1, 1]], [[0.12, 0.76], [0.78, 0.56]]],
  N: [66, [[0, 1], [0, 0], [1, 1], [1, 0]]],
  T: [72, [[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]],
  E: [56, [[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0.5], [0.82, 0.5]]],
  R: [66, [[0, 1], [0, 0], [0.7, 0], [1, 0.26], [0.7, 0.54], [0, 0.54]], [[0.46, 0.54], [1, 1]]],
}
/** A word that fills a width exactly. */
const word = (text, x, y, wide, high, gap) => {
  const k = (wide - gap * (text.length - 1)) / [...text].reduce((n, c) => n + LETTERS[c][0], 0)
  return [...text].map(c => { const [w, ...lines] = LETTERS[c], d = lines.map(l => line(...l.map(([a, b]) => [x + a * w * k, y + b * high]))).join(''); x += w * k + gap; return d }).join('')
}
/** A paper lantern, 100 wide and 140 high: a hoop at each end, the folds that run between them, and a strip of paper for a handle. */
const lantern = (place, few = false) => {
  const rib = u => line(...place([u * 26, -70], [u * 50, -24], [u * 50, 14], [u * 24, 62]))
  return line(...place([-26, -70], [26, -70])) + line(...place([-18, -70], [0, -94], [18, -70])) + line(...place([-24, 62], [24, 62])) + rib(-1) + rib(1) + (few ? rib(0) : rib(-0.36) + rib(0.36)) + line(...place([-50, -24], [50, -24])) + line(...place([-50, 14], [50, 14]))
}
const WIDE = 800, HIGH = 330
const letters = word('LANTERN', 22, 206, 756, 102, 28)
const mark = lantern(at(676, 104, 1.02, 0.12))
// The way it floated: wandering up past the bunting.
const trail = 'M40 158C150 96 220 176 330 128S500 66 590 96'
const icon = lantern(at(256, 274, 2.6), true)
writeFileSync(new URL('../public/assets/ui/logo.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDE} ${HIGH}" width="${WIDE}" height="${HIGH}"><g fill="none" stroke="${CREAM}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><path d="${letters}"/><path stroke-width="8" d="${mark}"/><path d="${trail}" stroke-dasharray="1 24"/></g></svg>\n`)
writeFileSync(new URL('icon.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="${PAGE}" d="M0 0h512v512H0z"/><path fill="none" stroke="${CREAM}" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" d="${icon}"/></svg>\n`)
