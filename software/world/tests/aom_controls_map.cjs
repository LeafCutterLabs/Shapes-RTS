// Verifies Attack-Move, Control Groups, Fog of War, Expandable Settlements, and Relics.
const path = require('node:path'), esbuild = require('esbuild')
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

const { text } = esbuild.buildSync({
 entryPoints: [path.join(__dirname, '../src/maps.ts')],
 bundle: true, write: false, format: 'cjs', platform: 'node'
}).outputFiles[0]
const maps = { exports: {} }
new Function('module', 'exports', text)(maps, maps.exports)

const layout = maps.exports.oliveBayLayout()
// Add a Blue Barracks & a nearby Red House so we can test Attack-Move & Relic pickup quickly.
const extra = [
 { t: 14, x: 40, y: 34, m: 0 }, // Blue Barracks
 { t: 5, x: 28, y: 40, m: 1 }   // Red House in midfield for Attack-Move interception
]
const SIZE = { 5: [2, 2], 14: [4, 4] }
const covered = o => extra.some(b => o.x >= b.x - 1 && o.x <= b.x + SIZE[b.t][0] && o.y >= b.y - 1 && o.y <= b.y + SIZE[b.t][1])
layout.objs = [...layout.objs.filter(o => (o.t !== 7 && o.t !== 8) || !covered(o)), ...extra]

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

  // 1. Fog of War: Blue TC area is visible (2), far Red TC area is unexplored (0).
  const fogStart = await p.evaluate(() => ({
   home: window.__oliveBay.fogAt(36, 36),
   far: window.__oliveBay.fogAt(58, 14)
  }))
  assert.equal(fogStart.home, 2, 'Home TC area should be visible (2)')
  assert.equal(fogStart.far, 0, 'Far Red TC area should start unexplored (0)')
  console.log('1. Fog of War initial state verified:', fogStart)

  // 2. Control Groups: Select all villagers -> Ctrl+1 -> Escape -> press 1 -> re-selected + HUD pill visible.
  await p.click('#all')
  await p.keyboard.down('Control')
  await p.keyboard.press('Digit1')
  await p.keyboard.up('Control')
  await p.waitForSelector('#grp_1')
  const grpText = await p.innerText('#grp_1')
  assert.match(grpText, /1 \(5\)/, 'Control group 1 pill should show 5 units')

  await p.keyboard.press('Escape')
  const noneSelected = await p.evaluate(() => window.__oliveBay.units.filter(u => u.selected).length)
  assert.equal(noneSelected, 0, 'Escape should clear selection')

  await p.keyboard.press('Digit1')
  const reselected = await p.evaluate(() => window.__oliveBay.units.filter(u => u.selected).length)
  assert.equal(reselected, 5, 'Pressing 1 should re-select all 5 units in Control Group 1')
  console.log('2. Control Groups (Ctrl+1, #grp_1 pill, 1 to recall) verified!')

  // 3. Gather Wood, Stone, Gold, and build Farm for Food so we can train a Hoplite and claim a Settlement.
  const waitStock = (k, n) => p.waitForFunction(([k, n]) => window.__oliveBay.stats[k] >= n, [k, n], { timeout: 60000 })
  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 24 && o.x <= 32 && o.y >= 32 && o.y <= 40))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await waitStock('Wood', 260)

  // Build a Farm for Food
  await p.click('#build'); await p.click('#plan6')
  const farmSpot = await p.evaluate(() => window.__oliveBay.cellToScreen(31, 41))
  await p.mouse.click(farmSpot.x, farmSpot.y)
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.type === 6 && !o.site), null, { timeout: 30000 })
  await waitStock('Food', 70)

  // Gather Stone & Gold
  await p.evaluate(() => window.__oliveBay.focusCell(45, 28))
  await p.waitForTimeout(80)
  await p.keyboard.press('Digit1')
  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await waitStock('Stone', 100)

  await p.evaluate(() => window.__oliveBay.focusCell(32, 33))
  await p.waitForTimeout(80)
  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 30))
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await waitStock('Gold', 40)

  // 4. Train a Hoplite at the Barracks, pick up the nearby Relic (25, 36), and garrison it at the Town Center!
  await p.evaluate(() => window.__oliveBay.focusCell(36, 36))
  await p.waitForTimeout(80)
  const bar = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 14 && o.team === 0))
  await p.mouse.click(bar.sx, bar.sy - 12)
  await p.click('#train_infantry')
  await p.waitForFunction(() => window.__oliveBay.units.some(u => u.team === 0 && u.kind === 'infantry'), null, { timeout: 30000 })

  // Select the Hoplite and right-click the nearby Relic at (25, 36)
  const hoplite = await p.evaluate(() => window.__oliveBay.units.find(u => u.team === 0 && u.kind === 'infantry'))
  await p.mouse.click(hoplite.sx, hoplite.sy)
  // Move camera so Relic at (25, 36) is on screen
  await p.evaluate(() => window.__oliveBay.focusCell(28, 36))
  await p.waitForTimeout(100)
  const relicNow = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 17 && o.x === 25))
  assert.ok(relicNow, 'Relic at (25, 36) should exist')
  await p.mouse.click(relicNow.sx, relicNow.sy - 8, { button: 'right' })

  await p.waitForFunction(() => window.__oliveBay.relics.length === 1, null, { timeout: 45000 })
  assert.equal(await p.isVisible('#relicChip'), true, 'Relic HUD chip should be visible after garrisoning')
  console.log('3. Relic pickup & Town Center garrisoning verified! Relics:', await p.evaluate(() => window.__oliveBay.relics))

  // 5. Attack-Move: Select the Hoplite, arm Attack-Move (Q), click past the Red House at (28, 40) -> Hoplite intercepts & damages it!
  await p.evaluate(() => window.__oliveBay.focusCell(33, 38))
  await p.waitForTimeout(80)
  const hop2 = await p.evaluate(() => window.__oliveBay.units.find(u => u.team === 0 && u.kind === 'infantry'))
  await p.mouse.click(hop2.sx, hop2.sy)
  await p.keyboard.press('q')
  assert.equal(await p.evaluate(() => window.__oliveBay.attackMove), true, 'Pressing Q should arm Attack-Move')
  const pastHouse = await p.evaluate(() => window.__oliveBay.cellToScreen(24, 43))
  await p.mouse.click(pastHouse.x, pastHouse.y)
  assert.equal(await p.evaluate(() => window.__oliveBay.attackMove), false, 'Clicking target should disarm Attack-Move')

  await p.waitForFunction(() => {
   const h = window.__oliveBay.objects.find(o => o.type === 5 && o.team === 1 && o.x === 28)
   return !h || h.hp < h.maxHp
  }, null, { timeout: 45000 })
  console.log('4. Attack-Move interception verified!')

  // 6. Expandable Settlement: Claim the neutral Settlement at (20, 46) with a new Town Center (+10 pop cap)!
  const popBefore = await p.evaluate(() => window.__oliveBay.pop.cap)
  await p.keyboard.press('Digit1') // select villagers
  await p.evaluate(() => window.__oliveBay.focusCell(22, 48))
  await p.waitForTimeout(100)
  // First reveal the Settlement by walking villagers toward (23, 45)
  const nearSett = await p.evaluate(() => window.__oliveBay.cellToScreen(25, 46))
  await p.mouse.click(nearSett.x, nearSett.y, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.fogAt(22, 48) >= 1, null, { timeout: 30000 })

  const sett = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 16 && o.x === 20))
  assert.ok(sett, 'Settlement at (20, 46) should exist')
  await p.click('#build'); await p.click('#plan4')
  await p.mouse.click(sett.sx, sett.sy)
  await p.waitForFunction(() => window.__oliveBay.objects.filter(o => o.type === 4 && o.team === 0 && !o.site).length === 2, null, { timeout: 60000 })
  const popAfter = await p.evaluate(() => window.__oliveBay.pop.cap)
  assert.equal(popAfter, popBefore + 10, 'Second Town Center on Settlement should increase pop cap by +10')
  console.log(`5. Expandable Settlement claimed! Pop cap ${popBefore} -> ${popAfter}`)

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL AOM CONTROLS & MAP CONTROL TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
