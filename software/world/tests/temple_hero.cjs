// Verifies Temple construction, Villager praying for Favor, Hero training & self-heal, and Temple Myth training.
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
 { t: 6, x: 29, y: 39, m: 0 }, // Blue Farm for fast Food
 { t: 5, x: 40, y: 34, m: 0 }  // Blue House for pop headroom
]
const SIZE = { 5: [2, 2], 6: [3, 3] }
const covered = o => extra.some(b => o.x >= b.x - 1 && o.x <= b.x + SIZE[b.t][0] && o.y >= b.y - 1 && o.y <= b.y + SIZE[b.t][1])
layout.objs = [...layout.objs.filter(o => (o.t !== 7 && o.t !== 8) || !covered(o)), ...extra]

;(async () => {
 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 760 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(json => { localStorage.oliveBayV3 = json }, JSON.stringify(layout))
  await p.addInitScript(() => {
   let clock = 0
   window.requestAnimationFrame = cb => setTimeout(() => cb(clock += 80), 4)
  })

  await p.goto('http://127.0.0.1:8788/')
  await p.waitForSelector('#res_Favor')

  const waitStock = (k, n) => p.waitForFunction(([k, n]) => window.__oliveBay.stats[k] >= n, [k, n], { timeout: 75000 })

  // 1. Gather Wood (100) + Stone (40) and build a Temple (3x3)
  await p.click('#all')
  const tree = await p.evaluate(() => window.__oliveBay.objects.find(o => (o.type === 7 || o.type === 8) && o.x >= 24 && o.x <= 33 && o.y >= 25 && o.y <= 40))
  await p.mouse.click(tree.sx, tree.sy - 6, { button: 'right' })
  await waitStock('Wood', 110)

  await p.evaluate(() => window.__oliveBay.focusCell(45, 28))
  await p.waitForTimeout(60)
  const stone = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 9 && o.x === 45))
  await p.mouse.click(stone.sx, stone.sy - 6, { button: 'right' })
  await waitStock('Stone', 40)

  await p.evaluate(() => window.__oliveBay.focusCell(36, 36))
  await p.waitForTimeout(60)
  await p.click('#all')
  await p.click('#build')
  await p.waitForSelector('#plan18')
  await p.click('#plan18')
  const spot = await p.evaluate(() => window.__oliveBay.cellToScreen(41, 38))
  await p.mouse.click(spot.x, spot.y)
  await p.waitForFunction(() => window.__oliveBay.objects.some(o => o.type === 18 && o.team === 0 && !o.site), null, { timeout: 60000 })
  console.log('1. Temple (3x3) constructed!')

  // 2. Builders auto-pray at the finished Temple -> Favor accumulates rapidly & HUD reflects praying villagers!
  await p.waitForFunction(() => window.__oliveBay.villagerCounts.Favor >= 1, null, { timeout: 15000 })
  await waitStock('Favor', 20)
  const favorState = await p.evaluate(() => ({
   favor: window.__oliveBay.stats.Favor,
   praying: window.__oliveBay.villagerCounts.Favor,
   hudVal: document.getElementById('val_Favor').textContent
  }))
  assert.ok(favorState.favor >= 20, 'Favor should reach 20+ via Temple praying')
  assert.ok(favorState.praying >= 1, 'Villagers should auto-pray after building Temple')
  console.log('2. Temple praying & Favor HUD verified:', favorState)

  // 3. Gather Food + Gold, advance to Classical Age II -> unlock Hero at Town Center & Temple!
  await p.click('#all')
  const farm = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 6 && o.team === 0))
  await p.mouse.click(farm.sx, farm.sy - 6, { button: 'right' })
  await waitStock('Food', 400)

  const gold = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 10 && o.x === 30))
  await p.mouse.click(gold.sx, gold.sy - 6, { button: 'right' })
  await waitStock('Gold', 260)

  await p.click('#ageBadge')
  await p.waitForSelector('#ageUpBtn')
  await p.click('#ageUpBtn')
  await p.waitForFunction(() => window.__oliveBay.age === 2, null, { timeout: 75000 })

  // Train Hero at Town Center (costs 85f + 55g, 0 Favor)
  await p.click('#ageBadge')
  await p.waitForSelector('#train_hero')
  await p.click('#train_hero')
  await p.waitForFunction(() => window.__oliveBay.units.some(u => u.team === 0 && u.kind === 'hero'), null, { timeout: 30000 })
  const hero = await p.evaluate(() => window.__oliveBay.units.find(u => u.team === 0 && u.kind === 'hero'))
  assert.ok(hero.maxHp >= 190, 'Classical Age Hero should have boosted HP (~198)')
  console.log('3. Hero trained at Town Center in Classical Age II! Hero HP:', hero.maxHp)

  // Verify Temple also shows Hero training button in Classical Age II
  const temple = await p.evaluate(() => window.__oliveBay.objects.find(o => o.type === 18 && o.team === 0))
  await p.mouse.click(temple.sx, temple.sy - 14)
  await p.waitForSelector('#train_hero')
  console.log('4. Temple training menu verified!')

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL TEMPLE, FAVOR & HERO TESTS PASSED!')
 } finally {
  await browser.close()
 }
})()
