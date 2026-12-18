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

  // Start Solo vs 1 Defender AI on Six Shores so we have room to boom through all 3 Ages, train a Colossus & Meteor Red's TC
  await p.click('#soloBtn')
  await p.waitForSelector('#soloModal:not([hidden])')
  await p.click('#soloCountBar button[data-n="1"]')
  await p.selectOption('#soloMap', 'six_shores')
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

  const sendAllToObj = async (fn) => {
   await p.click('#all')
   const o = await p.evaluate(s => window.__oliveBay.objects.find(eval(s)), fn.toString())
   assert.ok(o, 'Target resource must exist')
   await p.evaluate(({ x, y }) => window.__oliveBay.focusCell(x, y), o)
   await p.waitForTimeout(60)
   const fresh = await p.evaluate(id => window.__oliveBay.objects.find(x => x.id === id), o.id)
   await p.mouse.click(fresh.sx, fresh.sy - 6, { button: 'right' })
  }

  // 2. Gather Wood + Stone and build a Watch Tower (t=15, 2x2, 40w + 40s) near Blue's Six Shores base!
  await sendAllToObj(o => (o.type === 7 || o.type === 8) && o.x >= 5 && o.x <= 26 && o.y >= 36 && o.y <= 56)
  await p.waitForFunction(() => window.__oliveBay.stats.Wood >= 50, null, { timeout: 75000 })

  await sendAllToObj(o => o.type === 9 && o.x === 8)
  await p.waitForFunction(() => window.__oliveBay.stats.Stone >= 40, null, { timeout: 75000 })

  await p.click('#all')
  await p.click('#build')
  await p.waitForSelector('#plan15')
  await p.click('#plan15')
  await p.evaluate(() => window.__oliveBay.focusCell(20, 45))
  await p.waitForTimeout(60)
  const twPt = await p.evaluate(() => window.__oliveBay.cellToScreen(20, 45))
  await p.mouse.click(twPt.x, twPt.y)
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.type === 15 && o.team === 0 && !o.site), null, { timeout: 75000 })
  const twAge1 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0))
  assert.equal(twAge1.maxHp, 340, 'Age I Watch Tower should have 340 maxHp')
  console.log('2. Watch Tower (2x2, 340 HP) built and verified!')

  // 3. Real build order: a Farm, 300f + home Gold (450g) -> Classical Age II -> Healing Spring!
  await sendAllToObj(o => (o.type === 7 || o.type === 8) && o.x >= 5 && o.x <= 26 && o.y >= 36 && o.y <= 56)
  await p.waitForFunction(() => window.__oliveBay.stats.Wood >= 60, null, { timeout: 75000 })
  await p.click('#all')
  await p.click('#build')
  await p.click('#plan6')
  await p.evaluate(() => window.__oliveBay.focusCell(20, 51))
  await p.waitForTimeout(60)
  const farmPt = await p.evaluate(() => window.__oliveBay.cellToScreen(20, 51))
  await p.mouse.click(farmPt.x, farmPt.y)
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.type === 6 && o.team === 0 && !o.site), null, { timeout: 75000 })
  await sendAllToObj(o => o.type === 6 && o.team === 0)
  await p.waitForFunction(() => window.__oliveBay.stats.Food >= 300, null, { timeout: 75000 })

  await sendAllToObj(o => o.type === 10 && o.x === 21)
  await p.waitForFunction(() => window.__oliveBay.stats.Gold >= 420 || !window.__oliveBay.objects.some(o => o.type === 10 && o.x === 21), null, { timeout: 75000 })

  // Click Age badge to jump to TC and advance to Classical Age II!
  await p.click('#ageBadge')
  await p.waitForSelector('#ageUpBtn')
  await p.click('#ageUpBtn')

  // While Age II researches, gather Food for Heroic Age III + Colossus (640f)
  await sendAllToObj(o => o.type === 6 && o.team === 0)
  await p.waitForFunction(() => window.__oliveBay.age === 2, null, { timeout: 75000 })
  assert.equal(await p.innerText('#ageBadge'), 'II')
  await p.waitForSelector('#gpHeal:not([hidden])')
  const twAge2 = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0))
  assert.ok(twAge2.maxHp > 340, 'Classical Age should boost Watch Tower maxHp (+20%)')
  console.log('3. Classical Age II reached! Tower HP boosted:', twAge1.maxHp, '->', twAge2.maxHp)

  // Cast Healing Spring near our TC!
  await p.click('#home')
  await p.click('#gpHeal')
  const healSpot = await p.evaluate(() => window.__oliveBay.cellToScreen(16, 49))
  await p.mouse.click(healSpot.x, healSpot.y)
  await p.waitForFunction(() => window.__oliveBay.gpCooldown.heal > 0, null, { timeout: 5000 })
  console.log('4. Healing Spring God Power cast!')

  // Finish gathering 640 Food + 490 Gold (from safe southern Gold mine) for Heroic Age III + Colossus!
  await p.waitForFunction(() => window.__oliveBay.stats.Food >= 640, null, { timeout: 75000 })
  await sendAllToObj(o => o.type === 10 && o.x === 27)
  await p.waitForFunction(() => window.__oliveBay.stats.Gold >= 490, null, { timeout: 90000 })

  // 4. Advance to Heroic Age III (500f + 350g) -> unlock Colossus & Meteor Strike!
  await p.click('#ageBadge')
  await p.waitForSelector('#ageUpBtn')
  await p.click('#ageUpBtn')
  await p.waitForFunction(() => window.__oliveBay.age === 3, null, { timeout: 90000 })
  assert.equal(await p.innerText('#ageBadge'), 'III')
  await p.waitForSelector('#gpMeteor:not([hidden])')
  await p.click('#ageBadge')
  await p.waitForSelector('#train_myth')

  // Train Colossus Myth Unit!
  await p.click('#train_myth')
  await p.waitForFunction(() => window.__oliveBay.units.some(u => u.team === 0 && u.kind === 'myth'), null, { timeout: 60000 })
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
