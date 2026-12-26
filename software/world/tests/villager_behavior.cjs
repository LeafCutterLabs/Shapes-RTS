const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
const { useVillage } = require('./village')

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  // ---- Part 1: Auto-gather after building a Farm and a Lumber Camp ----
  {
   const p = await browser.newPage({ viewport: { width: 1280, height: 740 }, hasTouch: true })
   const errors = []
   p.on('pageerror', e => errors.push(e.message))
   await useVillage(p)
   await p.addInitScript(() => {
    let clock = 0
    window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 6)
   })
   await p.goto('http://127.0.0.1:8788/')
   await p.waitForSelector('#hint:text("Select villagers")')
   // Peaceful 0-AI solo match
   await p.click('#soloBtn'); await p.click('#soloCountBar button[data-n="0"]')
   await p.selectOption('#soloMap', 'custom'); await p.click('#startSoloBtn')

   const tap = (x, y) => p.touchscreen.tap(x, y)
   const stock = k => p.evaluate(k => window.__oliveBay.stats[k], k)
   const waitStock = (k, n) => p.waitForFunction(([k, n]) => window.__oliveBay.stats[k] >= n, [k, n], { timeout: 60000 })

   // Gather enough wood for a Farm (60) + Lumber Camp (80)
   await p.tap('#all')
   const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 18 && o.x <= 25 && o.y >= 32 && o.y <= 39))
   await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
   await waitStock('Wood', 160)

   // Build a Farm — do NOT issue any gather command afterwards!
   await p.tap('#build'); await p.tap('#plan6')
   const farmPt = await p.evaluate(() => window.__oliveBay.cellToScreen(31, 44))
   await tap(farmPt.x, farmPt.y); await tap(farmPt.x, farmPt.y)
   await p.waitForFunction(() => !window.__oliveBay.objects.some(o => o.site), null, { timeout: 60000 })

   // Villagers who built the Farm should automatically start harvesting Food!
   await p.waitForFunction(() => window.__oliveBay.villagerCounts.Food >= 1, null, { timeout: 5000 })
   const foodBefore = await stock('Food')
   await waitStock('Food', foodBefore + 20)
   console.log('1. Post-build Farm auto-gather verified! Food:', await stock('Food'))

   // Now build a Lumber Camp near trees — do NOT issue any gather command afterwards!
   await p.tap('#all'); await p.tap('#build'); await p.tap('#plan11')
   const campPt = await p.evaluate(() => window.__oliveBay.cellToScreen(26, 31))
   await tap(campPt.x, campPt.y); await tap(campPt.x, campPt.y)
   await p.waitForFunction(() => !window.__oliveBay.objects.some(o => o.site), null, { timeout: 60000 })

   // Villagers who built the Lumber Camp should automatically start chopping nearby trees!
   await p.waitForFunction(() => window.__oliveBay.villagerCounts.Wood >= 1, null, { timeout: 5000 })
   const woodAfterCamp = await stock('Wood')
   await waitStock('Wood', woodAfterCamp + 20)
   console.log('2. Post-build Lumber Camp auto-gather verified! Wood:', await stock('Wood'))

   assert.deepEqual(errors, [])
   await p.close()
  }

  // ---- Part 2: Exhausted TC rally point -> villager meanders to find same resource ----
  {
   const p = await browser.newPage({ viewport: { width: 1280, height: 740 } })
   const errors = []
   p.on('pageerror', e => errors.push(e.message))

   // Build a clean map: TC at (34,34), Farm at (27,34), single tree at (42,35), distant tree at (55,35) (13 tiles away > SEEK_SIGHT=8)
   const terrain = Array(72 * 72).fill(0)
   const layout = {
    v: 2, n: 72, terrain,
    objs: [
     { t: 4, x: 34, y: 34, a: 0, m: 0 }, // Town Center
     { t: 6, x: 27, y: 34, a: 0, m: 0 }, // Farm for Food
     { t: 7, x: 42, y: 35, a: 0, m: 0 }, // Rally tree (will be exhausted)
     { t: 7, x: 55, y: 35, a: 0, m: 0 }  // Distant tree (beyond 8-tile sight radius)
    ]
   }
   await p.addInitScript(json => {
    localStorage.oliveBayV3 = json
    let clock = 0
    window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 6)
   }, JSON.stringify(layout))

   await p.goto('http://127.0.0.1:8788/')
   await p.waitForSelector('#hint:text("Select villagers")')
   await p.click('#soloBtn'); await p.click('#soloCountBar button[data-n="0"]')
   await p.selectOption('#soloMap', 'custom'); await p.click('#startSoloBtn')

   // 1. Select Town Center and set rally point onto the tree at (42, 35)
   const tc = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4))
   await p.mouse.click(tc.sx, tc.sy)
   await p.waitForSelector('#plans:not([hidden])')
   const rallyTree = await p.evaluate(() => window.__oliveBay.objects.find(o => o.x === 42 && o.y === 35))
   assert.ok(rallyTree, 'Rally tree should exist')
   await p.mouse.click(rallyTree.sx, rallyTree.sy - 6, { button: 'right' })
   await p.waitForSelector('#hint:text("auto-gather")')

   // 2. Chop down the rally tree with all 5 starting villagers until it is completely gone!
   await p.click('#all')
   const freshTree = await p.evaluate(() => window.__oliveBay.objects.find(o => o.x === 42 && o.y === 35))
   await p.mouse.click(freshTree.sx, freshTree.sy - 6, { button: 'right' })
   await p.waitForFunction(() => !window.__oliveBay.objects.some(o => o.x === 42 && o.y === 35), null, { timeout: 30000 })

   // 3. Send all 5 starting villagers to Farm so they don't touch Wood, and gather >= 60 Food
   await p.click('#all')
   const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6))
   await p.mouse.click(farm.sx, farm.sy - 6, { button: 'right' })
   await p.waitForFunction(() => window.__oliveBay.stats.Food >= 60 && window.__oliveBay.workers.every(w => w.cargo !== 'Wood'), null, { timeout: 30000 })

   const woodBefore = await p.evaluate(() => window.__oliveBay.stats.Wood)
   const workersBefore = await p.evaluate(() => window.__oliveBay.workers.length)

   // 4. Train a 6th villager from the Town Center (rally tree at 42,35 is now GONE!)
   const tcNow = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4))
   await p.mouse.click(tcNow.sx, tcNow.sy)
   await p.waitForSelector('#train_villager')
   await p.click('#train_villager')

   // Wait for the 6th villager to spawn
   await p.waitForFunction(n => window.__oliveBay.workers.length > n, workersBefore, { timeout: 30000 })

   // Wait for the 6th villager to meander, find the distant tree at (55, 35), and deliver Wood!
   await p.waitForFunction(w0 => window.__oliveBay.stats.Wood > w0, woodBefore, { timeout: 60000 })
   const woodAfter = await p.evaluate(() => window.__oliveBay.stats.Wood)
   console.log(`3. Exhausted rally meander verified! Wood increased ${woodBefore} -> ${woodAfter}`)

   // 5. Kill selected units to free population (button click-twice + Delete key press-twice)
   const popBefore = await p.evaluate(() => window.__oliveBay.pop.used)
   // Select 1 villager via idle/Farm chip and delete with #killBtn
   await p.click('#res_Food')
   await p.waitForSelector('#killBtn:not([hidden])')
   await p.click('#killBtn')
   assert.match(await p.innerText('#killBtn'), /Confirm delete/i)
   assert.equal(await p.evaluate(() => window.__oliveBay.pop.used), popBefore, 'First click only arms confirmation')
   await p.click('#killBtn')
   await p.waitForFunction(n => window.__oliveBay.pop.used === n - 1, popBefore, { timeout: 5000 })
   assert.equal(await p.evaluate(() => document.getElementById('killBtn').hidden), true, 'Delete button hides once selection is gone')

   // Select 1 more villager and delete via Delete key (twice)
   await p.click('#res_Food')
   await p.waitForSelector('#killBtn:not([hidden])')
   await p.keyboard.press('Delete')
   assert.match(await p.innerText('#killBtn'), /Confirm delete/i)
   await p.keyboard.press('Delete')
   await p.waitForFunction(n => window.__oliveBay.pop.used === n - 2, popBefore, { timeout: 5000 })
   console.log(`4. Unit deletion freed pop: ${popBefore} -> ${await p.evaluate(() => window.__oliveBay.pop.used)}`)

   assert.deepEqual(errors, [])
   await p.close()
  }

  console.log('ALL VILLAGER BEHAVIOR TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
