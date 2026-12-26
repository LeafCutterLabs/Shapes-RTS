// Verifies Blacksmith construction, Giant Crossbow, Catapult, Siege Tower, Trebuchet, Siege Engineers tech, and splash siege bombardment.
const path = require('node:path'), esbuild = require('esbuild')
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

const { text } = esbuild.buildSync({
 entryPoints: [path.join(__dirname, '../src/maps.ts')],
 bundle: true, write: false, format: 'cjs', platform: 'node'
}).outputFiles[0]
const maps = { exports: {} }
new Function('module', 'exports', text)(maps, maps.exports)

const layout = maps.exports.oliveBayLayout()
// Place a Blue Farm, House, and two nearby Red Houses so we can test Blacksmith, all 4 siege engines & splash damage fast.
const extra = [
 { t: 6, x: 29, y: 39, m: 0 }, // Blue Farm
 { t: 5, x: 40, y: 34, m: 0 }, // Blue House
 { t: 10, x: 38, y: 30, m: 0 }, // Extra Gold mine near TC
 { t: 10, x: 35, y: 30, m: 0 }, // Extra Gold mine near TC
 { t: 14, x: 24, y: 34, m: 1 }, // Red Barracks (sturdy 450 HP primary siege target)
 { t: 5, x: 24, y: 38, m: 1 }   // Red House (adjacent splash target)
]
const SIZE = { 5: [2, 2], 6: [3, 3], 10: [2, 3], 14: [4, 4] }
const covered = o => extra.some(b => o.x >= b.x - 1 && o.x <= b.x + SIZE[b.t][0] && o.y >= b.y - 1 && o.y <= b.y + SIZE[b.t][1])
layout.objs = [...layout.objs.filter(o => !(o.t === 4 && o.m === 1) && ((o.t !== 7 && o.t !== 8) || !covered(o))), ...extra]

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 760 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(json => { localStorage.oliveBayV3 = json }, JSON.stringify(layout))
  await p.addInitScript(() => {
   let clock = 0
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 80), 4)
  })

  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#ageBadge')

  const waitStock = (k, n) => p.waitForFunction(([k, n]) => window.__oliveBay.stats[k] >= n, [k, n], { timeout: 90000 })

  // 1. Gather Wood & Stone and build a Blacksmith (T.BLACKSMITH = 19, 3x3)
  await p.click('#all')
  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 26 && o.x <= 33 && o.y >= 25 && o.y <= 33))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await waitStock('Wood', 760)

  await p.evaluate(() => window.__oliveBay.focusCell(45, 28))
  await p.waitForTimeout(60)
  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await waitStock('Stone', 40)

  await p.evaluate(() => window.__oliveBay.focusCell(36, 36))
  await p.waitForTimeout(60)
  await p.click('#all')
  await p.click('#build')
  await p.waitForSelector('#plan19')
  await p.click('#plan19')
  const spot = await p.evaluate(() => window.__oliveBay.cellToScreen(41, 38))
  await p.mouse.click(spot.x, spot.y)
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.type === 19 && o.team === 0 && !o.site), null, { timeout: 60000 })
  console.log('1. Blacksmith (3x3) constructed!')

  // 2. Gather Food + Gold to research Siege Engineers, train Giant Crossbow & Catapult, then age up to II & III for Siege Tower & Trebuchet!
  await p.click('#all')
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.team === 0))
  await p.mouse.click(farm.sx, farm.sy - 6, { button: 'right' })
  await waitStock('Food', 820)

  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 30))
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await waitStock('Gold', 420)
  const gold2 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 35))
  await p.mouse.click(gold2.sx, gold2.sy - 6, { button: 'right' })
  await waitStock('Gold', 840)
  const gold3 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 38))
  await p.mouse.click(gold3.sx, gold3.sy - 6, { button: 'right' })
  await waitStock('Gold', 1020)

  // Select Blacksmith: verify Age I has Giant Crossbow + Catapult + Siege Engineers tech
  await p.evaluate(() => window.__oliveBay.focusCell(41, 38))
  await p.waitForTimeout(60)
  const bs = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 19 && o.team === 0))
  await p.mouse.click(bs.sx, bs.sy - 14)
  await p.waitForSelector('#train_ballista')
  await p.waitForSelector('#train_catapult')
  await p.waitForSelector('#tech_siegeEngineers')
  await p.click('#tech_siegeEngineers')
  await p.click('#train_ballista')
  await p.click('#train_catapult')
  await p.waitForFunction(() => {
   const us = window.__oliveBay.units.filter(u => u.team === 0)
   return us.some(u => u.kind === 'ballista') && us.some(u => u.kind === 'catapult')
  }, null, { timeout: 60000 })
  console.log('2. Giant Crossbow, Catapult, and Siege Engineers verified!')

  // 3. Advance to Age II -> Siege Tower unlocked; Advance to Age III -> Trebuchet unlocked!
  await p.click('#ageBadge'); await p.waitForSelector('#ageUpBtn'); await p.click('#ageUpBtn')
  await p.waitForFunction(() => window.__oliveBay.age === 2, null, { timeout: 75000 })
  await p.click('#ageBadge'); await p.waitForSelector('#ageUpBtn'); await p.click('#ageUpBtn')
  await p.waitForFunction(() => window.__oliveBay.age === 3, null, { timeout: 75000 })

  await p.evaluate(() => window.__oliveBay.focusCell(41, 38))
  await p.waitForTimeout(60)
  const bs3 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 19 && o.team === 0))
  await p.mouse.click(bs3.sx, bs3.sy - 14)
  await p.waitForSelector('#train_siege_tower')
  await p.waitForSelector('#train_trebuchet')
  await p.click('#train_siege_tower')
  await p.click('#train_trebuchet')
  await p.waitForFunction(() => {
   const us = window.__oliveBay.units.filter(u => u.team === 0)
   return us.some(u => u.kind === 'siege_tower') && us.some(u => u.kind === 'trebuchet')
  }, null, { timeout: 60000 })
  console.log('3. Siege Tower & Trebuchet trained in Heroic Age!')

  // 4. Bombard Red Barracks with all siege engines -> verify both primary Red Barracks AND adjacent Red House take splash damage!
  await p.click('#all')
  await p.evaluate(() => window.__oliveBay.focusCell(26, 36))
  await p.waitForTimeout(80)
  const target1 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 14 && o.team === 1))
  assert.ok(target1, 'Red Barracks must exist')
  await p.mouse.click(target1.sx, target1.sy - 10, { button: 'right' })

  await p.waitForFunction(() => {
   const b1 = window.__oliveBay.objects.find(o => o.type === 14 && o.team === 1)
   const h2 = window.__oliveBay.objects.find(o => o.type === 5 && o.team === 1 && o.y === 38)
   return (!b1 || b1.hp < b1.maxHp) && (!h2 || h2.hp < h2.maxHp)
  }, null, { timeout: 60000 })
  console.log('4. Siege bombardment & boulder splash damage verified!')

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL BLACKSMITH & SIEGE ENGINE TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
