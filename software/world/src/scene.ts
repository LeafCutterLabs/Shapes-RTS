// Decides what is on screen and in which order to draw it, so nearer things cover farther ones.
//
// Two items need an order only if their sprites overlap on screen. Trees, walls and buildings never move,
// so their overlaps are worked out once, when they appear, and kept as a graph. Each frame adds only the
// moving units to that graph and walks it from back to front.
import { building, colors, isSiegeKind, isTreeType, resourceBox, T, TEAM_HUE } from './config'
import { isHerdVisible, isObjExplored, isUnitVisible } from './fog'
import { N, toGridX, toGridY } from './grid'
import { MAX_HEIGHT } from './maps'
import { groundCell, LEVEL, lift } from './elevation'
import { wallMask } from './placement'
import { gateParts, relicSprite, resourcePrism, settlementSprite, structure } from './sprites'
import type { Sprite } from './sprites'
import { game, herds, objs, occ, teamAge, units } from './state'
import type { Herd, Unit, WorldObj } from './state'
import { view } from './view'

export interface Item {
 o: WorldObj | null; u: Unit | null; h: Herd | null
 part: 'back' | 'arch' | 'front' | null          // gatehouses are split so units can walk through
 x1: number; x2: number; y1: number; y2: number      // footprint in cells
 sx1: number; sx2: number; sy1: number; sy2: number  // sprite bounds in world pixels
 depth: number
 over: Item[]        // items that must be drawn after this one; permanent between static items
 units: Item[]       // units that must be drawn after this static item, this frame only
 order: number       // position in this frame's depth order, or -1 when off screen
 waiting: number     // items still to be drawn before this one
 mark: number
}
const newItem = (): Item => ({
 o: null, u: null, h: null, part: null, x1: 0, x2: 0, y1: 0, y2: 0, sx1: 0, sx2: 0, sy1: 0, sy2: 0,
 depth: 0, over: [], units: [], order: -1, waiting: 0, mark: 0
})

const overlaps = (a: Item, b: Item) => a.sx2 >= b.sx1 && b.sx2 >= a.sx1 && a.sy2 >= b.sy1 && b.sy2 >= a.sy1
const EPS = 0.02
/** -1 if a is behind b, 1 if in front, 0 if it doesn't matter. */
function compare(a: Item, b: Item) {
 const behind = a.x2 <= b.x1 + EPS || a.y2 <= b.y1 + EPS, front = b.x2 <= a.x1 + EPS || b.y2 <= a.y1 + EPS
 return behind === front ? 0 : behind ? -1 : 1
}

// ---------------------------------------------------------------- Screen-space buckets of static items
const BUCKET = 64, COLS = 68, ROWS = 36
const HALF_COLS = COLS >> 1, HALF_ROWS = ROWS >> 1
const buckets: Item[][] = Array.from({ length: COLS * ROWS }, () => [])
const bucketAt = (v: number, size: number, half: number) => Math.max(0, Math.min(size - 1, Math.floor(v / BUCKET) + half))
let mark = 0
function eachBucket(it: Item, visit: (bucket: Item[]) => void) {
 const c2 = bucketAt(it.sx2, COLS, HALF_COLS), r2 = bucketAt(it.sy2, ROWS, HALF_ROWS)
 for (let r = bucketAt(it.sy1, ROWS, HALF_ROWS); r <= r2; r++) {
  const row = r * COLS
  for (let c = bucketAt(it.sx1, COLS, HALF_COLS); c <= c2; c++) visit(buckets[row + c])
 }
}
/** Calls `visit` once for each static item overlapping `it`. */
function eachOverlap(it: Item, visit: (other: Item) => void) {
 mark++
 const c1 = bucketAt(it.sx1, COLS, HALF_COLS), c2 = bucketAt(it.sx2, COLS, HALF_COLS)
 const r1 = bucketAt(it.sy1, ROWS, HALF_ROWS), r2 = bucketAt(it.sy2, ROWS, HALF_ROWS)
 for (let r = r1; r <= r2; r++) {
  const row = r * COLS
  for (let c = c1; c <= c2; c++) {
   const bucket = buckets[row + c]
   for (let k = 0; k < bucket.length; k++) {
    const other = bucket[k]
    if (other.mark === mark) continue
    other.mark = mark
    if (other !== it && overlaps(it, other)) visit(other)
   }
  }
 }
}
const drop = <V>(list: V[], v: V) => { const k = list.indexOf(v); if (k >= 0) list.splice(k, 1) }

