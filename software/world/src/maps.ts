// Built-in maps and the saved-map format.
import { footprint, names, T, WATER } from './config'
import type { Axis, Team } from './config'
import { count, idx, N, valid, X, Y } from './grid'
import type { SeatInfo } from './state'

export interface SavedObj { t: number; x: number; y: number; a?: Axis; m?: Team }
export interface MapLayout { v: 2; n: number; terrain: number[]; objs: SavedObj[] }
type Spot = [number, number]

const GRASS = 0, DIRT = 1, SAND = 2
const CENTER = 36

// Blue's Town Center and starting villagers on Olive Bay. The map editor keeps these clear.
export const TC_X = 34, TC_Y = 34
export const spawn = Array.from({ length: 10 }, (_, j) => idx(34 + (j % 5), 40 + Math.floor(j / 5)))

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
 b.put(T.HOUSE, [27, 35])
 b.put(T.HOUSE, [42, 30])
 b.put(T.FARM, [26, 42])
 b.put(T.FARM, [56, 46])
 b.put(T.LUMBER_CAMP, [23, 47])
 b.put(T.GATE, [34, 49])
 for (const x of [31, 32, 33, 39, 40, 41]) b.put(T.WALL, [x, 49])

 b.put(T.TOWN_CENTER, [56, 12], 1)
 b.put(T.BARRACKS, [51, 15], 1)
 b.put(T.HOUSE, [61, 18], 1)
 b.put(T.FARM, [62, 12], 1)
 for (const x of [50, 51, 52, 53, 59, 60, 61]) b.put(T.WALL, [x, 21], 1)

 for (const at of [[49, 34], [14, 43], [30, 30], [45, 21], [51, 7]] as Spot[]) b.put(T.GOLD, at)
 for (const at of [[45, 26], [19, 27]] as Spot[]) b.put(T.STONE, at)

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
interface Base {
 tc: Spot; h1: Spot; h2: Spot; farm: Spot; camp: Spot; bar: Spot; gold: Spot; stone: Spot
 h3?: Spot; farm2?: Spot; walls?: Spot[]   // extras for the Conqueror and Defender AI
}

function buildArena(seats: SeatInfo[], bases: Partial<Record<Team, Base>>, terrain: number[], groves: Grove[]): MapLayout {
 const b = mapBuilder(terrain)
 for (const { team, kind, aiStyle } of seats) {
  const base = bases[team]
  if (!base) continue
  if (kind !== 'empty') {
   b.put(T.TOWN_CENTER, base.tc, team)
   b.put(T.HOUSE, base.h1, team)
   b.put(T.HOUSE, base.h2, team)
   b.put(T.FARM, base.farm, team)
   b.put(T.LUMBER_CAMP, base.camp, team)
  }
  if (kind === 'ai') {
   b.put(T.BARRACKS, base.bar, team)
   if (aiStyle === 'turtle') for (const at of base.walls ?? []) b.put(T.WALL, at, team)
   if (aiStyle === 'boomer' && base.h3 && base.farm2) { b.put(T.HOUSE, base.h3, team); b.put(T.FARM, base.farm2, team) }
  }
  b.put(T.GOLD, base.gold)
  b.put(T.STONE, base.stone)
 }
 // Rich contested central deposits
 b.put(T.GOLD, [34, 34]); b.put(T.GOLD, [38, 35])
 b.put(T.STONE, [32, 38]); b.put(T.STONE, [38, 31])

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
 0: { tc: [18, 48], h1: [13, 49], h2: [14, 54], farm: [24, 52], camp: [11, 45], bar: [25, 45], gold: [26, 56], stone: [11, 56] },
 1: { tc: [49, 18], h1: [56, 18], h2: [55, 13], farm: [44, 15], camp: [55, 24], bar: [43, 22], gold: [44, 10], stone: [58, 12] },
 2: { tc: [18, 18], h1: [13, 18], h2: [14, 13], farm: [24, 15], camp: [14, 24], bar: [25, 22], gold: [26, 10], stone: [11, 12] },
 3: { tc: [49, 48], h1: [56, 49], h2: [55, 54], farm: [44, 52], camp: [55, 44], bar: [43, 45], gold: [44, 56], stone: [58, 56] }
}

