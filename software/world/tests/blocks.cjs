const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  await Promise.all([
   ['Gold', 10, o => o.type === 10 && o.x === 49, 450],
   ['Stone', 9, o => o.type === 9 && o.x === 45, 300],
   ['Wood', 7, o => (o.type === 7 || o.type === 8) && o.x === 28 && o.y === 50, 60]
  ].map(async ([name, type, _pred, _minTotal]) => {
   const p = await browser.newPage({ viewport: { width: 1060, height: 660 } })
   await p.addInitScript(() => {
    let clock = 0
    window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 5)
   })
   await p.goto('http://127.0.0.1:8788/')
   await p.waitForSelector('#hint:text("Select villagers")')
   const target = await p.evaluate(name => {
    const objs = window.__oliveBay.objects
    if (name === 'Gold') return objs.find(o => o.type === 10 && o.x === 49)
    if (name === 'Stone') return objs.find(o => o.type === 9 && o.x === 45)
    return objs.find(o => (o.type === 7 || o.type === 8) && o.maxLeft === 90 && o.x >= 20 && o.x <= 50 && o.y >= 24 && o.y <= 52)
   }, name)
   assert(target, 'Missing target for ' + name)
   const heights = [target.renderH]
   const base = target.renderBase

   await p.click('#all')
   await p.mouse.click(target.sx, target.sy - 6, { button: 'right' })

   // Sample vertical height while depleting until object disappears at 0
   const start = Date.now()
   while (Date.now() - start < 130000) {
    const cur = await p.evaluate(id => window.__oliveBay.objects.find(o => o.id === id) || null, target.id)
    if (!cur) break
    assert.deepEqual(cur.renderBase, base, name + ' base should stay constant during vertical depletion')
    if (cur.renderH < heights[heights.length - 1] - 0.1) heights.push(cur.renderH)
    await p.waitForTimeout(40)
   }
   const gone = await p.evaluate(id => !window.__oliveBay.objects.some(o => o.id === id), target.id)
   console.log(name, 'vertical heights:', heights.length, heights[0].toFixed(1), '->', heights.at(-1).toFixed(1), 'gone:', gone)
   assert(gone, name + ' deposit should disappear at zero')
   assert(heights.length >= 3 && heights.every((h, i) => !i || h < heights[i - 1]), name + ' should shrink strictly vertically')
   await p.close()
  }))
 } finally { await browser.close() }
})()
