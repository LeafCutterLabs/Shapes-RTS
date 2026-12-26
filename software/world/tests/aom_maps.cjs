// Verifies all 10 AoM & AoM: Retold classic maps (validation, connectivity, Solo/LAN/Editor)
// and drag-paint + right-drag-erase Forest & Water brushes in the Map Editor.
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
const esbuild = require('esbuild')

const AOM_IDS = [
 'oasis', 'watering_hole', 'mediterranean', 'highland', 'alfheim',
 'acropolis', 'savannah', 'marsh', 'jotunheim', 'valley_of_kings'
]

// 1. Node-level verification of all 10 classic maps across all 4 sizes (40 maps total):
//    - passes decode() (terrain, heights, MAX_STEP <= 2, footprints, Blue TC)
//    - all 6 TCs exist, have non-water spawn rows, and can walk to each other via BFS
//    - every map has Wood, Gold, Stone, Settlements, and Relics
function verifyAllClassicMapsInNode() {
 const out = esbuild.buildSync({
  stdin: {
   contents: `
    export { AOM_MAP_IDS, classicAomLayout } from './src/aom_maps.ts'
    export { decode, startCells } from './src/maps.ts'
    export { footprint, T, WATER } from './src/config.ts'
   `,
   resolveDir: __dirname + '/..',
   loader: 'ts'
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false
 })
 const mod = { exports: {} }
 new Function('exports', 'require', 'module', out.outputFiles[0].text)(mod.exports, require, mod)
 const { AOM_MAP_IDS, classicAomLayout, decode, footprint, T, WATER } = mod.exports

 assert.deepEqual(AOM_MAP_IDS, AOM_IDS)
 const seats = Array.from({ length: 6 }, (_, team) => ({ team, kind: team === 0 ? 'human' : 'ai', pid: null, name: '', allyGroup: team }))

 for (const id of AOM_MAP_IDS) {
  for (const n of [56, 72, 96, 120]) {
   const m = classicAomLayout(id, seats, n)
   decode(JSON.stringify(m))
   const tcs = m.objs.filter(o => o.t === T.TOWN_CENTER)
   assert.equal(tcs.length, 6, `${id} ${n}: expected 6 TCs`)
   assert.ok(m.objs.some(o => o.t === T.GOLD), `${id} ${n}: missing Gold`)
   assert.ok(m.objs.some(o => o.t === T.STONE), `${id} ${n}: missing Stone`)
   assert.ok(m.objs.some(o => o.t === T.OLIVE || o.t === T.PINE), `${id} ${n}: missing trees`)
   assert.ok(m.objs.some(o => o.t === T.SETTLEMENT), `${id} ${n}: missing Settlements`)
   assert.ok(m.objs.some(o => o.t === T.RELIC), `${id} ${n}: missing Relics`)

   // Build walkable grid (non-water, non-blocked by trees/gold/stone/TCs) and check 4-neighbor BFS between all 6 TCs
   const blocked = new Uint8Array(n * n)
   for (let i = 0; i < n * n; i++) if (m.terrain[i] === WATER) blocked[i] = 1
   for (const o of m.objs) {
    if (o.t === T.SETTLEMENT || o.t === T.RELIC) continue
    const [w, h] = footprint(o.t, o.a)
    for (let gy = o.y; gy < o.y + h; gy++) for (let gx = o.x; gx < o.x + w; gx++) blocked[gy * n + gx] = 1
   }
   const spawnCellOf = tc => {
    for (let dx = 0; dx < 5; dx++) {
     const i = (tc.y + 6) * n + (tc.x + dx)
     if (tc.y + 6 < n && !blocked[i]) return i
    }
    for (let dy = -1; dy <= 5; dy++) for (let dx = -1; dx <= 5; dx++) {
     const x = tc.x + dx, y = tc.y + dy
     if (x >= 0 && y >= 0 && x < n && y < n && !blocked[y * n + x]) return y * n + x
    }
    return -1
   }
   const starts = tcs.map(spawnCellOf)
   assert.ok(starts.every(s => s >= 0), `${id} ${n}: TC has no walkable exit`)
   const seen = new Uint8Array(n * n)
   const q = [starts[0]]
   seen[starts[0]] = 1
   for (let head = 0; head < q.length; head++) {
    const cur = q[head], cx = cur % n, cy = (cur / n) | 0
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
     const nx = cx + dx, ny = cy + dy
     if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue
     const ni = ny * n + nx
     if (seen[ni] || blocked[ni]) continue
     if (m.heights && Math.abs(m.heights[ni] - m.heights[cur]) > 2) continue
     seen[ni] = 1
     q.push(ni)
    }
   }
   for (let k = 0; k < starts.length; k++) {
    assert.ok(seen[starts[k]], `${id} ${n}: TC team ${tcs[k].m ?? 0} unreachable from team 0`)
   }
  }
 }
 console.log('Node verification passed for all 40 AoM/Retold classic maps (10 maps × 4 sizes).')
}

