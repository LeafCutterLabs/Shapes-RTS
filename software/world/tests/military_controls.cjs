// Verifies Military Stances (Aggressive, Defensive, Stand Ground), Idle Military Flag, and Select All Military.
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
 { t: 14, x: 40, y: 34, m: 0 }, // Blue Barracks
 { t: 6, x: 31, y: 41, m: 0 },  // Blue Farm
 { t: 5, x: 24, y: 41, m: 1 }   // Red House outside Blue TC arrow range for stance behavior check
]
const SIZE = { 5: [2, 2], 6: [3, 3], 14: [4, 4] }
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

  // 1. With 0 military units, Idle Military flag, Army button, and Stances should be hidden.
  assert.equal(await p.isVisible('#idleMilFlag'), false, 'Idle Military flag hidden at 0 military')
  assert.equal(await p.isVisible('#allMil'), false, 'Select All Military button hidden at 0 military')
  assert.equal(await p.isVisible('#stances'), false, 'Stances bar hidden with no military selected')

  // Gather enough Food & Gold for 2 Hoplites (50f + 35g each => 100f + 70g).
  const waitStock = (k, n) => p.waitForFunction(([k, n]) => window.__oliveBay.stats[k] >= n, [k, n], { timeout: 60000 })
  await p.click('#all')
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.team === 0))
  await p.mouse.click(farm.sx, farm.sy - 6, { button: 'right' })
  await waitStock('Food', 100)

  await p.evaluate(() => window.__oliveBay.focusCell(32, 33))
  await p.waitForTimeout(60)
  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 30))
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await waitStock('Gold', 70)

  // Train 2 Hoplites at the Barracks.
  await p.evaluate(() => window.__oliveBay.focusCell(38, 36))
  await p.waitForTimeout(60)
  const bar = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 14 && o.team === 0))
  await p.mouse.click(bar.sx, bar.sy - 12)
  await p.click('#train_infantry')
  await p.click('#train_infantry')
  await p.waitForFunction(() => window.__oliveBay.militaryCounts.idle === 2, null, { timeout: 45000 })

  // 2. Idle Military Flag & Select All Military button appear.
  assert.equal(await p.isVisible('#idleMilFlag'), true, 'Idle Military flag should appear with 2 idle soldiers')
  assert.equal(await p.innerText('#idleMilCount'), '2', 'Idle Military badge should show 2')
  assert.equal(await p.isVisible('#allMil'), true, 'Select All Military button should appear')
  assert.match(await p.innerText('#allMil'), /Army \(2\)/, 'Army button should show count 2')

  // Single-click cycles between the two idle soldiers without skipping.
  await p.click('#idleMilFlag')
  const firstSel = await p.evaluate(() => window.__oliveBay.units.filter(u => u.selected).map(u => ({ id: u.id, kind: u.kind })))
  assert.equal(firstSel.length, 1, 'Single-click idle military flag selects 1 soldier')
  assert.equal(firstSel[0].kind, 'infantry')
  assert.equal(await p.isVisible('#stances'), true, 'Stances bar should appear when a soldier is selected')
  assert.equal(await p.evaluate(() => document.getElementById('stanceAgg').classList.contains('active')), true, 'Aggressive active by default')

  await p.waitForTimeout(420) // beyond 350ms double-click threshold
  await p.click('#idleMilFlag')
  const secondSel = await p.evaluate(() => window.__oliveBay.units.filter(u => u.selected).map(u => u.id))
  assert.equal(secondSel.length, 1, 'Second single-click selects 1 soldier')
  assert.notEqual(secondSel[0], firstSel[0].id, 'Second single-click should cycle to the next idle soldier')

  // Double-click idle military flag selects all idle soldiers.
  await p.dblclick('#idleMilFlag')
  const allIdleSel = await p.evaluate(() => window.__oliveBay.units.filter(u => u.selected).map(u => u.kind))
  assert.deepEqual(allIdleSel, ['infantry', 'infantry'], 'Double-click idle military flag selects both soldiers')

  // 3. Select All Military via #allMil button and M hotkey (excluding villagers).
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(() => window.__oliveBay.units.filter(u => u.selected).length), 0)
  await p.click('#allMil')
  const armyBtnSel = await p.evaluate(() => window.__oliveBay.units.filter(u => u.selected).map(u => u.kind))
  assert.deepEqual(armyBtnSel, ['infantry', 'infantry'], '#allMil selects only military units')

  await p.keyboard.press('Escape')
  await p.keyboard.press('m')
  const armyKeySel = await p.evaluate(() => window.__oliveBay.units.filter(u => u.selected).map(u => u.kind))
  assert.deepEqual(armyKeySel, ['infantry', 'infantry'], 'M hotkey selects all military units')

  // 4. Stance switching: Defensive -> guardCell set; Stand Ground -> holds position without attacking nearby Red House.
  await p.click('#stanceDef')
  const defState = await p.evaluate(() => ({
   stances: window.__oliveBay.units.filter(u => u.team === 0 && u.kind !== 'villager').map(u => ({ stance: u.stance, guard: u.guardCell })),
   active: document.getElementById('stanceDef').classList.contains('active')
  }))
  assert.equal(defState.active, true, 'Defensive button should be active')
  assert.ok(defState.stances.every(s => s.stance === 'defensive' && s.guard >= 0), 'Both soldiers should be Defensive with guardCell set')

  await p.click('#stanceHold')
  assert.equal(await p.evaluate(() => document.getElementById('stanceHold').classList.contains('active')), true, 'Stand Ground button should be active')

  // Move Stand Ground soldiers to (28, 41) — ~3 cells from Red House at (24, 41), inside normal 4.2 sight but outside 1.35 melee range.
  await p.evaluate(() => window.__oliveBay.focusCell(27, 41))
  await p.waitForTimeout(80)
  const nearHouse = await p.evaluate(() => window.__oliveBay.cellToScreen(28, 41))
  await p.mouse.click(nearHouse.x, nearHouse.y, { button: 'right' })

  // Wait until soldiers actually arrive near (28, 41) and become idle again.
  await p.waitForFunction(() => {
   const h = window.__oliveBay.objects.find(o => o.type === 5 && o.team === 1 && o.x === 24)
   const mil = window.__oliveBay.units.filter(u => u.team === 0 && u.kind !== 'villager')
   return h && window.__oliveBay.militaryCounts.idle === 2 && mil.every(u => Math.hypot(u.sx - h.sx, u.sy - h.sy) < 180)
  }, null, { timeout: 30000 })
  const houseHpBefore = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 5 && o.team === 1 && o.x === 24).hp)
  await p.waitForTimeout(800)
  const houseHpAfterHold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 5 && o.team === 1 && o.x === 24).hp)
  assert.equal(houseHpAfterHold, houseHpBefore, 'Stand Ground soldiers should hold position and NOT chase nearby Red House')

  // Switch back to Aggressive -> soldiers immediately engage and damage the Red House!
  await p.click('#stanceAgg')
  await p.waitForFunction(hp0 => {
   const h = window.__oliveBay.objects.find(o => o.type === 5 && o.team === 1 && o.x === 24)
   return !h || h.hp < hp0
  }, houseHpBefore, { timeout: 20000 })

  assert.deepEqual(errors, [], 'Zero page errors')
  console.log('ALL MILITARY CONTROLS CHECKS PASSED!')
 } finally {
  await browser.close()
 }
})()
