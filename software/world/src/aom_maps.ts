// Classic Age of Mythology & Age of Mythology: Retold maps adapted for Shapes RTS.
import { footprint, T, WATER } from './config'
import type { Team } from './config'
import { count, idx, N, setSize, valid, X, Y } from './grid'
import { MAX_HEIGHT, MAX_STEP } from './maps'
import type { MapLayout, SavedObj } from './maps'
import type { SeatInfo } from './state'

const GRASS = 0, DIRT = 1, SAND = 2
type Spot = [number, number]

export const AOM_MAP_IDS = [
 'oasis', 'watering_hole', 'mediterranean', 'highland', 'alfheim',
 'acropolis', 'savannah', 'marsh', 'jotunheim', 'valley_of_kings'
] as const
export type AomMapId = typeof AOM_MAP_IDS[number]

export interface ClassicMapInfo {
 id: AomMapId
 name: string
 source: 'AoM' | 'AoM: Retold'
 desc: string
}

export const AOM_MAPS: readonly ClassicMapInfo[] = [
 { id: 'oasis', name: 'Oasis', source: 'AoM', desc: 'Desert perimeter surrounding a lush central lake and dense forest ring' },
 { id: 'watering_hole', name: 'Watering Hole', source: 'AoM', desc: 'Arid plains dotted with shallow waterholes, groves, and open raiding lanes' },
 { id: 'mediterranean', name: 'Mediterranean', source: 'AoM', desc: 'Lush green land ring circling a wide central inland sea' },
 { id: 'highland', name: 'Highland', source: 'AoM', desc: 'Rolling hills split by a central river with three walkable crossings' },
 { id: 'alfheim', name: 'Alfheim', source: 'AoM', desc: 'Nordic wooded highlands with pine corridors and elevated ridges' },
 { id: 'acropolis', name: 'Acropolis', source: 'AoM: Retold', desc: 'Elevated starting plateaus with ramps down into a rich central valley' },
 { id: 'savannah', name: 'Savannah', source: 'AoM', desc: 'Wide-open arid plains, rocky mesas, scarce wood, and abundant central gold' },
 { id: 'marsh', name: 'Marsh', source: 'AoM', desc: 'Wetland islands and winding bog channels connected by land bridges' },
 { id: 'jotunheim', name: 'Jotunheim', source: 'AoM', desc: 'Mountain-ringed valleys linked by narrow forested passes to the center' },
 { id: 'valley_of_kings', name: 'Valley of Kings', source: 'AoM: Retold', desc: 'Desert canyon with high flank walls and a gold-rich central corridor' }
]

export const isAomMapId = (id: string): id is AomMapId => (AOM_MAP_IDS as readonly string[]).includes(id)

// ---------------------------------------------------------------- Helpers
function makeTerrain(at: (x: number, y: number) => number) {
 return Array.from({ length: count }, (_, i) => at(X(i), Y(i)))
}

/** Smooths a height grid so every 8-neighbor step is <= MAX_STEP (2) and within +-MAX_HEIGHT. */
function relaxHeights(raw: number[], n: number) {
 const h = raw.map(v => Math.max(-MAX_HEIGHT, Math.min(MAX_HEIGHT, Math.round(v))))
 for (let pass = 0; pass < 24; pass++) {
  let changed = false
  for (let y = 0; y < n; y++) {
   for (let x = 0; x < n; x++) {
    const i = y * n + x
    let z = h[i]
    for (let dy = -1; dy <= 1; dy++) {
     const ny = y + dy
     if (ny < 0 || ny >= n) continue
     for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx
      if (nx < 0 || nx >= n || (!dx && !dy)) continue
      const nz = h[ny * n + nx]
      if (z > nz + MAX_STEP) { z = nz + MAX_STEP; changed = true }
      else if (z < nz - MAX_STEP) { z = nz - MAX_STEP; changed = true }
     }
    }
    h[i] = z
   }
  }
  if (!changed) break
 }
 return h
}

