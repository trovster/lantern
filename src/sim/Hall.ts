/** The assembly hall, in metres. x runs along it to the stage, z across it from the windows, and y up. The middle of the floor is 0. */
export const HALL = { long: 12, wide: 10, high: 6.4, /** As high as a lantern goes, handle and all. */ rafters: 5.2 }
/** Where lanterns are made. */
export const START = { x: -0.9, z: 0.3 }
/** You stand on this ring, inside the walls, looking across the middle. */
export const EYE = { x: 5.3, y: 1.7, z: 4.3 }

/** [x from, x to, y from, y to, z from, z to] */
export type Box = [number, number, number, number, number, number]
export type Prop = 'stage' | 'piano' | 'chairs'
export const SOLIDS: { prop: Prop; box: Box }[] = [
  { prop: 'stage', box: [4.2, 6, 0, 0.8, -3.6, 3.6] },
  { prop: 'piano', box: [1.5, 3, 0, 1.25, 4.35, 5] },
  ...[-4.6, -3.9, -3.2].map(x => ({ prop: 'chairs' as const, box: [x, x + 0.5, 0, 1.2, 4.35, 4.9] as Box })),
]
/** The windows are all in the wall at z = -5. */
export const WINDOWS = [-4.3, -1.5, 1.3, 4.1].map(x => ({ from: x - 0.85, to: x + 0.85 }))
export const SILL = 2.1
export const LINTEL = 4.7
