// Verifies Watch Towers & Town Centers can auto-target and manually focus-fire opposing buildings.
const path = require('node:path'), esbuild = require('esbuild')
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

const { text } = esbuild.buildSync({
 entryPoints: [path.join(__dirname, '../src/maps.ts')],
 bundle: true, write: false, format: 'cjs', platform: 'node'
}).outputFiles[0]
const maps = { exports: {} }
new Function('module', 'exports', text)(maps, maps.exports)

const layout = maps.exports.oliveBayLayout()
const extra = [
 { t: 15, x: 51, y: 17, m: 0 }, // Blue Watch Tower in range of Red House (51,12) & Red TC (57,13)
 { t: 5, x: 51, y: 12, m: 1 },  // Red House (4 cells from tower)
 { t: 5, x: 64, y: 12, m: 1 },  // Far Red House (out of range of tower)
 { t: 5, x: 42, y: 35, m: 1 }   // Red House (3 cells from Blue TC)
]
const SIZE = { 5: [2, 2], 15: [2, 2] }
const covered = o => extra.some(b => o.x >= b.x - 1 && o.x <= b.x + SIZE[b.t][0] && o.y >= b.y - 1 && o.y <= b.y + SIZE[b.t][1])
layout.objs = [...layout.objs.filter(o => (o.t !== 7 && o.t !== 8) || !covered(o)), ...extra]

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 740 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(json => { localStorage.oliveBayV3 = json }, JSON.stringify(layout))
  await p.addInitScript(() => {
   let clock = 0
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 90), 3)
  })

  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#ageBadge')

  // 1. Auto-target opposing buildings: Blue Watch Tower automatically shoots nearby Red House (47,12)
  //    and Blue Town Center automatically shoots nearby Red House (42,35).
  await p.waitForFunction(() => {
   const objs = window.__oliveBay.objects
   const h1 = objs.find(o => o.type === 5 && o.team === 1 && o.x === 51)
   const h2 = objs.find(o => o.type === 5 && o.team === 1 && o.x === 42)
   return (!h1 || h1.hp < h1.maxHp) && (!h2 || h2.hp < h2.maxHp)
  }, null, { timeout: 10000 })
  console.log('1. Watch Tower & Town Center auto-targeted opposing buildings!')

  // 2. Manual focus-fire: click Blue Watch Tower, then right-click Red Town Center (57,13)
  await p.evaluate(() => window.__oliveBay.focusCell(55, 15))
  await p.waitForTimeout(80)
  const tower = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0))
  const redTc = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 4 && o.team === 1))
  assert.ok(tower && redTc, 'Blue Watch Tower and Red TC must exist')

  await p.mouse.click(tower.sx, tower.sy - 14)
  await p.waitForTimeout(40)
  const selectHint = await p.innerText('#hint')
  assert.match(selectHint, /Watch Tower.*target/i, 'Selecting Watch Tower should explain targeting')

  const tcHpBefore = redTc.hp
  await p.mouse.click(redTc.sx, redTc.sy - 16, { button: 'right' })
  await p.waitForTimeout(50)
  const targetHint = await p.innerText('#hint')
  assert.match(targetHint, /Watch Tower targeting.*Town Center/i, 'Hint should confirm building target')

  const locked = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0).targetObj)
  assert.equal(locked, redTc.id, 'Watch Tower should lock targetObj onto Red TC')

  await p.waitForFunction(([id, hp0]) => {
   const o = window.__oliveBay.objects.find(x => x.id === id)
   return !o || o.hp < hp0
  }, [redTc.id, tcHpBefore], { timeout: 10000 })
  console.log('2. Manual Watch Tower focus-fire on Red Town Center verified!')

  // 3. Out-of-range feedback: right-click far Red House (64,12) -> rejected with range hint, keeps current lock
  const farHouse = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 5 && o.team === 1 && o.x === 64))
  assert.ok(farHouse, 'Far Red House must exist')
  await p.mouse.click(farHouse.sx, farHouse.sy - 8, { button: 'right' })
  await p.waitForTimeout(50)
  assert.match(await p.innerText('#hint'), /out of range/i, 'Out-of-range target should show range hint')
  const stillLocked = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 15 && o.team === 0).targetObj)
  assert.equal(stillLocked, redTc.id, 'Out-of-range click should preserve existing targetObj lock')
  console.log('3. Out-of-range feedback verified!')

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL BUILDING-TO-BUILDING TARGETING TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