function aomBuilder(terrain: number[]) {
 const objs: SavedObj[] = [], used = new Uint8Array(count)
 const canFit = (t: number, x: number, y: number) => {
  const [w, h] = footprint(t)
  for (let gy = y; gy < y + h; gy++) for (let gx = x; gx < x + w; gx++) {
   if (!valid(gx, gy) || terrain[idx(gx, gy)] >= WATER || used[idx(gx, gy)]) return false
  }
  return true
 }
 const reserve = (x: number, y: number, w: number, h: number) => {
  for (let gy = y; gy < y + h; gy++) for (let gx = x; gx < x + w; gx++) {
   if (valid(gx, gy)) used[idx(gx, gy)] = 1
  }
 }
 const put = (t: number, x: number, y: number, m: Team = 0) => {
  if (!canFit(t, x, y)) return false
  const [w, h] = footprint(t)
  reserve(x, y, w, h)
  objs.push(m ? { t, x, y, m } : { t, x, y })
  return true
 }
 /** Places an object near (cx, cy) searching outward in rings. */
 const putNear = (t: number, cx: number, cy: number, maxR = 14, m: Team = 0) => {
  const [w, h] = footprint(t)
  const ox = Math.round(cx - w / 2), oy = Math.round(cy - h / 2)
  if (put(t, ox, oy, m)) return true
  for (let r = 1; r <= maxR; r++) {
   for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue
    if (put(t, ox + dx, oy + dy, m)) return true
   }
  }
  return false
 }
 const treeFree = (margin: number) => {
  const blocked = new Uint8Array(used)
  for (const o of objs) {
   const [w, h] = footprint(o.t)
   const pad = o.t === T.TOWN_CENTER ? Math.max(margin, 3) : margin
   for (let gy = o.y - pad; gy < o.y + h + pad; gy++) for (let gx = o.x - pad; gx < o.x + w + pad; gx++) {
    if (valid(gx, gy)) blocked[idx(gx, gy)] = 1
   }
  }
  return blocked
 }
 const tree = (x: number, y: number, preferPine = false) => {
  if (!valid(x, y) || terrain[idx(x, y)] >= WATER || used[idx(x, y)]) return
  used[idx(x, y)] = 1
  const t = preferPine
   ? (Math.sin(idx(x, y) * 31) > -0.45 ? T.PINE : T.OLIVE)
   : (Math.sin(idx(x, y) * 43) > 0.08 ? T.OLIVE : T.PINE)
  objs.push({ t, x, y })
 }
 return { objs, used, put, putNear, reserve, treeFree, tree }
}

const treeGap = (x: number, y: number) => ((x * 37 + y * 73) % 11) >= 9
const norm = (v: number, n: number) => Math.round(v * (n - 1))
const clampPad = (v: number, n: number) => Math.max(7, Math.min(n - 8, v))

/** Clears a walkable non-water pad around a Town Center center (cx, cy). */
function clearBasePad(terrain: number[], cx: number, cy: number, padTerrain: number, radius = 5) {
 for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
  const x = cx + dx, y = cy + dy
  if (valid(x, y) && Math.hypot(dx, dy) <= radius + 0.4) terrain[idx(x, y)] = padTerrain
 }
}

/** Six standard ring base centers (in normalized [0..1] coordinates), matching team order 0..5. */
const RING_BASES: readonly [number, number][] = [
 [0.22, 0.72], // 0 Blue (SW)
 [0.78, 0.28], // 1 Red (NE)
 [0.22, 0.28], // 2 Gold (NW)
 [0.78, 0.72], // 3 Purple (SE)
 [0.50, 0.17], // 4 Teal (N)
 [0.50, 0.83]  // 5 Orange (S)
]

/** Two-side bases for river/canyon maps (3 on NW/W side, 3 on SE/E side). */
const SPLIT_BASES: readonly [number, number][] = [
 [0.20, 0.74], // 0 Blue (SW)
 [0.80, 0.26], // 1 Red (NE)
 [0.18, 0.44], // 2 Gold (W)
 [0.82, 0.56], // 3 Purple (E)
 [0.36, 0.18], // 4 Teal (N-NW)
 [0.64, 0.82]  // 5 Orange (S-SE)
]

function baseSpots(coords: readonly [number, number][], n: number): Spot[] {
 return coords.map(([u, v]) => [clampPad(norm(u, n), n), clampPad(norm(v, n), n)])
}