// ---------------------------------------------------------------- Static items
let statics: Item[] = []
const known = new Map<WorldObj, Item[]>()
let syncedVersion = -1

function bound(it: Item, left: number, right: number, up: number, down: number) {
 const { cx, cy } = it.o!
 it.sx1 = cx - left; it.sx2 = cx + right; it.sy1 = cy - up; it.sy2 = cy + down
}
function itemsFor(o: WorldObj): Item[] {
 const it = newItem(), x2 = o.x + o.w, y2 = o.y + o.h
 it.o = o; it.depth = o.cy
 it.x1 = o.x; it.x2 = x2; it.y1 = o.y; it.y2 = y2
 if (o.type === T.GATE) {
  const slice = (part: Item['part'], depth: number, from: number, to: number): Item => {
   const p: Item = { ...it, part, depth: o.cy + depth, over: [], units: [] }
   if (o.axis === 0) { p.x1 = o.x + from; p.x2 = o.x + to } else { p.y1 = o.y + from; p.y2 = o.y + to }
   bound(p, 64, 64, 96, 40)
   return p
  }
  const arch = slice('arch', 2, 1, 4)
  if (o.axis === 0) { arch.y1 += 0.55; arch.y2 += 0.1 } else { arch.x1 += 0.55; arch.x2 += 0.1 }
  return [slice('back', -16, 0, 1), arch, slice('front', 18, 4, 5)]
 }
 if (building(o.type) || o.type === T.SETTLEMENT || o.type === T.RELIC) {
  const sp = spriteFor(o)
  bound(it, sp.ox, sp.w - sp.ox, sp.oy, sp.h - sp.oy)
 } else {
  // Room for the full-height block, since it shrinks as it is gathered (or grows from a sapling).
  const [a, b, h] = resourceBox(o.type, isTreeType(o.type) ? 2 : o.tier), half = (a + b) / 2 + 9
  bound(it, half, half, half / 2 + h + 9, half / 2 + 9)
 }
 return [it]
}

function addStatic(it: Item) {
 eachOverlap(it, other => {
  const c = compare(it, other)
  if (c < 0) it.over.push(other)
  else if (c > 0) other.over.push(it)
 })
 eachBucket(it, b => b.push(it))
 statics.push(it)
}
function syncStatics() {
 syncedVersion = game.mapVersion
 let removed = false
 for (const [o, items] of known) {
  if (objs.get(o.id) === o) continue
  for (const it of items) {
   eachOverlap(it, other => drop(other.over, it))
   eachBucket(it, b => drop(b, it))
   it.order = -2
  }
  known.delete(o); removed = true
 }
 if (removed) statics = statics.filter(it => it.order !== -2)
 for (const o of objs.values()) {
  if (known.has(o)) continue
  const items = itemsFor(o)
  known.set(o, items)
  items.forEach(addStatic)
 }
}

// ---------------------------------------------------------------- Per-frame ordering
const unitItems: Item[] = [], herdItems: Item[] = [], visible: Item[] = [], moving: Item[] = [], sorted: Item[] = []
const heap: number[] = []
const IDX = 4096, Q = 32
let keys = new Float64Array(1024)

// Ready items wait in a min-heap of depth positions, so the farthest is drawn first.
function push(v: number) {
 let c = heap.length
 heap.push(v)
 while (c > 0) { const p = (c - 1) >> 1; if (heap[p] <= v) break; heap[c] = heap[p]; c = p }
 heap[c] = v
}
function pop() {
 const top = heap[0], v = heap.pop()!, n = heap.length
 if (n) {
  let c = 0
  for (;;) {
   let l = c * 2 + 1
   if (l >= n) break
   if (l + 1 < n && heap[l + 1] < heap[l]) l++
   if (heap[l] >= v) break
   heap[c] = heap[l]; c = l
  }
  heap[c] = v
 }
 return top
}

