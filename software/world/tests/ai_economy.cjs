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
  await p.waitForSelector('#soloBtn')

  // Start Solo Skirmish vs 3 AIs: Red (Rusher), Gold (Defender), Purple (Conqueror)
  await p.click('#soloBtn')
  await p.waitForSelector('#soloModal:not([hidden])')
  await p.click('#soloCountBar button[data-n="3"]')
  await p.selectOption('#soloEnemies select[data-ai-index="0"]', 'rusher')
  await p.selectOption('#soloEnemies select[data-ai-index="1"]', 'turtle')
  await p.selectOption('#soloEnemies select[data-ai-index="2"]', 'boomer')
  await p.click('#startSoloBtn')
  await p.waitForTimeout(150)

  const initCounts = await p.evaluate(() => ({
   redVils: window.__oliveBay.units.filter(u => u.team === 1 && u.kind === 'villager').length,
   goldVils: window.__oliveBay.units.filter(u => u.team === 2 && u.kind === 'villager').length,
   purpleVils: window.__oliveBay.units.filter(u => u.team === 3 && u.kind === 'villager').length,
   initSoldiers: window.__oliveBay.units.filter(u => u.team > 0 && u.kind !== 'villager').length,
   goldTowers: window.__oliveBay.objects.filter(o => o.team === 2 && o.type === 15).length,
   purpleHouses: window.__oliveBay.objects.filter(o => o.team === 3 && o.type === 5).length
  }))
  assert.equal(initCounts.redVils, 5, 'Red AI should start with 5 villagers')
  assert.equal(initCounts.goldVils, 5, 'Gold AI should start with 5 villagers')
  assert.equal(initCounts.purpleVils, 5, 'Purple AI should start with 5 villagers')
  assert.equal(initCounts.initSoldiers, 0, 'AIs should start with 0 free soldiers (equal to human)')

  // Let AIs gather, build, and train through real queues!
  await p.waitForFunction(() => {
   const s = window.__oliveBay.allStocks
   const redGathered = s[1].Food + s[1].Wood + s[1].Gold > 0
   const goldGathered = s[2].Food + s[2].Wood + s[2].Stone + s[2].Gold > 0
   const purpleGathered = s[3].Food + s[3].Wood + s[3].Gold > 0
   return redGathered && goldGathered && purpleGathered
  }, null, { timeout: 60000 })
  console.log('1. All 3 AIs actively harvested real resources into stocks!')

  // Wait for real AI production & construction (Conqueror trains extra villagers, Defender builds Watch Tower or House!)
  await p.waitForFunction(([initP, initGH]) => {
   const b = window.__oliveBay
   const pVils = b.units.filter(u => u.team === 3 && u.kind === 'villager').length
   const gBlds = b.objects.filter(o => o.team === 2 && (o.type === 5 || o.type === 15)).length
   const anyQueue = b.objects.some(o => o.team > 0 && o.queue.length > 0)
   return pVils > initP && (gBlds > initGH || anyQueue)
  }, [initCounts.purpleVils, 0], { timeout: 90000 })

  const mid = await p.evaluate(() => {
   const b = window.__oliveBay
   return {
    stocks: b.allStocks.slice(1, 4),
    vils: [1, 2, 3].map(t => b.units.filter(u => u.team === t && u.kind === 'villager').length),
    army: [1, 2, 3].map(t => b.units.filter(u => u.team === t && u.kind !== 'villager').length),
    goldTowers: b.objects.filter(o => o.team === 2 && o.type === 15).length,
    houses: [1, 2, 3].map(t => b.objects.filter(o => o.team === t && o.type === 5).length),
    queues: b.objects.filter(o => o.team > 0 && o.queue.length > 0).map(o => ({ team: o.team, bld: o.name, q: o.queue }))
   }
  })
  console.log('2. Real AI economy growth verified:', mid)
  assert.ok(mid.vils[2] > initCounts.purpleVils, 'Conqueror AI trained additional villagers using its own Food!')

  // Verify Defender AI actually builds Watch Towers with its mined Stone & Wood
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.team === 2 && o.type === 15), null, { timeout: 75000 })
  // The Rusher wants no Stone at all once it is going, but still has to find enough for its Barracks.
  await p.waitForFunction(() => [1, 2, 3].every(t => window.__oliveBay.objects.some(o => o.team === t && o.type === 14)), null, { timeout: 60000 })
  console.log('3. Defender AI mined Stone + Wood and constructed a Watch Tower!')

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL FAIR RESOURCE-GATHERING AI ECONOMY TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