;(async () => {
 verifyAllClassicMapsInNode()

 const browser = await chromium.launch({ channel: 'chrome' })
 try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  p.setDefaultTimeout(8000)
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.on('dialog', d => d.accept())

  await p.goto('http://127.0.0.1:8788/?room=aom' + Date.now())
  await p.waitForSelector('#soloBtn')

  // 2. Solo Skirmish: select an AoM classic map (Oasis) with 3 AI enemies
  await p.click('#soloBtn')
  await p.waitForSelector('#soloModal:not([hidden])')
  await p.click('#soloCountBar button[data-n="3"]')
  await p.selectOption('#soloMap', 'oasis')
  await p.click('#startSoloBtn')
  await p.waitForTimeout(250)
  const oasisState = await p.evaluate(() => ({
   tcs: window.__oliveBay.objects.filter(o => o.type === 4).map(o => o.team).sort(),
   units: window.__oliveBay.units.length
  }))
  assert.deepEqual(oasisState.tcs, [0, 1, 2, 3], 'Oasis Solo 3 AI should spawn 4 TCs')
  assert.equal(oasisState.units, 20, 'Oasis Solo 3 AI should spawn 20 villagers')

  // 3. LAN Lobby: select an AoM classic map (Acropolis) and start match
  await p.click('#mpBtn')
  await p.waitForSelector('#seats .seat.mine')
  await p.selectOption('#mpMap', 'acropolis')
  await p.waitForFunction(() => document.getElementById('mpMap').value === 'acropolis')
  await p.click('#startMpBtn')
  await p.waitForFunction(() => window.__oliveBay.inMultiplayer && window.__oliveBay.units.length >= 10)
  await p.click('#mpBtn')
  await p.click('#leaveMpBtn')
  await p.waitForTimeout(200)

  // 4. Map Editor: load a classic AoM map (Highland at Large 96x96), edit it with Forest & Water drag brushes!
  await p.click('#edit')
  await p.selectOption('#mapSize', '96')
  await p.selectOption('#mapPreset', 'highland')
  await p.click('#save')
  let saved = await p.evaluate(() => JSON.parse(localStorage.oliveBayV3))
  assert.equal(saved.n, 96, 'Loaded Highland should be 96x96')
  assert.equal(saved.objs.filter(o => o.t === 4).length, 6, 'Loaded Highland should have 6 TCs')
  assert.ok(saved.heights && saved.heights.some(z => z > 0), 'Highland should have elevation')

  // Switch back to Olive Bay 72x72 for deterministic brush coordinate testing
  await p.click('#reset')
  await p.click('#flatGrid')
  const spot = (x, y) => p.evaluate(([x, y]) => window.__oliveBay.cellToScreen(x, y), [x, y])
  const save = async () => { await p.click('#save'); return p.evaluate(() => JSON.parse(localStorage.oliveBayV3)) }

  // 5. Drag-paint Water (3x3 brush) and right-drag erase Water back to Grass
  await p.selectOption('#brush', '3')
  await p.selectOption('#brushWidth', '1') // 3x3
  assert.equal(await p.isVisible('#brushWidth'), true, 'Brush size selector should be visible for Water')
  const w1 = await spot(42, 46), w2 = await spot(46, 46)
  await p.mouse.move(w1.x, w1.y)
  await p.mouse.down({ button: 'left' })
  await p.mouse.move(w2.x, w2.y, { steps: 10 })
  await p.mouse.up({ button: 'left' })
  saved = await save()
  let waterCount = 0
  for (let x = 41; x <= 47; x++) for (let y = 45; y <= 47; y++) if (saved.terrain[y * 72 + x] === 3) waterCount++
  assert.ok(waterCount >= 15, `Expected 3x3 water drag to paint >= 15 water cells, got ${waterCount}`)

  // Right-drag erase water back to grass
  await p.mouse.move(w1.x, w1.y)
  await p.mouse.down({ button: 'right' })
  await p.mouse.move(w2.x, w2.y, { steps: 10 })
  await p.mouse.up({ button: 'right' })
  saved = await save()
  let remainWater = 0
  for (let x = 41; x <= 47; x++) for (let y = 45; y <= 47; y++) if (saved.terrain[y * 72 + x] === 3) remainWater++
  assert.equal(remainWater, 0, 'Right-drag with Water brush should erase water back to grass')

  // Undo restores the painted water in one step
  await p.click('#undo')
  saved = await save()
  let restoredWater = 0
  for (let x = 41; x <= 47; x++) for (let y = 45; y <= 47; y++) if (saved.terrain[y * 72 + x] === 3) restoredWater++
  assert.equal(restoredWater, waterCount, 'Single Undo should restore the erased water stroke')
  await p.click('#undo') // back to clean land

  // 6. Drag-paint Forest (3x3 brush) and right-drag clear Forest
  await p.selectOption('#brush', '99')
  await p.selectOption('#brushWidth', '1') // 3x3
  assert.equal(await p.isVisible('#brushWidth'), true, 'Brush size selector should be visible for Forest')
  const beforeTrees = (await save()).objs.filter(o => o.t === 7 || o.t === 8).length
  await p.mouse.move(w1.x, w1.y)
  await p.mouse.down({ button: 'left' })
  await p.mouse.move(w2.x, w2.y, { steps: 10 })
  await p.mouse.up({ button: 'left' })
  assert.match(await p.innerText('#hint'), /Grove planted/)
  const afterTrees = (await save()).objs.filter(o => o.t === 7 || o.t === 8).length
  assert.ok(afterTrees >= beforeTrees + 12, `Expected 3x3 forest drag to plant >= 12 trees (was ${beforeTrees}, now ${afterTrees})`)

  // Right-drag clears trees (including any pre-existing trees in the brush)
  await p.mouse.move(w1.x, w1.y)
  await p.mouse.down({ button: 'right' })
  await p.mouse.move(w2.x, w2.y, { steps: 10 })
  await p.mouse.up({ button: 'right' })
  const clearedTrees = (await save()).objs.filter(o => o.t === 7 || o.t === 8).length
  assert.ok(clearedTrees <= beforeTrees, `Right-drag with Forest brush should clear the painted trees (had ${beforeTrees}, got ${clearedTrees})`)
  // Undo restores the cleared forest stroke
  await p.click('#undo')
  const restoredTrees = (await save()).objs.filter(o => o.t === 7 || o.t === 8).length
  assert.equal(restoredTrees, afterTrees, 'Undo should restore the cleared forest stroke')

  // Play an edited classic map directly from editor (verify all 6 teams spawn!)
  await p.selectOption('#mapSize', '72')
  await p.selectOption('#mapPreset', 'jotunheim')
  await p.click('#edit') // Play map
  await p.waitForTimeout(300)
  const playJotun = await p.evaluate(() => ({
   tcs: window.__oliveBay.objects.filter(o => o.type === 4).length,
   units: window.__oliveBay.units.length
  }))
  assert.equal(playJotun.tcs, 6, 'Playing edited Jotunheim should have 6 TCs')
  assert.equal(playJotun.units, 30, 'Playing edited Jotunheim should spawn 30 villagers (6 teams × 5)')

  assert.deepEqual(errors, [], 'Zero page errors expected')
  console.log('ALL AOM CLASSIC MAPS & FOREST/WATER EDITOR BRUSH TESTS PASSED!')
 } finally { await browser.close() }
})()
