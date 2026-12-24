import { CanvasTexture, SRGBColorSpace } from 'three'
import { mulberry32 } from '../sim/Noise.ts'

/** A sheet of A4 on its side, in millimetres. */
const WIDE = 297
const HIGH = 210
/** Pixels for each millimetre of paper. */
const DOTS = 5
type Pen = CanvasRenderingContext2D

const WHITE = '#fbf9f2'
/** `ink` is the colour in the chooser, where it has one. */
export const PAPERS = {
  lined: { name: 'Lined' }, graph: { name: 'Graph' }, news: { name: 'Newspaper' },
  red: { name: 'Red', ink: '#e4573f' }, orange: { name: 'Orange', ink: '#f39a3b' }, yellow: { name: 'Yellow', ink: '#f6cf4c' },
  green: { name: 'Green', ink: '#5fb87d' }, blue: { name: 'Blue', ink: '#58a9dd' }, pink: { name: 'Pink', ink: '#ee8fae' },
} satisfies Record<string, { name: string; ink?: string }>
export type PaperId = keyof typeof PAPERS
export const PAPER_IDS = Object.keys(PAPERS) as PaperId[]

function line(pen: Pen, x0: number, y0: number, x1: number, y1: number, colour: string, width: number) {
  pen.strokeStyle = colour; pen.lineWidth = width
  pen.beginPath(); pen.moveTo(x0, y0); pen.lineTo(x1, y1); pen.stroke()
}
function lined(pen: Pen) {
  for (let y = 26; y < HIGH - 6; y += 8) line(pen, 0, y, WIDE, y, '#9cc4e4', 0.4)
  line(pen, 26, 0, 26, HIGH, '#ec8d8d', 0.5)
  pen.fillStyle = '#c9c4b6'
  for (const y of [32, 105, 178]) { pen.beginPath(); pen.arc(11, y, 3, 0, 7); pen.fill() }
}
function graph(pen: Pen) {
  for (let i = 0; i * 5 <= WIDE; i++) {
    const strong = i % 10 === 0, colour = strong ? '#7fbf9c' : '#b9dcc8', width = strong ? 0.45 : 0.28
    line(pen, i * 5 + 1, 0, i * 5 + 1, HIGH, colour, width)
    if (i * 5 <= HIGH) line(pen, 0, i * 5, WIDE, i * 5, colour, width)
  }
}

