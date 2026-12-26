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
 { t: 15, x: 43, y: 31, m: 0 }, // Blue Watch Tower 1 (for Sun Tower focused choice)
 { t: 15, x: 38, y: 31, m: 0 }, // Blue Watch Tower 2 (for Arrow & Oil area choice)
 { t: 13, x: 41, y: 31, m: 0 }, // Blue Wall
 { t: 14, x: 40, y: 36, m: 0 }, // Blue Barracks
 { t: 19, x: 32, y: 36, m: 0 }, // Blue Blacksmith (for Siege Tower area vs focused choice)
 { t: 11, x: 47, y: 26, m: 0 }, // Blue Resource Depot next to Gold/Stone
 { t: 6, x: 31, y: 40, m: 0 }   // Blue Farm
]
const SIZE = { 6: [3, 3], 11: [2, 2], 13: [1, 1], 14: [4, 4], 15: [2, 2], 19: [3, 3] }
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
  assert.ok(await p.$('#spec_oil'), 'Watch Tower should offer Arrow & Oil Tower (Area)')
  assert.ok(await p.$('#spec_sun'), 'Watch Tower should offer Sun Tower (Focused)')
  assert.ok(await p.$('#tech_longSight'), 'Watch Tower should offer Signal Fires (Long Sight)')
  await clickObj(19)
  assert.ok(await p.$('#siege_spec_oil'), 'Blacksmith should offer Siege Tower Oil & Volley (Area)')
  assert.ok(await p.$('#siege_spec_sun'), 'Blacksmith should offer Siege Tower Sun Beam (Focused)')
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
  await waitStock('Wood', 470)

  await p.evaluate(() => window.__oliveBay.focusCell(47, 28))
  await p.waitForTimeout(40)
  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 49))
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await waitStock('Gold', 400)

  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await waitStock('Stone', 220)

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
  console.log('3. Signal Fires (+4 tower sight) researched & verified!')

  // 4. Research Masonry on Wall -> immediately boosts Wall & Tower maxHp by +30%
  const towerHpBefore = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0 && o.y === 31).maxHp)
  const wallHpBefore = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 13 && o.team === 0).maxHp)
  await clickObj(13)
  await p.click('#tech_masonry')
  await p.waitForFunction(() => window.__oliveBay.techs.masonry === true, null, { timeout: 5000 })
  const towerHpAfter = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0 && o.y === 31).maxHp)
  const wallHpAfter = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 13 && o.team === 0).maxHp)
  assert.ok(towerHpAfter > towerHpBefore && wallHpAfter > wallHpBefore, `Masonry should boost building HP (Tower ${towerHpBefore}->${towerHpAfter}, Wall ${wallHpBefore}->${wallHpAfter})`)
  console.log(`4. Masonry verified! Tower HP ${towerHpBefore}->${towerHpAfter}, Wall HP ${wallHpBefore}->${wallHpAfter}`)

  // 5. Mutually exclusive Watch Tower choice: Tower 1 -> Sun Tower (Focused), Tower 2 -> Arrow & Oil Tower (Area)
  const clickTowerAt = async (x) => {
   const o = await p.evaluate(x => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0 && o.x === x), x)
   await p.evaluate(([x, y]) => window.__oliveBay.focusCell(x, y), [o.x, o.y])
   await p.waitForTimeout(40)
   const pos = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), o.id)
   await p.mouse.click(pos.sx, pos.sy - 10)
   await p.waitForSelector('#plans:not([hidden])')
  }
  await clickTowerAt(43)
  await p.click('#spec_sun')
  await p.waitForFunction(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0 && o.x === 43)?.specUpgrading === 'sun', null, { timeout: 5000 })
  await p.waitForFunction(() => document.getElementById('spec_oil') === null, null, { timeout: 5000 })
  await p.waitForFunction(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0 && o.x === 43)?.towerSpec === 'sun', null, { timeout: 10000 })
  await p.waitForFunction(() => /Sun Tower ✓/.test(document.getElementById('spec_sun')?.textContent || ''), null, { timeout: 5000 })
  const sunHp = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0 && o.x === 43).maxHp)
  assert.ok(sunHp > towerHpAfter, `Sun Tower should boost maxHp (${towerHpAfter} -> ${sunHp})`)

  await clickTowerAt(38)
  await p.click('#spec_oil')
  await p.waitForFunction(() => document.getElementById('spec_sun') === null, null, { timeout: 5000 })
  await p.waitForFunction(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0 && o.x === 38)?.towerSpec === 'oil', null, { timeout: 10000 })
  console.log(`5. Mutually exclusive Watch Tower choice verified (Sun HP ${towerHpAfter}->${sunHp} & Oil Area)!`)

  // 6. Mutually exclusive Siege Tower choice at Blacksmith: choose Oil & Volley -> Sun Beam locked out
  await clickObj(19)
  await p.click('#siege_spec_oil')
  await p.waitForFunction(() => window.__oliveBay.siegeTowerSpec === 'oil' && document.getElementById('siege_spec_sun') === null, null, { timeout: 5000 })
  assert.match(await p.innerText('#siege_spec_oil'), /✓/, 'Chosen Siege Tower spec should show checkmark')
  console.log('6. Mutually exclusive Siege Tower upgrade choice verified!')

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL AOM TECHNOLOGY TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
