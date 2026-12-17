// Easy difficulty: chosen in solo setup, remembered, announced raids, and a village that survives them.
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1180, height: 820 } }), errors = []
  p.on('pageerror', e => errors.push(e.message))
  // The test turns the frame loop by hand, so minutes of play take seconds.
  await p.addInitScript(() => {
   let cb = null, now = 0
   window.requestAnimationFrame = f => { cb = f; return 1 }
   window.play = (seconds, until = () => false) => {
    for (let t = 0; t < seconds; t += 0.1) { now += 100; cb(now); if (until()) return t }
    return -1
   }
  })
  await p.goto('http://127.0.0.1:8788/')
  const start = async (level, n) => {
   await p.click('#soloBtn')
   await p.click(`#soloCountBar button[data-n="${n}"]`)
   if (level) await p.selectOption('#soloLevel', level)
   await p.click('#startSoloBtn')
   return p.evaluate(() => {
    play(0.5)
    const b = window.__oliveBay
    return { seats: b.seats, timers: b.aiTimers, red: b.units.filter(u => u.team === 1).length, badge: document.getElementById('teamBadge').textContent }
   })
  }

  const normal = await start('normal', 1), easy = await start('easy', 1)
  assert.equal(normal.red, 10); assert.equal(easy.red, 6)
  assert.equal(easy.seats[1].aiLevel, 'easy')
  assert(easy.timers[1] > 300 && easy.timers[1] > normal.timers[1] * 3, 'Easy raids start much later')
  assert.match(easy.badge, /Easy/); assert.doesNotMatch(normal.badge, /Easy/)

  // Blue does nothing at all. The first raid is announced, then comes, and the village is still there afterwards.
  const raid = await p.evaluate(() => {
   const b = window.__oliveBay, hint = () => document.getElementById('hint').textContent
   const warned = play(600, () => /will attack soon/.test(hint())), raidsThen = b.aiWaves[1]
   const set = play(60, () => b.aiWaves[1] > 0)
   play(120)
   return { warned, raidsThen, set, over: b.gameOver, tc: b.objects.some(o => o.type === 4 && o.team === 0), army: b.units.filter(u => u.team === 1 && u.kind !== 'villager').length }
  })
  assert(raid.warned > 240, 'no raid is announced in the first four minutes')
  assert.equal(raid.raidsThen, 0, 'the warning comes before the raid')
  assert(raid.set > 15, 'there is time to get ready')
  assert.equal(raid.over, ''); assert(raid.tc); assert(raid.army <= 7)

  // The choice is remembered, and the map that opens with the page uses it too.
  await p.reload()
  const again = await p.evaluate(() => { play(0.5); const b = window.__oliveBay; return { level: b.seats[1].aiLevel, soldiers: b.units.filter(u => u.team === 1 && u.kind !== 'villager').length } })
  assert.deepEqual(again, { level: 'easy', soldiers: 0 })
  assert.deepEqual(errors, [])
  console.log('EASY DIFFICULTY PASSED', raid)
 } finally { await browser.close() }
})()
