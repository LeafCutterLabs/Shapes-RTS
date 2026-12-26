// Two-browser real-time collaborative map editing test.
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const room = 'collab' + Date.now()
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const pA = await ctxA.newPage()
  const pB = await ctxB.newPage()
  const errorsA = [], errorsB = []
  pA.on('pageerror', e => errorsA.push(e.message))
  pB.on('pageerror', e => errorsB.push(e.message))
  pA.on('dialog', d => d.accept())
  pB.on('dialog', d => d.accept())
  pA.setDefaultTimeout(8000)
  pB.setDefaultTimeout(8000)

  const spot = (p, x, y) => p.evaluate(([x, y]) => window.__oliveBay.cellToScreen(x, y), [x, y])
  const save = async p => { await p.click('#save'); return p.evaluate(() => JSON.parse(localStorage.oliveBayV3)) }

  // 1. Alice opens the Map Editor and starts Co-op Edit
  await pA.goto(`http://127.0.0.1:8788/?room=${room}`)
  await pA.click('#edit')
  await pA.click('#flatGrid')
  await pA.click('#coopEditBtn')
  await pA.waitForFunction(() => document.getElementById('coopEditBtn').textContent.includes('Co-op: 1'))
  assert.equal(await pA.isVisible('#coopCopyBtn'), true, 'Copy link button should be visible')

  // 2. Bob joins directly via the shared URL (?edit=1&room=...)
  await pB.goto(`http://127.0.0.1:8788/?edit=1&room=${room}`)
  await pB.waitForSelector('#editbar:not([hidden])')
  await pB.waitForFunction(() => document.getElementById('coopEditBtn').textContent.includes('Co-op: 2'))
  await pA.waitForFunction(() => document.getElementById('coopEditBtn').textContent.includes('Co-op: 2'))
  await pB.click('#flatGrid')

  // 3. Simultaneous edits on different parts of the map:
  //    Alice paints Water (3x3) at (42..45, 46)
  //    Bob plants Forest (3x3) at (24..27, 46)
  await pA.selectOption('#brush', '3')
  await pA.selectOption('#brushWidth', '1')
  await pB.selectOption('#brush', '99')
  await pB.selectOption('#brushWidth', '1')

  const a1 = await spot(pA, 42, 46), a2 = await spot(pA, 45, 46)
  const b1 = await spot(pB, 24, 46), b2 = await spot(pB, 27, 46)
  const beforeTrees = (await save(pA)).objs.filter(o => o.t === 7 || o.t === 8).length

  await Promise.all([
   (async () => {
    await pA.mouse.move(a1.x, a1.y)
    await pA.mouse.down({ button: 'left' })
    await pA.mouse.move(a2.x, a2.y, { steps: 8 })
    await pA.mouse.up({ button: 'left' })
   })(),
   (async () => {
    await pB.mouse.move(b1.x, b1.y)
    await pB.mouse.down({ button: 'left' })
    await pB.mouse.move(b2.x, b2.y, { steps: 8 })
    await pB.mouse.up({ button: 'left' })
   })()
  ])

  // Alice raises elevation at (38, 30); Bob places a Gold mine at (52, 26)
  await pA.selectOption('#brush', '-1')
  await pA.selectOption('#brushWidth', '0')
  const ePt = await spot(pA, 38, 30)
  await pA.mouse.click(ePt.x, ePt.y)

  await pB.selectOption('#brush', '10')
  const gPt = await spot(pB, 52, 26)
  await pB.mouse.click(gPt.x, gPt.y)

  // Wait for both browsers to converge
  await pA.waitForTimeout(350)
  const mapA = await save(pA)
  const mapB = await save(pB)

  const countWater = m => {
   let c = 0
   for (let x = 41; x <= 46; x++) for (let y = 45; y <= 47; y++) if (m.terrain[y * 72 + x] === 3) c++
   return c
  }
  const countTrees = m => m.objs.filter(o => o.t === 7 || o.t === 8).length
  const hasGold = m => m.objs.some(o => o.t === 10 && o.x === 51 && o.y === 25)

  assert.ok(countWater(mapA) >= 12, 'Alice should have her painted water')
  assert.equal(countWater(mapB), countWater(mapA), 'Bob should receive Alice’s water identically')
  assert.ok(countTrees(mapB) >= beforeTrees + 8, 'Bob should have his planted forest')
  assert.equal(countTrees(mapA), countTrees(mapB), 'Alice should receive Bob’s forest identically')
  assert.equal(mapA.heights[30 * 72 + 38], 1, 'Alice should have her elevation raise')
  assert.equal(mapB.heights[30 * 72 + 38], 1, 'Bob should receive Alice’s elevation raise')
  assert.equal(hasGold(mapB), true, 'Bob should have his Gold mine')
  assert.equal(hasGold(mapA), true, 'Alice should receive Bob’s Gold mine')

  // 4. Full-map sync: Alice loads Oasis at 96x96 -> Bob automatically switches to 96x96 Oasis
  await pA.selectOption('#mapSize', '96')
  await pA.selectOption('#mapPreset', 'oasis')
  await pB.waitForFunction(() => document.getElementById('mapSize').value === '96')
  const oasisB = await save(pB)
  assert.equal(oasisB.n, 96, 'Bob should receive Alice’s 96x96 Oasis map')
  assert.equal(oasisB.objs.filter(o => o.t === 4).length, 6, 'Bob’s Oasis map should have 6 TCs')

  // 5. Bob leaves co-op edit -> Alice sees count drop back to 1
  await pB.click('#coopEditBtn')
  await pA.waitForFunction(() => document.getElementById('coopEditBtn').textContent.includes('Co-op: 1'))

  assert.deepEqual(errorsA, [], 'Zero page errors on Alice')
  assert.deepEqual(errorsB, [], 'Zero page errors on Bob')
  console.log('ALL COLLABORATIVE MAP EDITING TESTS PASSED!')
 } finally { await browser.close() }
})()
