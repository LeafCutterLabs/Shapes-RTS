// Verifies AoM-style field livestock: spawning (multi-species, half-height, larger diameter for larger species),
// unit proximity claiming, selecting & herding to Town Center, fattening near TC, and villager harvesting for Food.
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1200, height: 740 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#hint:text("Select villagers")')
  await p.waitForTimeout(300)

  // 1. Verify field livestock spawned with multiple species, half-height cylinders, and larger diameter for larger species
  const initial = await p.evaluate(() => {
   const herds = window.__oliveBay.herds
   const tc = window.__oliveBay.objects.find(o => o.name === 'Town Center' && o.team === 0)
   const nearest = herds.slice().sort((a, b) => Math.hypot(a.x - tc.x * 17, a.y - tc.y * 17) - Math.hypot(b.x - tc.x * 17, b.y - tc.y * 17))[0]
   return { count: herds.length, kinds: [...new Set(herds.map(h => h.kind))], herds, tc, nearest }
  })
  assert.ok(initial.count >= 8, `Expected at least 8 livestock on map, got ${initial.count}`)
  assert.ok(initial.kinds.length >= 3, `Expected at least 3 distinct livestock species, got ${initial.kinds.length}`)
  for (const h of initial.herds) {
   assert.ok(h.height >= 8 && h.height <= 10.5, `Expected half-height cylinder (~9px), got ${h.height}`)
  }
  const smallR = Math.min(...initial.herds.map(h => h.radius))
  const largeR = Math.max(...initial.herds.map(h => h.radius))
  assert.ok(largeR > smallR + 2, `Expected larger livestock to have larger diameter (min r=${smallR}, max r=${largeR})`)

  // 2. Pick the livestock closest to Blue's Town Center and send a villager near it to claim
  const target = await p.evaluate(() => {
   const w = window.__oliveBay.workers[0]
   const h = window.__oliveBay.herds.slice().sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y))[0]
   return { id: h.id, x: h.x, y: h.y, owner: h.owner }
  })
  if (target.owner !== 0) {
   await p.click('#all')
   await p.evaluate(id => {
    const h = window.__oliveBay.herds.find(x => x.id === id)
    if (h) window.__oliveBay.focusCell(h.gx, h.gy)
   }, target.id)
   await p.waitForTimeout(150)
   const hSpot = await p.evaluate(id => {
    const h = window.__oliveBay.herds.find(x => x.id === id)
    return window.__oliveBay.cellToScreen(h.gx, h.gy)
   }, target.id)
   await p.mouse.click(hSpot.x, hSpot.y, { button: 'right' })
   // Wait until claimed (owner === 0)
   await p.waitForFunction(id => window.__oliveBay.herds.find(x => x.id === id)?.owner === 0, target.id, { timeout: 15000 })
  }

  // Stop villagers from harvesting immediately so we can test herding + fattening first
  await p.click('#home')
  await p.waitForTimeout(150)
  await p.click('#all')
  const openSpot = await p.evaluate(() => {
   const tc = window.__oliveBay.objects.find(o => o.name === 'Town Center' && o.team === 0)
   return window.__oliveBay.cellToScreen(tc.x + 6, tc.y + 6)
  })
  await p.mouse.click(openSpot.x, openSpot.y, { button: 'right' })
  await p.waitForTimeout(250)

  // 3. Select the claimed livestock and right-click Town Center to herd it home
  await p.evaluate(id => {
   const h = window.__oliveBay.herds.find(x => x.id === id)
   if (h) window.__oliveBay.focusCell(h.gx, h.gy)
  }, target.id)
  await p.waitForTimeout(150)
  const claimedPos = await p.evaluate(id => window.__oliveBay.herds.find(x => x.id === id), target.id)
  await p.mouse.click(claimedPos.sx, claimedPos.sy)
  await p.waitForTimeout(150)
  const isSelected = await p.evaluate(id => window.__oliveBay.herds.find(x => x.id === id)?.selected, target.id)
  assert.equal(isSelected, true, 'Expected left-clicking owned livestock to select it')

  await p.click('#home')
  await p.waitForTimeout(150)
  const tcScreen = await p.evaluate(() => window.__oliveBay.objects.find(o => o.name === 'Town Center' && o.team === 0))
  await p.mouse.click(tcScreen.sx, tcScreen.sy, { button: 'right' })
  await p.waitForFunction(id => window.__oliveBay.herds.find(x => x.id === id)?.fattening === true, target.id, { timeout: 18000 })

  const foodBeforeFatten = await p.evaluate(id => window.__oliveBay.herds.find(x => x.id === id).food, target.id)
  await p.waitForTimeout(1200)
  const foodAfterFatten = await p.evaluate(id => window.__oliveBay.herds.find(x => x.id === id).food, target.id)
  assert.ok(foodAfterFatten > foodBeforeFatten, `Expected livestock to fatten near TC (${foodBeforeFatten} -> ${foodAfterFatten})`)

  // 4. Select villagers and right-click the livestock to harvest it for Food
  await p.click('#all')
  await p.waitForTimeout(100)
  const atTc = await p.evaluate(id => window.__oliveBay.herds.find(x => x.id === id), target.id)
  await p.mouse.click(atTc.sx, atTc.sy, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Food >= 10, null, { timeout: 18000 })

  const finalStats = await p.evaluate(id => ({
   food: window.__oliveBay.stats.Food,
   herdFood: window.__oliveBay.herds.find(x => x.id === id)?.food ?? 0
  }), target.id)
  assert.ok(finalStats.food >= 10, `Expected Food stock >= 10 after harvesting livestock, got ${finalStats.food}`)
  assert.ok(finalStats.herdFood < foodAfterFatten, 'Expected livestock food to decrease as villagers harvest it')
  assert.deepEqual(errors, [])
  console.log('Livestock OK:', { count: initial.count, kinds: initial.kinds.length, smallR, largeR, foodBeforeFatten: +foodBeforeFatten.toFixed(1), foodAfterFatten: +foodAfterFatten.toFixed(1), harvestedFood: finalStats.food })
 } finally { await browser.close() }
})()
