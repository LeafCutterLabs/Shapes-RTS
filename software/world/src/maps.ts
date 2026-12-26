// Built-in maps and the saved-map format.
import { footprint, names, STARTING_VILLAGERS, T, WATER } from './config'
import type { Axis, Team } from './config'
import { count, setSize, sizes, idx, N, valid, X, Y } from './grid'
import type { SeatInfo } from './state'

export interface SavedObj { t: number; x: number; y: number; a?: Axis; m?: Team }
export interface MapLayout { v: 2; n: number; terrain: number[]; heights?: number[]; players?: 4 | 8; objs: SavedObj[] }
export const MAX_HEIGHT = 24, MAX_STEP = 2
export function fitsSlope(heights: number[], i: number, z: number, n: number) {
 const x = i % n, y = Math.floor(i / n)
 for (let row = Math.max(0, y - 1); row <= Math.min(n - 1, y + 1); row++) {
  for (let col = Math.max(0, x - 1); col <= Math.min(n - 1, x + 1); col++) {
   if (Math.abs(heights[row * n + col] - z) > MAX_STEP) return false
  }
 }
 return true
}
type Spot = [number, number]

const GRASS = 0, DIRT = 1, SAND = 2
const CENTER = 36

// Blue's Town Center and starting villagers on Olive Bay. The map editor keeps these clear.
export const TC_X = 34, TC_Y = 34
/** Villagers start in a row in front of their Town Center. */
export const startCells = (x: number, y: number) => Array.from({ length: STARTING_VILLAGERS }, (_, j) => idx(x + j, y + 6))
export const spawn = startCells(TC_X, TC_Y)

const makeTerrain = (at: (x: number, y: number) => number) => Array.from({ length: count }, (_, i) => at(X(i), Y(i)))

/** Collects map objects, refusing any that overlap or sit on water. */
function mapBuilder(terrain: number[]) {
 const objs: SavedObj[] = [], used = new Uint8Array(count)
 return {
  objs,
  put(t: number, [x, y]: Spot, m: Team = 0) {
   const [w, h] = footprint(t)
   for (let gy = y; gy < y + h; gy++) for (let gx = x; gx < x + w; gx++) {
    if (!valid(gx, gy) || terrain[idx(gx, gy)] >= WATER || used[idx(gx, gy)]) return
   }
   for (let gy = y; gy < y + h; gy++) for (let gx = x; gx < x + w; gx++) used[idx(gx, gy)] = 1
   objs.push(m ? { t, x, y, m } : { t, x, y })
  },
  /** Cells where trees may not grow: everything placed so far plus a margin around it. */
  treeFree(margin: number) {
   const blocked = new Uint8Array(used)
   for (const o of objs) {
    const [w, h] = footprint(o.t)
    for (let gy = o.y - margin; gy < o.y + h + margin; gy++) for (let gx = o.x - margin; gx < o.x + w + margin; gx++) {
     if (valid(gx, gy)) blocked[idx(gx, gy)] = 1
    }
   }
   return blocked
  },
  tree(x: number, y: number) {
   objs.push({ t: Math.sin(idx(x, y) * 43) > 0.08 ? T.OLIVE : T.PINE, x, y })
  }
 }
}
const treeGap = (x: number, y: number) => ((x * 37 + y * 73) % 11) >= 9

/** Elliptical forest: [center x, center y, radius x, radius y]. */
type Grove = [number, number, number, number]
const groveDistance = (groves: Grove[], x: number, y: number) =>
 Math.min(...groves.map(([gx, gy, rx, ry]) => Math.hypot((x - gx) / rx, (y - gy) / ry)))