/** Four corner bases for LAN play. */
export function twinShoresLayout(seats: SeatInfo[]): MapLayout {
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

const SIX_BASES: Record<Team, Base> = {
 0: {
  tc: [13, 47], h1: [9, 48], h2: [10, 53], h3: [15, 54], farm: [19, 51], farm2: [15, 54], camp: [9, 43], bar: [20, 44], gold: [21, 56], stone: [8, 56],
  walls: [[13, 42], [14, 42], [15, 42], [16, 42], [19, 42], [20, 42], [21, 42], [22, 42], [25, 43], [25, 44], [25, 45], [25, 46], [25, 49], [25, 50]]
 },
 1: {
  tc: [53, 19], h1: [60, 20], h2: [59, 15], h3: [55, 14], farm: [49, 16], farm2: [54, 13], camp: [60, 25], bar: [47, 22], gold: [49, 11], stone: [62, 13],
  walls: [[48, 27], [49, 27], [50, 27], [51, 27], [54, 27], [55, 27], [56, 27], [57, 27], [45, 19], [45, 20], [45, 21], [45, 24], [45, 25], [45, 26]]
 },
 2: {
  tc: [13, 19], h1: [9, 20], h2: [10, 15], h3: [15, 14], farm: [19, 16], farm2: [14, 13], camp: [9, 25], bar: [20, 22], gold: [21, 11], stone: [8, 13],
  walls: [[13, 27], [14, 27], [15, 27], [16, 27], [19, 27], [20, 27], [21, 27], [22, 27], [25, 19], [25, 20], [25, 21], [25, 24], [25, 25], [25, 26]]
 },
 3: {
  tc: [53, 47], h1: [60, 48], h2: [59, 53], h3: [55, 54], farm: [49, 51], farm2: [54, 55], camp: [60, 43], bar: [47, 44], gold: [49, 56], stone: [62, 56],
  walls: [[48, 42], [49, 42], [50, 42], [51, 42], [54, 42], [55, 42], [56, 42], [57, 42], [45, 43], [45, 44], [45, 45], [45, 48], [45, 49], [45, 50]]
 },
 4: {
  tc: [33, 10], h1: [29, 10], h2: [40, 10], h3: [39, 7], farm: [28, 14], farm2: [31, 6], camp: [40, 14], bar: [34, 17], gold: [27, 7], stone: [42, 7],
  walls: [[30, 22], [31, 22], [32, 22], [33, 22], [34, 22], [37, 22], [38, 22], [39, 22], [40, 22], [41, 22]]
 },
 5: {
  tc: [33, 56], h1: [29, 58], h2: [40, 58], h3: [39, 62], farm: [28, 53], farm2: [31, 62], camp: [40, 54], bar: [34, 50], gold: [27, 61], stone: [42, 62],
  walls: [[30, 48], [31, 48], [32, 48], [33, 48], [34, 48], [37, 48], [38, 48], [39, 48], [40, 48], [41, 48]]
 }
}

/** Ring of six bases for solo skirmishes. */
export function sixShoresLayout(seats: SeatInfo[]): MapLayout {
 const terrain = islandTerrain((x, y) => {
  if (Math.abs(x - CENTER) <= 1 && y >= 15 && y <= 57) return DIRT
  if (Math.abs(y - CENTER) <= 1 && x >= 15 && x <= 57) return DIRT
  return Object.values(SIX_BASES).some(b => inPlaza(b.tc, x, y, 2, 6)) ? DIRT : GRASS
 })
 return buildArena(seats, SIX_BASES, terrain, [
  [9, 35, 4.8, 9], [63, 35, 4.8, 9], [24, 32, 4.2, 4.2], [48, 32, 4.2, 4.2], [24, 40, 4.2, 4.2], [48, 40, 4.2, 4.2]
 ])
}

// ---------------------------------------------------------------- Saved maps
export function cloneLayout(l: MapLayout): MapLayout {
 return { v: 2, n: l.n, terrain: l.terrain.slice(), objs: l.objs.map(o => ({ ...o })) }
}

/** Parses and checks an exported map. Throws if it is not playable. */
export function decode(s: string): MapLayout {
 const m = JSON.parse(s)
 if (!m || m.v !== 2 || m.n !== N || !Array.isArray(m.terrain) || m.terrain.length !== count || !Array.isArray(m.objs)) throw Error('Invalid map')
 if (m.terrain.some((t: unknown) => !Number.isInteger(t) || (t as number) < 0 || (t as number) > WATER)) throw Error('Bad terrain')
 let hasBlueTC = false
 for (const o of m.objs) {
  if (!o || !Number.isInteger(o.t) || o.t < 4 || o.t >= names.length || !Number.isInteger(o.x) || !Number.isInteger(o.y)) throw Error('Bad object')
  const [w, h] = footprint(o.t, o.a)
  if (!valid(o.x, o.y) || !valid(o.x + w - 1, o.y + h - 1)) throw Error('Object off the map')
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
