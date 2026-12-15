const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
const SCRATCH = 'C:/Users/sdaddy/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/1c8d4a59-815f-4d0d-806b-6f659a37dc9c/scratch'

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 760 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(() => {
   let clock = 0
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 80), 6)
  })
  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#hint:text("Select villagers")')

  const waitStock = (k, n) => p.waitForFunction(([k, n]) => window.__oliveBay.stats[k] >= n, [k, n], { timeout: 30000 })

  // 1. Gather Food, Wood, Stone, Gold so we can train Villager + build Barracks + train Hoplite/Toxotes/Hippeus!
  await p.click('#all')
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.x === 26))
  await p.mouse.click(farm.sx, farm.sy, { button: 'right' })
  await waitStock('Food', 180)

  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 18 && o.x <= 25 && o.y >= 32 && o.y <= 39))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await waitStock('Wood', 160)

  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await waitStock('Stone', 30)

  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 49))
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await waitStock('Gold', 150)

  // 2. Left-click Town Center -> Set Rally Point onto Gold -> Train 1 Villager!
  const tc = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0))
  await p.mouse.click(tc.sx, tc.sy)
  assert.match(await p.innerText('#hint'), /Town Center/)
  await p.mouse.click(gold.sx, gold.sy, { button: 'right' })
  assert.match(await p.innerText('#hint'), /Rally point set to Gold/)
  await p.click('#train_villager')
  await p.waitForTimeout(100)
  await p.screenshot({ path: SCRATCH + '/bay_economy_train.png' })
  await p.waitForFunction(() => window.__oliveBay.workers.length === 11, null, { timeout: 15000 })
  console.log('1. Villager trained with Rally Point! Pop:', await p.evaluate(() => window.__oliveBay.pop))

  // 3. Build Barracks (4x4) and watch Fuel-Gauge construction fill-up!
  await p.click('#all')
  await p.click('#build'); await p.click('#plan14')
  const bSpot = await p.evaluate(() => window.__oliveBay.cellToScreen(43, 39))
  await p.mouse.click(bSpot.x, bSpot.y)
  await p.waitForFunction(() => !window.__oliveBay.objects.some(o => o.site), null, { timeout: 20000 })

  // 4. Select Barracks and train Hoplite (infantry), Toxotes (ranged), Hippeus (cavalry)!
  const bar = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 14 && o.team === 0))
  await p.mouse.click(bar.sx, bar.sy)
  await p.click('#train_infantry')
  await p.click('#train_ranged')
  await p.click('#train_cavalry')
  await p.waitForFunction(() => {
   const us = window.__oliveBay.units.filter(u => u.team === 0)
   return us.some(u => u.kind === 'infantry') && us.some(u => u.kind === 'ranged') && us.some(u => u.kind === 'cavalry')
  }, null, { timeout: 25000 })
  await p.waitForTimeout(150)
  await p.screenshot({ path: SCRATCH + '/bay_barracks_units.png' })
  console.log('2. Trained Hoplite, Toxotes, and Hippeus!')

  // 5. March Blue army to engage Red garrison near the Northeast Red Outpost and verify Fuel-Gauge HP drain!
  await p.click('#all')
  await p.evaluate(() => window.__oliveBay.focusCell(55, 19))
  await p.waitForTimeout(100)
  const redGuard = await p.evaluate(() => window.__oliveBay.units.find(u => u.team === 1))
  await p.mouse.click(redGuard.sx, redGuard.sy, { button: 'right' })

  // Wait for active combat (at least one unit takes damage -> fuel gauge drains!)
  await p.waitForFunction(() => window.__oliveBay.units.some(u => u.hp < u.maxHp), null, { timeout: 25000 })
  await p.waitForTimeout(350)
  await p.screenshot({ path: SCRATCH + '/bay_combat_fuel.png' })
  const damaged = await p.evaluate(() => window.__oliveBay.units.filter(u => u.hp < u.maxHp).map(u => ({ team: u.team, kind: u.kind, hp: u.hp, maxHp: u.maxHp })))
  console.log('3. Live combat with Fuel-Gauge HP drain verified:', damaged)
  assert(damaged.length >= 1, 'Expected units taking damage during combat')

  assert.deepEqual(errors, [])
  console.log('ALL ECONOMY, TRAINING, STRICT GATE & COMBAT TESTS PASSED!')
 } finally { await browser.close() }
})()
