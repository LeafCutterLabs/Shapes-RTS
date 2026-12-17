const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1060, height: 660 }, hasTouch: true })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#hint:text("Select villagers")')
  await p.waitForTimeout(1200)
  console.log('FPS:', await p.innerText('#fps'))
  await p.screenshot({ path: process.env.TEMP + '/bay.png' })

  const w0 = await p.evaluate(() => window.__oliveBay.workers[0])
  await p.touchscreen.tap(w0.sx, w0.sy)
  console.log(await p.innerText('#hint'))
  assert.match(await p.innerText('#hint'), /1 selected/)

  const box = await p.evaluate(() => {
   const ws = window.__oliveBay.workers
   return {
    x1: Math.min(...ws.map(w => w.sx)) - 25,
    y1: Math.min(...ws.map(w => w.sy)) - 25,
    x2: Math.max(...ws.map(w => w.sx)) + 25,
    y2: Math.max(...ws.map(w => w.sy)) + 25
   }
  })
  await p.mouse.move(box.x1, box.y1); await p.mouse.down(); await p.mouse.move(box.x2, box.y2, { steps: 8 }); await p.mouse.up()
  assert.match(await p.innerText('#hint'), /10 selected/)

  const cdp = await p.context().newCDPSession(p)
  for (const [type, touchPoints] of [['touchStart', [{ x: w0.sx, y: w0.sy }]], ['touchMove', [{ x: box.x2 - 5, y: box.y2 - 5 }]], ['touchEnd', []]]) {
   await cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  }
  assert.match(await p.innerText('#hint'), /^[2-9]|10 selected/)

  await p.mouse.move(800, 220); await p.mouse.down({ button: 'right' }); await p.mouse.move(900, 220, { steps: 5 }); await p.mouse.up({ button: 'right' })
  await p.click('#home')
  await p.click('#all')
  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 49))
  await p.touchscreen.tap(gold.sx, gold.sy - 8)
  console.log(await p.innerText('#hint'))
  await p.waitForFunction(() => Number(document.querySelector('#val_Gold').textContent) > 0, null, { timeout: 18000 })
  console.log('HUD Gold:', await p.innerText('#val_Gold'), 'Gatherers:', await p.innerText('#vil_Gold'))

  p.on('dialog', d => d.accept())
  await p.click('#edit'); await p.selectOption('#brush', '10')
  const spot = await p.evaluate(() => window.__oliveBay.cellToScreen(52, 26))
  await p.mouse.click(spot.x, spot.y); await p.click('#save')
  await p.reload(); await p.waitForSelector('#hint:text("Select villagers")')
  const savedHasGold = await p.evaluate(() => JSON.parse(localStorage.oliveBayV3).objs.some(o => o.t === 10 && o.x === 51 && o.y === 25))
  assert.equal(savedHasGold, true)
  assert.deepEqual(errors, [])
 } finally { await browser.close() }
})()
