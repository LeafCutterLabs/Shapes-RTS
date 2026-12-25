const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
const { useVillage } = require('./village')

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 740 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await useVillage(p)

  await p.addInitScript(() => {
   let clock = 0
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 80), 4)
  })

  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#soloBtn')
  // Use 0-AI Peaceful Sandbox on the saved village map so no Red raiders interrupt unit spawn verification
  await p.click('#soloBtn')
  await p.waitForSelector('#soloModal:not([hidden])')
  await p.click('#soloCountBar button[data-n="0"]')
  await p.selectOption('#soloMap', 'custom')
  await p.click('#startSoloBtn')
  await p.waitForTimeout(120)

  // 1. Turn TC Auto-queue ON *before* we have 50 Food -> verify it waits gracefully
  const tc = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0))
  await p.mouse.click(tc.sx, tc.sy - 16)
  await p.waitForSelector('#auto_villager')
  await p.click('#auto_villager')
  const tcAuto1 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0).autoQueue)
  assert.deepEqual(tcAuto1, ['villager'], 'TC should have villager auto-queued even while waiting for food')

  // Send 5 villagers to Farm to generate Food -> TC should auto-train at least 2 new villagers (5 -> 7)
  await p.click('#all')
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.team === 0))
  await p.mouse.click(farm.sx, farm.sy - 6, { button: 'right' })

  await p.waitForFunction(() => window.__oliveBay.units.filter(u => u.team === 0 && u.kind === 'villager').length >= 7, null, { timeout: 75000 })
  const vCount = await p.evaluate(() => window.__oliveBay.units.filter(u => u.team === 0 && u.kind === 'villager').length)
  console.log('1. TC Auto-queue spawned villagers automatically! Total villagers:', vCount)

  // Right-click #train_villager to toggle Auto-queue OFF
  const tcNow = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0))
  await p.mouse.click(tcNow.sx, tcNow.sy - 16)
  await p.waitForSelector('#train_villager')
  await p.click('#train_villager', { button: 'right' })
  const tcAutoOff = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0).autoQueue)
  assert.deepEqual(tcAutoOff, [], 'Right-clicking unit button should toggle Auto-queue OFF')
  console.log('2. Right-click toggle OFF verified!')

  // Ensure at least 50 Food is banked for the Barracks Hoplite before reassigning villagers from the Farm.
  await p.waitForFunction(() => window.__oliveBay.stats.Food >= 50, null, { timeout: 60000 })

  // 2. Gather Wood, Stone, Gold, build a Barracks, and Auto-queue Hoplite + Toxotes rotation!
  await p.click('#all')
  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 20 && o.x <= 30 && o.y >= 25 && o.y <= 40))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Wood >= 160, null, { timeout: 75000 })

  await p.click('#all')
  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Stone >= 20, null, { timeout: 60000 })

  await p.click('#all')
  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 49))
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Gold >= 100, null, { timeout: 60000 })

  // Build Barracks at (41, 36)
  await p.click('#all')
  await p.click('#build')
  await p.waitForSelector('#plan14')
  await p.click('#plan14')
  const barPt = await p.evaluate(() => window.__oliveBay.cellToScreen(41, 36))
  await p.mouse.click(barPt.x, barPt.y)
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.type === 14 && o.team === 0 && !o.site), null, { timeout: 60000 })

  // Select Barracks, enable Auto-queue for Hoplite (tap loop btn) + Toxotes (right-click unit btn)
  const bar = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 14 && o.team === 0))
  await p.mouse.click(bar.sx, bar.sy - 10)
  await p.waitForSelector('#auto_infantry')
  await p.click('#auto_infantry')
  await p.click('#train_ranged', { button: 'right' })

  const barAuto = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 14 && o.team === 0).autoQueue)
  assert.deepEqual(barAuto, ['infantry', 'ranged'], 'Barracks should auto-queue both Hoplite and Toxotes')

  await p.screenshot({ path: process.env.TEMP + '/autoqueue-barracks.png' })

  // Wait for Barracks auto-queue to spawn at least 1 Hoplite AND 1 Toxotes automatically!
  await p.waitForFunction(() => {
   const us = window.__oliveBay.units.filter(u => u.team === 0)
   return us.some(u => u.kind === 'infantry') && us.some(u => u.kind === 'ranged')
  }, null, { timeout: 75000 })

  const army = await p.evaluate(() => window.__oliveBay.units.filter(u => u.team === 0 && u.kind !== 'villager').map(u => u.kind))
  console.log('3. Barracks multi-unit Auto-queue rotation verified! Spawned:', army)

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL AUTO-QUEUE TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