// ---------------------------------------------------------------- Olive Bay (Blue village + Red northeast outpost)
export function oliveBayLayout(): MapLayout {
 setSize(72)
 const terrain = makeTerrain((x, y) => {
  const coast = 58 + Math.sin(x * 0.225) * 3.2
  if (y > coast || x < 4 || x > 67 || y < 4) return WATER
  if (y > coast - 4 || x < 6 || x > 65 || y < 6) return SAND
  if (x >= 32 && x <= 40 && y >= 33 && y <= 43) return DIRT
  if ((y === 40 || y === 41) && x >= 18 && x <= 56) return DIRT
  if ((x === 36 || x === 37) && y >= 14 && y <= 55) return DIRT
  if ((x === 46 || x === 47) && y >= 25 && y <= 41) return DIRT
  if (x >= 50 && x <= 63 && y >= 10 && y <= 21) return DIRT
  if ((y === 19 || y === 20) && x >= 37 && x <= 56) return DIRT
  return GRASS
 })
 const b = mapBuilder(terrain)

 b.put(T.TOWN_CENTER, [TC_X, TC_Y])
 b.put(T.TOWN_CENTER, [56, 12], 1)

 for (const at of [[49, 34], [14, 43], [30, 30], [45, 21], [51, 7]] as Spot[]) b.put(T.GOLD, at)
 for (const at of [[45, 26], [19, 27]] as Spot[]) b.put(T.STONE, at)
 // Neutral Settlements (expandable Town Center sites) & Relics
 for (const at of [[20, 46], [38, 17]] as Spot[]) b.put(T.SETTLEMENT, at)
 for (const at of [[25, 36], [51, 40]] as Spot[]) b.put(T.RELIC, at)

 const blocked = b.treeFree(1)
 for (const s of spawn) blocked[s] = 1
 const groves: Grove[] = [[15, 34, 8.5, 10], [27, 13, 14, 6.5], [59, 34, 6.5, 11]]
 for (let y = 7; y < 56; y++) for (let x = 7; x < 65; x++) {
  const i = idx(x, y)
  if (terrain[i] !== GRASS || blocked[i] || (x >= 48 && y <= 23) || treeGap(x, y)) continue
  const scatter = (x < 21 || y < 18 || x > 54) && (i * 191) % 47 < 6
  if (scatter || groveDistance(groves, x, y) < 0.86 + 0.18 * Math.sin(x * 0.7 + y * 0.9)) b.tree(x, y)
 }
 for (const [x, y, t] of [[25, 38, 7], [24, 34, 8], [29, 27, 8], [33, 25, 7], [51, 44, 8], [46, 47, 7], [28, 50, 7]]) {
  if (terrain[idx(x, y)] === GRASS && !blocked[idx(x, y)]) b.objs.push({ t, x, y })
 }
 return { v: 2, n: N, terrain, objs: b.objs }
}

// ---------------------------------------------------------------- Symmetric multi-base maps
interface Base { tc: Spot; gold: Spot; stone: Spot }

function buildArena(seats: SeatInfo[], bases: Partial<Record<Team, Base>>, terrain: number[], groves: Grove[]): MapLayout {
 const b = mapBuilder(terrain)
 for (const { team, kind } of seats) {
  const base = bases[team]
  if (!base) continue
  if (kind !== 'empty') b.put(T.TOWN_CENTER, base.tc, team)
  b.put(T.GOLD, base.gold)
  b.put(T.STONE, base.stone)
 }
 // Rich contested central deposits, neutral Settlements, and Relics
 b.put(T.GOLD, [34, 34]); b.put(T.GOLD, [38, 35])
 b.put(T.STONE, [32, 38]); b.put(T.STONE, [38, 31])
 for (const at of [[33, 23], [33, 44]] as Spot[]) b.put(T.SETTLEMENT, at)
 for (const at of [[35, 30], [35, 41], [29, 35], [42, 35]] as Spot[]) b.put(T.RELIC, at)

 const blocked = b.treeFree(2)
 for (let y = 7; y < 65; y++) for (let x = 7; x < 65; x++) {
  const i = idx(x, y)
  if (terrain[i] !== GRASS || blocked[i] || treeGap(x, y)) continue
  if (groveDistance(groves, x, y) < 0.88 + 0.16 * Math.sin(x * 0.6 + y * 0.8)) b.tree(x, y)
 }
 return { v: 2, n: N, terrain, objs: b.objs }
}

/** Square island: water edge, sand shore, then `inland`. */
const islandTerrain = (inland: (x: number, y: number) => number) => makeTerrain((x, y) => {
 const edge = Math.min(x, y, N - 1 - x, N - 1 - y)
 if (edge < 4) return WATER
 if (edge < 6) return SAND
 return Math.hypot(x - CENTER, y - CENTER) <= 6.2 ? DIRT : inland(x, y)
})
const inPlaza = ([bx, by]: Spot, x: number, y: number, before: number, after: number) =>
 x >= bx - before && x <= bx + after && y >= by - before && y <= by + after

const TWIN_BASES: Partial<Record<Team, Base>> = {
 0: { tc: [18, 48], gold: [26, 56], stone: [11, 56] },
 1: { tc: [49, 18], gold: [44, 10], stone: [58, 12] },
 2: { tc: [18, 18], gold: [26, 10], stone: [11, 12] },
 3: { tc: [49, 48], gold: [44, 56], stone: [58, 56] }
}

