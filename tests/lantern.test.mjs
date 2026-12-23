import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [L, H, S, N] } = await modules(['sim/Lantern', 'sim/Hall', 'sim/Shapes', 'sim/Noise'])
after(() => server.close())
const { Play, STEP, MOST, SIZE, FOOT, BUILD, BED } = L, { HALL, SOLIDS, START } = H, { SHAPES, SHAPE_IDS } = S
const each = (name, run) => { for (const id of SHAPE_IDS) test(`${name}: ${id}`, () => run(id)) }
/** Runs until it's resting. */
const land = (play, l, most = 120) => { let t = 0, top = 0, fast = 0; do { play.step(); t += STEP; top = Math.max(top, l.y); fast = Math.min(fast, l.v) } while (l.state !== 'resting' && t < most); return { t, top, fast } }

each('lit, it rises by itself and takes its time coming down', id => {
  const play = new Play(), l = play.light(id), { t, top, fast } = land(play, l)
  assert.ok(top > 2.5 && top < HALL.rafters - FOOT, `${top.toFixed(1)} m`)
  assert.ok(t > 25 && t < 60, `${t.toFixed(0)} s`)
  assert.ok(fast > -0.12, `${fast.toFixed(2)} m/s`)
})
each('a push lifts it and sends it that way, whatever it was doing', id => {
  for (const state of ['floating', 'falling', 'resting']) {
    const play = new Play(), l = play.light(id, { x: 0, z: 0 })
    Object.assign(l, { warm: 0, y: state === 'resting' ? FOOT : 2, state })
    const from = l.y
    play.push(l, -1, 0)
    for (let t = 0; t < 4; t += STEP) play.step()
    assert.ok(l.y > from + 0.7, `${state}: ${(l.y - from).toFixed(2)} m up`)
    assert.ok(l.x < -1.4 && Math.abs(l.z) < 0.01, `${state}: ${l.x.toFixed(2)} m along`)
    assert.equal(l.state, 'floating')
  }
})
each('a wall makes it fall, gently, and a push catches it', id => {
  const play = new Play(), l = play.light(id, { x: 0, z: -4 })
  Object.assign(l, { y: 3, warm: 0 })
  play.push(l, 0, -1); l.warm = 0
  for (let t = 0; l.state !== 'falling' && t < 5; t += STEP) play.step()
  assert.equal(l.state, 'falling'); assert.deepEqual(play.read().map(n => n.type), ['push', 'wall'])
  // Even a push straight at the wall it has just hit, which is what a tap on the far wall is.
  const y = l.y, caught = new Play(), c = caught.light(id); Object.assign(c, structuredClone(l)); caught.push(c, 0, -1)
  for (let i = 0; i < 180; i++) caught.step()
  assert.equal(c.state, 'floating'); assert.ok(c.y > y + 0.5 && c.z > l.z + 0.5, `caught at ${c.y.toFixed(1)} m`)
  const { t, fast } = land(play, l)
  assert.ok(t > y / 0.35 && t < y / SHAPES[id].sink * 0.75, `${t.toFixed(1)} s from ${y.toFixed(1)} m`)
  assert.ok(fast > -0.35, `${fast.toFixed(2)} m/s`)
  Object.assign(l, { y: 2, state: 'falling' }); play.push(l, 0, 0.5)
  for (let i = 0; i < 120; i++) play.step()
  assert.equal(l.state, 'floating'); assert.ok(l.y > 2)
})
test('drifting slowly along a wall is not hitting it', () => {
  const play = new Play(), l = play.light('box', { x: 0, z: -HALL.wide / 2 + SIZE + 0.02 })
  Object.assign(l, { y: 3, u: 1, w: -0.1 })
  for (let i = 0; i < 120; i++) play.step()
  assert.equal(l.state, 'floating')
})
test('it comes to rest on the stage as well as the floor', () => {
  const play = new Play(), l = play.light('barrel', { x: 5, z: 0 })
  Object.assign(l, { y: 2, warm: 0 }); land(play, l)
  assert.ok(Math.abs(l.y - 0.8 - FOOT) < 0.01, `${l.y}`)
})
test('twelve lanterns tapped at random for ten minutes stay in the hall and out of the furniture', () => {
  const play = new Play(), random = N.mulberry32(7), you = { x: -3.4, y: 1.7, z: 3.3 }
  for (let i = 0; i < MOST; i++) play.light(SHAPE_IDS[i % 3], { x: random() * 8 - 4, z: random() * 6 - 3 })
  const seen = new Set()
  for (let i = 0; i < 600 / STEP; i++) {
    if (random() < 0.02) { const a = random() * 7; play.push(play.lanterns[Math.floor(random() * MOST)], Math.cos(a), Math.sin(a)) }
    play.step([you])
    for (const n of play.read()) seen.add(n.type)
    for (const l of play.lanterns) {
      assert.ok(Math.abs(l.x) <= HALL.long / 2 - SIZE + 1e-6 && Math.abs(l.z) <= HALL.wide / 2 - SIZE + 1e-6 && l.y >= FOOT - 1e-6 && l.y <= HALL.rafters - FOOT, `${l.x} ${l.y} ${l.z}`)
      for (const { prop, box: [x0, x1, , y1, z0, z1] } of SOLIDS) assert.ok(!(l.x > x0 && l.x < x1 && l.z > z0 && l.z < z1 && l.y < y1), `inside the ${prop}`)
    }
  }
  assert.deepEqual([...seen].sort(), ['land', 'nudge', 'push', 'wall'])
})
test('lanterns make way for the one being made', () => {
  const play = new Play(), l = play.light('box', START)
  Object.assign(l, { warm: 0, state: 'resting' })
  for (let i = 0; i < 240; i++) play.step([], true)
  assert.ok(Math.hypot(l.x - START.x, l.z - START.z) > 0.9)
})
test('made as fast as the game allows, no two overlap, and none is in the way of the next', () => {
  for (const id of SHAPE_IDS) {
    const play = new Play()
    let time = 0
    const step = making => {
      play.step([], making); time += STEP
      play.lanterns.forEach((a, i) => {
        for (const b of play.lanterns.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > SIZE * 2 - 0.02, `${id}: overlap at ${time.toFixed(1)} s, ${Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z).toFixed(2)} m apart`)
      })
    }
    const inBed = l => l.y < BED.high - 1e-3 && Math.hypot(l.x - START.x, l.z - START.z) < BED.round - 1e-3
    for (let n = 0; n < MOST + 3; n++) {
      // Build is pressed at once, and waits for the last one to drift aside.
      let waited = 0
      while (!play.free) { step(true); assert.ok((waited += STEP) < 4, `${id}: still in the way of number ${n + 1}`) }
      play.room()
      for (let t = 0; t < BUILD; t += STEP) { step(true); assert.ok(!play.lanterns.some(inBed), `${id}: in the way while number ${n + 1} is built`) }
      play.light(id)
    }
    assert.equal(play.lanterns.length, MOST)
    for (let i = 0; i < 90 / STEP; i++) step(false)
  }
})
test('one that has come to rest where the next is made drifts aside, without jumping', () => {
  const play = new Play(), l = play.light('box')
  Object.assign(l, { warm: 0, state: 'resting' })
  for (let t = 0; !play.free; t += STEP) {
    const { x, z } = l
    play.step([], true)
    assert.ok(Math.hypot(l.x - x, l.z - z) < 0.02 && t < 4, `${t.toFixed(1)} s`)
  }
})
test('a thirteenth takes the place of the one that has rested longest, or the oldest', () => {
  const play = new Play()
  for (let i = 0; i < MOST; i++) play.light('box')
  const [first, second, third] = play.lanterns
  Object.assign(second, { state: 'resting', since: 5 }); Object.assign(third, { state: 'resting', since: 9 })
  assert.equal(play.room(), third); assert.equal(play.room(), undefined)
  second.state = 'floating'; play.light('box')
  assert.equal(play.room(), first)
})
each('it starts as one flat sheet and ends closed, at the right size', id => {
  const shape = SHAPES[id], flat = S.corners(shape, S.FLAT), done = S.corners(shape, S.DONE), rolled = S.corners(shape, { up: 1, roll: 1, form: 0 }), size = k => { const v = done.flat().map(p => p[k]); return Math.max(...v) - Math.min(...v) }
  assert.ok(flat.flat().every(p => Math.abs(p[1]) < 1e-9), 'flat')
  assert.ok(Math.abs(flat[0].at(-1)[0] - flat[0][0][0] - S.SHEET.wide) < 1e-9 && Math.abs(flat[0][0][2] - flat.at(-1)[0][2] - S.SHEET.high) < 1e-9, 'whole')
  for (const ring of [...rolled, ...done]) assert.ok(Math.hypot(...ring[0].map((v, k) => v - ring.at(-1)[k])) < 1e-9, 'closed')
  assert.ok(size(0) > 0.3 && size(0) < 0.65 && size(1) > 0.45 && size(1) < 0.65, `${size(0)} × ${size(1)}`)
  assert.ok(Math.abs(Math.min(...done.flat().map(p => p[1])) + FOOT) < 0.02, 'stands on its foot')
})