const STORIES = [
  'Witnesses in the assembly hall described a soft orange glow on Tuesday, then a green one, and then a long silence from the caretaker, who had only come in to turn off the lights.',
  'It went up beautifully, said a spokesperson for the paper, which began the day as a shopping list. It has no plans to come down before supper.',
  'Experts advise a light touch. Tap it on the left, they explain, and it will go right, which is also how most of our meetings work.',
  'The bunting has been up since the summer fair and is said to be enjoying the company. Nobody can remember who has the ladder.',
  'Outlook: dusk, all evening, with warm patches near the lanterns. Visibility improving. Chance of another lantern, one hundred per cent.',
]
function news(pen: Pen, wide: number) {
  const portrait = wide < WIDE
  const serif = 'Georgia, "Times New Roman", serif', ink = '#3d3a36', random = mulberry32(4)
  const text = (words: string, x: number, y: number, size: number, style = '') => { pen.font = `${style} ${size}px ${serif}`; pen.fillText(words, x, y) }
  /** Fills a column with stories, and returns nothing: it stops at the bottom. */
  const column = (x: number, top: number, bottom: number, width: number) => {
    pen.font = `2.5px ${serif}`; pen.textAlign = 'left'
    let y = top
    while (y < bottom) {
      const words = STORIES[Math.floor(random() * STORIES.length)]!.split(' ')
      let row = '  '
      for (const word of words) {
        if (pen.measureText(row + word).width > width) { if (y < bottom) pen.fillText(row, x, y); y += 3.3; row = '' }
        row += word + ' '
      }
      if (y < bottom) pen.fillText(row, x, y)
      y += 3.3
    }
  }
  pen.fillStyle = ink; pen.textAlign = 'center'
  text('The Daily Glow', wide / 2, 21, portrait ? 19 : 20, 'bold')
  line(pen, 10, 26, wide - 10, 26, ink, 0.6); line(pen, 10, 32, wide - 10, 32, ink, 0.3)
  text('Dusk edition  ·  Free to anyone who can light it', wide / 2, 30.3, 2.8, 'italic')
  // From here down to the weather is what shows on a lantern.
  text('Lantern refuses to land', wide / 2, 51, portrait ? 15 : 18, 'bold')
  text('“It’s in no hurry,” says hall', wide / 2, 60, 6.5, 'italic')
  // A picture made of dots: a lantern, glowing in the dark.
  const left = portrait ? 10 : wide / 2 - 61, right = left + 122, top = 67, bottom = 147
  for (let y = top; y < bottom; y += 1.5) for (let x = left + (Math.round(y / 1.5) % 2) * 0.75; x < right; x += 1.5) {
    const u = Math.abs(x - left - 61), v = y - top - 40, half = 25 - Math.max(0, Math.abs(v) - 8) * 0.62, body = Math.abs(v) < 28 && u < half
    const fold = body && (Math.abs(u - half * 0.36) < 0.9 || Math.abs(Math.abs(v) - 9) < 0.8), away = Math.hypot(u, v)
    const tone = fold ? 0.5 : body ? 0.03 + Math.max(0, -v) * 0.006 : Math.min(0.92, 0.25 + away * 0.011)
    pen.beginPath(); pen.arc(x, y, 0.82 * Math.sqrt(tone), 0, 7); pen.fill()
  }
  if (portrait) {
    column(138, 70, 147, 60)
    for (let i = 0; i < 3; i++) column(10 + i * 65, 156, 218, 60)
    line(pen, 10, 222, wide - 10, 222, ink, 0.4)
    pen.textAlign = 'left'
    text('Weather: cool, with a nice glow', 10, 231, 7.5, 'bold')
    for (let i = 0; i < 3; i++) column(10 + i * 65, 238, 290, 60)
    return
  }
  for (const x of [10, 49, 215, 254]) column(x, 70, 147, 33)
  line(pen, 10, 152, wide - 10, 152, ink, 0.4)
  pen.textAlign = 'left'
  text('Weather: cool, with a nice glow', 10, 161, 7.5, 'bold')
  for (let i = 0; i < 5; i++) column(10 + i * 56.5, 169, 203, 51)
}

/** Draws a sheet, with its top edge at the top. */
function draw(id: PaperId, wide = WIDE, high = HIGH) {
  const canvas = document.createElement('canvas')
  canvas.width = wide * DOTS; canvas.height = high * DOTS
  const pen = canvas.getContext('2d')!, paper = PAPERS[id]
  pen.scale(DOTS, DOTS)
  pen.fillStyle = id === 'news' ? '#e6e0d2' : 'ink' in paper ? paper.ink : WHITE
  pen.fillRect(0, 0, wide, high)
  if (id === 'lined') lined(pen)
  if (id === 'graph') graph(pen)
  if (id === 'news') news(pen, wide)
  // Faint fibres, so that plain paper isn't flat colour.
  const random = mulberry32(6)
  for (let i = 0; i < 2600; i++) {
    const x = random() * wide, y = random() * high, a = random() * 7, l = 0.5 + random() * 2
    line(pen, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, random() < 0.5 ? 'rgb(255 255 255 / 0.16)' : 'rgb(70 50 20 / 0.05)', 0.22)
  }
  return canvas
}

/** The website uses a portrait front page. The game needs landscape sheets for folding. */
export function newspaper() {
  return draw('news', HIGH, WIDE)
}

const drawn = new Map<PaperId, HTMLCanvasElement>(), maps = new Map<PaperId, CanvasTexture>()
export function sheet(id: PaperId) {
  if (!drawn.has(id)) drawn.set(id, draw(id))
  return drawn.get(id)!
}
/** Every lantern in the same paper shares this. */
export function texture(id: PaperId) {
  if (!maps.has(id)) {
    const map = new CanvasTexture(sheet(id))
    map.colorSpace = SRGBColorSpace; map.anisotropy = 8
    maps.set(id, map)
  }
  return maps.get(id)!
}