/** Four corner bases for LAN play. */
export function twinShoresLayout(seats: SeatInfo[]): MapLayout {
 setSize(72)
 const plazas: Spot[] = [[19, 49], [48, 18], [19, 18], [48, 49]]
 const terrain = islandTerrain((x, y) => {
  if (Math.abs(x - CENTER) <= 1 || Math.abs(y - CENTER) <= 1) return DIRT
  return plazas.some(at => inPlaza(at, x, y, 3, 7)) ? DIRT : GRASS
 })
 return buildArena(seats, TWIN_BASES, terrain, [
  [10, 36, 5.5, 11], [62, 36, 5.5, 11], [36, 10, 11, 5.5], [36, 62, 11, 5.5],
  [27, 27, 4.2, 4.2], [45, 45, 4.2, 4.2], [27, 45, 4.2, 4.2], [45, 27, 4.2, 4.2]
 ])
}

const SIX_BASES: Partial<Record<Team, Base>> = {
 0: { tc: [13, 47], gold: [21, 56], stone: [8, 56] },
 1: { tc: [53, 19], gold: [49, 11], stone: [62, 13] },
 2: { tc: [13, 19], gold: [21, 11], stone: [8, 13] },
 3: { tc: [53, 47], gold: [49, 56], stone: [62, 56] },
 4: { tc: [33, 10], gold: [27, 7], stone: [42, 7] },
 5: { tc: [33, 56], gold: [27, 61], stone: [42, 62] }
}

/** Ring of six bases for solo skirmishes. */
export function sixShoresLayout(seats: SeatInfo[]): MapLayout {
 setSize(72)
 const terrain = islandTerrain((x, y) => {
  if (Math.abs(x - CENTER) <= 1 && y >= 15 && y <= 57) return DIRT
  if (Math.abs(y - CENTER) <= 1 && x >= 15 && x <= 57) return DIRT
  return Object.values(SIX_BASES).some(b => inPlaza(b.tc, x, y, 2, 6)) ? DIRT : GRASS
 })
 return buildArena(seats, SIX_BASES, terrain, [
  [9, 35, 4.8, 9], [63, 35, 4.8, 9], [24, 32, 4.2, 4.2], [48, 32, 4.2, 4.2], [24, 40, 4.2, 4.2], [48, 40, 4.2, 4.2],
  [46, 13, 4, 4.5], [46, 59, 4, 4.5]   // the top and bottom bases are far from the other groves
 ])
}

// ---------------------------------------------------------------- Saved maps
export function cloneLayout(l: MapLayout): MapLayout {
 return { v: 2, n: l.n, players: l.players, terrain: l.terrain.slice(), heights: l.heights?.slice(), objs: l.objs.map(o => ({ ...o })) }
}

/** Parses and checks an exported map. Throws if it is not playable. */
export function decode(s: string): MapLayout {
 const m = JSON.parse(s)
 if (!m || m.v !== 2 || !sizes.includes(m.n) || !Array.isArray(m.terrain) || m.terrain.length !== m.n ** 2 || !Array.isArray(m.objs)) throw Error('Invalid map')
 if (m.terrain.some((t: unknown) => !Number.isInteger(t) || (t as number) < 0 || (t as number) > WATER)) throw Error('Bad terrain')
 if (m.heights !== undefined) {
  if (!Array.isArray(m.heights) || m.heights.length !== m.n ** 2) throw Error('Bad height grid')
  for (let i = 0; i < m.heights.length; i++) {
   const z = m.heights[i]
   if (!Number.isInteger(z) || Math.abs(z) > MAX_HEIGHT || !fitsSlope(m.heights, i, z, m.n)) throw Error('Bad slope')
  }
 }
 if (m.players !== undefined && ![4, 8].includes(m.players)) throw Error('Bad player count')
 let hasBlueTC = false
 for (const o of m.objs) {
  if (!o || !Number.isInteger(o.t) || o.t < 4 || o.t >= names.length || !Number.isInteger(o.x) || !Number.isInteger(o.y)) throw Error('Bad object')
  if (o.m !== undefined && (!Number.isInteger(o.m) || o.m < 0 || o.m >= (m.players ?? 6))) throw Error('Bad team')
  const [w, h] = footprint(o.t, o.a)
  if (o.x < 0 || o.y < 0 || o.x + w > m.n || o.y + h > m.n) throw Error('Object off the map')
  if (o.t === T.TOWN_CENTER && (o.m ?? 0) === 0) hasBlueTC = true
 }
 if (!hasBlueTC) throw Error('Missing TC')
 return m as MapLayout
}

