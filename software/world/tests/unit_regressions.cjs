// Regression tests for units.ts (siege/upgraded range auto-acquisition & leash, relic pickup re-path)
// and sprites.ts (drawFuelSprite pulse at full HP).
const path = require('node:path'), assert = require('node:assert/strict'), esbuild = require('esbuild')

const { text } = esbuild.buildSync({
 stdin: {
  contents: `
   export { T, UNIT_SPECS } from './src/config'
   export { count, idx } from './src/grid'
   export { drawFuelSprite } from './src/sprites'
   export { addObj, clearMatch, game, loadObjects, objs, spawnUnit, teamTechs, unitRange } from './src/state'
   export { damageObj } from './src/combat'
   export { emit } from './src/events'
   export { tickUnit } from './src/units'
  `,
  resolveDir: path.join(__dirname, '..'),
  loader: 'ts'
 },
 bundle: true, write: false, format: 'cjs', platform: 'node'
}).outputFiles[0]

const mod = { exports: {} }
new Function('module', 'exports', text)(mod, mod.exports)
const { T, count, idx, drawFuelSprite, addObj, clearMatch, game, loadObjects, objs, spawnUnit, teamTechs, unitRange, tickUnit } = mod.exports

function resetFlatMap() {
 clearMatch()
 loadObjects({ terrain: new Uint8Array(count), objs: [] })
 game.seats = [
  { team: 0, kind: 'human', pid: null, name: 'Blue', allyGroup: 0 },
  { team: 1, kind: 'ai', pid: null, name: 'Red', allyGroup: 1 }
 ]
}

// 1. Idle trebuchet auto-acquires enemy unit & building beyond legacy 5.5 / 4.2 sight caps.
resetFlatMap()
{
 const treb = spawnUnit('trebuchet', 0, idx(20, 20), false)
 const foe = spawnUnit('infantry', 1, idx(29, 20), false) // 9 cells away (< 11.5 range, > 5.5 old sight)
 tickUnit(treb, 0.05)
 assert.equal(treb.attackUnit, foe.id, 'Idle trebuchet must auto-acquire enemy unit within weapon range')
}
resetFlatMap()
{
 const treb = spawnUnit('trebuchet', 0, idx(20, 20), false)
 const bld = addObj(T.HOUSE, 30, 20, 0, 1) // 10 cells away (< 11.85 building range, > 4.2 old sight)
 tickUnit(treb, 0.05)
 assert.equal(treb.attackObj, bld.id, 'Idle trebuchet must auto-acquire enemy building within weapon range')
}

// 2. Upgraded siege range (siegeEngineers +1.5) is respected in stand & defensive stances.
resetFlatMap()
{
 teamTechs[0].siegeEngineers = true
 const bal = spawnUnit('ballista', 0, idx(20, 20), false)
 bal.stance = 'stand'
 assert.equal(unitRange(0, 'ballista'), 9.5)
 const foe = spawnUnit('infantry', 1, idx(29, 20), false) // 9 cells away (> 8.0 base range, <= 9.5 upgraded)
 tickUnit(bal, 0.05)
 assert.equal(bal.attackUnit, foe.id, 'Stand-ground ballista must use upgraded unitRange()')
}
resetFlatMap()
{
 teamTechs[0].siegeEngineers = true
 const cat = spawnUnit('catapult', 0, idx(20, 20), false) // upgraded range = 10.0
 cat.stance = 'defensive'
 cat.guardCell = idx(13, 20) // foe at x=29 is 16 cells from guardCell (<= 6.5 + 10.0, > 6.5 + 8.5)
 const foe = spawnUnit('infantry', 1, idx(29, 20), false) // 9 cells from catapult (< 10.0 upgraded range)
 tickUnit(cat, 0.05)
 assert.equal(cat.attackUnit, foe.id, 'Defensive catapult must use upgraded unitRange() for sight and leash')
}

// 3. Relic pickup re-paths if route empties before reaching relic, and clears goalObj if unreachable.
resetFlatMap()
{
 const hero = spawnUnit('hero', 0, idx(20, 20), false)
 const relic = addObj(T.RELIC, 25, 20, 0, 0)
 hero.goalObj = relic.id
 hero.route = [] // simulate cleared route mid-journey
 tickUnit(hero, 0.05)
 assert.ok(hero.route.length > 0, 'Non-villager targeting a relic must re-path when route is empty')
 for (let i = 0; i < 400 && hero.relic < 0; i++) tickUnit(hero, 0.05)
 assert.ok(hero.relic >= 0, 'Hero must complete relic pickup after re-pathing')
 assert.ok(!objs.has(relic.id), 'Picked-up relic must be removed from world')
}
resetFlatMap()
{
 const hero = spawnUnit('hero', 0, idx(20, 20), false)
 const relic = addObj(T.RELIC, 30, 20, 0, 0)
 // Surround relic completely with walls so it is unreachable
 for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
  if (dx === 0 && dy === 0) continue
  addObj(T.WALL, 30 + dx, 20 + dy, 0, 1)
 }
 hero.goalObj = relic.id
 hero.route = []
 tickUnit(hero, 0.05)
 assert.equal(hero.goalObj, -1, 'Unreachable relic must clear goalObj instead of re-pathing every tick')
 assert.equal(hero.route.length, 0)
}

// 4. drawFuelSprite applies pulse brightness even at full health (frac >= 0.995 && !flash).
{
 const makeCtx = () => {
  const draws = []
  return {
   filter: 'none',
   draws,
   save() {},
   restore() { this.filter = 'none' },
   beginPath() {},
   rect() {},
   clip() {},
   drawImage(img) { draws.push({ img, filter: this.filter }) }
  }
 }
 const sp = { image: 'IMAGE', shell: 'SHELL', w: 32, h: 32, ox: 16, oy: 16, fillRange: [4, 28] }

 const ctxPulse = makeCtx()
 drawFuelSprite(ctxPulse, sp, 100, 100, 1.0, false, true)
 assert.ok(
  ctxPulse.draws.some(d => d.img === 'IMAGE' && d.filter === 'brightness(1.25)'),
  'drawFuelSprite must apply brightness(1.25) when pulse=true at full HP'
 )

 const ctxPlain = makeCtx()
 drawFuelSprite(ctxPlain, sp, 100, 100, 1.0, false, false)
 assert.deepEqual(ctxPlain.draws, [{ img: 'IMAGE', filter: 'none' }], 'Full HP without flash/pulse keeps fast path')
}

console.log('ALL UNIT & SPRITE REGRESSION TESTS PASSED!')

// A spectator has no stake in Blue's survival.
{
 resetFlatMap()
 game.watching = true
 game.seats = ['Blue', 'Red', 'Green'].map((name, team) => ({ team, name, kind: 'ai', allyGroup: team }))
 const bases = game.seats.map(({ team }) => addObj(T.TOWN_CENTER, 10 + team * 15, 10, 0, team))
 let winner
 mod.exports.emit.gameOver = (_, name) => { winner = name }
 mod.exports.damageObj(bases[0], Infinity)
 assert.equal(game.over, '')
 assert.equal(winner, undefined)
 mod.exports.damageObj(bases[1], Infinity)
 assert.equal(winner, 'Green')
}
