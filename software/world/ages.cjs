const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 740 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))

  await p.addInitScript(() => {
   let clock = 0
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 3)
  })

  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#ageBadge')

  // Start Solo vs 1 Defender AI on Olive Bay Classic so our TC stays safe while testing all Ages & Meteor Strike
  await p.click('#soloBtn')
  await p.waitForSelector('#soloModal:not([hidden])')
  await p.click('#soloCountBar button[data-n="1"]')
  await p.selectOption('#soloMap', 'olive_bay')
  await p.selectOption('#soloEnemies select[data-ai-index="0"]', 'turtle')
  await p.click('#startSoloBtn')
  await p.waitForTimeout(120)

  // 1. Verify SFX mute toggle
  assert.equal(await p.innerText('#muteBtn'), '🔊')
  await p.click('#muteBtn')
  assert.equal(await p.innerText('#muteBtn'), '🔇')
  assert.equal(await p.evaluate(() => window.__oliveBay.muted), true)
  await p.click('#muteBtn')
  assert.equal(await p.innerText('#muteBtn'), '🔊')
  assert.equal(await p.innerText('#ageBadge'), 'I')
  console.log('1. SFX mute toggle & Age I badge verified!')

  // 2. Gather Wood + Stone and build a Watch Tower (t=15, 2x2, 40w + 40s)
  await p.click('#all')
  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 20 && o.x <= 30 && o.y >= 25 && o.y <= 40))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Wood >= 50, null, { timeout: 25000 })

  await p.click('#all')
  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Stone >= 40, null, { timeout: 25000 })

  await p.click('#all')
  await p.click('#build')
  await p.waitForSelector('#plan15')
  await p.click('#plan15')
  const twPt = await p.evaluate(() => window.__oliveBay.cellToScreen(41, 37))
  await p.mouse.click(twPt.x, twPt.y)
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.type === 15 && o.team === 0 && !o.site), null, { timeout: 25000 })
  const twAge1 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0))
  assert.equal(twAge1.maxHp, 340, 'Age I Watch Tower should have 340 maxHp')
  console.log('2. Watch Tower (2x2, 340 HP) built and verified!')

  // 3. Gather Food + Gold to advance Age I -> Age II (Classical Age: 300f + 200g)
  await p.click('#all')
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.team === 0))
  await p.mouse.click(farm.sx, farm.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Food >= 960, null, { timeout: 45000 })

  await p.click('#all')
  const gold1 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 49))
  await p.mouse.click(gold1.sx, gold1.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Gold >= 440, null, { timeout: 35000 })

  // Mine 2nd gold deposit so we have enough for Age II (200g) + Age III (350g) + Colossus (140g) = 690g!
  await p.click('#all')
  const gold2 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 14))
  await p.evaluate(({ x, y }) => window.__oliveBay.focusCell(x, y), gold2)
  await p.waitForTimeout(80)
  const g2Fresh = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), gold2.id)
  await p.mouse.click(g2Fresh.sx, g2Fresh.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Gold >= 700, null, { timeout: 35000 })

  // Click Age badge to jump to TC and advance to Classical Age II!
  await p.click('#ageBadge')
  await p.waitForSelector('#ageUpBtn')
  await p.click('#ageUpBtn')
  await p.waitForFunction(() => window.__oliveBay.age === 2, null, { timeout: 25000 })
  assert.equal(await p.innerText('#ageBadge'), 'II')
  await p.waitForSelector('#gpHeal:not([hidden])')
  const twAge2 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0))
  assert.ok(twAge2.maxHp > 340, 'Classical Age should boost Watch Tower maxHp (+20%)')
  console.log('3. Classical Age II reached! Tower HP boosted:', twAge1.maxHp, '->', twAge2.maxHp)

  // Cast Healing Spring near our TC!
  await p.click('#gpHeal')
  const healSpot = await p.evaluate(() => window.__oliveBay.cellToScreen(37, 41))
  await p.mouse.click(healSpot.x, healSpot.y)
  await p.waitForFunction(() => window.__oliveBay.gpCooldown.heal > 0, null, { timeout: 5000 })
  console.log('4. Healing Spring God Power cast!')

  // 4. Advance to Heroic Age III (500f + 350g) -> unlock Colossus & Meteor Strike!
  await p.click('#ageBadge')
  await p.waitForSelector('#ageUpBtn')
  await p.click('#ageUpBtn')
  await p.waitForFunction(() => window.__oliveBay.age === 3, null, { timeout: 30000 })
  assert.equal(await p.innerText('#ageBadge'), 'III')
  await p.waitForSelector('#gpMeteor:not([hidden])')
  await p.waitForSelector('#train_myth')

  // Train Colossus Myth Unit!
  await p.click('#train_myth')
  await p.waitForFunction(() => window.__oliveBay.units.some(u => u.team === 0 && u.kind === 'myth'), null, { timeout: 20000 })
  const colossus = await p.evaluate(() => window.__oliveBay.units.find(u => u.team === 0 && u.kind === 'myth'))
  assert.ok(colossus.maxHp >= 500, 'Heroic Age Colossus should have 522 HP')
  console.log('5. Heroic Age III & Colossus Myth Unit verified! Colossus HP:', colossus.maxHp)

  await p.screenshot({ path: process.env.TEMP + '/ages-heroic.png' })

  // 5. Cast Meteor Strike on Red Enemy Town Center & verify damage!
  const redTcBefore = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 1))
  await p.evaluate(({ x, y }) => window.__oliveBay.focusCell(x + 2, y + 2), redTcBefore)
  await p.waitForTimeout(80)
  const redTcScreen = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), redTcBefore.id)
  await p.click('#gpMeteor')
  await p.mouse.click(redTcScreen.sx, redTcScreen.sy - 10)
  await p.waitForFunction(([id, hpBefore]) => {
   const o = window.__oliveBay.objects.find(x => x.id === id)
   return !o || o.hp < hpBefore
  }, [redTcBefore.id, redTcBefore.hp], { timeout: 10000 })
  const redTcAfter = await p.evaluate(id => window.__oliveBay.objects.find(x => x.id === id), redTcBefore.id)
  console.log('6. Meteor Strike verified! Red TC HP:', redTcBefore.hp, '->', redTcAfter ? redTcAfter.hp : 0)

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL WATCH TOWER, AGE-UP, MYTH UNIT, GOD POWERS & SFX TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
