// Verifies AoM technologies: Watch Tower Boiling Oil & Signal Fires (Long Sight), Wall Masonry, Barracks Copper Weapons/Armor, Depot Tools & Farm Plow.
const path = require('node:path'), esbuild = require('esbuild')
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

const { text } = esbuild.buildSync({
 entryPoints: [path.join(__dirname, '../src/maps.ts')],
 bundle: true, write: false, format: 'cjs', platform: 'node'
}).outputFiles[0]
const maps = { exports: {} }
new Function('module', 'exports', text)(maps, maps.exports)

const layout = maps.exports.oliveBayLayout()
const extra = [
 { t: 15, x: 43, y: 31, m: 0 }, // Blue Watch Tower
 { t: 13, x: 41, y: 31, m: 0 }, // Blue Wall
 { t: 14, x: 40, y: 36, m: 0 }, // Blue Barracks
 { t: 11, x: 47, y: 26, m: 0 }, // Blue Resource Depot next to Gold/Stone
 { t: 6, x: 31, y: 40, m: 0 }   // Blue Farm
]
const SIZE = { 6: [3, 3], 11: [2, 2], 13: [1, 1], 14: [4, 4], 15: [2, 2] }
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

  // 1. Check AoM tech buttons appear on Barracks, Farm, Resource Depot, Wall, and Watch Tower
  const clickObj = async (type) => {
   const o = await p.evaluate(t => window.__oliveBay.objects.find(x => x.type === t && x.team === 0), type)
   assert.ok(o, 'Missing building type ' + type)
   await p.evaluate(([x, y]) => window.__oliveBay.focusCell(x, y), [o.x, o.y])
   await p.waitForTimeout(40)
   const pos = await p.evaluate(id => window.__oliveBay.objects.find(x => x.id === id), o.id)
   await p.mouse.click(pos.sx, pos.sy - 10)
   await p.waitForSelector('#plans:not([hidden])')
   return pos
  }

  await clickObj(14)
  assert.ok(await p.$('#tech_copperWeapons'), 'Barracks should offer Copper Weapons')
  assert.ok(await p.$('#tech_copperArmor'), 'Barracks should offer Copper Armor')
  await clickObj(11)
  assert.ok(await p.$('#tech_economyTools'), 'Resource Depot should offer Hand Axe & Pickaxe')
  await clickObj(6)
  assert.ok(await p.$('#tech_plow'), 'Farm should offer Plow')
  await clickObj(13)
  assert.ok(await p.$('#tech_masonry'), 'Wall should offer Masonry')
  await clickObj(15)
  assert.ok(await p.$('#tech_boilingOil'), 'Watch Tower should offer Boiling Oil')
  assert.ok(await p.$('#tech_longSight'), 'Watch Tower should offer Signal Fires (Long Sight)')
  console.log('1. All AoM technology buttons present on their buildings!')

  // 2. Gather Wood, Stone, Gold & Food so we can research Signal Fires, Boiling Oil, and Masonry
  const waitStock = (k, n) => p.waitForFunction(([k, n]) => window.__oliveBay.stats[k] >= n, [k, n], { timeout: 25000 })
  await p.evaluate(() => window.__oliveBay.focusCell(36, 36))
  await p.waitForTimeout(40)
  await p.click('#all')
  const tree = await p.evaluate(() => {
   const tc = window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0)
   return window.__oliveBay.objects
    .filter(o => o.type === 7 || o.type === 8)
    .sort((a, b) => Math.hypot(a.x - tc.x, a.y - tc.y) - Math.hypot(b.x - tc.x, b.y - tc.y))[0]
  })
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await waitStock('Wood', 165)

  await p.evaluate(() => window.__oliveBay.focusCell(47, 28))
  await p.waitForTimeout(40)
  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 49))
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await waitStock('Gold', 170)

  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await waitStock('Stone', 80)

  await p.evaluate(() => window.__oliveBay.focusCell(32, 40))
  await p.waitForTimeout(40)
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.team === 0))
  await p.mouse.click(farm.sx, farm.sy - 6, { button: 'right' })
  await waitStock('Food', 100)
  console.log('2. Gathered resources for AoM tech research!')

  // 3. Research Signal Fires (Long Sight) & Boiling Oil on Watch Tower
  // Check fog at (60, 31) — 17 cells east of Watch Tower (43, 31): unexplored before Signal Fires, visible after!
  const fogBefore = await p.evaluate(() => window.__oliveBay.fogAt(60, 31))
  assert.equal(fogBefore, 0, 'Cell 17 tiles east of Watch Tower should be unexplored before Signal Fires')

  await clickObj(15)
  await p.click('#tech_longSight')
  await p.waitForFunction(() => window.__oliveBay.techs.longSight === true && /✓/.test(document.getElementById('tech_longSight')?.textContent || ''), null, { timeout: 5000 })
  await p.waitForFunction(() => window.__oliveBay.fogAt(60, 31) === 2, null, { timeout: 5000 })

  await p.click('#tech_boilingOil')
  await p.waitForFunction(() => window.__oliveBay.techs.boilingOil === true && /✓/.test(document.getElementById('tech_boilingOil')?.textContent || ''), null, { timeout: 5000 })
  console.log('3. Signal Fires (+4 tower sight) and Boiling Oil researched & verified!')

  // 4. Research Masonry on Wall -> immediately boosts Wall & Tower maxHp by +30%
  const towerHpBefore = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0).maxHp)
  const wallHpBefore = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 13 && o.team === 0).maxHp)
  await clickObj(13)
  await p.click('#tech_masonry')
  await p.waitForFunction(() => window.__oliveBay.techs.masonry === true, null, { timeout: 5000 })
  const towerHpAfter = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0).maxHp)
  const wallHpAfter = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 13 && o.team === 0).maxHp)
  assert.ok(towerHpAfter > towerHpBefore && wallHpAfter > wallHpBefore, `Masonry should boost building HP (Tower ${towerHpBefore}->${towerHpAfter}, Wall ${wallHpBefore}->${wallHpAfter})`)
  console.log(`4. Masonry verified! Tower HP ${towerHpBefore}->${towerHpAfter}, Wall HP ${wallHpBefore}->${wallHpAfter}`)

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL AOM TECHNOLOGY TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
