const assert = require('node:assert/strict')
const { text } = require('esbuild').buildSync({
 stdin: { contents: `
  export { loadObjects } from './src/state'
  export { pathToCell, clearLine } from './src/paths'
  export { count, idx, px, py, N } from './src/grid'
  export { decode, oliveBayLayout } from './src/maps'
 `, resolveDir: process.cwd() },
 bundle: true, write: false, format: 'cjs', platform: 'node'
}).outputFiles[0]
const mod = { exports: {} }
new Function('module', 'exports', text)(mod, mod.exports)
const { count, idx, px, py, N, loadObjects, pathToCell, clearLine, decode, oliveBayLayout } = mod.exports
const a = idx(10,10), b = a + 1
const map = oliveBayLayout()
assert.equal(decode(JSON.stringify(map)).heights, undefined)
map.heights = Array(count).fill(0)
for (const z of [-3, -2, 2, 3]) {
 map.heights[b] = z
 const allowed = Math.abs(z) <= 2
 if (allowed) assert.deepEqual(decode(JSON.stringify(map)).heights, map.heights)
 else assert.throws(() => decode(JSON.stringify(map)), /slope/)
 // Exercise movement independently of the editor and import safeguards.
 loadObjects({ n: N, terrain: Array(count).fill(0), heights: map.heights, objs: [] })
 assert.deepEqual(pathToCell(a, b, 0), allowed ? [b] : null)
 assert.equal(clearLine(px(a), py(a), px(b), py(b), 0), allowed)
}
