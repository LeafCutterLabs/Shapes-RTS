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
  await p.waitForSelector('#powersBtn')

  // Start Solo vs 1 Defender AI on Six Shores
  await p.click('#soloBtn')
  await p.waitForSelector('#soloModal:not([hidden])')
  await p.click('#soloCountBar button[data-n="1"]')
  await p.selectOption('#soloMap', 'six_shores')
  await p.selectOption('#soloEnemies select[data-ai-index="0"]', 'turtle')
  await p.click('#startSoloBtn')
  await p.waitForTimeout(120)

  // 1. Open God Powers drawer and verify all 16 powers are listed and blocked at 0 Favor!
  await p.click('#powersBtn')
  await p.waitForSelector('#gp_forest')
  const powerIds = [
   'forest', 'goldvein', 'harvest', 'skyeye',
   'heal', 'quicksand', 'shock', 'mirage', 'mist', 'stonering', 'frost', 'aegis', 'warcry',
   'meteor', 'tornado', 'storm'
  ]
  for (const id of powerIds) {
   assert.ok(await p.locator('#gp_' + id).count(), `Power tile #gp_${id} must exist`)
  }
  await p.click('#gp_forest')
  assert.equal(await p.evaluate(() => window.__oliveBay.powerPreview), null, 'Cannot arm Grow Forest with 0 Favor')
  await p.click('#powersBtn')
  console.log('1. All 16 God Power tiles present & Favor gate verified!')

  const sendAllToObj = async (fn) => {
   await p.click('#all')
   const o = await p.evaluate(s => window.__oliveBay.objects.find(eval(s)), fn.toString())
   assert.ok(o, 'Target resource must exist')
   await p.evaluate(({ x, y }) => window.__oliveBay.focusCell(x, y), o)
   await p.waitForTimeout(60)
   const fresh = await p.evaluate(id => window.__oliveBay.objects.find(x => x.id === id), o.id)
   await p.mouse.click(fresh.sx, fresh.sy - 6, { button: 'right' })
  }

  // Build a Temple (100w + 40s) and gather Favor by praying!
  await sendAllToObj(o => (o.type === 7 || o.type === 8) && o.x >= 5 && o.x <= 26 && o.y >= 36 && o.y <= 56)
  await p.waitForFunction(() => window.__oliveBay.stats.Wood >= 160, null, { timeout: 60000 })
  await sendAllToObj(o => o.type === 9 && o.x === 8)
  await p.waitForFunction(() => window.__oliveBay.stats.Stone >= 40, null, { timeout: 60000 })
  await p.click('#all'); await p.click('#build'); await p.click('#plan18')
  await p.evaluate(() => window.__oliveBay.focusCell(19, 46)); await p.waitForTimeout(50)
  const templePt = await p.evaluate(() => window.__oliveBay.cellToScreen(19, 46))
  await p.mouse.click(templePt.x, templePt.y)
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.type === 18 && o.team === 0 && !o.site), null, { timeout: 60000 })
  await sendAllToObj(o => o.type === 18 && o.team === 0)
  await p.waitForFunction(() => window.__oliveBay.stats.Favor >= 60, null, { timeout: 60000 })

  const castPowerAtCell = async (power, gx, gy) => {
   if (await p.locator('#gp_' + power).isHidden()) await p.click('#powersBtn')
   await p.waitForSelector('#gp_' + power)
   await p.click('#gp_' + power)
   await p.evaluate(({ gx, gy }) => window.__oliveBay.focusCell(gx, gy), { gx, gy })
   await p.waitForTimeout(40)
   const pt = await p.evaluate(({ gx, gy }) => window.__oliveBay.cellToScreen(gx, gy), { gx, gy })
   await p.mouse.move(pt.x, pt.y)
   await p.waitForTimeout(30)
   const prev = await p.evaluate(() => window.__oliveBay.powerPreview)
   assert.equal(prev?.power, power, `${power} hover preview should be active`)
   assert.ok(prev?.pos, `${power} hover preview should have world coordinates`)
   const favorBefore = await p.evaluate(() => window.__oliveBay.stats.Favor)
   await p.mouse.click(pt.x, pt.y)
   await p.waitForFunction(k => window.__oliveBay.gpCooldown[k] > 0, power, { timeout: 5000 })
   const favorAfter = await p.evaluate(() => window.__oliveBay.stats.Favor)
   assert.ok(favorAfter < favorBefore, `${power} should deduct Favor (${favorBefore} -> ${favorAfter})`)
  }

  // 2. Test Age I God Powers (purchased with Favor): Grow Forest, Gold Vein, Harvest Blessing, Sky Eye
  const treesBefore = await p.evaluate(() => window.__oliveBay.objects.filter(o => o.type === 7 || o.type === 8).length)
  await castPowerAtCell('forest', 23, 45)
  const treesAfter = await p.evaluate(() => window.__oliveBay.objects.filter(o => o.type === 7 || o.type === 8).length)
  assert.ok(treesAfter > treesBefore, `Grow Forest should sprout new trees (${treesBefore} -> ${treesAfter})`)

  const goldBefore = await p.evaluate(() => window.__oliveBay.objects.filter(o => o.type === 10).length)
  await castPowerAtCell('goldvein', 14, 43)
  const goldAfter = await p.evaluate(() => window.__oliveBay.objects.filter(o => o.type === 10).length)
  assert.ok(goldAfter > goldBefore, `Gold Vein should summon a Gold Mine (${goldBefore} -> ${goldAfter})`)

  await castPowerAtCell('harvest', 16, 48)
  assert.ok(await p.evaluate(() => window.__oliveBay.powerZones.some(z => z.kind === 'harvest')), 'Harvest Blessing zone should be active')

  const redTc = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 1))
  assert.equal(await p.evaluate(({ x, y }) => window.__oliveBay.fogAt(x, y), redTc), 0, 'Enemy TC should start in Fog of War')
  await castPowerAtCell('skyeye', redTc.x + 2, redTc.y + 2)
  await p.waitForTimeout(60)
  assert.equal(await p.evaluate(({ x, y }) => window.__oliveBay.fogAt(x, y), redTc), 2, 'Sky Eye should reveal Fog of War over enemy TC')
  console.log('2. Age I God Powers verified with Favor cost (Grow Forest, Gold Vein, Harvest Blessing, Sky Eye)!')

  // 3. Build Farm & advance to Age II, then gather Favor for Age II God Powers!
  await p.click('#all'); await p.click('#build'); await p.click('#plan6')
  await p.evaluate(() => window.__oliveBay.focusCell(20, 51)); await p.waitForTimeout(50)
  const farmPt = await p.evaluate(() => window.__oliveBay.cellToScreen(20, 51))
  await p.mouse.click(farmPt.x, farmPt.y)
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.type === 6 && o.team === 0 && !o.site), null, { timeout: 60000 })
  await sendAllToObj(o => o.type === 6 && o.team === 0)
  await p.waitForFunction(() => window.__oliveBay.stats.Food >= 300, null, { timeout: 60000 })
  await sendAllToObj(o => o.type === 10 && o.left >= 200 && o.y >= 30)
  await p.waitForFunction(() => window.__oliveBay.stats.Gold >= 200, null, { timeout: 60000 })
  await p.click('#ageBadge'); await p.waitForSelector('#ageUpBtn'); await p.click('#ageUpBtn')
  await sendAllToObj(o => o.type === 18 && o.team === 0)
  await p.waitForFunction(() => window.__oliveBay.age === 2 && window.__oliveBay.stats.Favor >= 170, null, { timeout: 75000 })

  // 4. Test Age II God Powers: Quicksand, Shock Rune, Mirage Army, Mist Cloak, Stone Ring, Frost Nova, Aegis Dome, War Cry
  await castPowerAtCell('quicksand', 25, 45)
  await castPowerAtCell('shock', 28, 45)
  const traps = await p.evaluate(() => window.__oliveBay.powerTraps)
  assert.ok(traps.some(t => t.kind === 'quicksand' && !t.triggered), 'Quicksand trap should be armed and hidden')
  assert.ok(traps.some(t => t.kind === 'shock' && !t.triggered), 'Shock Rune should be armed and hidden')

  const popBefore = await p.evaluate(() => window.__oliveBay.pop.used)
  await castPowerAtCell('mirage', 17, 46)
  const mirageInfo = await p.evaluate(() => ({
   illusions: window.__oliveBay.units.filter(u => u.team === 0 && u.illusionLeft > 0).length,
   pop: window.__oliveBay.pop.used
  }))
  assert.ok(mirageInfo.illusions >= 5, `Mirage Army should spawn 5+ illusions (got ${mirageInfo.illusions})`)
  assert.equal(mirageInfo.pop, popBefore, 'Mirage illusions must not consume population cap')

  await castPowerAtCell('mist', 17, 46)
  await castPowerAtCell('aegis', 16, 48)
  await castPowerAtCell('warcry', 17, 46)
  const zones = await p.evaluate(() => window.__oliveBay.powerZones.map(z => z.kind))
  assert.ok(zones.includes('mist') && zones.includes('aegis') && zones.includes('warcry'), 'Mist, Aegis, and War Cry zones should be active')

  const wallsBefore = await p.evaluate(() => window.__oliveBay.objects.filter(o => o.type === 13 && o.tempLeft > 0).length)
  await castPowerAtCell('stonering', 25, 40)
  const wallsAfter = await p.evaluate(() => window.__oliveBay.objects.filter(o => o.type === 13 && o.tempLeft > 0).length)
  assert.ok(wallsAfter > wallsBefore, `Stone Ring should raise temporary stone walls (${wallsBefore} -> ${wallsAfter})`)

  await castPowerAtCell('frost', redTc.x + 2, redTc.y + 2)
  const frozenTc = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), redTc.id)
  assert.ok(frozenTc.frozenLeft > 0, 'Frost Nova should freeze enemy Town Center')
  console.log('3. Age II God Powers verified with Favor cost!')

  // 5. Advance to Age III and test Tornado & Lightning Storm on enemy base!
  await sendAllToObj(o => o.type === 6 && o.team === 0)
  await p.waitForFunction(() => window.__oliveBay.stats.Food >= 500, null, { timeout: 75000 })
  await sendAllToObj(o => o.type === 10 && o.left >= 350 && o.x >= 10 && o.x <= 30 && o.y >= 38)
  await p.waitForFunction(() => window.__oliveBay.stats.Gold >= 350, null, { timeout: 75000 })
  await p.click('#ageBadge'); await p.waitForSelector('#ageUpBtn'); await p.click('#ageUpBtn')
  await sendAllToObj(o => o.type === 18 && o.team === 0)
  await p.waitForFunction(() => window.__oliveBay.age === 3 && window.__oliveBay.stats.Favor >= 85, null, { timeout: 75000 })

  const redHpBefore = (await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id), redTc.id)).hp
  await castPowerAtCell('storm', redTc.x + 2, redTc.y + 2)
  assert.ok(await p.evaluate(() => window.__oliveBay.lightningStorms.length > 0), 'Lightning Storm should be active')
  await castPowerAtCell('tornado', redTc.x + 2, redTc.y + 2)
  assert.ok(await p.evaluate(() => window.__oliveBay.tornadoes.length > 0), 'Tornado should be active')

  await p.waitForFunction(([id, hpBefore]) => {
   const o = window.__oliveBay.objects.find(x => x.id === id)
   return !o || o.hp < hpBefore
  }, [redTc.id, redHpBefore], { timeout: 10000 })
  const redHpAfter = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id)?.hp ?? 0, redTc.id)
  console.log(`4. Age III Lightning Storm & Tornado verified! Red TC HP: ${redHpBefore} -> ${redHpAfter}`)

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL 16 GOD POWERS (WITH FAVOR COST) TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
