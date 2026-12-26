import { building, footprint, T, WATER } from './config'
import type { Team } from './config'
import type { MapLayout, SavedObj } from './maps'

export type Copies = 4 | 8
// Fold into the top diamond. Eight-way symmetry uses its right triangle.
export function sourceIndex(x: number, y: number, n: number, copies: Copies) {
 x = Math.min(x, n - 1 - x)
 y = Math.min(y, n - 1 - y)
 return copies === 8 && y > x ? x * n + y : y * n + x
}

function transform(x: number, y: number, n: number, team: number) {
 if (team >= 4) [x, y] = [y, x]
 const quadrant = team % 4
 return [quadrant === 1 || quadrant === 2 ? n-1-x : x, quadrant === 1 || quadrant === 3 ? n-1-y : y]
}

export function reflectHeight(h: number[], i: number, n: number, copies: Copies) {
 for (let t = 1; t < copies; t++) {
  const [x, y] = transform(i % n, Math.floor(i / n), n, t)
  h[y*n+x] = h[i]
 }
}

export function mirrorLayout(map: MapLayout, players: Copies): MapLayout {
 const { n } = map
 const source = (i: number) => sourceIndex(i % n, Math.floor(i / n), n, players)
 const terrain = map.terrain.map((_, i) => map.terrain[source(i)])
 const heights = map.heights?.map((_, i) => map.heights![source(i)])
 const objs: SavedObj[] = [], reserved = new Set<number>()
 const cx = Math.round(n * (players === 4 ? .23 : .35)), cy = Math.round(n * (players === 4 ? .23 : .16))
 // Keep a clear apron on every side so villagers can exit in either orientation.
 for (let t = 0; t < players; t++) {
  const [x, y] = transform(cx, cy, n, t)
  objs.push({ t: T.TOWN_CENTER, x: x-2, y: y-2, m: t as Team })
  for (let b = y-4; b <= y+4; b++) for (let a = x-4; a <= x+4; a++) {
   const i = b*n+a
   reserved.add(i)
   if (terrain[i] === WATER) terrain[i] = 0
  }
 }
 // Only copy whole footprints. A one-cell object on the diagonal has four unique images.
 for (const o of map.objs) {
  if (o.t === T.TOWN_CENTER) continue
  const [w, h] = footprint(o.t, o.a)
  if (o.x+w > n/2 || o.y+h > n/2 || (players === 8 && o.y+h-1 > o.x)) continue
  let blocked = false
  for (let y = o.y; y < o.y+h; y++) for (let x = o.x; x < o.x+w; x++) {
   if (reserved.has(y*n+x)) blocked = true
  }
  if (blocked) continue
  const images = players === 8 && o.y+h-1 === o.x ? 4 : players
  if (images !== players && (w > 1 || h > 1)) continue
  for (let t = 0; t < images; t++) {
   const [x1,y1] = transform(o.x, o.y, n, t)
   const [x2,y2] = transform(o.x+w-1, o.y+h-1, n, t)
   const copy: SavedObj = { t: o.t, x: Math.min(x1,x2), y: Math.min(y1,y2) }
   if (building(o.t)) copy.m = t as Team
   if (w !== h && Math.abs(x1-x2) !== footprint(o.t)[0]-1) copy.a = 1
   objs.push(copy)
  }
 }
 return { v: 2, n, players, terrain, heights, objs }
}