/** Places Town Centers for active seats plus balanced starting Gold, Stone, and a small nearby grove. */
function placeStartingBases(
 b: ReturnType<typeof aomBuilder>,
 terrain: number[],
 seats: SeatInfo[],
 bases: Spot[],
 padTerrain: number,
 preferPine = false
) {
 const c = (N - 1) / 2
 for (const [cx, cy] of bases) clearBasePad(terrain, cx, cy, padTerrain, 4)

 for (const { team, kind } of seats) {
  const spot = bases[team]
  if (!spot) continue
  const [cx, cy] = spot
  if (kind !== 'empty') {
   b.put(T.TOWN_CENTER, cx - 2, cy - 2, team)
   // Reserve villager spawn row in front of TC
   b.reserve(cx - 2, cy + 4, 5, 2)
  }
  // Direction pointing outward/sideways from map center for safe personal gold & stone
  const ang = Math.atan2(cy - c, cx - c)
  const g1x = cx + Math.round(Math.cos(ang + 1.05) * 7.5)
  const g1y = cy + Math.round(Math.sin(ang + 1.05) * 7.5)
  const s1x = cx + Math.round(Math.cos(ang - 1.05) * 7.5)
  const s1y = cy + Math.round(Math.sin(ang - 1.05) * 7.5)
  b.putNear(T.GOLD, g1x, g1y, 12)
  b.putNear(T.STONE, s1x, s1y, 12)
 }

 // Guarantee a small personal woodline near each base (important on sparse maps like Savannah/Oasis)
 const blocked = b.treeFree(2)
 for (const { team, kind } of seats) {
  if (kind === 'empty' || !bases[team]) continue
  const [cx, cy] = bases[team]
  const ang = Math.atan2(cy - c, cx - c)
  const wx = cx + Math.round(Math.cos(ang + Math.PI) * 9.5)
  const wy = cy + Math.round(Math.sin(ang + Math.PI) * 9.5)
  let planted = 0
  for (let dy = -3; dy <= 3 && planted < 12; dy++) {
   for (let dx = -3; dx <= 3 && planted < 12; dx++) {
    const x = wx + dx, y = wy + dy
    if (!valid(x, y) || Math.hypot(dx, dy) > 2.8) continue
    const i = idx(x, y)
    if (terrain[i] < WATER && !blocked[i] && !treeGap(x, y)) {
     b.tree(x, y, preferPine)
     blocked[i] = 1
     planted++
    }
   }
  }
 }
}

/** Places contested settlements, relics, and extra mid-map mines. */
function placeContested(
 b: ReturnType<typeof aomBuilder>,
 settlements: Spot[],
 relics: Spot[],
 golds: Spot[],
 stones: Spot[]
) {
 for (const [x, y] of settlements) b.putNear(T.SETTLEMENT, x, y, 10)
 for (const [x, y] of relics) b.putNear(T.RELIC, x, y, 8)
 for (const [x, y] of golds) b.putNear(T.GOLD, x, y, 8)
 for (const [x, y] of stones) b.putNear(T.STONE, x, y, 8)
}

function defaultSeats(players = 6): SeatInfo[] {
 return Array.from({ length: players }, (_, team) => ({
  team: team as Team,
  kind: team === 0 ? 'human' : 'ai',
  pid: team === 0 ? 'local' : null,
  name: '',
  allyGroup: team
 }))
}