/** Everything on screen, back to front. The returned array is reused next frame. */
export function visibleItems(): Item[] {
 if (syncedVersion !== game.mapVersion) syncStatics()
 const halfW = view.w / 2 / view.zoom + 8, halfH = view.h / 2 / view.zoom + 8 + (game.heights ? LEVEL * MAX_HEIGHT : 0)
 const L = view.x - halfW, R = view.x + halfW, U = view.y - halfH, D = view.y + halfH

 // Reset order only for items visible last frame (O(visible) instead of O(all statics)).
 for (let i = 0; i < sorted.length; i++) sorted[i].order = -1
 visible.length = moving.length = sorted.length = 0

 // Query only the screen-space buckets overlapping the viewport.
 mark++
 const c1 = bucketAt(L, COLS, HALF_COLS), c2 = bucketAt(R, COLS, HALF_COLS)
 const r1 = bucketAt(U, ROWS, HALF_ROWS), r2 = bucketAt(D, ROWS, HALF_ROWS)
 for (let r = r1; r <= r2; r++) {
  const row = r * COLS
  for (let c = c1; c <= c2; c++) {
   const bucket = buckets[row + c]
   for (let k = 0; k < bucket.length; k++) {
    const it = bucket[k]
    if (it.mark === mark) continue
    it.mark = mark
    if (it.sx2 < L || it.sx1 > R || it.sy2 < U || it.sy1 > D) continue
    if (it.o && !isObjExplored(it.o)) continue
    visible.push(it)
   }
  }
 }
 if (!game.editing) {
  for (let k = 0; k < units.length; k++) {
   const u = units[k]
   const { x, y } = u.shown, big = isSiegeKind(u.kind)
   const sx1 = x - (big ? 40 : 27), sx2 = x + (big ? 40 : 29), sy1 = y - (big ? 72 : 56), sy2 = y + (big ? 20 : 15)
   if (sx2 < L || sx1 > R || sy2 < U || sy1 > D) continue
   if (!isUnitVisible(u)) continue
   const it = unitItems[k] ??= newItem()
   it.u = u; it.h = null
   // Covers the sprite, its weapon, carried cargo, shadow and selection ring.
   it.sx1 = sx1; it.sx2 = sx2; it.sy1 = sy1; it.sy2 = sy2
   const gx = toGridX(x, y), gy = toGridY(x, y)
   it.x1 = gx + 0.25; it.x2 = gx + 0.75; it.y1 = gy + 0.25; it.y2 = gy + 0.75
   it.depth = y
   visible.push(it)
  }
  for (let k = 0; k < herds.length; k++) {
   const h = herds[k]
   const { x, y } = h.shown
   const sx1 = x - 18, sx2 = x + 18, sy1 = y - 24, sy2 = y + 12
   if (sx2 < L || sx1 > R || sy2 < U || sy1 > D) continue
   if (!isHerdVisible(h)) continue
   const it = herdItems[k] ??= newItem()
   it.u = null; it.h = h
   it.sx1 = sx1; it.sx2 = sx2; it.sy1 = sy1; it.sy2 = sy2
   const gx = toGridX(x, y), gy = toGridY(x, y)
   it.x1 = gx + 0.25; it.x2 = gx + 0.75; it.y1 = gy + 0.25; it.y2 = gy + 0.75
   it.depth = y
   visible.push(it)
  }
 }

 // Sort by depth using packed numbers: depth in the high digits, position in the low ones.
 const n = visible.length
 if (keys.length < n) keys = new Float64Array(n * 2)
 const k = keys.subarray(0, n)
 for (let i = 0; i < n; i++) k[i] = Math.round((visible[i].depth + 4096) * Q) * IDX + i
 k.sort()
 for (let i = 0; i < n; i++) {
  const it = visible[k[i] % IDX]
  it.order = i; it.waiting = 0
  sorted.push(it)
  if (it.u || it.h) { it.over.length = 0; moving.push(it) } else it.units.length = 0
 }

 for (let i = 0; i < n; i++) {
  const it = sorted[i]
  if (!it.o) continue
  const over = it.over
  for (let j = 0; j < over.length; j++) if (over[j].order >= 0) over[j].waiting++
 }
 for (let i = 0; i < moving.length; i++) {
  const a = moving[i]
  const link = (b: Item) => {
   const c = compare(a, b)
   if (c < 0) { a.over.push(b); b.waiting++ }
   else if (c > 0) { (b.u || b.h ? b.over : b.units).push(a); a.waiting++ }
  }
  eachOverlap(a, b => { if (b.order >= 0) link(b) })
  for (let j = i + 1; j < moving.length && moving[j].sy1 <= a.sy2; j++) if (overlaps(a, moving[j])) link(moving[j])
 }

 visible.length = 0
 for (let i = 0; i < n; i++) if (!sorted[i].waiting) push(i)
 while (heap.length) {
  const it = sorted[pop()]
  visible.push(it)
  const over = it.over
  for (let j = 0; j < over.length; j++) {
   const next = over[j]
   if (next.order >= 0 && --next.waiting === 0) push(next.order)
  }
  const ulist = it.units
  for (let j = 0; j < ulist.length; j++) {
   const next = ulist[j]
   if (next.order >= 0 && --next.waiting === 0) push(next.order)
  }
 }
 // Overlap cycles shouldn't happen, but never let one hide something.
 if (visible.length < n) for (let i = 0; i < n; i++) if (sorted[i].waiting > 0) visible.push(sorted[i])
 return visible
}

