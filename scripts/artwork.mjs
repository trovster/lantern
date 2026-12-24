// Remakes the icons, brand/splash.webp and the social card: npm run artwork. See docs/artwork.md.
// It starts its own dev server, and needs Playwright's headless Chromium, or Chrome (or set CHROME_BIN).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'

const ROOT = resolve(import.meta.dirname, '..')
const cache = join(homedir(), 'Library/Caches/ms-playwright')
const BIN = [process.env.CHROME_BIN, ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell-')).map(d => join(cache, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell')) : []), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p))
if (!BIN) throw new Error('No Chrome found: set CHROME_BIN')
const work = mkdtempSync(join(tmpdir(), 'artwork-')), portFile = join(work, 'chrome/DevToolsActivePort')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const read = file => readFileSync(join(ROOT, file), 'utf8')
const dataUrl = (type, text) => `data:${type};base64,${Buffer.from(text).toString('base64')}`

// No reloading: the page must hold still even if someone is editing the game.
const server = await createServer({ root: ROOT, cacheDir: join(work, 'vite'), logLevel: 'error', server: { host: '127.0.0.1', port: 5390, hmr: false, watch: null } })
let chrome
try {
  await server.listen()
  const URL_ = server.resolvedUrls.local[0]
  chrome = spawn(BIN, ['--headless', '--remote-debugging-port=0', `--user-data-dir=${join(work, 'chrome')}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' })
  for (let t = 0; !existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n'); t++) {
    if (t > 100) throw new Error('Chrome did not start')
    await sleep(100)
  }
  const target = (await (await fetch(`http://127.0.0.1:${readFileSync(portFile, 'utf8').split('\n')[0]}/json/list`)).json()).find(t => t.type === 'page')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0
  const pending = new Map()
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data), call = pending.get(msg.id)
    if (!call) return
    pending.delete(msg.id); msg.error ? call.rej(new Error(msg.error.message)) : call.res(msg.result)
  }
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })) })
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const open = async (url, width, height) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await send('Page.navigate', { url })
    await sleep(500)
  }
  const save = (file, base64) => {
    const bytes = Buffer.from(base64, 'base64')
    mkdirSync(join(ROOT, file, '..'), { recursive: true }); writeFileSync(join(ROOT, file), bytes)
    console.log(`${file}  ${Math.round(bytes.length / 1024)} KB`)
  }
  const shot = async (options = {}) => (await send('Page.captureScreenshot', { format: 'png', ...options })).data
  if (process.argv.includes('--newspaper')) {
    // Use the game's flat canvas without loading its scene.
    await open(`${URL_}src/game/Papers.ts`, 1050, 1485)
    const webp = await run(`(async () => {
      const { newspaper } = await import('/src/game/Papers.ts')
      const canvas = newspaper()
      if (canvas.width !== 1050 || canvas.height !== 1485) throw new Error('Expected a 1050 × 1485 portrait newspaper')
      return canvas.toDataURL('image/webp', 0.94).split(',')[1]
    })()`)
    save('brand/newspaper.webp', webp)
  } else {
    await send('Page.enable')

    // 1. Icons, square and full-bleed: iOS and Android cut their own corners.
    const icon = dataUrl('image/svg+xml', read('brand/icon.svg')), logo = dataUrl('image/svg+xml', read('public/assets/ui/logo.svg'))
    for (const [name, size] of [['favicon-32', 32], ['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) {
      await open(dataUrl('text/html', `<body style="margin:0"><img src="${icon}" style="display:block;width:100vw">`), size, size)
      save(`public/assets/ui/${name}.png`, await shot())
    }

    // 2. The loading screen's logo as pixels, for the launch images: as wide as an iPhone needs it (420 px at 3x).
    save('brand/splash.webp', (await run(`(async () => {
      const image = new Image(); image.src = '${dataUrl('image/svg+xml', read('brand/splash.svg'))}'; await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: 1260, height: 633 })
      canvas.getContext('2d').drawImage(image, 0, 0, 1260, 633)
      return canvas.toDataURL('image/webp', 0.92)
    })()`)).split(',')[1])

    // 3. The social card: a few lanterns, under the bunting. Time only passes when the script says so, so it comes out the same every time.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0' })
    await open(`${URL_}?lanterns=6`, 1200, 630)
    for (let t = 0; !(await run('!!window.game')); t++) {
      if (t > 300) throw new Error('The game did not load')
      await sleep(100)
    }
    await run(`(async () => {
      document.querySelectorAll('#app > :not(#hall), #splash').forEach(e => e.style.display = 'none')
      game.ratio = 2; game.resize() // Twice the pixels, for smooth edges.
      const V = game.camera.position.constructor, eye = [-3.1, 1.9, 3.4]
      game.inside = () => ({ eye: new V(...eye), at: new V(0.2, 3.05, -1.4), fov: 52, dx: 0, dy: 0 })
      // Red barrel, blue box, newspaper star, green barrel, graph box, yellow star. The stars face you.
      const at = [[-1.05, 2.42, 1.3], [2.6, 4.15, -2.2], [2.1, 1.35, 0.1], [0.5, 1.5, -2.6], [3.9, 2.5, -1.6], [0.95, 3.35, 0.2]]
      game.play.step = () => {}
      game.play.lanterns.forEach((l, i) => { const [x, y, z] = at[i], turn = Math.atan2(eye[0] - x, eye[2] - z) + 0.25; Object.assign(l, { x, y, z, turn, u: 0, w: 0, was: { x, y, z, turn } }) })
      for (let i = 0; i < 40; i++) game.frame(game.last + 1000 / 60)
      const image = new Image(); image.src = '${logo}'
      image.style.cssText = 'position:absolute;left:46px;top:136px;width:540px;filter:drop-shadow(0 3px 18px rgb(24 16 52 / 0.8))'
      const line = Object.assign(document.createElement('p'), { textContent: 'Let there be flight.' })
      line.style.cssText = 'position:absolute;left:46px;top:372px;width:540px;text-align:center;font-size:44px;font-weight:600;text-shadow:0 2px 16px rgb(24 16 52 / 0.9)'
      const shade = document.createElement('div')
      shade.style.cssText = 'position:absolute;inset:0;background:linear-gradient(90deg, rgb(38 28 84 / 0.82), rgb(38 28 84 / 0.6) 36%, transparent 58%)'
      game.root.append(shade, image, line)
      await image.decode()
    })()`)
    await sleep(300)
    save('public/assets/img/og-image.jpg', await shot({ format: 'jpeg', quality: 88 }))
  }
  ws.close()
} finally {
  chrome?.kill('SIGKILL')
  await server.close()
  rmSync(work, { recursive: true, force: true, maxRetries: 4 })
}
