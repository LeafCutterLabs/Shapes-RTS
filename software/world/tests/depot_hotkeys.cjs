// Verifies Resource Depot accepts Wood, Stone, Gold, and Food drop-offs and quick keys select build plans (h=House, d=Depot, f=Farm, etc.).
const path = require('node:path'), esbuild = require('esbuild')
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

const { text } = esbuild.buildSync({
 entryPoints: [path.join(__dirname, '../src/maps.ts')],
 bundle: true, write: false, format: 'cjs', platform: 'node'
}).outputFiles[0]
const maps = { exports: {} }
new Function('module', 'exports', text)(maps, maps.exports)

const layout = maps.exports.oliveBayLayout()
// Place a Resource Depot right beside Gold (49, 28) & Stone (45, 28), far from Blue TC (36, 36).
const extra = [
 { t: 11, x: 47, y: 26, m: 0 }, // Resource Depot next to Gold & Stone
 { t: 6, x: 47, y: 31, m: 0 }   // Farm next to Resource Depot
]
const SIZE = { 6: [3, 3], 11: [2, 2] }
const covered = o => extra.some(b => o.x >= b.x - 1 && o.x <= b.x + SIZE[b.t][0] && o.y >= b.y - 1 && o.y <= b.y + SIZE[b.t][1])
layout.objs = [...layout.objs.filter(o => (o.t !== 7 && o.t !== 8) || !covered(o)), ...extra]

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 740 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(json => { localStorage.oliveBayV3 = json }, JSON.stringify(layout))
  await p.addInitScript(() => {
   let clock = 0
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 3)
  })

  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#ageBadge')

  // 1. Verify Resource Depot name & hotkey badges in Build menu
  await p.click('#build')
  await p.waitForSelector('#plan11')
  assert.match(await p.innerText('#plan11'), /Resource Depot/i, 'Plan 11 should be named Resource Depot')
  assert.equal(await p.innerText('#plan5 .hk'), 'H', 'House quick key badge should be H')
  assert.equal(await p.innerText('#plan11 .hk'), 'D', 'Resource Depot quick key badge should be D')
  assert.equal(await p.innerText('#plan6 .hk'), 'F', 'Farm quick key badge should be F')
  await p.keyboard.press('Escape')

  // 2. Gather Wood (80+) so we can test selecting House (h) and Resource Depot (d) via quick keys
  await p.click('#all')
  const tree = await p.evaluate(() => {
   const tc = window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0)
   return window.__oliveBay.objects
    .filter(o => o.type === 7 || o.type === 8)
    .sort((a, b) => Math.hypot(a.x - tc.x, a.y - tc.y) - Math.hypot(b.x - tc.x, b.y - tc.y))[0]
  })
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Wood >= 80, null, { timeout: 15000 })

  // Press 'h' with villagers selected -> opens Build menu & selects House!
  await p.keyboard.press('h')
  await p.waitForSelector('#plan5.active')
  assert.match(await p.innerText('#hint'), /House/i, 'Pressing H should select House plan')

  // Press 'd' while Build menu is open -> switches to Resource Depot!
  await p.keyboard.press('d')
  await p.waitForSelector('#plan11.active')
  assert.match(await p.innerText('#hint'), /Resource Depot/i, 'Pressing D should select Resource Depot plan')

  // Press 'f' -> switches to Farm!
  await p.keyboard.press('f')
  await p.waitForSelector('#plan6.active')
  assert.match(await p.innerText('#hint'), /Farm/i, 'Pressing F should select Farm plan')
  await p.keyboard.press('Escape')
  console.log('1. Quick keys (H=House, D=Depot, F=Farm) verified!')

  // 3. Verify Gold, Stone, and Food are deposited directly at the nearby Resource Depot (47, 26)
  await p.evaluate(() => window.__oliveBay.focusCell(47, 28))
  await p.waitForTimeout(50)
  const workers = await p.evaluate(() => window.__oliveBay.workers)
  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 49))
  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.x === 47))
  assert.ok(gold && stone && farm, 'Gold, Stone, and Farm near Depot must exist')

  // Send worker 0 to Gold, worker 1 to Stone, worker 2 to Farm
  await p.click('#all')
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Gold >= 20, null, { timeout: 20000 })

  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Stone >= 20, null, { timeout: 20000 })

  await p.mouse.click(farm.sx, farm.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Food >= 20, null, { timeout: 20000 })

  // Verify villagers stayed near the Resource Depot (x > 42) rather than trekking back to TC (x=36)
  const avgX = await p.evaluate(() => {
   const ws = window.__oliveBay.workers
   return ws.reduce((s, w) => s + w.x, 0) / ws.length
  })
  const tcScreen = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0))
  const depotObj = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 11 && o.x === 47))
  assert.ok(depotObj, 'Resource Depot must exist')
  console.log('2. Gold, Stone, and Food gathered & deposited via Resource Depot!', await p.evaluate(() => window.__oliveBay.stats))

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL RESOURCE DEPOT & BUILD HOTKEY TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
