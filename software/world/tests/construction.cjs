const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
const { useVillage } = require('./village')
;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1060, height: 660 }, hasTouch: true })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await useVillage(p)
  await p.addInitScript(() => {
   let clock = 0
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 6)
  })
  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#hint:text("Select villagers")')
  // No enemies, so nobody raids the village while it is being built.
  await p.click('#soloBtn'); await p.click('#soloCountBar button[data-n="0"]')
  await p.selectOption('#soloMap', 'custom'); await p.click('#startSoloBtn')
  const hint = () => p.innerText('#hint')
  const tap = (x, y) => p.touchscreen.tap(x, y)
  const stock = k => p.evaluate(k => window.__oliveBay.stats[k], k)
  const waitStock = (k, n) => p.waitForFunction(([k, n]) => window.__oliveBay.stats[k] >= n, [k, n], { timeout: 75000 })

  // 5 villagers; the Town Center and two Houses hold 20
  assert.deepEqual(await p.evaluate(() => window.__oliveBay.pop), { used: 5, cap: 20 })

  // Unaffordable check
  await p.tap('#all'); await p.tap('#build'); await p.tap('#plan5')
  assert.match(await hint(), /Gather/)
  await p.tap('#build')

  // Gather wood and stone
  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 18 && o.x <= 25 && o.y >= 32 && o.y <= 39))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await waitStock('Wood', 340)

  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await waitStock('Stone', 100)

  const town = await p.evaluate(() => window.__oliveBay.cellToScreen(36, 36))
  // Unload at the Town Center, so no late delivery upsets the cost checks below.
  await p.mouse.click(town.x, town.y, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.workers.every(w => !w.cargo), null, { timeout: 30000 })

  // Build House (2x2 -> raises pop cap 20 -> 25), Farm (3x3), Lumber Camp (2x2), Barracks (4x4)
  for (const [id, name, gx, gy, wood, stoneCost] of [
   [5, 'House', 42, 36, 40, 0],
   [6, 'Farm', 31, 44, 60, 0],
   [11, 'Lumber Camp', 26, 31, 80, 0],
   [14, 'Barracks', 44, 43, 100, 20]
  ]) {
   await p.tap('#build'); await p.tap('#plan' + id)
   const w0 = await stock('Wood'), s0 = await stock('Stone')
   const tc = await p.evaluate(() => window.__oliveBay.cellToScreen(36, 36))
   await tap(tc.x, tc.y); await tap(tc.x, tc.y)
   assert.match(await hint(), /empty/)
   assert.equal(await stock('Wood'), w0)

   const pt = await p.evaluate(([gx, gy]) => window.__oliveBay.cellToScreen(gx, gy), [gx, gy])
   await tap(pt.x, pt.y)
   assert.match(await hint(), /again/)
   await tap(pt.x, pt.y)
   assert.equal(await stock('Wood'), w0 - wood)
   assert.equal(await stock('Stone'), s0 - stoneCost)
   await p.waitForFunction(() => !window.__oliveBay.objects.some(o => o.site), null, { timeout: 66000 })
   if (id === 11) {
    // Builders auto-chop after finishing a Lumber Camp; step them onto open ground so late wood drops don't skew the Barracks cost check.
    const open = await p.evaluate(() => window.__oliveBay.cellToScreen(40, 40))
    await p.mouse.click(open.x, open.y, { button: 'right' })
   }
  }

  // House raised pop cap to 25!
  assert.deepEqual(await p.evaluate(() => window.__oliveBay.pop), { used: 5, cap: 25 })

  // Strict AoM Gatehouse check: CANNOT place on open grass!
  await p.tap('#build'); await p.tap('#plan12')
  const openGrass = await p.evaluate(() => window.__oliveBay.cellToScreen(39, 44))
  const wBefore = await stock('Wood'), sBefore = await stock('Stone')
  await tap(openGrass.x, openGrass.y); await tap(openGrass.x, openGrass.y)
  assert.match(await hint(), /5-tile wall/)
  assert.equal(await stock('Wood'), wBefore)
  assert.equal(await stock('Stone'), sBefore)
  await p.tap('#build') // cancel

  // Drag a 7-tile straight wall at x=42..48, y=49, then convert its middle 5 tiles into a Gatehouse!
  await p.tap('#build'); await p.tap('#plan13')
  const wStart = await p.evaluate(() => window.__oliveBay.cellToScreen(42, 49))
  const wEnd = await p.evaluate(() => window.__oliveBay.cellToScreen(48, 49))
  await p.mouse.move(wStart.x, wStart.y); await p.mouse.down()
  await p.mouse.move(wEnd.x, wEnd.y, { steps: 8 }); await p.mouse.up()
  await p.waitForFunction(() => !window.__oliveBay.objects.some(o => o.site), null, { timeout: 60000 })

  await p.tap('#build'); await p.tap('#plan12')
  const midWall = await p.evaluate(() => window.__oliveBay.cellToScreen(45, 49))
  await tap(midWall.x, midWall.y)
  assert.match(await hint(), /convert 5 walls/)
  await tap(midWall.x, midWall.y)
  await p.waitForFunction(() => !window.__oliveBay.objects.some(o => o.site), null, { timeout: 60000 })
  const convertedGate = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 12 && o.x === 43 && o.y === 49))
  assert(convertedGate, 'Gatehouse should cleanly replace the 5 straight wall tiles')

  // Harvest newly built Farm for Food
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.x === 30 && o.y === 43))
  await p.mouse.click(farm.sx, farm.sy, { button: 'right' })
  await waitStock('Food', 10)
  console.log('Construction + Pop + Strict AoM Gate passed:', await p.innerText('#stats'))
  assert.deepEqual(errors, [])
 } finally { await browser.close() }
})()
