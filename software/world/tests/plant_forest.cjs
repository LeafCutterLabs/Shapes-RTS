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
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 6)
  })
  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#hint:text("Select villagers")')
  // Peaceful 0-AI solo match
  await p.click('#soloBtn'); await p.click('#soloCountBar button[data-n="0"]')
  await p.selectOption('#soloMap', 'custom'); await p.click('#startSoloBtn')

  // 1. Gather Wood so we can plant a forest barrier
  await p.click('#all')
  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 18 && o.x <= 25 && o.y >= 32 && o.y <= 39))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await p.waitForFunction(() => window.__oliveBay.stats.Wood >= 60, null, { timeout: 30000 })

  // 2. Press 'P' quick key to pick Plant Tree, then drag a 4-tile forest line at x=42..45, y=42
  await p.click('#all')
  await p.keyboard.press('p')
  await p.waitForSelector('#plan7.active')
  const startPt = await p.evaluate(() => window.__oliveBay.cellToScreen(42, 42))
  const endPt = await p.evaluate(() => window.__oliveBay.cellToScreen(45, 42))
  await p.mouse.move(startPt.x, startPt.y); await p.mouse.down()
  await p.mouse.move(endPt.x, endPt.y, { steps: 6 }); await p.mouse.up()

  // Verify 4 planting sites were created
  await p.waitForFunction(() => {
   const sites = window.__oliveBay.objects.filter(o => o.type === 7 && o.y === 42 && o.x >= 42 && o.x <= 45)
   return sites.length === 4
  }, null, { timeout: 5000 })
  console.log('1. Planted 4-tile tree line via P hotkey + drag')

  // 3. Wait for all 4 saplings to finish planting and start growing
  await p.waitForFunction(() => {
   const trees = window.__oliveBay.objects.filter(o => o.type === 7 && o.y === 42 && o.x >= 42 && o.x <= 45)
   return trees.length === 4 && trees.every(t => !t.site)
  }, null, { timeout: 30000 })

  // 4. Villagers automatically tend the saplings until all 4 reach full Tall Tree maturity (90 Wood, !growing)
  await p.waitForFunction(() => {
   const trees = window.__oliveBay.objects.filter(o => o.type === 7 && o.y === 42 && o.x >= 42 && o.x <= 45)
   return trees.length === 4 && trees.every(t => !t.growing && t.left === 90 && t.renderH >= 40)
  }, null, { timeout: 60000 })
  console.log('2. All 4 saplings auto-tended to full Tall Trees (90 Wood, 42px barrier)!')

  // 5. Plant 1 more sapling, step villagers away, then right-click the growing tree to verify manual tending
  await p.click('#all')
  await p.keyboard.press('p')
  const singlePt = await p.evaluate(() => window.__oliveBay.cellToScreen(43, 44))
  await p.mouse.click(singlePt.x, singlePt.y)
  await p.waitForFunction(() => {
   const t = window.__oliveBay.objects.find(o => o.type === 7 && o.x === 43 && o.y === 44)
   return t && !t.site && t.growing
  }, null, { timeout: 20000 })
  const openPt = await p.evaluate(() => window.__oliveBay.cellToScreen(40, 44))
  await p.mouse.click(openPt.x, openPt.y, { button: 'right' })
  await p.waitForTimeout(100)
  const sapling = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 7 && o.x === 43 && o.y === 44))
  await p.mouse.click(sapling.sx, sapling.sy - 4, { button: 'right' })
  await p.waitForSelector('#hint:text("tending forest")')
  await p.waitForFunction(() => {
   const t = window.__oliveBay.objects.find(o => o.type === 7 && o.x === 43 && o.y === 44)
   return t && !t.growing && t.left === 90
  }, null, { timeout: 30000 })
  console.log('3. Manual right-click tending verified!')

  assert.deepEqual(errors, [])
  console.log('ALL PLANT / GROW / TEND FOREST TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
