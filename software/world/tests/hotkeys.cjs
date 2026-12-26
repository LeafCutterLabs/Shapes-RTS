// Verifies comprehensive keyboard shortcuts: U upgrade, V/I train, Shift+key auto-queue, Tab cycle, X destroy, Z/X/C stances, +/- zoom, Ctrl+A, N mute, ? modal.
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
 { t: 6, x: 29, y: 39, m: 0 },  // Blue Farm
 { t: 5, x: 40, y: 34, m: 0 },  // Blue House 1 (to upgrade with U)
 { t: 5, x: 40, y: 37, m: 0 },  // Blue House 2 (to destroy with X x2)
 { t: 14, x: 39, y: 40, m: 0 }  // Blue Barracks (to cycle with Tab & train with I)
]
const SIZE = { 5: [2, 2], 6: [3, 3], 14: [4, 4] }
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
  await p.waitForSelector('#keysBtn')

  // 1. Hotkeys modal (? opens, Escape closes), rich hover tooltip (#tip), Zoom (+ / -), Mute (N), Ctrl+A select all
  await p.hover('#soloBtn')
  await p.waitForSelector('#tip:not([hidden])')
  assert.match(await p.innerText('#tip'), /Solo Skirmish/i, 'Hovering #soloBtn should show rich #tip tooltip')
  await p.keyboard.press('?')
  assert.equal(await p.isVisible('#keysModal'), true, '? should open Hotkeys modal')
  await p.keyboard.press('Escape')
  assert.equal(await p.isVisible('#keysModal'), false, 'Escape should close Hotkeys modal')

  const z0 = await p.evaluate(() => window.__oliveBay.camera.zoom)
  await p.keyboard.press('=')
  const z1 = await p.evaluate(() => window.__oliveBay.camera.zoom)
  assert.ok(z1 > z0, '= / + should zoom in')
  await p.keyboard.press('-')
  const z2 = await p.evaluate(() => window.__oliveBay.camera.zoom)
  assert.ok(z2 < z1, '- should zoom out')

  const muted0 = await p.evaluate(() => window.__oliveBay.muted)
  await p.keyboard.press('n')
  assert.equal(await p.evaluate(() => window.__oliveBay.muted), !muted0, 'N should toggle mute')
  await p.keyboard.press('n')

  await p.keyboard.down('Control'); await p.keyboard.press('a'); await p.keyboard.up('Control')
  assert.equal(await p.evaluate(() => window.__oliveBay.units.filter(u => u.selected).length), 5, 'Ctrl+A should select all own units')
  console.log('1. Global shortcuts (?, +/-, N, Ctrl+A) verified!')

  // 2. Gather Food, Wood, Gold so we can test U (upgrade), V (train villager), Shift+V (auto-queue), I (train Hoplite)
  const waitStock = (k, n) => p.waitForFunction(([k, n]) => window.__oliveBay.stats[k] >= n, [k, n], { timeout: 60000 })
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.team === 0))
  await p.mouse.click(farm.sx, farm.sy - 6, { button: 'right' })
  await waitStock('Food', 140)
  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 24 && o.x <= 33 && o.y >= 25 && o.y <= 38))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await waitStock('Wood', 50)
  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 30))
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await waitStock('Gold', 60)

  // 3. Click House 1 -> press U -> upgrades to Lv 2!
  const h1 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 5 && o.team === 0 && o.y === 34))
  await p.mouse.click(h1.sx, h1.sy - 10)
  await p.waitForSelector('#upgradeBtn')
  await p.keyboard.press('u')
  await p.waitForFunction(id => window.__oliveBay.objects.find(o => o.id === id)?.level === 2, h1.id, { timeout: 30000 })
  console.log('2. Building upgrade with U verified! (House Lv 1 -> Lv 2)')

  // 4. Click House 2 -> press X twice -> destroys it!
  const h2 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 5 && o.team === 0 && o.y === 37))
  await p.mouse.click(h2.sx, h2.sy - 10)
  await p.waitForSelector('#destroyBtn')
  await p.keyboard.press('x')
  await p.keyboard.press('x')
  await p.waitForFunction(id => !window.__oliveBay.objects.some(o => o.id === id), h2.id, { timeout: 10000 })
  console.log('3. Building destroy with X x2 verified!')

  // 5. Tab cycles production buildings (TC -> V trains Villager, Shift+V toggles auto-queue; Tab -> Barracks -> I trains Hoplite)
  await p.keyboard.press('Tab')
  await p.waitForSelector('#train_villager')
  await p.keyboard.press('v')
  await p.keyboard.down('Shift'); await p.keyboard.press('v'); await p.keyboard.up('Shift')
  const tcState = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0))
  assert.ok(tcState.queue.includes('villager'), 'V should queue Villager at Town Center')
  assert.ok(tcState.autoQueue.includes('villager'), 'Shift+V should toggle Auto-queue on Villager')

  await p.keyboard.press('Tab')
  await p.waitForSelector('#train_infantry')
  await p.keyboard.press('i')
  await p.waitForFunction(() => window.__oliveBay.units.some(u => u.team === 0 && u.kind === 'infantry'), null, { timeout: 30000 })
  console.log('4. Tab cycle + V / Shift+V / I unit training verified!')

  // 6. Select all military (M) -> Z / X / C switch stances!
  await p.keyboard.press('Escape')
  await p.keyboard.press('m')
  await p.keyboard.press('x')
  assert.equal(await p.evaluate(() => window.__oliveBay.units.find(u => u.kind === 'infantry').stance), 'defensive', 'X should set Defensive stance')
  await p.keyboard.press('c')
  assert.equal(await p.evaluate(() => window.__oliveBay.units.find(u => u.kind === 'infantry').stance), 'stand', 'C should set Stand Ground stance')
  await p.keyboard.press('z')
  assert.equal(await p.evaluate(() => window.__oliveBay.units.find(u => u.kind === 'infantry').stance), 'aggressive', 'Z should set Aggressive stance')
  console.log('5. Military stance shortcuts (Z/X/C) verified!')

  // 7. Auto-Scout / Roam (O): Hoplite starts roaming, moves outward to reveal fog, and O toggles off!
  const beforePos = await p.evaluate(() => {
   const u = window.__oliveBay.units.find(u => u.kind === 'infantry')
   return { x: u.x, y: u.y }
  })
  await p.keyboard.press('o')
  assert.equal(await p.evaluate(() => window.__oliveBay.units.find(u => u.kind === 'infantry').roaming), true, 'O should enable Auto-Scout / Roam')
  await p.waitForFunction(({ x, y }) => {
   const u = window.__oliveBay.units.find(u => u.kind === 'infantry')
   return Math.hypot(u.x - x, u.y - y) > 40
  }, beforePos, { timeout: 15000 })
  await p.keyboard.press('o')
  assert.equal(await p.evaluate(() => window.__oliveBay.units.find(u => u.kind === 'infantry').roaming), false, 'Pressing O again should stop roaming')
  console.log('6. Auto-Scout / Roam (O) exploration & toggle verified!')

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL KEYBOARD SHORTCUT TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
