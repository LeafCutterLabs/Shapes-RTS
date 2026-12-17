// LAN movement is drawn smoothly between server turns, without changing the match, and Easy reaches every player.
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const url = 'http://127.0.0.1:8788/?room=smooth' + Date.now(), errors = [], pages = []
  for (const name of ['Ada', 'Bo']) {
   const p = await (await browser.newContext({ viewport: { width: 1200, height: 720 } })).newPage()
   p.on('pageerror', e => errors.push(e.message))
   await p.goto(url); await p.click('#mpBtn'); await p.waitForSelector('#seats .seat.mine')
   pages.push(p)
  }
  const [host, guest] = pages
  assert(await guest.isDisabled('#mpLevel'), 'only the host picks the difficulty')
  await host.selectOption('#mpLevel', 'easy')
  await guest.waitForFunction(() => document.getElementById('mpLevel').value === 'easy')
  await host.locator('#seats .seat button', { hasText: '+ AI' }).first().click()
  await guest.waitForFunction(() => /\(Easy\)/.test(document.getElementById('seats').textContent))
  await host.click('#startMpBtn')
  for (const p of pages) await p.waitForFunction(() => window.__oliveBay.inMultiplayer && window.__oliveBay.mpTick > 3)
  for (const p of pages) assert.equal(await p.evaluate(() => window.__oliveBay.seats.find(s => s.kind === 'ai').aiLevel), 'easy')

  // Walk everyone across open ground and watch one villager each frame.
  await host.click('#all')
  const spot = await host.evaluate(() => { const tc = window.__oliveBay.objects.find(o => o.type === 4 && o.team === 0); return { x: tc.sx + 260, y: tc.sy - 20 } })
  await host.mouse.click(spot.x, spot.y, { button: 'right' })
  await host.waitForTimeout(500)
  const path = await host.evaluate(() => new Promise(done => {
   const id = window.__oliveBay.workers[0].id, out = []
   const look = t => {
    const u = window.__oliveBay.units.find(u => u.id === id)
    out.push({ t, sim: [u.x, u.y], shown: [u.shown.x, u.shown.y] })
    if (out.length < 70) requestAnimationFrame(look); else done(out)
   }
   requestAnimationFrame(look)
  }))
  const moved = key => path.slice(1).filter((s, i) => Math.hypot(s[key][0] - path[i][key][0], s[key][1] - path[i][key][1]) > 0.05).length
  const gap = Math.max(...path.map(s => Math.hypot(s.sim[0] - s.shown[0], s.sim[1] - s.shown[1])))
  console.log({ frames: path.length, simMoves: moved('sim'), shownMoves: moved('shown'), gap })
  assert(moved('sim') > 5, 'the villager walks')
  assert(moved('shown') > moved('sim') * 2, 'it is drawn moving far more often than turns arrive')
  assert(gap < 20, 'the picture stays close behind the match')
  assert.deepEqual(errors, [])
  console.log('SMOOTH LAN PASSED')
 } finally { await browser.close() }
})()
