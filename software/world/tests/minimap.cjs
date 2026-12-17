// The minimap: shows the map, moves the camera with mouse and touch, stays clear of the controls, marks attacks.
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  for (const [width, height] of [[1280, 760], [1024, 768], [1180, 820], [390, 844]]) {
   const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true }), p = await ctx.newPage(), errors = []
   p.on('pageerror', e => errors.push(e.message))
   await p.goto('http://127.0.0.1:8788/'); await p.waitForTimeout(500)
   const box = await p.locator('#minimap').boundingBox(), camera = () => p.evaluate(() => window.__oliveBay.camera)
   const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy]

   const filled = await p.evaluate(() => { const c = document.getElementById('minimap'); return new Set(new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer)).size })
   assert(filled > 50, 'the minimap is drawn')

   await p.mouse.click(...at(0.5, 0.5))
   let c = await camera(); assert(Math.abs(c.x) < 15 && Math.abs(c.y) < 15, 'clicking the middle looks at the middle')
   await p.mouse.move(...at(0.5, 0.5)); await p.mouse.down(); await p.mouse.move(...at(0.7, 0.4), { steps: 4 }); await p.mouse.up()
   c = await camera(); assert(Math.abs(c.x - 0.2 * 2448) < 20 && Math.abs(c.y + 0.1 * 1224) < 20, 'dragging follows the pointer')
   await p.touchscreen.tap(...at(0.3, 0.5))
   c = await camera(); assert(Math.abs(c.x + 0.2 * 2448) < 20, 'touch works')

   // Nothing in the bottom bar may sit under the minimap, even with the Build menu open.
   await p.click('#build')
   const clash = await p.evaluate(b => [...document.querySelectorAll('footer button, footer .panel, aside button')].filter(e => {
    const r = e.getBoundingClientRect()
    return r.width && r.left < b.x + b.width && r.right > b.x && r.top < b.y + b.height && r.bottom > b.y
   }).map(e => e.id || e.textContent), box)
   assert.deepEqual(clash, [], `${width}x${height}`)
   assert.deepEqual(errors, [])
   await ctx.close()
  }
  console.log('MINIMAP PASSED')
 } finally { await browser.close() }
})()
