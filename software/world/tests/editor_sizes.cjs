const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage()
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.on('dialog', d => d.accept())
  await p.goto('http://127.0.0.1:8788/')
  await p.click('#edit')
  for (const n of [56, 72, 96, 120]) {
   await p.selectOption('#mapSize', String(n))
   await p.click('#randomMap')
   await p.click('#save')
   const map = await p.evaluate(() => JSON.parse(localStorage.oliveBayV3))
   assert.equal(map.n, n)
   assert.equal(map.terrain.length, n * n)
   assert.equal(map.objs.filter(o => o.t === map.objs[0].t).length, 2)
   assert.ok(map.objs.some(o => o.m === 1 && o.t === map.objs[0].t))
   for (const {x,y} of map.objs.filter(o => o.t === map.objs[0].t)) {
    for (let i = x; i < x + 5; i++) {
     assert.notEqual(map.terrain[(y + 6) * n + i], 3)
     assert.ok(!map.objs.some(o => o.x === i && o.y === y + 6))
    }
   }
   await p.click('#edit')
   await p.click('#edit')
  }
  await p.click('#undo')
  assert.equal(await p.inputValue('#mapSize'), '96')
  await p.reload()
  await p.click('#edit')
  assert.equal(await p.inputValue('#mapSize'), '120')
  await p.click('#reset')
  assert.equal(await p.inputValue('#mapSize'), '72')
  assert.deepEqual(errors, [])
 } finally { await browser.close() }
})()
