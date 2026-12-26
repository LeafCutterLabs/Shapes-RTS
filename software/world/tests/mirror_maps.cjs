const assert = require('node:assert/strict')
const { text } = require('esbuild').buildSync({
 stdin: { contents: `
  export * from './src/maps'
  export * from './src/mirror'
  export { T, footprint, WATER } from './src/config'
 `, resolveDir: process.cwd() },
 bundle: true, write: false, format: 'cjs', platform: 'node'
}).outputFiles[0]
const mod = { exports: {} }
new Function('module', 'exports', text)(mod, mod.exports)
const { randomLayout, mirrorLayout, sourceIndex, decode, T, footprint, WATER } = mod.exports
for (const n of [56,72,96,120]) for (let seed=1;seed<=12;seed++) {
 const map = randomLayout(n,seed)
 assert.ok(map.heights.some(z=>z!==0))
 decode(JSON.stringify(map))
 for (const count of [4,8]) {
  const m = mirrorLayout(map,count)
  decode(JSON.stringify(m))
  assert(m.objs.some(o => o.t === T.GOLD))
  assert(m.objs.some(o => o.t === T.STONE))
  assert(m.objs.some(o => o.t === T.PINE || o.t === T.OLIVE))
  const occupied = new Set()
  for (const o of m.objs) {
   const [w,h] = footprint(o.t,o.a)
   for(let y=o.y;y<o.y+h;y++) for(let x=o.x;x<o.x+w;x++) {
    const i=y*n+x
    assert(!occupied.has(i)); occupied.add(i)
    assert.notEqual(m.terrain[i],WATER)
   }
  }
  const towns = m.objs.filter(o=>o.t===T.TOWN_CENTER)
  assert.equal(towns.length,count)
  for (const o of towns) for(let j=0;j<5;j++) assert(!occupied.has((o.y+6)*n+o.x+j))
  for (let i=0;i<n*n;i++) {
   const j=sourceIndex(i%n,Math.floor(i/n),n,count)
   assert.equal(m.terrain[i],m.terrain[j])
   assert.equal(m.heights[i],m.heights[j])
  }
  assert.deepEqual(mirrorLayout(m,count),m)
 }
}
