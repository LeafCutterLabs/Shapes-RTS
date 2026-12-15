const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
const SCRATCH = 'C:/Users/sdaddy/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/1c8d4a59-815f-4d0d-806b-6f659a37dc9c/scratch'

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const room = 'test_' + Date.now()
  const url = `http://127.0.0.1:8788/?room=${room}`
  const ctx1 = await browser.newContext({ viewport: { width: 1200, height: 720 } })
  const ctx2 = await browser.newContext({ viewport: { width: 1200, height: 720 } })
  const p1 = await ctx1.newPage()
  const p2 = await ctx2.newPage()
  const errors = []
  p1.on('pageerror', e => errors.push('P1: ' + e.message))
  p2.on('pageerror', e => errors.push('P2: ' + e.message))

  await Promise.all([p1.goto(url), p2.goto(url)])
  await Promise.all([
   p1.waitForSelector('#mpBtn'),
   p2.waitForSelector('#mpBtn')
  ])

  // Player 1 (Blue Host) opens LAN Lobby
  await p1.click('#mpBtn')
  await p1.waitForSelector('#seats .seat.mine')
  await p1.fill('#playerName', 'Dad')
  await p1.locator('#playerName').dispatchEvent('change')

  // Player 2 (Red Guest) opens LAN Lobby
  await p2.click('#mpBtn')
  await p2.waitForSelector('#seats .seat.mine')
  await p2.fill('#playerName', 'Leo')
  await p2.locator('#playerName').dispatchEvent('change')

  // Wait until both players see each other in the live SSE lobby
  await p1.waitForFunction(() => document.getElementById('seats').textContent.includes('Leo'), null, { timeout: 8000 })
  await p2.waitForFunction(() => document.getElementById('seats').textContent.includes('Dad'), null, { timeout: 8000 })
  await p1.screenshot({ path: SCRATCH + '/bay_lobby.png' })
  console.log('1. Both players joined LAN lobby and synced names live!')

  // Host starts Twin Shores 1v1 match!
  await p1.click('#startMpBtn')
  await Promise.all([
   p1.waitForFunction(() => window.__oliveBay.inMultiplayer && window.__oliveBay.mpTick >= 2, null, { timeout: 8000 }),
   p2.waitForFunction(() => window.__oliveBay.inMultiplayer && window.__oliveBay.mpTick >= 2, null, { timeout: 8000 })
  ])

  const t1 = await p1.evaluate(() => window.__oliveBay.myTeam)
  const t2 = await p2.evaluate(() => window.__oliveBay.myTeam)
  assert.equal(t1, 0, 'P1 should be Blue (team 0)')
  assert.equal(t2, 1, 'P2 should be Red (team 1)')
  console.log('2. Match started on Twin Shores! P1=Blue, P2=Red')

  // Blue orders all Blue villagers to gather Blue's SW Gold (26, 56)
  await p1.click('#all')
  const blueGold = await p1.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 26 && o.y === 56))
  assert(blueGold, 'Blue starter gold should exist')
  await p1.mouse.click(blueGold.sx, blueGold.sy - 6, { button: 'right' })

  // Red orders all Red villagers to gather Red's NE Gold (44, 10)
  await p2.click('#all')
  const redGold = await p2.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 44 && o.y === 10))
  assert(redGold, 'Red starter gold should exist')
  await p2.mouse.click(redGold.sx, redGold.sy - 6, { button: 'right' })

  // Wait for BOTH players to harvest & deliver Gold over real 80ms LAN turns!
  await Promise.all([
   p1.waitForFunction(() => window.__oliveBay.stats.Gold >= 20, null, { timeout: 25000 }),
   p2.waitForFunction(() => window.__oliveBay.stats.Gold >= 20, null, { timeout: 25000 })
  ])

  await p1.screenshot({ path: SCRATCH + '/bay_mp_blue.png' })
  await p2.screenshot({ path: SCRATCH + '/bay_mp_red.png' })

  // Cross-check deterministic lockstep sync: compare unit counts & remaining Gold across BOTH browsers!
  const snap1 = await p1.evaluate(() => ({
   tick: window.__oliveBay.mpTick,
   stats: window.__oliveBay.stats,
   units: window.__oliveBay.units.length,
   blueGoldLeft: window.__oliveBay.objects.find(o => o.type === 10 && o.x === 26 && o.y === 56)?.left,
   redGoldLeft: window.__oliveBay.objects.find(o => o.type === 10 && o.x === 44 && o.y === 10)?.left
  }))
  const snap2 = await p2.evaluate(() => ({
   tick: window.__oliveBay.mpTick,
   stats: window.__oliveBay.stats,
   units: window.__oliveBay.units.length,
   blueGoldLeft: window.__oliveBay.objects.find(o => o.type === 10 && o.x === 26 && o.y === 56)?.left,
   redGoldLeft: window.__oliveBay.objects.find(o => o.type === 10 && o.x === 44 && o.y === 10)?.left
  }))
  console.log('3. Lockstep sync check:', { p1: snap1, p2: snap2 })
  assert.equal(snap1.units, 20, '20 total villagers (10 Blue + 10 Red)')
  assert.equal(snap2.units, 20, '20 total villagers on P2 too')
  assert(snap1.blueGoldLeft < 450 && snap1.redGoldLeft < 450, 'P1 sees BOTH Blue and Red harvesting live!')
  assert(snap2.blueGoldLeft < 450 && snap2.redGoldLeft < 450, 'P2 sees BOTH Blue and Red harvesting live!')
  assert(Math.abs(snap1.blueGoldLeft - snap2.blueGoldLeft) <= 20, 'Blue gold synced across both browsers')
  assert(Math.abs(snap1.redGoldLeft - snap2.redGoldLeft) <= 20, 'Red gold synced across both browsers')

  assert.deepEqual(errors, [])
  console.log('2-BROWSER REAL-TIME LAN MULTIPLAYER VERIFIED WITH ZERO ERRORS!')
  await ctx1.close(); await ctx2.close()
 } finally { await browser.close() }
})()
