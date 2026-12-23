import { lerp } from './Noise.ts'

export type Vec = [number, number, number]
/** A lantern, in metres and seconds. */
export interface Shape {
  name: string
  about: string
  /** How many panels go round it, and how wide it is at each height: [radius, height], from the bottom edge of the sheet to the top. */
  sides: number
  rings: [number, number][]
  /** How far every second fold is pulled in, which makes a star. */
  pull?: number
  /** It hangs on its side, so that the star faces you. */
  turned?: boolean
  /** Half the handle's width, and the height it starts from. A star has none. */
  handle?: [number, number]
  /** How fast it climbs when it's warm, how fast it sinks when it isn't, and how soon the air stops it. */
  climb: number
  sink: number
  drag: number
}

export const SHAPES = {
  barrel: { name: 'Barrel', about: 'Floats highest', sides: 10, rings: [[0.1, -0.26], [0.215, -0.08], [0.22, 0.08], [0.115, 0.26]], handle: [0.11, 0.26], climb: 1.05, sink: 0.1, drag: 0.7 },
  box: { name: 'Box', about: 'Stays up longest', sides: 4, rings: [[0.18, -0.26], [0.245, 0.13], [0.09, 0.25]], handle: [0.06, 0.25], climb: 0.85, sink: 0.065, drag: 0.85 },
  star: { name: 'Star', about: 'Drifts furthest', sides: 10, pull: 0.42, turned: true, rings: [[0.02, -0.1], [0.32, 0], [0.02, 0.1]], climb: 0.9, sink: 0.11, drag: 0.45 },
} satisfies Record<string, Shape>
export type ShapeId = keyof typeof SHAPES
export const SHAPE_IDS = Object.keys(SHAPES) as ShapeId[]

/** The flat sheet that every lantern starts as, on its side. The hem along the top and the bottom ends up folded away inside. */
export const SHEET = { wide: 1.36, high: 0.96, hem: 0.17 }
/** How far each part of the building has got, from 0 to 1: standing the sheet up, rolling it into a tube, and giving that its shape. */
export interface Built { up: number; roll: number; form: number }
export const FLAT: Built = { up: 0, roll: 0, form: 0 }
export const DONE: Built = { up: 1, roll: 1, form: 1 }

/** Where the paper is folded across: [radius, height, how far up the flat sheet]. */
export function folds({ rings }: Shape): [number, number, number][] {
  const { high, hem } = SHEET, last = rings.length - 1, tuck = ([r, y]: [number, number], at: number): [number, number, number] => [r * 0.9, y / 2, at]
  return [tuck(rings[0]!, 0), ...rings.map(([r, y], j): [number, number, number] => [r, y, hem + j / last * (high - hem * 2)]), tuck(rings[last]!, high)]
}
/**
 * Every corner of the paper, part way through being built: `sides + 1` of them for each fold. x is to the right, y up and z towards you,
 * and the front panel faces you. One routine does it for every shape.
 */
export function corners(shape: Shape, { up, roll, form }: Built): Vec[][] {
  const { sides, pull = 1, turned = false } = shape, each = SHEET.wide / sides, bend = Math.PI * 2 / sides, flat: [number, number][] = []
  // Rolled like a row of hinges, with the ends going away from you.
  let x = 0, z = 0
  for (let i = 0; i <= sides; i++) {
    flat.push([x, z])
    const a = (i - (sides - 1) / 2) * bend * roll
    x += Math.cos(a) * each; z -= Math.sin(a) * each
  }
  const middle = [0, 1].map(k => flat.slice(0, sides).reduce((sum, p, i) => sum + p[k]! + flat[i + 1]![k]!, 0) / sides / 2) as [number, number]
  const tip = -Math.PI / 2 * Math.max(1 - up, turned ? form : 0), c = Math.cos(tip), s = Math.sin(tip)
  return folds(shape).map(([radius, height, along]) => flat.map((p, i): Vec => {
    const k = i - sides / 2, a = k * bend, r = radius * (k % 2 ? pull : 1)
    const px = lerp(p[0] - middle[0], Math.sin(a) * r, form), py = lerp(along - SHEET.high / 2, height, form), pz = lerp(p[1] - middle[1], Math.cos(a) * r, form)
    return [px, py * c - pz * s, py * s + pz * c]
  }))
}
