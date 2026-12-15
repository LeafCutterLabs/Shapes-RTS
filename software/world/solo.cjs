const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 760 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))

  // Step rAF multiple 80ms sub-steps per frame when __fast > 1 (respecting main.ts's 0.1s dt clamp)
  await p.addInitScript(() => {
   window.__fast = 1
   const orig = window.requestAnimationFrame.bind(window)
   let fakeNow = 0
   window.requestAnimationFrame = cb => orig(() => {
    const steps = window.__fast
    if (steps <= 1) { fakeNow += 32; cb(fakeNow); return }
    let nextCb = cb
    window.requestAnimationFrame = c => { nextCb = c; return 0 }
    for (let k = 0; k < steps && nextCb; k++) {
     const cur = nextCb; nextCb = null
     fakeNow += 80
     cur(fakeNow)
    }
    window.requestAnimationFrame = wrapped
    if (nextCb) wrapped(nextCb)
   })
   const wrapped = window.requestAnimationFrame
  })

  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#soloBtn')

  // 1. Open Solo Setup -> 0 AI Enemies (Peaceful Sandbox on Olive Bay Classic)
  await p.click('#soloBtn')
  await p.waitForSelector('#soloModal:not([hidden])')
  await p.click('#soloCountBar button[data-n="0"]')
  await p.selectOption('#soloMap', 'olive_bay')
  await p.click('#startSoloBtn')
  await p.waitForTimeout(300)

  const sandbox = await p.evaluate(() => ({
   tcs: window.__oliveBay.objects.filter(o => o.type === 4).map(o => o.team),
   enemyUnits: window.__oliveBay.units.filter(u => u.team !== 0).length,
   gameOver: window.__oliveBay.gameOver,
   badge: document.getElementById('teamBadge').textContent,
   hint: document.getElementById('hint').textContent
  }))
  assert.deepEqual(sandbox.tcs, [0], '0-AI Sandbox should only have Blue TC')
  assert.equal(sandbox.enemyUnits, 0, '0-AI Sandbox should have 0 enemy units')
  assert.equal(sandbox.gameOver, '', '0-AI Sandbox must not trigger automatic victory')
  assert.match(sandbox.badge, /Peaceful Sandbox/)
  console.log('1. Peaceful 0-AI Sandbox verified:', sandbox.badge)

  // 2. Open Solo Setup -> 5 AI Enemies with all 5 distinct styles (FFA)
  await p.click('#soloBtn')
  await p.waitForSelector('#soloModal:not([hidden])')
  await p.click('#soloCountBar button[data-n="5"]')
  await p.selectOption('#soloDip', 'ffa')
  // Explicitly assign all 5 styles across teams 1..5
  const styles = ['rusher', 'turtle', 'archer', 'boomer', 'balanced']
  for (let i = 0; i < 5; i++) {
   await p.selectOption(`#soloEnemies select[data-ai-index="${i}"]`, styles[i])
  }
  await p.screenshot({ path: process.env.TEMP + '/solo-modal.png' })
  await p.click('#startSoloBtn')
  await p.waitForTimeout(350)

  const fiveAi = await p.evaluate(() => {
   const b = window.__oliveBay
   const tcs = b.objects.filter(o => o.type === 4).map(o => o.team).sort()
   const byTeam = t => ({
    walls: b.objects.filter(o => o.team === t && o.type === 13).length,
    houses: b.objects.filter(o => o.team === t && o.type === 5).length,
    farms: b.objects.filter(o => o.team === t && o.type === 6).length,
    barracks: b.objects.filter(o => o.team === t && o.type === 14).length,
    units: b.units.filter(u => u.team === t).map(u => u.kind)
   })
   return {
    tcs,
    seats: b.seats,
    timers: b.aiTimers,
    badge: document.getElementById('teamBadge').textContent,
    red: byTeam(1),
    gold: byTeam(2),
    purple: byTeam(3),
    teal: byTeam(4),
    orange: byTeam(5)
   }
  })

  assert.deepEqual(fiveAi.tcs, [0, 1, 2, 3, 4, 5], 'All 6 Town Centers should spawn on Six Shores')
  assert.equal(fiveAi.seats.filter(s => s.kind === 'ai').length, 5, 'Should have 5 AI seats')
  assert.equal(new Set(fiveAi.seats.map(s => s.allyGroup)).size, 6, 'FFA should put all 6 teams in distinct allyGroups')
  // Style-specific verification:
  assert.ok(fiveAi.red.units.filter(k => k === 'cavalry').length >= 3, 'Rusher (Red) should start with heavy Cavalry')
  assert.ok(fiveAi.gold.walls >= 10, 'Defender (Gold) should start walled')
  assert.ok(fiveAi.gold.units.filter(k => k === 'ranged').length >= 4, 'Defender (Gold) should start with heavy archer garrison')
  assert.ok(fiveAi.purple.units.filter(k => k === 'ranged').length >= 3, 'Marksman (Purple) should start with Toxotes squad')
  assert.ok(fiveAi.teal.units.filter(k => k === 'villager').length === 3, 'Conqueror (Teal) should start with 3 gathering villagers')
  assert.ok(fiveAi.teal.houses >= 3 && fiveAi.teal.farms >= 2, 'Conqueror (Teal) should start with extra house & farm')
  assert.ok(fiveAi.timers[1] < fiveAi.timers[3] && fiveAi.timers[3] < fiveAi.timers[4], 'Rusher wave should come before Marksman and Conqueror')
  console.log('2. 5-AI distinct styles verified:', {
   badge: fiveAi.badge,
   redCav: fiveAi.red.units.filter(k => k === 'cavalry').length,
   goldWalls: fiveAi.gold.walls,
   purpleRanged: fiveAi.purple.units.filter(k => k === 'ranged').length,
   tealVillagers: fiveAi.teal.units.filter(k => k === 'villager').length,
   firstWaveTimers: fiveAi.timers.slice(1)
  })

  // Zoom out to inspect the full 6-base Six Shores island visually
  await p.evaluate(() => { window.__oliveBay.focusCell(36, 36) })
  await p.mouse.move(640, 380)
  for (let i = 0; i < 6; i++) await p.mouse.wheel(0, 180)
  await p.waitForTimeout(250)
  await p.screenshot({ path: process.env.TEMP + '/six-shores-5ai.png' })

  // 3. Accelerate sim just until Rusher launches wave 1 (~45s game time) and verify Conqueror is still quiet
  await p.evaluate(() => { window.__fast = 10 })
  await p.waitForFunction(() => window.__oliveBay.aiWaves[1] >= 1, null, { timeout: 10000 })
  await p.evaluate(() => { window.__fast = 1 })
  const waveCheck = await p.evaluate(() => ({
   waves: window.__oliveBay.aiWaves.slice(1),
   gameOver: window.__oliveBay.gameOver
  }))
  assert.ok(waveCheck.waves[0] >= 1, 'Rusher (Red) should have launched at least 1 early wave')
  assert.equal(waveCheck.waves[3], 0, 'Conqueror (Teal) should still be booming quietly early')
  console.log('3. Style-differentiated wave timing verified:', waveCheck.waves)

  // 4. Test "All AI vs You" diplomacy with 3 AIs
  await p.click('#soloBtn')
  await p.waitForSelector('#soloModal:not([hidden])')
  await p.click('#soloCountBar button[data-n="3"]')
  await p.selectOption('#soloDip', 'all_vs_me')
  await p.click('#startSoloBtn')
  await p.waitForTimeout(250)

  const teamAi = await p.evaluate(() => ({
   seats: window.__oliveBay.seats.filter(s => s.kind !== 'empty').map(s => ({ team: s.team, kind: s.kind, allyGroup: s.allyGroup, aiStyle: s.aiStyle })),
   badge: document.getElementById('teamBadge').textContent
  }))
  assert.equal(teamAi.seats.length, 4, 'Blue + 3 AIs = 4 active seats')
  assert.deepEqual(teamAi.seats.map(s => s.allyGroup), [0, 1, 1, 1], 'All AI vs You should ally all AIs in group 1')
  assert.match(teamAi.badge, /3 AI \(All vs You\)/)
  console.log('4. All AI vs You diplomacy verified:', teamAi.badge)

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL SOLO SKIRMISH (0-5 AI + 5 STYLES) TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