// ---------------------------------------------------------------- 10 Classic AoM & AoM: Retold Maps
export function classicAomLayout(id: AomMapId, seats: SeatInfo[] = defaultSeats(6), n = 72): MapLayout {
 setSize(n)
 const c = (n - 1) / 2, r = n / 2
 const pt = (u: number, v: number): Spot => [norm(u, n), norm(v, n)]
 const edgeDist = (x: number, y: number) => Math.min(x, y, n - 1 - x, n - 1 - y)

 // 1. OASIS — Giant central oasis lake ringed by dense palms/olives, surrounded by desert.
 if (id === 'oasis') {
  const oasisR = r * 0.23, forestR = r * 0.44
  const terrain = makeTerrain((x, y) => {
   const d = Math.hypot(x - c, y - c) + Math.sin(Math.atan2(y - c, x - c) * 5) * 1.4
   if (d < oasisR) return WATER
   if (d < oasisR + 2.2) return SAND
   if (d < forestR) return GRASS
   if (edgeDist(x, y) < 3) return DIRT
   return d < r * 0.78 ? SAND : DIRT
  })
  const bases = baseSpots(RING_BASES, n)
  const b = aomBuilder(terrain)
  placeStartingBases(b, terrain, seats, bases, SAND, false)
  placeContested(
   b,
   [pt(0.28, 0.50), pt(0.72, 0.50)],
   [pt(0.50, 0.30), pt(0.50, 0.70), pt(0.32, 0.50), pt(0.68, 0.50)],
   [pt(0.36, 0.36), pt(0.64, 0.64), pt(0.36, 0.64), pt(0.64, 0.36)],
   [pt(0.50, 0.25), pt(0.50, 0.75)]
  )
  const blocked = b.treeFree(2)
  for (let y = 3; y < n - 3; y++) for (let x = 3; x < n - 3; x++) {
   const i = idx(x, y)
   if (blocked[i] || terrain[i] !== GRASS || treeGap(x, y)) continue
   const d = Math.hypot(x - c, y - c)
   // Leave four narrow entries into the oasis forest ring
   const ang = Math.atan2(y - c, x - c)
   const gate = Math.abs(Math.sin(ang * 2)) < 0.14
   if (!gate && d > oasisR + 2.4 && d < forestR - 0.5) b.tree(x, y, false)
  }
  return { v: 2, n, terrain, objs: b.objs }
 }

 // 2. WATERING HOLE — Arid savannah dotted with 5 shallow waterholes & surrounding groves.
 if (id === 'watering_hole') {
  const holes: [number, number, number][] = [
   [c, c, r * 0.13],
   [norm(0.30, n), norm(0.50, n), r * 0.10],
   [norm(0.70, n), norm(0.50, n), r * 0.10],
   [norm(0.50, n), norm(0.32, n), r * 0.09],
   [norm(0.50, n), norm(0.68, n), r * 0.09]
  ]
  const terrain = makeTerrain((x, y) => {
   const minD = Math.min(...holes.map(([hx, hy, hr]) => Math.hypot(x - hx, y - hy) - hr))
   if (minD < 0) return WATER
   if (minD < 1.8) return SAND
   if (minD < 5.2) return GRASS
   return Math.sin(x * 0.19 + y * 0.13) > 0.35 ? SAND : DIRT
  })
  const bases = baseSpots(RING_BASES, n)
  const b = aomBuilder(terrain)
  placeStartingBases(b, terrain, seats, bases, DIRT, false)
  placeContested(
   b,
   [pt(0.36, 0.36), pt(0.64, 0.64)],
   [pt(0.41, 0.50), pt(0.59, 0.50), pt(0.50, 0.41), pt(0.50, 0.59)],
   [pt(0.38, 0.62), pt(0.62, 0.38), pt(0.42, 0.42), pt(0.58, 0.58)],
   [pt(0.24, 0.50), pt(0.76, 0.50)]
  )
  const blocked = b.treeFree(2)
  for (let y = 3; y < n - 3; y++) for (let x = 3; x < n - 3; x++) {
   const i = idx(x, y)
   if (blocked[i] || terrain[i] >= WATER || treeGap(x, y)) continue
   const minD = Math.min(...holes.map(([hx, hy, hr]) => Math.hypot(x - hx, y - hy) - hr))
   const rim = edgeDist(x, y) < 6 && Math.sin(x * 0.35 + y * 0.25) > 0.25
   if ((minD > 2.2 && minD < 4.9 && Math.sin(x * 0.6 + y * 0.5) > -0.1) || rim) b.tree(x, y, false)
  }
  return { v: 2, n, terrain, objs: b.objs }
 }

 // 3. MEDITERRANEAN — Wide central inland sea surrounded by a lush green ring of land.
 if (id === 'mediterranean') {
  const seaRx = r * 0.38, seaRy = r * 0.34
  const terrain = makeTerrain((x, y) => {
   const ang = Math.atan2(y - c, x - c)
   const wobble = 1 + 0.08 * Math.sin(ang * 3 + 0.5) + 0.05 * Math.cos(ang * 5)
   const d = Math.hypot((x - c) / (seaRx * wobble), (y - c) / (seaRy * wobble))
   if (d < 1.0) return WATER
   if (d < 1.13) return SAND
   if (edgeDist(x, y) < 2) return DIRT
   return GRASS
  })
  const bases = baseSpots([
   [0.16, 0.72], [0.84, 0.28], [0.16, 0.28], [0.84, 0.72], [0.50, 0.14], [0.50, 0.86]
  ], n)
  const b = aomBuilder(terrain)
  placeStartingBases(b, terrain, seats, bases, DIRT, false)
  placeContested(
   b,
   [pt(0.15, 0.50), pt(0.85, 0.50)],
   [pt(0.32, 0.16), pt(0.68, 0.84), pt(0.68, 0.16), pt(0.32, 0.84)],
   [pt(0.24, 0.50), pt(0.76, 0.50), pt(0.50, 0.25), pt(0.50, 0.75)],
   [pt(0.34, 0.85), pt(0.66, 0.15)]
  )
  const blocked = b.treeFree(2)
  for (let y = 3; y < n - 3; y++) for (let x = 3; x < n - 3; x++) {
   const i = idx(x, y)
   if (blocked[i] || terrain[i] !== GRASS || treeGap(x, y)) continue
   const wave = Math.sin(x * 0.28) * Math.cos(y * 0.28)
   if (edgeDist(x, y) < 7 && wave > 0.15) b.tree(x, y, false)
   else if (wave > 0.52) b.tree(x, y, false)
  }
  return { v: 2, n, terrain, objs: b.objs }
 }

 // 4. HIGHLAND — Lush highlands split diagonally by a river with 3 walkable land crossings.
 if (id === 'highland') {
  const riverWidth = Math.max(2.6, n * 0.042)
  const isFord = (x: number, y: number) => {
   const along = (x + y - (n - 1)) / Math.SQRT2
   return Math.abs(along) < 4.2 || Math.abs(Math.abs(along) - n * 0.34) < 3.6
  }
  const terrain = makeTerrain((x, y) => {
   const bend = Math.sin((x + y) / (n * 0.13)) * (n * 0.04)
   const dist = Math.abs((x - y) / Math.SQRT2 - bend)
   if (dist < riverWidth) return isFord(x, y) ? DIRT : WATER
   if (dist < riverWidth + 1.8) return SAND
   return GRASS
  })
  const bases = baseSpots(SPLIT_BASES, n)
  const rawHeights = makeTerrain((x, y) => {
   const bend = Math.sin((x + y) / (n * 0.13)) * (n * 0.04)
   const dist = Math.abs((x - y) / Math.SQRT2 - bend)
   if (dist < riverWidth + 5) return 0
   const h = Math.round(2.5 + 2.2 * Math.sin(x * 0.12) * Math.cos(y * 0.12))
   return Math.max(0, h)
  })
  for (const [cx, cy] of bases) {
   for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
    if (valid(cx + dx, cy + dy)) rawHeights[idx(cx + dx, cy + dy)] = 2
   }
  }
  const heights = relaxHeights(rawHeights, n)
  for (let i = 0; i < count; i++) if (terrain[i] === WATER) heights[i] = 0
  const finalHeights = relaxHeights(heights, n)
  const b = aomBuilder(terrain)
  placeStartingBases(b, terrain, seats, bases, DIRT, true)
  placeContested(
   b,
   [pt(0.32, 0.32), pt(0.68, 0.68)],
   [pt(0.45, 0.45), pt(0.55, 0.55), pt(0.26, 0.26), pt(0.74, 0.74)],
   [pt(0.36, 0.56), pt(0.64, 0.44), pt(0.44, 0.28), pt(0.56, 0.72)],
   [pt(0.28, 0.64), pt(0.72, 0.36)]
  )
  const blocked = b.treeFree(2)
  for (let y = 3; y < n - 3; y++) for (let x = 3; x < n - 3; x++) {
   const i = idx(x, y)
   if (blocked[i] || terrain[i] !== GRASS || treeGap(x, y)) continue
   const wave = Math.sin(x * 0.24 + 0.6) * Math.cos(y * 0.24 - 0.4)
   if (wave > 0.36 || (edgeDist(x, y) < 6 && wave > -0.05)) b.tree(x, y, true)
  }
  return { v: 2, n, terrain, heights: finalHeights, objs: b.objs }
 }

 // 5. ALFHEIM — Rolling Nordic green hills with pine ridges & natural forest corridors.
 if (id === 'alfheim') {
  const terrain = makeTerrain((x, y) => {
   const d = Math.hypot(x - c, y - c)
   if (d < r * 0.14) return DIRT
   return GRASS
  })
  const bases = baseSpots(RING_BASES, n)
  const rawHeights = makeTerrain((x, y) => {
   const hills = 3.2 * Math.sin(x * 0.15) * Math.cos(y * 0.15) + 2.0 * Math.cos((x + y) * 0.11)
   const centerDip = Math.hypot(x - c, y - c) < r * 0.22 ? 0 : Math.max(0, Math.round(hills + 1.5))
   return centerDip
  })
  for (const [cx, cy] of bases) {
   for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
    if (valid(cx + dx, cy + dy)) rawHeights[idx(cx + dx, cy + dy)] = 0
   }
  }
  const heights = relaxHeights(rawHeights, n)
  const b = aomBuilder(terrain)
  placeStartingBases(b, terrain, seats, bases, DIRT, true)
  placeContested(
   b,
   [pt(0.36, 0.50), pt(0.64, 0.50)],
   [pt(0.50, 0.42), pt(0.50, 0.58), pt(0.42, 0.50), pt(0.58, 0.50)],
   [pt(0.47, 0.47), pt(0.53, 0.53), pt(0.35, 0.33), pt(0.65, 0.67)],
   [pt(0.35, 0.67), pt(0.65, 0.33)]
  )
  const blocked = b.treeFree(2)
  for (let y = 3; y < n - 3; y++) for (let x = 3; x < n - 3; x++) {
   const i = idx(x, y)
   if (blocked[i] || terrain[i] !== GRASS || treeGap(x, y)) continue
   const ridge = heights[i] >= 3 && Math.sin(x * 0.22 + y * 0.18) > -0.15
   const edge = edgeDist(x, y) < 5 && Math.sin(x * 0.3 + y * 0.3) > 0
   if (ridge || edge) b.tree(x, y, true)
  }
  return { v: 2, n, terrain, heights, objs: b.objs }
 }

 // 6. ACROPOLIS — Players start on raised flat plateaus with ramps down to a rich central valley.
 if (id === 'acropolis') {
  const bases = baseSpots(RING_BASES, n)
  const platR = Math.max(8, n * 0.135)
  const terrain = makeTerrain((x, y) => {
   const onPlat = bases.some(([bx, by]) => Math.hypot(x - bx, y - by) < platR)
   if (onPlat) return DIRT
   if (Math.hypot(x - c, y - c) < r * 0.16) return DIRT
   return GRASS
  })
  const rawHeights = makeTerrain((x, y) => {
   const minPlat = Math.min(...bases.map(([bx, by]) => Math.hypot(x - bx, y - by)))
   if (minPlat < platR - 1.5) return 4
   if (minPlat < platR + 1.5) return 2
   return 0
  })
  const heights = relaxHeights(rawHeights, n)
  const b = aomBuilder(terrain)
  placeStartingBases(b, terrain, seats, bases, DIRT, false)
  placeContested(
   b,
   [pt(0.50, 0.36), pt(0.50, 0.64)],
   [pt(0.43, 0.50), pt(0.57, 0.50), pt(0.50, 0.45), pt(0.50, 0.55)],
   [pt(0.47, 0.48), pt(0.53, 0.52), pt(0.36, 0.50), pt(0.64, 0.50)],
   [pt(0.39, 0.38), pt(0.61, 0.62)]
  )
  const blocked = b.treeFree(2)
  for (let y = 3; y < n - 3; y++) for (let x = 3; x < n - 3; x++) {
   const i = idx(x, y)
   if (blocked[i] || terrain[i] !== GRASS || treeGap(x, y)) continue
   const wave = Math.sin(x * 0.25) * Math.cos(y * 0.25)
   if (heights[i] === 0 && (wave > 0.38 || (edgeDist(x, y) < 5 && wave > -0.1))) b.tree(x, y, false)
  }
  return { v: 2, n, terrain, heights, objs: b.objs }
 }

 // 7. SAVANNAH — Wide-open arid golden plains, rocky mesas, scarce wood, abundant central gold.
 if (id === 'savannah') {
  const mesas: [number, number, number][] = [
   [norm(0.34, n), norm(0.44, n), r * 0.10],
   [norm(0.66, n), norm(0.56, n), r * 0.10],
   [norm(0.52, n), norm(0.32, n), r * 0.08],
   [norm(0.48, n), norm(0.68, n), r * 0.08]
  ]
  const terrain = makeTerrain((x, y) => {
   const n1 = Math.sin(x * 0.14 + y * 0.09) + Math.cos(x * 0.08 - y * 0.15)
   if (n1 > 0.75) return SAND
   if (n1 < -0.85) return GRASS
   return DIRT
  })
  const rawHeights = makeTerrain((x, y) => {
   const onMesa = mesas.some(([mx, my, mr]) => Math.hypot(x - mx, y - my) < mr)
   return onMesa ? 3 : 0
  })
  const bases = baseSpots(RING_BASES, n)
  for (const [cx, cy] of bases) {
   for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
    if (valid(cx + dx, cy + dy)) rawHeights[idx(cx + dx, cy + dy)] = 0
   }
  }
  const heights = relaxHeights(rawHeights, n)
  const b = aomBuilder(terrain)
  placeStartingBases(b, terrain, seats, bases, DIRT, false)
  placeContested(
   b,
   [pt(0.38, 0.62), pt(0.62, 0.38)],
   [pt(0.50, 0.44), pt(0.50, 0.56), pt(0.44, 0.50), pt(0.56, 0.50)],
   [pt(0.48, 0.48), pt(0.52, 0.52), pt(0.44, 0.56), pt(0.56, 0.44), pt(0.35, 0.50), pt(0.65, 0.50)],
   [pt(0.34, 0.44), pt(0.66, 0.56)]
  )
  // Scarce scattered groves — forest control is decisive on Savannah
  const blocked = b.treeFree(2)
  const groves: [number, number, number][] = [
   [norm(0.14, n), norm(0.50, n), 4.5], [norm(0.86, n), norm(0.50, n), 4.5],
   [norm(0.36, n), norm(0.14, n), 4.2], [norm(0.64, n), norm(0.86, n), 4.2],
   [norm(0.64, n), norm(0.14, n), 4.2], [norm(0.36, n), norm(0.86, n), 4.2]
  ]
  for (let y = 3; y < n - 3; y++) for (let x = 3; x < n - 3; x++) {
   const i = idx(x, y)
   if (blocked[i] || treeGap(x, y)) continue
   if (groves.some(([gx, gy, gr]) => Math.hypot(x - gx, y - gy) < gr)) b.tree(x, y, false)
  }
  return { v: 2, n, terrain, heights, objs: b.objs }
 }

 // 8. MARSH — Wetland islands and winding water channels linked by land bridges.
 if (id === 'marsh') {
  const bases = baseSpots(RING_BASES, n)
  const terrain = makeTerrain((x, y) => {
   const d = Math.hypot(x - c, y - c)
   // Central island + 4 radial land bridges
   if (d < r * 0.22) return GRASS
   const onBridge = Math.abs(x - c) < 3.2 || Math.abs(y - c) < 3.2
   if (onBridge) return DIRT
   if (edgeDist(x, y) < 3) return WATER
   const bog = Math.sin(x * 0.24 + Math.cos(y * 0.18) * 1.6) * Math.cos(y * 0.24 - Math.sin(x * 0.16) * 1.4)
   if (bog > 0.42 && d < r * 0.72) return WATER
   if (bog > 0.24) return DIRT
   return GRASS
  })
  const b = aomBuilder(terrain)
  placeStartingBases(b, terrain, seats, bases, GRASS, true)
  placeContested(
   b,
   [pt(0.50, 0.42), pt(0.50, 0.58)],
   [pt(0.44, 0.50), pt(0.56, 0.50), pt(0.50, 0.34), pt(0.50, 0.66)],
   [pt(0.47, 0.48), pt(0.53, 0.52), pt(0.33, 0.50), pt(0.67, 0.50)],
   [pt(0.36, 0.36), pt(0.64, 0.64)]
  )
  const blocked = b.treeFree(2)
  for (let y = 3; y < n - 3; y++) for (let x = 3; x < n - 3; x++) {
   const i = idx(x, y)
   if (blocked[i] || terrain[i] !== GRASS || treeGap(x, y)) continue
   const nearWater = [idx(x - 1, y), idx(x + 1, y), idx(x, y - 1), idx(x, y + 1)].some(k => terrain[k] === WATER)
   if (nearWater || (Math.sin(x * 0.31) * Math.cos(y * 0.29) > 0.46)) b.tree(x, y, true)
  }
  return { v: 2, n, terrain, objs: b.objs }
 }

 // 9. JOTUNHEIM — Outer valleys separated from the central basin by forested mountain ridges with passes.
 if (id === 'jotunheim') {
  const bases = baseSpots(RING_BASES, n)
  const ringR = r * 0.44
  const isPass = (x: number, y: number) => {
   const ang = Math.atan2(y - c, x - c)
   // 6 passes aligned with the 6 bases + 2 cross-valley passes
   return Math.abs(Math.sin(ang * 3)) < 0.26
  }
  const terrain = makeTerrain((x, y) => {
   const d = Math.hypot(x - c, y - c)
   if (d < r * 0.22) return DIRT
   if (Math.abs(d - ringR) < 4.5 && isPass(x, y)) return DIRT
   return GRASS
  })
  const rawHeights = makeTerrain((x, y) => {
   const d = Math.hypot(x - c, y - c)
   if (Math.abs(d - ringR) < 4.2 && !isPass(x, y)) return 6
   if (edgeDist(x, y) < 4) return 4
   return 0
  })
  for (const [cx, cy] of bases) {
   for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
    if (valid(cx + dx, cy + dy)) rawHeights[idx(cx + dx, cy + dy)] = 0
   }
  }
  const heights = relaxHeights(rawHeights, n)
  const b = aomBuilder(terrain)
  placeStartingBases(b, terrain, seats, bases, DIRT, true)
  placeContested(
   b,
   [pt(0.50, 0.41), pt(0.50, 0.59)],
   [pt(0.43, 0.50), pt(0.57, 0.50), pt(0.50, 0.48), pt(0.50, 0.52)],
   [pt(0.46, 0.46), pt(0.54, 0.54), pt(0.46, 0.54), pt(0.54, 0.46)],
   [pt(0.40, 0.40), pt(0.60, 0.60)]
  )
  const blocked = b.treeFree(2)
  for (let y = 2; y < n - 2; y++) for (let x = 2; x < n - 2; x++) {
   const i = idx(x, y)
   if (blocked[i] || terrain[i] >= WATER) continue
   const d = Math.hypot(x - c, y - c)
   // Dense pine forest along the mountain ridge wall (except passes)
   if (Math.abs(d - ringR) < 3.6 && !isPass(x, y)) b.tree(x, y, true)
   else if (edgeDist(x, y) < 5 && !treeGap(x, y)) b.tree(x, y, true)
  }
  return { v: 2, n, terrain, heights, objs: b.objs }
 }

 // 10. VALLEY OF KINGS — Desert canyon with high flank walls and a lush gold-rich central corridor.
 const bases = baseSpots(SPLIT_BASES, n)
 const terrain = makeTerrain((x, y) => {
  const valleyDist = Math.abs((x - y) / Math.SQRT2)
  if (valleyDist < n * 0.085) return GRASS
  if (valleyDist < n * 0.16) return DIRT
  return SAND
 })
 const rawHeights = makeTerrain((x, y) => {
  const valleyDist = Math.abs((x - y) / Math.SQRT2)
  if (valleyDist > n * 0.34) return 5
  if (valleyDist > n * 0.25) return 2
  return 0
 })
 for (const [cx, cy] of bases) {
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
   if (valid(cx + dx, cy + dy)) rawHeights[idx(cx + dx, cy + dy)] = 2
  }
 }
 const heights = relaxHeights(rawHeights, n)
 const b = aomBuilder(terrain)
 placeStartingBases(b, terrain, seats, bases, DIRT, false)
 placeContested(
  b,
  [pt(0.35, 0.35), pt(0.65, 0.65)],
  [pt(0.45, 0.45), pt(0.55, 0.55), pt(0.28, 0.28), pt(0.72, 0.72)],
  [pt(0.50, 0.50), pt(0.41, 0.41), pt(0.59, 0.59), pt(0.32, 0.32), pt(0.68, 0.68)],
  [pt(0.42, 0.56), pt(0.58, 0.44)]
 )
 const blocked = b.treeFree(2)
 for (let y = 3; y < n - 3; y++) for (let x = 3; x < n - 3; x++) {
  const i = idx(x, y)
  if (blocked[i] || treeGap(x, y)) continue
  const valleyDist = Math.abs((x - y) / Math.SQRT2)
  // Oasis-like palm groves lining the edges of the central corridor
  if (valleyDist >= n * 0.06 && valleyDist <= n * 0.12 && Math.sin((x + y) * 0.28) > 0.1) b.tree(x, y, false)
 }
 return { v: 2, n, terrain, heights, objs: b.objs }
}