/** The map saved in this browser, or undefined if there is none or it is damaged. */
export function savedLayout(): MapLayout | undefined {
 try { return decode(localStorage.oliveBayV3) } catch { return undefined }
}
export const isMine = (o: SavedObj) => (o.m ?? 0) === 0
/** Number of player seats supported by a saved/edited layout (from mirror count or placed Town Centers). */
export function layoutCapacity(l: MapLayout) {
 if (l.players) return l.players
 let maxTeam = 1
 for (const o of l.objs) if (o.t === T.TOWN_CENTER && (o.m ?? 0) > maxTeam) maxTeam = o.m ?? 0
 return Math.min(8, maxTeam + 1)
}
/** Keep a clear diagonal road between the two bases and vary the coastline and woods. */
export function randomLayout(n: number, seed = Math.floor(Math.random() * 2 ** 32)): MapLayout {
 setSize(n)
 function roll() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2 ** 32
 }
 const phase = roll() * 6.28, flip = roll() < 0.5
 const bases = [12, n - 13].map(x => ({ x, y: flip ? n - 1 - x : x }))
 const road = (x: number, y: number) => Math.abs(x - (flip ? n - 1 - y : y))
 const terrain = makeTerrain((x, y) => {
  const shore = Math.min(x, y, n - 1 - x, n - 1 - y) - 4 - 2 * Math.sin((x + y) / 5 + phase) - Math.cos((x - y) / 4 + phase)
  if (shore < 0) return WATER
  if (shore < 1.6) return SAND
  return road(x, y) <= 1 ? DIRT : GRASS
 })
 const b = mapBuilder(terrain)
 for (const [team, { x, y }] of bases.entries()) {
  b.put(T.TOWN_CENTER, [x - 2, y - 2], team as Team)
  const dx = x < n / 2 ? 6 : -7
  b.put(T.GOLD, [x + dx, y])
  b.put(T.STONE, [x + dx, y + (flip ? Math.sign(dx) : -Math.sign(dx)) * 3])
 }
 // This patch stays inside the smallest mirror source, clear of both start patterns.
 const mx = Math.round(n * .35), my = Math.round(n * .16)
 b.put(T.GOLD, [mx+5, my])
 b.put(T.STONE, [mx+5, my+4])
 for (let y = my+7; y <= my+9; y++) for (let x = mx+2; x <= mx+5; x++) {
  b.put(roll() < .5 ? T.OLIVE : T.PINE, [x, y])
 }
 const open = (x: number, y: number) => road(x, y) > 6 && bases.every(p => Math.hypot(x - p.x, y - p.y) > 9)
 for (let i = 0; i < count / 220; i++) {
  const x = Math.floor(roll() * n), y = Math.floor(roll() * n)
  if (open(x, y)) b.put([T.GOLD, T.STONE, T.RELIC, T.SETTLEMENT][i % 4], [x, y])
 }
 const blocked = b.treeFree(1)
 const woods: Grove[] = bases.map(({x,y}) => [x, y + (y < n / 2 ? 11 : -11), 5, 4])
 for (let i = 0; i < count / 340; i++) woods.push([roll() * n, roll() * n, 3 + roll() * 5, 3 + roll() * 5])
 for (let i = 0; i < count; i++) {
  const x = X(i), y = Y(i)
  if (!blocked[i] && terrain[i] === GRASS && open(x, y) && groveDistance(woods, x, y) < 1 && roll() < .74) b.tree(x, y)
 }
 // Smooth seeded waves with level beaches and clear, flat starting towns.
 const p = roll() * 6.28, q = roll() * 6.28
 const heights = makeTerrain((x, y) => {
  const wave = Math.round(3 * Math.sin(x / 7 + p) + 2 * Math.cos(y / 6 + q) + 2 * Math.sin((x + y) / 9 + phase))
  const a = Math.min(x, n-1-x), b = Math.min(y, n-1-y), q4 = Math.round(n * .23)
  const limit = Math.max(0, Math.min(
   Math.max(Math.abs(a-q4), Math.abs(b-q4)) - 4,
   Math.max(Math.abs(Math.max(a,b)-mx), Math.abs(Math.min(a,b)-my)) - 4,
   x - 8, y - 8, n - 9 - x, n - 9 - y,
   ...bases.map(b => Math.max(Math.abs(x - b.x), Math.abs(y - b.y)) - 5)))
  return Math.max(-limit, Math.min(limit, wave))
 })
 return { v: 2, n, terrain, heights, objs: b.objs }
}