// ---------------------------------------------------------------- Sprites and clicking
/** Remaining height of a resource block in pixels. It never disappears completely until it is used up. */
export function resourceHeight(o: WorldObj) {
 const full = resourceBox(o.type, o.tier)[2]
 return Math.max(3, full * (0.14 + 0.86 * (game.editing ? 1 : o.left / o.maxLeft)))
}

export function spriteFor(o: WorldObj, part: Item['part'] = null): Sprite {
 const hue = TEAM_HUE[o.team]
 const tier = Math.max(0, Math.min(2, o.level - 1))
 if (part) return gateParts(hue, o.axis, tier)[part]
 if (o.type === T.SETTLEMENT) return settlementSprite()
 if (o.type === T.RELIC) return relicSprite(o.relicKind ?? 0)
 if (o.type === T.WALL) {
  if (o.wallVersion !== game.mapVersion) { o.wallVersion = game.mapVersion; o.wallMask = wallMask(o.x, o.y, o.team) }
  return structure(o.type, hue, (o.wallMask! & 15) | (tier << 4))
 }
 if (building(o.type)) {
  const specBits = o.towerSpec === 'oil' ? 1 : o.towerSpec === 'sun' ? 2 : 0
  const v = o.type === T.GATE ? o.axis | (tier << 1)
   : o.type === T.TOWN_CENTER ? teamAge[o.team] - 1
   : o.type === T.TOWER ? (tier | (specBits << 2))
   : o.type === T.HOUSE ? tier
   : 0
  return structure(o.type, hue, v)
 }

 const h = resourceHeight(o), key = Math.round(h)
 if (o.spr && o.sprKey === key) return o.spr
 const [a, b] = resourceBox(o.type, o.tier)
 // A little variety in the greens, fixed by position.
 const seed = o.y * N + o.x, shade = (seed * 137 + seed * seed * 17) % 23
 const color = isTreeType(o.type) ? `hsl(${(o.type === T.OLIVE ? 126 : 142) + shade * 0.4} 57% ${32 + shade * 0.6}%)` : colors[o.type]
 o.sprKey = key
 return o.spr = resourcePrism(a, b, h, color)
}

/** The building or resource drawn at a world point, or failing that, the one standing on that cell. */
export function objectAt(x: number, y: number): WorldObj | null {
 if (syncedVersion !== game.mapVersion) syncStatics()
 const liftPad = game.heights ? MAX_HEIGHT * LEVEL + 2 : 1
 const c = bucketAt(x, COLS, HALF_COLS)
 const r1 = bucketAt(y - liftPad, ROWS, HALF_ROWS), r2 = bucketAt(y + liftPad, ROWS, HALF_ROWS)
 let hit: WorldObj | null = null
 mark++
 for (let r = r1; r <= r2; r++) {
  const bucket = buckets[r * COLS + c]
  for (let k = 0; k < bucket.length; k++) {
   const it = bucket[k]
   if (it.mark === mark) continue
   it.mark = mark
   const o = it.o
   if (!o || (hit && o.cy < hit.cy)) continue
   if (x < it.sx1 || x > it.sx2 + 1) continue
   const sp = spriteFor(o), dx = x - o.cx + sp.ox, dy = y - o.cy + lift(o.cx, o.cy) + sp.oy
   if (dx >= 0 && dy >= 0 && dx < sp.w + 1 && dy < sp.h + 1 && sp.hit(dx, dy)) hit = o
  }
 }
 return hit ?? objs.get(occ[groundCell(x, y)]) ?? null
}
