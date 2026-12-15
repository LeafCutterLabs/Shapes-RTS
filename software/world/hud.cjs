const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 740 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))

  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#idleFlag:not([hidden])')

  // 1. Verify NO text labels ("Food", "Wood", "Stone", "Gold") appear in #stats (only color-coded cubes + numbers)
  const statsText = await p.innerText('#stats')
  assert.doesNotMatch(statsText, /Food|Wood|Stone|Gold|Pop/i, 'Top bar must use colored boxes instead of resource words')
  assert.equal(await p.innerText('#idleCount'), '10', 'All 10 starting villagers should show on the idle flag')

  // 2. Click Idle Flag repeatedly -> rotates through distinct idle villagers!
  const seenIds = []
  for (let i = 0; i < 4; i++) {
   await p.click('#idleFlag')
   const sel = await p.evaluate(() => window.__oliveBay.workers.filter(w => w.selected).map(w => w.id))
   assert.equal(sel.length, 1, 'Clicking idle flag should select 1 idle villager')
   seenIds.push(sel[0])
  }
  assert.equal(new Set(seenIds).size, 4, 'Clicking idle flag 4 times should rotate through 4 different villagers')
  console.log('1. Idle flag rotation verified:', seenIds)

  // 3. Assign villagers across Food, Wood, Stone, Gold and verify live per-resource villager counters + idle flag drop!
  const assignOne = async (filterFn) => {
   await p.click('#idleFlag')
   const target = await p.evaluate(fnSrc => {
    const fn = eval(fnSrc)
    return window.__oliveBay.objects.find(fn)
   }, filterFn.toString())
   assert.ok(target, 'Target resource should exist on map')
   await p.evaluate(({ x, y }) => window.__oliveBay.focusCell(x, y), target)
   await p.waitForTimeout(80)
   const fresh = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), target.id)
   await p.mouse.click(fresh.sx, fresh.sy - 6, { button: 'right' })
   await p.waitForTimeout(60)
  }

  // Send 2 to Food (Farm), 3 to Wood (Tree), 1 to Stone, 2 to Gold -> leaves 2 Idle!
  await assignOne(o => o.type === 6 && o.team === 0)
  await assignOne(o => o.type === 6 && o.team === 0)
  await assignOne(o => o.type === 7 || o.type === 8)
  await assignOne(o => o.type === 7 || o.type === 8)
  await assignOne(o => o.type === 7 || o.type === 8)
  await assignOne(o => o.type === 9)
  await assignOne(o => o.type === 10)
  await assignOne(o => o.type === 10)

  await p.waitForTimeout(300)
  await p.click('#home')
  await p.waitForTimeout(150)

  const counts = await p.evaluate(() => ({
   api: window.__oliveBay.villagerCounts,
   food: document.getElementById('vil_Food').innerText.trim(),
   wood: document.getElementById('vil_Wood').innerText.trim(),
   stone: document.getElementById('vil_Stone').innerText.trim(),
   gold: document.getElementById('vil_Gold').innerText.trim(),
   idle: document.getElementById('idleCount').innerText.trim(),
   flagHidden: document.getElementById('idleFlag').hidden
  }))
  assert.equal(counts.food, '2', '2 villagers should be on Food')
  assert.equal(counts.wood, '3', '3 villagers should be on Wood')
  assert.equal(counts.stone, '1', '1 villager should be on Stone')
  assert.equal(counts.gold, '2', '2 villagers should be on Gold')
  assert.equal(counts.idle, '2', '2 villagers should remain Idle')
  assert.equal(counts.flagHidden, false, 'Idle flag must remain visible while 2 villagers are idle')
  console.log('2. Live per-resource villager counters verified:', counts.api)

  await p.screenshot({ path: process.env.TEMP + '/aom-hud-mixed.png', clip: { x: 0, y: 0, width: 1280, height: 120 } })
  await p.screenshot({ path: process.env.TEMP + '/aom-hud-full.png' })

  // 4. Click Wood resource chip to cycle through the 3 Wood gatherers, then Shift+click to select all 3!
  const woodIds = []
  for (let i = 0; i < 3; i++) {
   await p.click('#res_Wood')
   const sel = await p.evaluate(() => window.__oliveBay.workers.filter(w => w.selected).map(w => w.id))
   assert.equal(sel.length, 1)
   woodIds.push(sel[0])
  }
  assert.equal(new Set(woodIds).size, 3, 'Clicking Wood chip should cycle all 3 Wood gatherers')
  await p.click('#res_Wood', { modifiers: ['Shift'] })
  const allWood = await p.evaluate(() => window.__oliveBay.workers.filter(w => w.selected).length)
  assert.equal(allWood, 3, 'Shift+clicking Wood chip should select all 3 Wood gatherers')
  console.log('3. Clicking & Shift+clicking resource chip verified!')

  // 5. Shift+click Idle flag -> selects remaining 2 idle villagers -> assign to Gold -> Idle flag hides!
  await p.click('#idleFlag', { modifiers: ['Shift'] })
  const selIdle = await p.evaluate(() => window.__oliveBay.workers.filter(w => w.selected).length)
  assert.equal(selIdle, 2, 'Shift+clicking idle flag should select all 2 remaining idle villagers')
  const goldObj = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 49))
  await p.evaluate(({ x, y }) => window.__oliveBay.focusCell(x, y), goldObj)
  await p.waitForTimeout(80)
  const freshGold = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), goldObj.id)
  await p.mouse.click(freshGold.sx, freshGold.sy - 6, { button: 'right' })

  await p.waitForFunction(() => document.getElementById('idleFlag').hidden === true, null, { timeout: 3000 })
  assert.equal((await p.innerText('#vil_Gold')).trim(), '4', 'Gold gatherers should now be 4')
  console.log('4. Idle flag hides automatically at 0 idle!')

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL AOM TOP BAR & IDLE FLAG TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
