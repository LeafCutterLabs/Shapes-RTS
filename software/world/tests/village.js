// A developed Olive Bay for suites that need a farm, houses and walls from the first second.
// Matches now start with only a Town Center, so this is loaded as the browser's saved map.
const path = require('node:path'), esbuild = require('esbuild')

const { text } = esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/maps.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0]
const maps = { exports: {} }
new Function('module', 'exports', text)(maps, maps.exports)

const SIZE = { 5: [2, 2], 6: [3, 3], 11: [2, 2], 12: [5, 1], 13: [1, 1] }
const layout = maps.exports.oliveBayLayout()
const extra = [
 { t: 5, x: 27, y: 35 }, { t: 5, x: 42, y: 30 }, { t: 6, x: 26, y: 42 }, { t: 11, x: 23, y: 47 }, { t: 12, x: 34, y: 49 },
 ...[31, 32, 33, 39, 40, 41].map(x => ({ t: 13, x, y: 49 }))
]
// Every other object this close to the new buildings is a one-cell tree.
const covered = o => extra.some(b => o.x >= b.x - 1 && o.x <= b.x + SIZE[b.t][0] && o.y >= b.y - 1 && o.y <= b.y + SIZE[b.t][1])
layout.objs = [...layout.objs.filter(o => o.t !== 7 && o.t !== 8 || !covered(o)), ...extra]

exports.useVillage = page => page.addInitScript(json => { localStorage.oliveBayV3 = json }, JSON.stringify(layout))
