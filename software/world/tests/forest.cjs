const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1060, height: 660 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(() => {
   let clock = 0
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 5)
  })
  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#hint:text("Select villagers")')
  await p.click('#all')
  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 18 && o.x <= 24 && o.y >= 32 && o.y <= 38))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  console.log(await p.innerText('#hint'))
  assert.match(await p.innerText('#hint'), /5 logging/)
  await p.waitForFunction(() => window.__oliveBay.stats.Wood >= 420, null, { timeout: 105000 })
  console.log(await p.innerText('#stats'))
  await p.screenshot({ path: process.env.TEMP + '/grove.png' })

  p.on('dialog', d => d.accept())
  await p.click('#edit'); await p.selectOption('#brush', '99')
  const openGrass = await p.evaluate(() => window.__oliveBay.cellToScreen(46, 39))
  await p.mouse.click(openGrass.x, openGrass.y); assert.match(await p.innerText('#hint'), /Grove planted/)
  await p.click('#undo'); await p.click('#edit')
  assert.equal(await p.innerText('#val_Wood'), '0')
  assert.deepEqual(errors, [])
 } finally { await browser.close() }
})()
