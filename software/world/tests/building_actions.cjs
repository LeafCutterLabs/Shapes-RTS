// Verifies clicking any own building lets the player upgrade it (with real stat bonuses) or destroy it (with 2-click confirm & refund).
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
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 3)
  })

  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#ageBadge')

  // 1. Town Center is protected from destruction
  const tc = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0))
  await p.mouse.click(tc.sx, tc.sy - 20)
  await p.waitForSelector('#plans:not([hidden])')
  assert.ok(await p.$('#ageUpBtn'), 'Town Center should show Age-Up button')
  assert.equal(await p.$('#destroyBtn'), null, 'Town Center must not show Destroy button')
  console.log('1. Town Center protected from destroy & keeps Age-Up!')

  // 2. Gather a little Wood & Gold so we can afford a House upgrade (35w + 20g)
  const workers = await p.evaluate(() => window.__oliveBay.workers)
  const tree = await p.evaluate(() => {
   const tc = window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0)
   return window.__oliveBay.objects
    .filter(o => o.type === 7 || o.type === 8)
    .sort((a, b) => Math.hypot(a.x - tc.x, a.y - tc.y) - Math.hypot(b.x - tc.x, b.y - tc.y))[0]
  })
  const gold = await p.evaluate(() => {
   const tc = window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0)
   return window.__oliveBay.objects
    .filter(o => o.type === 10)
    .sort((a, b) => Math.hypot(a.x - tc.x, a.y - tc.y) - Math.hypot(b.x - tc.x, b.y - tc.y))[0]
  })
  // Send first 3 villagers to wood, next 2 to gold
  for (let i = 0; i < 3; i++) {
   await p.mouse.click(workers[i].sx, workers[i].sy)
   await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  }
  for (let i = 3; i < 5; i++) {
   await p.mouse.click(workers[i].sx, workers[i].sy)
   await p.mouse.click(gold.sx, gold.sy - 8, { button: 'right' })
  }
  await p.waitForFunction(() => window.__oliveBay.stats.Wood >= 40 && window.__oliveBay.stats.Gold >= 25, null, { timeout: 15000 })
  console.log('2. Gathered Wood & Gold for building upgrade!')

  // 3. Click a House -> Upgrade Lv 1 -> Lv 2 -> verify HP & pop cap increase (+5 -> +8)
  const houses = await p.evaluate(() => window.__oliveBay.objects.filter(o => o.type === 5 && o.team === 0))
  assert.ok(houses.length >= 2, 'Village fixture should have at least 2 houses')
  const h1 = houses[0]
  const popBefore = await p.evaluate(() => window.__oliveBay.pop.cap)
  const hpBefore = h1.maxHp

  await p.evaluate(([x, y]) => window.__oliveBay.focusCell(x, y), [h1.x, h1.y])
  await p.waitForTimeout(40)
  const h1Pos = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), h1.id)
  await p.mouse.click(h1Pos.sx, h1Pos.sy - 8)
  await p.waitForSelector('#upgradeBtn')
  await p.waitForSelector('#destroyBtn')
  assert.match(await p.innerText('#upgradeBtn'), /Upgrade · Lv 2/i)

  await p.click('#upgradeBtn')
  await p.waitForFunction(id => window.__oliveBay.objects.find(o => o.id === id)?.upgrading === true, h1.id, { timeout: 5000 })
  await p.waitForFunction(id => window.__oliveBay.objects.find(o => o.id === id)?.level === 2, h1.id, { timeout: 10000 })

  const h1After = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), h1.id)
  const popAfter = await p.evaluate(() => window.__oliveBay.pop.cap)
  assert.ok(h1After.maxHp > hpBefore, `Upgraded House maxHp should rise (${hpBefore} -> ${h1After.maxHp})`)
  assert.equal(popAfter, popBefore + 3, `Upgraded House should add +3 pop cap (${popBefore} -> ${popAfter})`)
  await p.waitForFunction(() => /Upgrade · Lv 3/i.test(document.getElementById('upgradeBtn')?.textContent || ''), null, { timeout: 5000 })
  console.log(`3. House upgraded to Lv 2 (HP ${hpBefore}->${h1After.maxHp}, Pop cap ${popBefore}->${popAfter})!`)

  // 4. Destroy second House: 1st click arms confirm, 2nd click destroys & refunds +20 wood
  const h2 = houses[1]
  await p.evaluate(([x, y]) => window.__oliveBay.focusCell(x, y), [h2.x, h2.y])
  await p.waitForTimeout(40)
  const h2Pos = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), h2.id)
  await p.mouse.click(h2Pos.sx, h2Pos.sy - 8)
  await p.waitForSelector('#destroyBtn')

  const woodBefore = await p.evaluate(() => window.__oliveBay.stats.Wood)
  // First click: confirmation state (building must still exist)
  await p.click('#destroyBtn')
  assert.match(await p.innerText('#destroyBtn'), /Confirm destroy/i)
  assert.ok(await p.evaluate(id => !!window.__oliveBay.objects.find(o => o.id === id), h2.id), '1st click must not destroy building yet')

  // Second click: destroys building, refunds +20 wood, closes menu
  await p.click('#destroyBtn')
  await p.waitForFunction(id => !window.__oliveBay.objects.find(o => o.id === id), h2.id, { timeout: 5000 })
  const woodAfter = await p.evaluate(() => window.__oliveBay.stats.Wood)
  const popAfterDestroy = await p.evaluate(() => window.__oliveBay.pop.cap)
  assert.ok(woodAfter >= woodBefore + 20, `Destroying House should refund at least 20 wood (${woodBefore} -> ${woodAfter})`)
  assert.equal(popAfterDestroy, popAfter - 5, `Destroying Lv 1 House should reduce pop cap by 5 (${popAfter} -> ${popAfterDestroy})`)
  assert.equal(await p.$('#plans:not([hidden])'), null, 'Destroying selected building should close menu')
  console.log(`4. House destroyed with 2-click confirm & +20w refund (${woodBefore}->${woodAfter})!`)

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL BUILDING DESTROY & UPGRADE TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
