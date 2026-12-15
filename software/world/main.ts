import {
 building, CELL, drawFuelSprite, footprint, gateParts,
 resourcePrism, Sprite, structure, UnitKind, unitSprite
} from './structures'
import { isMuted, playSfx, toggleMute, unlockSfx } from './sfx'

type Team = 0 | 1 | 2 | 3 | 4 | 5
const TEAM_HUE = [214, 4, 42, 278, 174, 22]          // Blue, Red, Gold, Purple, Teal, Orange
const TEAM_NAME = ['Blue', 'Red', 'Gold', 'Purple', 'Teal', 'Orange']
const TEAM_CSS = ['#3482e6', '#e0483e', '#d99e1a', '#9c52e0', '#1da69a', '#e8702a']

type AiStyle = 'balanced' | 'rusher' | 'turtle' | 'archer' | 'boomer'
interface AiStyleSpec {
 id: AiStyle; name: string; desc: string
 firstWave: number; waveEvery: number; waveSize: number; maxArmy: number
 minRaidSize: number; maxTowers: number
 mix: UnitKind[]; startArmy: UnitKind[]; startVillagers: number; targetVils: number
 ratios: { Food: number; Wood: number; Stone: number; Gold: number }
 defendRadius: number; targetPref: 'tc' | 'economy' | 'army'
}
const AI_STYLE_ORDER: AiStyle[] = ['balanced', 'rusher', 'turtle', 'archer', 'boomer']
const AI_STYLES: Record<AiStyle, AiStyleSpec> = {
 balanced: {
  id: 'balanced', name: 'Standard', desc: 'Balanced economy, mixed army & steady attacks',
  firstWave: 110, waveEvery: 65, waveSize: 5, maxArmy: 14, minRaidSize: 4, maxTowers: 1,
  mix: ['infantry', 'ranged', 'cavalry'],
  startArmy: [], startVillagers: 10, targetVils: 12,
  ratios: { Food: 0.40, Wood: 0.25, Stone: 0.10, Gold: 0.25 },
  defendRadius: 11, targetPref: 'tc'
 },
 rusher: {
  id: 'rusher', name: 'Rusher', desc: 'Fast Food & Gold economy pumping early Cavalry raids',
  firstWave: 55, waveEvery: 48, waveSize: 4, maxArmy: 14, minRaidSize: 3, maxTowers: 0,
  mix: ['cavalry', 'cavalry', 'infantry', 'cavalry', 'ranged'],
  startArmy: [], startVillagers: 10, targetVils: 10,
  ratios: { Food: 0.46, Wood: 0.10, Stone: 0.0, Gold: 0.44 },
  defendRadius: 7, targetPref: 'economy'
 },
 turtle: {
  id: 'turtle', name: 'Defender', desc: 'Mines Stone for walls & Watch Towers with archer defense',
  firstWave: 175, waveEvery: 95, waveSize: 5, maxArmy: 15, minRaidSize: 4, maxTowers: 3,
  mix: ['ranged', 'ranged', 'infantry', 'ranged'],
  startArmy: [], startVillagers: 10, targetVils: 12,
  ratios: { Food: 0.28, Wood: 0.30, Stone: 0.22, Gold: 0.20 },
  defendRadius: 16, targetPref: 'tc'
 },
 archer: {
  id: 'archer', name: 'Marksman', desc: 'Heavy Wood & Gold economy training Toxotes squads',
  firstWave: 85, waveEvery: 58, waveSize: 5, maxArmy: 15, minRaidSize: 4, maxTowers: 1,
  mix: ['ranged', 'ranged', 'ranged', 'infantry'],
  startArmy: [], startVillagers: 10, targetVils: 12,
  ratios: { Food: 0.24, Wood: 0.42, Stone: 0.04, Gold: 0.30 },
  defendRadius: 10, targetPref: 'army'
 },
 boomer: {
  id: 'boomer', name: 'Conqueror', desc: 'Booms villagers early, ages up fast & trains Colossi',
  firstWave: 155, waveEvery: 68, waveSize: 7, maxArmy: 18, minRaidSize: 5, maxTowers: 1,
  mix: ['cavalry', 'infantry', 'ranged', 'cavalry', 'infantry'],
  startArmy: [], startVillagers: 10, targetVils: 16,
  ratios: { Food: 0.44, Wood: 0.20, Stone: 0.06, Gold: 0.30 },
  defendRadius: 12, targetPref: 'tc'
 }
}
const $ = (id: string) => document.getElementById(id)!
const canvas = document.querySelector('canvas')!, ctx = canvas.getContext('2d')!

// 72x72 half-house construction grid (each cell = 34x17 px diamond)
const N = 72, count = N * N
const TC_X = 34, TC_Y = 34
const ENEMY_TC_X = 56, ENEMY_TC_Y = 12

const names = [
 'Grass', 'Dirt', 'Sand', 'Water',
 'Town Center', 'House', 'Farm', 'Olive', 'Pines', 'Stone', 'Gold',
 'Lumber Camp', 'Gatehouse', 'Wall', 'Barracks', 'Watch Tower'
]
const colors: Record<number, string> = { 7: '#329949', 8: '#24823b', 9: '#8996ac', 10: '#ffcb06' }
const cargoColors: Record<string, string> = { Food: '#e65c4f', Wood: '#8b5a2b', Stone: '#8996ac', Gold: '#ffcb06' }
const item = ['', '', '', '', '', '', 'Food', 'Wood', 'Wood', 'Stone', 'Gold', '', '', '', '', '']

const X = (i: number) => i % N
const Y = (i: number) => Math.floor(i / N)
const idx = (x: number, y: number) => y * N + x
const valid = (x: number, y: number) => x >= 0 && x < N && y >= 0 && y < N
const px = (i: number) => (X(i) - Y(i)) * CELL
const py = (i: number) => (X(i) + Y(i) - N) * (CELL / 2)
const gxToPx = (gx: number, gy: number) => (gx - gy) * CELL
const gyToPy = (gx: number, gy: number) => (gx + gy - N) * (CELL / 2)

function cell(wx: number, wy: number) {
 const a = Math.round(N / 2 + wx / (CELL * 2) + wy / CELL)
 const b = Math.round(N / 2 - wx / (CELL * 2) + wy / CELL)
 return valid(a, b) ? idx(a, b) : -1
}
function worldToGrid(wx: number, wy: number): [number, number] {
 return [N / 2 + wx / (CELL * 2) + wy / CELL, N / 2 - wx / (CELL * 2) + wy / CELL]
}

// Deterministic PRNG for multiplayer lockstep sync
let rngState = 1337
function seedRng(s: number) { rngState = (s >>> 0) || 1 }
function nextRand() {
 rngState = (rngState + 0x6d2b79f5) >>> 0
 let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState)
 t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
 return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const woodTier = Array.from({ length: count }, (_, i) => {
 const n = Math.imul(i + 1, 0x9e3779b1)
 return ((n ^ (n >>> 16)) >>> 0) % 3
})

const isTreeType = (t: number) => t === 7 || t === 8
function objCapacity(t: number, tier: number) {
 if (t === 10) return 450
 if (t === 9) return 300
 if (isTreeType(t)) return 30 * (tier + 1)
 return 150
}
// Shared constant tuples (no per-call allocation; resourceBox runs for every resource every frame).
const BOX_GOLD: [number, number, number] = [31, 46, 28]            // Gold 2x3
const BOX_STONE: [number, number, number] = [30, 30, 26]           // Stone 2x2
const BOX_TREE: [number, number, number][] = [[15, 15, 12], [15, 15, 26], [15, 15, 42]] // Trees 1x1
function resourceBox(t: number, tier: number): [number, number, number] {
 if (t === 10) return BOX_GOLD
 if (t === 9) return BOX_STONE
 return BOX_TREE[tier]
}
function buildingMaxHp(t: number) {
 if (t === 4) return 850
 if (t === 14) return 450
 if (t === 12) return 420
 if (t === 15) return 340
 if (t === 13) return 220
 if (t === 6) return 140
 return 200
}

const AGE_NAME = ['', 'Archaic Age', 'Classical Age', 'Heroic Age']
const AGE_ROMAN = ['', 'I', 'II', 'III']
const AGE_SPEC: Record<2 | 3, { name: string; food: number; gold: number; time: number; dmgMult: number; hpMult: number; unlock: string }> = {
 2: { name: 'Classical Age', food: 300, gold: 200, time: 18, dmgMult: 1.2, hpMult: 1.2, unlock: '+20% combat stats · Healing Spring' },
 3: { name: 'Heroic Age', food: 500, gold: 350, time: 22, dmgMult: 1.45, hpMult: 1.45, unlock: '+45% stats · Colossus · Meteor Strike' }
}

interface UnitSpec {
 kind: UnitKind; name: string; role: string
 hp: number; speed: number; dmg: number; range: number; reload: number
 bonusVs?: UnitKind
 food: number; wood: number; gold: number; trainTime: number
}
const UNIT_SPECS: Record<UnitKind, UnitSpec> = {
 villager: { kind: 'villager', name: 'Villager', role: 'Gather & build', hp: 45, speed: 68, dmg: 6, range: 1.35, reload: 1.15, food: 50, wood: 0, gold: 0, trainTime: 5 },
 infantry: { kind: 'infantry', name: 'Hoplite', role: 'Strong vs Cavalry', hp: 115, speed: 64, dmg: 14, range: 1.4, reload: 1.0, bonusVs: 'cavalry', food: 60, wood: 0, gold: 30, trainTime: 5 },
 ranged: { kind: 'ranged', name: 'Toxotes', role: 'Strong vs Infantry', hp: 75, speed: 66, dmg: 11, range: 5.5, reload: 1.2, bonusVs: 'infantry', food: 0, wood: 45, gold: 35, trainTime: 5 },
 cavalry: { kind: 'cavalry', name: 'Hippeus', role: 'Fast · vs Ranged', hp: 140, speed: 98, dmg: 15, range: 1.5, reload: 1.0, bonusVs: 'ranged', food: 50, wood: 0, gold: 60, trainTime: 6 },
 myth: { kind: 'myth', name: 'Colossus', role: 'Heroic Myth · Siege Titan', hp: 360, speed: 54, dmg: 32, range: 1.6, reload: 1.25, bonusVs: 'cavalry', food: 140, wood: 0, gold: 140, trainTime: 8 }
}

interface SavedObj { t: number; x: number; y: number; a?: 0 | 1; m?: Team }
interface MapLayout { v: 2; n: number; terrain: number[]; objs: SavedObj[] }
interface Plan { type: number; wood: number; stone: number; work: number }
interface Rally { x: number; y: number; objId?: number }
interface SeatInfo { team: Team; kind: 'empty' | 'human' | 'ai'; pid: string | null; name: string; allyGroup: number; aiStyle?: AiStyle }
interface SoloConfig {
 enemyCount: number
 mapName: 'six_shores' | 'olive_bay' | 'custom'
 diplomacy: 'ffa' | 'all_vs_me'
 styles: AiStyle[] // styles for AI teams 1..5
}
interface LobbyState {
 room: string; state: 'lobby' | 'playing'; mode: 'ffa' | 'coop'; mapName: 'twin_shores' | 'olive_bay' | 'custom'
 hostPid: string | null; seats: { team: Team; kind: 'empty' | 'human' | 'ai'; pid: string | null; name: string }[]
 lanUrls: string[]
}
interface MatchConfig {
 seed: number; mode: 'ffa' | 'coop'; mapName: 'twin_shores' | 'olive_bay' | 'custom'
 customLayout: MapLayout | null; turnMs: number; seats: SeatInfo[]
}

interface WorldObj {
 id: number; type: number; team: Team
 x: number; y: number; w: number; h: number; axis: 0 | 1
 tier: number; left: number; maxLeft: number
 hp: number; maxHp: number; flash: number; fireCd: number
 site?: { plan: Plan; progress: number }
 queue: UnitKind[]; trainProg: number; autoQueue: UnitKind[]; autoIdx: number; rally?: Rally
 ageUp?: { target: 2 | 3; prog: number }
 // Render-only cache: resource prism sprite and the rounded height it was built for.
 spr?: Sprite; sprRq?: number
}
interface Unit {
 id: number; team: Team; kind: UnitKind; i: number
 x: number; y: number; dx: number; dy: number
 route: number[]; goalObj: number; goalAnchor: number
 attackUnit: number; attackObj: number; repairObj: number
 time: number; atkCd: number; cargo: string; amount: number
 hp: number; maxHp: number; flash: number; frame: number
}
interface Projectile {
 sx: number; sy: number; tx: number; ty: number; t: number; dur: number
 dmg: number; team: Team; bonusVs?: UnitKind; targetUnit: number; targetObj: number; color: string
}
interface Particle {
 x: number; y: number; vx: number; vy: number; z: number; vz: number; color: string; age: number; life: number
}

// Per-team match state (up to 6 teams: Blue player + up to 5 AI rivals)
let myTeam: Team = 0
let inMultiplayer = false
let inSoloCustom = false
let soloConfig: SoloConfig = {
 enemyCount: 2,
 mapName: 'six_shores',
 diplomacy: 'ffa',
 styles: ['rusher', 'turtle', 'archer', 'boomer', 'balanced']
}
let mpRoom = new URLSearchParams(location.search).get('room') || 'main'
let mpPid: string | null = null
let mpEventSource: EventSource | null = null
let mpLobby: LobbyState | null = null
let mpTick = 0

let seats: SeatInfo[] = [
 { team: 0, kind: 'human', pid: 'local', name: 'Blue', allyGroup: 0 },
 { team: 1, kind: 'ai', pid: null, name: 'Red AI', allyGroup: 1, aiStyle: 'balanced' },
 { team: 2, kind: 'empty', pid: null, name: '', allyGroup: 2 },
 { team: 3, kind: 'empty', pid: null, name: '', allyGroup: 3 },
 { team: 4, kind: 'empty', pid: null, name: '', allyGroup: 4 },
 { team: 5, kind: 'empty', pid: null, name: '', allyGroup: 5 }
]
const stocks: Record<string, number>[] = [0, 1, 2, 3, 4, 5].map(() => ({ Food: 0, Wood: 0, Stone: 0, Gold: 0 }))
const myStock = () => stocks[myTeam]
const isAlly = (a: Team, b: Team) => (seats[a]?.allyGroup ?? a) === (seats[b]?.allyGroup ?? b)
const isEnemy = (a: Team, b: Team) => (seats[a]?.allyGroup ?? a) !== (seats[b]?.allyGroup ?? b)
const teamLabel = (t: Team) => {
 const s = seats[t]
 if (s?.kind === 'ai' && s.aiStyle) return `${TEAM_NAME[t]} (${AI_STYLES[s.aiStyle].name})`
 return TEAM_NAME[t]
}

const spawn = Array.from({ length: 10 }, (_, j) => idx(34 + (j % 5), 40 + Math.floor(j / 5)))
const spawnSet = new Set(spawn)

// Classic Olive Bay layout (Blue village + Red northeast outpost)
function original(): MapLayout {
 const terrain = Array.from({ length: count }, (_, i): number => {
  const x = X(i), y = Y(i), coast = 58 + Math.sin(x * 0.225) * 3.2
  if (y > coast || x < 4 || x > 67 || y < 4) return 3
  if (y > coast - 4 || x < 6 || x > 65 || y < 6) return 2
  if (x >= 32 && x <= 40 && y >= 33 && y <= 43) return 1
  if ((y === 40 || y === 41) && x >= 18 && x <= 56) return 1
  if ((x === 36 || x === 37) && y >= 14 && y <= 55) return 1
  if ((x === 46 || x === 47) && y >= 25 && y <= 41) return 1
  if (x >= 50 && x <= 63 && y >= 10 && y <= 21) return 1
  if ((y === 19 || y === 20) && x >= 37 && x <= 56) return 1
  return 0
 })

 const objs: SavedObj[] = []
 const used = new Uint8Array(count)
 const reserve = (t: number, x: number, y: number, a: 0 | 1 = 0, m: Team = 0) => {
  const [w, h] = footprint(t, a)
  for (let dy = 0; dy < h; dy++)
   for (let dx = 0; dx < w; dx++) {
    const gx = x + dx, gy = y + dy
    if (!valid(gx, gy) || terrain[idx(gx, gy)] >= 3 || used[idx(gx, gy)]) return false
   }
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) used[idx(x + dx, y + dy)] = 1
  const entry: SavedObj = { t, x, y }
  if (a) entry.a = a
  if (m) entry.m = m
  objs.push(entry)
  return true
 }

 reserve(4, TC_X, TC_Y, 0, 0)
 reserve(5, 27, 35, 0, 0)
 reserve(5, 42, 30, 0, 0)
 reserve(6, 26, 42, 0, 0)
 reserve(6, 56, 46, 0, 0)
 reserve(11, 23, 47, 0, 0)
 reserve(12, 34, 49, 0, 0)
 for (const wx of [31, 32, 33, 39, 40, 41]) reserve(13, wx, 49, 0, 0)

 reserve(4, ENEMY_TC_X, ENEMY_TC_Y, 0, 1)
 reserve(14, 51, 15, 0, 1)
 reserve(5, 61, 18, 0, 1)
 reserve(6, 62, 12, 0, 1)
 for (const wx of [50, 51, 52, 53, 59, 60, 61]) reserve(13, wx, 21, 0, 1)

 reserve(10, 49, 34)
 reserve(10, 14, 43)
 reserve(10, 30, 30)
 reserve(10, 45, 21)
 reserve(10, 51, 7)
 reserve(9, 45, 26)
 reserve(9, 19, 27)

 const treeBlocked = new Uint8Array(used)
 for (const s of spawn) treeBlocked[s] = 1
 for (const o of objs) {
  const [w, h] = footprint(o.t, o.a ?? 0)
  for (let dy = -1; dy <= h; dy++)
   for (let dx = -1; dx <= w; dx++)
    if (valid(o.x + dx, o.y + dy)) treeBlocked[idx(o.x + dx, o.y + dy)] = 1
 }
 for (let y = 7; y < 56; y++) {
  for (let x = 7; x < 65; x++) {
   const i = idx(x, y)
   if (terrain[i] !== 0 || treeBlocked[i]) continue
   if (x >= 48 && y <= 23) continue
   const grove = Math.min(
    Math.hypot((x - 15) / 8.5, (y - 34) / 10),
    Math.hypot((x - 27) / 14, (y - 13) / 6.5),
    Math.hypot((x - 59) / 6.5, (y - 34) / 11)
   )
   const scatter = (x < 21 || y < 18 || x > 54) && ((i * 191) % 47 < 6)
   if (grove < 0.86 + 0.18 * Math.sin(x * 0.7 + y * 0.9) || scatter) {
    if (((x * 37 + y * 73) % 11) < 9) objs.push({ t: Math.sin(i * 43) > 0.08 ? 7 : 8, x, y })
   }
  }
 }
 for (const [tx, ty, tt] of [[25, 38, 7], [24, 34, 8], [29, 27, 8], [33, 25, 7], [51, 44, 8], [46, 47, 7], [28, 50, 7]]) {
  if (terrain[idx(tx, ty)] === 0 && !treeBlocked[idx(tx, ty)]) objs.push({ t: tt, x: tx, y: ty })
 }
 return { v: 2, n: N, terrain, objs }
}

// Symmetric 4-corner LAN Multiplayer Map ("Twin Shores") with rich contested central gold/stone!
function twinShoresLayout(activeSeats: SeatInfo[]): MapLayout {
 const terrain = Array.from({ length: count }, (_, i): number => {
  const x = X(i), y = Y(i)
  const edge = Math.min(x, y, N - 1 - x, N - 1 - y)
  if (edge < 4) return 3
  if (edge < 6) return 2
  // Central crossroads & corner base plazas
  if (Math.abs(x - 36) <= 1 || Math.abs(y - 36) <= 1) return 1
  if (Math.hypot(x - 36, y - 36) <= 6.2) return 1
  for (const [bx, by] of [[19, 49], [48, 18], [19, 18], [48, 49]]) {
   if (x >= bx - 3 && x <= bx + 7 && y >= by - 3 && y <= by + 7) return 1
  }
  return 0
 })

 const objs: SavedObj[] = []
 const used = new Uint8Array(count)
 const reserve = (t: number, x: number, y: number, a: 0 | 1 = 0, m: Team = 0) => {
  const [w, h] = footprint(t, a)
  for (let dy = 0; dy < h; dy++)
   for (let dx = 0; dx < w; dx++) {
    const gx = x + dx, gy = y + dy
    if (!valid(gx, gy) || terrain[idx(gx, gy)] >= 3 || used[idx(gx, gy)]) return false
   }
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) used[idx(x + dx, y + dy)] = 1
  const entry: SavedObj = { t, x, y }
  if (a) entry.a = a
  if (m) entry.m = m
  objs.push(entry)
  return true
 }

 // 4 Balanced Corner Bases (SW Blue, NE Red, NW Gold, SE Purple)
 const bases: Partial<Record<Team, { tc: [number, number]; h1: [number, number]; h2: [number, number]; farm: [number, number]; camp: [number, number]; bar: [number, number]; gold: [number, number]; stone: [number, number] }>> = {
  0: { tc: [18, 48], h1: [13, 49], h2: [14, 54], farm: [24, 52], camp: [11, 45], bar: [25, 45], gold: [26, 56], stone: [11, 56] },
  1: { tc: [49, 18], h1: [56, 18], h2: [55, 13], farm: [44, 15], camp: [55, 24], bar: [43, 22], gold: [44, 10], stone: [58, 12] },
  2: { tc: [18, 18], h1: [13, 18], h2: [14, 13], farm: [24, 15], camp: [14, 24], bar: [25, 22], gold: [26, 10], stone: [11, 12] },
  3: { tc: [49, 48], h1: [56, 49], h2: [55, 54], farm: [44, 52], camp: [55, 44], bar: [43, 45], gold: [44, 56], stone: [58, 56] }
 }

 for (const s of activeSeats) {
  const b = bases[s.team]
  if (!b) continue
  if (s.kind !== 'empty') {
   reserve(4, b.tc[0], b.tc[1], 0, s.team)
   reserve(5, b.h1[0], b.h1[1], 0, s.team)
   reserve(5, b.h2[0], b.h2[1], 0, s.team)
   reserve(6, b.farm[0], b.farm[1], 0, s.team)
   reserve(11, b.camp[0], b.camp[1], 0, s.team)
   if (s.kind === 'ai') reserve(14, b.bar[0], b.bar[1], 0, s.team)
  }
  reserve(10, b.gold[0], b.gold[1])
  reserve(9, b.stone[0], b.stone[1])
 }

 // Rich contested central deposits
 reserve(10, 34, 34)
 reserve(10, 38, 35)
 reserve(9, 32, 38)
 reserve(9, 38, 31)

 const treeBlocked = new Uint8Array(used)
 for (const o of objs) {
  const [w, h] = footprint(o.t, o.a ?? 0)
  for (let dy = -2; dy <= h + 1; dy++)
   for (let dx = -2; dx <= w + 1; dx++)
    if (valid(o.x + dx, o.y + dy)) treeBlocked[idx(o.x + dx, o.y + dy)] = 1
 }
 for (let y = 7; y < 65; y++) {
  for (let x = 7; x < 65; x++) {
   const i = idx(x, y)
   if (terrain[i] !== 0 || treeBlocked[i]) continue
   const grove = Math.min(
    Math.hypot((x - 10) / 5.5, (y - 36) / 11),
    Math.hypot((x - 62) / 5.5, (y - 36) / 11),
    Math.hypot((x - 36) / 11, (y - 10) / 5.5),
    Math.hypot((x - 36) / 11, (y - 62) / 5.5),
    Math.hypot((x - 27) / 4.2, (y - 27) / 4.2),
    Math.hypot((x - 45) / 4.2, (y - 45) / 4.2),
    Math.hypot((x - 27) / 4.2, (y - 45) / 4.2),
    Math.hypot((x - 45) / 4.2, (y - 27) / 4.2)
   )
   if (grove < 0.88 + 0.16 * Math.sin(x * 0.6 + y * 0.8) && ((x * 37 + y * 73) % 11) < 9) {
    objs.push({ t: Math.sin(i * 43) > 0.08 ? 7 : 8, x, y })
   }
  }
 }
 return { v: 2, n: N, terrain, objs }
}

// 6-Base Ring Skirmish Map ("Six Shores") for Solo 0-5 AI battles with style-tailored bases!
function skirmishRingLayout(activeSeats: SeatInfo[]): MapLayout {
 const bases: Record<Team, {
  tc: [number, number]; h1: [number, number]; h2: [number, number]; h3: [number, number]
  farm: [number, number]; farm2: [number, number]; camp: [number, number]; bar: [number, number]
  gold: [number, number]; stone: [number, number]; walls: [number, number][]
 }> = {
  0: {
   tc: [13, 47], h1: [9, 48], h2: [10, 53], h3: [15, 54], farm: [19, 51], farm2: [15, 54], camp: [9, 43], bar: [20, 44],
   gold: [21, 56], stone: [8, 56],
   walls: [[13, 42], [14, 42], [15, 42], [16, 42], [19, 42], [20, 42], [21, 42], [22, 42], [25, 43], [25, 44], [25, 45], [25, 46], [25, 49], [25, 50]]
  },
  1: {
   tc: [53, 19], h1: [60, 20], h2: [59, 15], h3: [55, 14], farm: [49, 16], farm2: [54, 13], camp: [60, 25], bar: [47, 22],
   gold: [49, 11], stone: [62, 13],
   walls: [[48, 27], [49, 27], [50, 27], [51, 27], [54, 27], [55, 27], [56, 27], [57, 27], [45, 19], [45, 20], [45, 21], [45, 24], [45, 25], [45, 26]]
  },
  2: {
   tc: [13, 19], h1: [9, 20], h2: [10, 15], h3: [15, 14], farm: [19, 16], farm2: [14, 13], camp: [9, 25], bar: [20, 22],
   gold: [21, 11], stone: [8, 13],
   walls: [[13, 27], [14, 27], [15, 27], [16, 27], [19, 27], [20, 27], [21, 27], [22, 27], [25, 19], [25, 20], [25, 21], [25, 24], [25, 25], [25, 26]]
  },
  3: {
   tc: [53, 47], h1: [60, 48], h2: [59, 53], h3: [55, 54], farm: [49, 51], farm2: [54, 55], camp: [60, 43], bar: [47, 44],
   gold: [49, 56], stone: [62, 56],
   walls: [[48, 42], [49, 42], [50, 42], [51, 42], [54, 42], [55, 42], [56, 42], [57, 42], [45, 43], [45, 44], [45, 45], [45, 48], [45, 49], [45, 50]]
  },
  4: {
   tc: [33, 10], h1: [29, 10], h2: [40, 10], h3: [39, 7], farm: [28, 14], farm2: [31, 6], camp: [40, 14], bar: [34, 17],
   gold: [27, 7], stone: [42, 7],
   walls: [[30, 22], [31, 22], [32, 22], [33, 22], [34, 22], [37, 22], [38, 22], [39, 22], [40, 22], [41, 22]]
  },
  5: {
   tc: [33, 56], h1: [29, 58], h2: [40, 58], h3: [39, 62], farm: [28, 53], farm2: [31, 62], camp: [40, 54], bar: [34, 50],
   gold: [27, 61], stone: [42, 62],
   walls: [[30, 48], [31, 48], [32, 48], [33, 48], [34, 48], [37, 48], [38, 48], [39, 48], [40, 48], [41, 48]]
  }
 }

 const terrain = Array.from({ length: count }, (_, i): number => {
  const x = X(i), y = Y(i)
  const edge = Math.min(x, y, N - 1 - x, N - 1 - y)
  if (edge < 4) return 3
  if (edge < 6) return 2
  if (Math.hypot(x - 36, y - 36) <= 6.2) return 1
  if (Math.abs(x - 36) <= 1 && y >= 15 && y <= 57) return 1
  if (Math.abs(y - 36) <= 1 && x >= 15 && x <= 57) return 1
  for (let t = 0; t < 6; t++) {
   const [bx, by] = bases[t as Team].tc
   if (x >= bx - 2 && x <= bx + 6 && y >= by - 2 && y <= by + 6) return 1
  }
  return 0
 })

 const objs: SavedObj[] = []
 const used = new Uint8Array(count)
 const reserve = (t: number, x: number, y: number, a: 0 | 1 = 0, m: Team = 0) => {
  const [w, h] = footprint(t, a)
  for (let dy = 0; dy < h; dy++)
   for (let dx = 0; dx < w; dx++) {
    const gx = x + dx, gy = y + dy
    if (!valid(gx, gy) || terrain[idx(gx, gy)] >= 3 || used[idx(gx, gy)]) return false
   }
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) used[idx(x + dx, y + dy)] = 1
  const entry: SavedObj = { t, x, y }
  if (a) entry.a = a
  if (m) entry.m = m
  objs.push(entry)
  return true
 }

 for (const s of activeSeats) {
  const b = bases[s.team]
  if (s.kind !== 'empty') {
   reserve(4, b.tc[0], b.tc[1], 0, s.team)
   reserve(5, b.h1[0], b.h1[1], 0, s.team)
   reserve(5, b.h2[0], b.h2[1], 0, s.team)
   reserve(6, b.farm[0], b.farm[1], 0, s.team)
   reserve(11, b.camp[0], b.camp[1], 0, s.team)
   if (s.kind === 'ai') {
    reserve(14, b.bar[0], b.bar[1], 0, s.team)
    if (s.aiStyle === 'turtle') {
     for (const [wx, wy] of b.walls) reserve(13, wx, wy, 0, s.team)
    } else if (s.aiStyle === 'boomer') {
     reserve(5, b.h3[0], b.h3[1], 0, s.team)
     reserve(6, b.farm2[0], b.farm2[1], 0, s.team)
    }
   }
  }
  reserve(10, b.gold[0], b.gold[1])
  reserve(9, b.stone[0], b.stone[1])
 }

 // Rich contested central deposits
 reserve(10, 34, 34)
 reserve(10, 38, 35)
 reserve(9, 32, 38)
 reserve(9, 38, 31)

 const treeBlocked = new Uint8Array(used)
 for (const o of objs) {
  const [w, h] = footprint(o.t, o.a ?? 0)
  for (let dy = -2; dy <= h + 1; dy++)
   for (let dx = -2; dx <= w + 1; dx++)
    if (valid(o.x + dx, o.y + dy)) treeBlocked[idx(o.x + dx, o.y + dy)] = 1
 }
 for (let y = 7; y < 65; y++) {
  for (let x = 7; x < 65; x++) {
   const i = idx(x, y)
   if (terrain[i] !== 0 || treeBlocked[i]) continue
   const grove = Math.min(
    Math.hypot((x - 9) / 4.8, (y - 35) / 9),
    Math.hypot((x - 63) / 4.8, (y - 35) / 9),
    Math.hypot((x - 24) / 4.2, (y - 32) / 4.2),
    Math.hypot((x - 48) / 4.2, (y - 32) / 4.2),
    Math.hypot((x - 24) / 4.2, (y - 40) / 4.2),
    Math.hypot((x - 48) / 4.2, (y - 40) / 4.2)
   )
   if (grove < 0.88 + 0.16 * Math.sin(x * 0.6 + y * 0.8) && ((x * 37 + y * 73) % 11) < 9) {
    objs.push({ t: Math.sin(i * 43) > 0.08 ? 7 : 8, x, y })
   }
  }
 }
 return { v: 2, n: N, terrain, objs }
}

function cloneLayout(l: MapLayout): MapLayout {
 return { v: 2, n: l.n, terrain: l.terrain.slice(), objs: l.objs.map(o => ({ ...o })) }
}

function decode(s: string): MapLayout {
 const parsed = JSON.parse(s)
 if (!parsed || parsed.v !== 2 || parsed.n !== N || !Array.isArray(parsed.terrain) || parsed.terrain.length !== count || !Array.isArray(parsed.objs)) throw Error('Invalid map')
 if (parsed.terrain.some((t: unknown) => !Number.isInteger(t) || (t as number) < 0 || (t as number) > 3)) throw Error('Bad terrain')
 let hasBlueTC = false
 for (const o of parsed.objs) {
  if (!o || !Number.isInteger(o.t) || o.t < 4 || o.t >= names.length || !Number.isInteger(o.x) || !Number.isInteger(o.y)) throw Error('Bad object')
  if (o.t === 4 && (o.m ?? 0) === 0) hasBlueTC = true
 }
 if (!hasBlueTC) throw Error('Missing TC')
 return parsed as MapLayout
}

let layout = original()
try { layout = decode(localStorage.oliveBayV3) } catch { }

let terrainMap = layout.terrain.slice()
const objs = new Map<number, WorldObj>()
const occ = new Int32Array(count).fill(-1)
let nextObjId = 1, nextUnitId = 1
const tcByTeam: number[] = [-1, -1, -1, -1, -1, -1]
let editing = false, boxing = false, undo: MapLayout[] = []
let gameOver: '' | 'victory' | 'defeat' = ''

let units: Unit[] = []
const selected = new Set<Unit>()
let selectedObjId = -1
const projectiles: Projectile[] = []
const particles: Particle[] = []
const healSprings: { x: number; y: number; team: Team; left: number; pulse: number }[] = []
const meteors: { sx: number; sy: number; tx: number; ty: number; t: number; dur: number; team: Team }[] = []
const shockwaves: { x: number; y: number; age: number; dur: number; maxR: number; color: string }[] = []
const teamAge: number[] = [1, 1, 1, 1, 1, 1]
const gpCooldown: { heal: number; meteor: number }[] = [0, 1, 2, 3, 4, 5].map(() => ({ heal: 0, meteor: 0 }))
let activeGodPower: null | 'heal' | 'meteor' = null

const ageDmgMult = (team: Team) => teamAge[team] >= 3 ? AGE_SPEC[3].dmgMult : teamAge[team] >= 2 ? AGE_SPEC[2].dmgMult : 1
const ageHpMult = (team: Team) => teamAge[team] >= 3 ? AGE_SPEC[3].hpMult : teamAge[team] >= 2 ? AGE_SPEC[2].hpMult : 1

let matchTime = 0
const aiTimers: number[] = [0, 160, 160, 160, 160, 160]
const aiWaves: number[] = [0, 0, 0, 0, 0, 0]
const aiDefTimers: number[] = [0, 2, 2, 2, 2, 2]
const aiEconTimers: number[] = [0, 1.0, 1.2, 1.4, 1.6, 1.8]
const aiTrainCursor: number[] = [0, 0, 0, 0, 0, 0]

function addObj(t: number, x: number, y: number, axis: 0 | 1 = 0, team: Team = 0, site?: { plan: Plan; progress: number }): WorldObj {
 const [w, h] = footprint(t, axis)
 const tier = woodTier[idx(x, y)]
 const maxLeft = objCapacity(t, tier)
 const maxHp = building(t) ? Math.round(buildingMaxHp(t) * ageHpMult(team)) : 100
 const obj: WorldObj = {
  id: nextObjId++, type: t, team, x, y, w, h, axis, tier,
  left: maxLeft, maxLeft,
  hp: site ? Math.max(10, Math.round(maxHp * 0.15)) : maxHp, maxHp,
  flash: 0, fireCd: 0, site, queue: [], trainProg: 0, autoQueue: [], autoIdx: 0
 }
 objs.set(obj.id, obj)
 for (let dy = 0; dy < h; dy++)
  for (let dx = 0; dx < w; dx++)
   occ[idx(x + dx, y + dy)] = obj.id
 if (t === 4) tcByTeam[team] = obj.id
 return obj
}

function checkMatchEnd() {
 if (gameOver || editing) return
 const activeSeats = seats.filter(s => s.kind !== 'empty')
 const initialGroups = new Set(activeSeats.map(s => s.allyGroup))
 if (initialGroups.size <= 1) return // Peaceful 0-AI sandbox: never auto-end!
 const aliveGroups = new Set<number>()
 for (const s of activeSeats) {
  const hasTc = [...objs.values()].some(o => o.type === 4 && o.team === s.team)
  if (hasTc) aliveGroups.add(s.allyGroup)
 }
 const myAlive = aliveGroups.has(seats[myTeam].allyGroup)
 if (!myAlive) {
  const winners = activeSeats.filter(s => aliveGroups.has(s.allyGroup)).map(s => s.name || TEAM_NAME[s.team])
  triggerGameOver('defeat', winners.length === 1 ? winners[0] : '')
  return
 }
 if (aliveGroups.size <= 1) {
  const winners = activeSeats.filter(s => aliveGroups.has(s.allyGroup)).map(s => s.name || TEAM_NAME[s.team])
  triggerGameOver('victory', winners.join(' & '))
 }
}

function removeObj(id: number, checkWin = true) {
 const obj = objs.get(id)
 if (!obj) return
 for (let dy = 0; dy < obj.h; dy++)
  for (let dx = 0; dx < obj.w; dx++)
   if (occ[idx(obj.x + dx, obj.y + dy)] === id) occ[idx(obj.x + dx, obj.y + dy)] = -1
 objs.delete(id)
 if (selectedObjId === id) closePanels()
 if (obj.type === 4) {
  if (tcByTeam[obj.team] === id) tcByTeam[obj.team] = -1
  if (checkWin) {
   hint(`${seats[obj.team].name || TEAM_NAME[obj.team]} Town Center destroyed!`)
   checkMatchEnd()
  }
 }
}

function spawnUnit(kind: UnitKind, team: Team, cellIdx: number, jitter = true): Unit {
 const spec = UNIT_SPECS[kind]
 const scaledHp = Math.round(spec.hp * (kind === 'villager' ? 1 : ageHpMult(team)))
 const id = nextUnitId++
 const u: Unit = {
  id, team, kind, i: cellIdx,
  x: px(cellIdx) + (jitter ? 4 * Math.cos(id * 2.4) : 0),
  y: py(cellIdx) + (jitter ? 2.5 * Math.sin(id * 2.4) : 0),
  dx: 0, dy: 0, route: [],
  goalObj: -1, goalAnchor: -1, attackUnit: -1, attackObj: -1, repairObj: -1,
  time: 0, atkCd: 0, cargo: '', amount: 0,
  hp: scaledHp, maxHp: scaledHp, flash: 0, frame: 0
 }
 units.push(u)
 return u
}

function popCap(team: Team) {
 let cap = 0
 for (const o of objs.values()) {
  if (o.team !== team || o.site) continue
  if (o.type === 4) cap += 10
  else if (o.type === 5) cap += 5
 }
 return Math.min(60, cap)
}
function popUsed(team: Team) {
 let used = units.filter(u => u.team === team).length
 for (const o of objs.values()) if (o.team === team) used += o.queue.length
 return used
}

function triggerGameOver(outcome: 'victory' | 'defeat', winnerLabel = '') {
 if (gameOver) return
 gameOver = outcome
 playSfx(outcome)
 $('bannerTitle').textContent = outcome === 'victory' ? 'Victory!' : 'Defeat'
 const enemyCount = seats.filter(s => s.kind === 'ai').length
 $('bannerMsg').textContent = outcome === 'victory'
  ? (inMultiplayer ? `${winnerLabel || TEAM_NAME[myTeam]} wins the match!` : enemyCount > 1 ? `You defeated all ${enemyCount} AI rivals and claimed the island!` : 'You defeated the enemy outpost and secured the island!')
  : (winnerLabel ? `${winnerLabel} won the match.` : 'Your Town Center fell. Rally your forces and try again!')
 $('restartBtn').textContent = inMultiplayer ? 'Back to Lobby' : 'Play again'
 $('bannerSetupBtn').hidden = inMultiplayer
 $('banner').hidden = false
}

function loadObjectsFromLayout(l: MapLayout) {
 objs.clear(); occ.fill(-1); nextObjId = 1; tcByTeam.fill(-1)
 terrainMap = l.terrain.slice()
 for (const o of l.objs) addObj(o.t, o.x, o.y, o.a ?? 0, (o.m ?? 0) as Team)
}

function objCenterPx(o: WorldObj) { return gxToPx(o.x + (o.w - 1) / 2, o.y + (o.h - 1) / 2) }
function objCenterPy(o: WorldObj) { return gyToPy(o.x + (o.w - 1) / 2, o.y + (o.h - 1) / 2) }

// Gatehouse archway: center 3 cells are passable for the owning team & allies!
function isGatePassableCell(o: WorldObj, gx: number, gy: number, team: Team) {
 if (o.type !== 12 || o.site || !isAlly(o.team, team)) return false
 if (o.axis === 0) return gx > o.x && gx < o.x + o.w - 1
 return gy > o.y && gy < o.y + o.h - 1
}

function walkable(i: number, team: Team = myTeam) {
 if (i < 0 || i >= count || terrainMap[i] >= 3) return false
 const oid = occ[i]
 if (oid < 0) return true
 const o = objs.get(oid)
 return !!o && isGatePassableCell(o, X(i), Y(i), team)
}

function isTreeObj(o: WorldObj | undefined) { return !!o && isTreeType(o.type) }

function connectsToWall(nx: number, ny: number, fromDir: number, team: Team, previewWalls?: Set<number>) {
 if (!valid(nx, ny)) return false
 const ci = idx(nx, ny)
 if (team === myTeam && previewWalls?.has(ci)) return true
 const oid = occ[ci]
 if (oid < 0) return false
 const o = objs.get(oid)
 if (!o || o.team !== team) return false
 if (o.type === 13) return true
 if (o.type === 12) {
  if (o.axis === 0 && (fromDir === 1 || fromDir === 2)) return nx === o.x || nx === o.x + o.w - 1
  if (o.axis === 1 && (fromDir === 4 || fromDir === 8)) return ny === o.y || ny === o.y + o.h - 1
 }
 return false
}
function wallMask(gx: number, gy: number, team: Team = myTeam, previewWalls?: Set<number>) {
 let m = 0
 if (connectsToWall(gx - 1, gy, 1, team, previewWalls)) m |= 1
 if (connectsToWall(gx + 1, gy, 2, team, previewWalls)) m |= 2
 if (connectsToWall(gx, gy - 1, 4, team, previewWalls)) m |= 4
 if (connectsToWall(gx, gy + 1, 8, team, previewWalls)) m |= 8
 return m
}

const hint = (msg: string) => $('hint').textContent = msg

const plans: Plan[] = [
 { type: 5, wood: 40, stone: 0, work: 10 },
 { type: 6, wood: 60, stone: 0, work: 14 },
 { type: 11, wood: 80, stone: 0, work: 16 },
 { type: 14, wood: 100, stone: 20, work: 18 },
 { type: 15, wood: 40, stone: 40, work: 16 },
 { type: 13, wood: 0, stone: 5, work: 3 },
 { type: 12, wood: 30, stone: 15, work: 14 }
]
let plan: Plan | undefined
let previewCell = -1
let gateAxis: 0 | 1 = 0
let manualGateAxis = false
let wallDragging = false
let wallStartCell = -1
let wallLine: number[] = []
let wallFirstAxis: -1 | 0 | 1 = -1
let constructed = false

const affordableFor = (team: Team, p: Plan, n = 1) => stocks[team].Wood >= p.wood * n && stocks[team].Stone >= p.stone * n
const affordable = (p: Plan, n = 1) => affordableFor(myTeam, p, n)
const hasSelectedVillagers = () => [...selected].some(u => u.kind === 'villager')

let uiMode: 'none' | 'build' | 'train' = 'none'
let trainMenuObjId = -1

function closePanels() {
 uiMode = 'none'; trainMenuObjId = -1; selectedObjId = -1
 plan = undefined; previewCell = -1; wallDragging = false; wallStartCell = -1; wallLine = []; wallFirstAxis = -1
 $('plans').hidden = true
 $('build').textContent = 'Build'
}

function closeBuild() {
 plan = undefined; previewCell = -1; wallDragging = false; wallStartCell = -1; wallLine = []; wallFirstAxis = -1
 if (uiMode === 'build') { uiMode = 'none'; $('plans').hidden = true }
 $('build').textContent = 'Build'
}

function showTrainMenu(o: WorldObj) {
 plan = undefined; previewCell = -1; wallDragging = false; wallLine = []; activeGodPower = null
 uiMode = 'train'; selectedObjId = o.id; trainMenuObjId = o.id
 $('build').textContent = 'Build'
 $('plans').hidden = false
 $('plans').replaceChildren()
 const kinds: UnitKind[] = o.type === 4
  ? (teamAge[myTeam] >= 3 ? ['villager', 'myth'] : ['villager'])
  : ['infantry', 'ranged', 'cavalry']
 for (const k of kinds) {
  const sp = UNIT_SPECS[k]
  const wrap = document.createElement('div')
  wrap.className = 'train-wrap'; wrap.dataset.kind = k
  const b = document.createElement('button')
  b.id = 'train_' + k; b.dataset.kind = k
  const icon = new Image()
  icon.src = unitSprite(k, TEAM_HUE[myTeam]).image.toDataURL()
  const title = document.createElement('span')
  title.textContent = sp.name
  const qb = document.createElement('span')
  qb.className = 'qbadge'; qb.hidden = true
  title.append(qb)
  const cost = document.createElement('small')
  cost.textContent = [sp.food ? sp.food + 'f' : '', sp.wood ? sp.wood + 'w' : '', sp.gold ? sp.gold + 'g' : ''].filter(Boolean).join(' + ')
  title.append(cost); b.append(icon, title)
  b.title = `${sp.role} · Left-click to train 1, right-click to toggle Auto-queue`
  b.onclick = () => {
   const st = myStock()
   if (popUsed(myTeam) >= popCap(myTeam)) return hint(`Population full (${popUsed(myTeam)}/${popCap(myTeam)}). Build a House (+5 pop).`)
   if (st.Food < sp.food || st.Wood < sp.wood || st.Gold < sp.gold) {
    const need = [sp.food ? sp.food + ' food' : '', sp.wood ? sp.wood + ' wood' : '', sp.gold ? sp.gold + ' gold' : ''].filter(Boolean).join(' + ')
    return hint(`Gather ${need} to train ${sp.name}.`)
   }
   issueCmd({ t: 'train', team: myTeam, objId: o.id, kind: k })
  }
  b.oncontextmenu = e => {
   e.preventDefault()
   issueCmd({ t: 'toggleAuto', team: myTeam, objId: o.id, kind: k })
  }
  const autoBtn = document.createElement('button')
  autoBtn.id = 'auto_' + k; autoBtn.className = 'auto-btn'; autoBtn.type = 'button'
  autoBtn.textContent = '↻'
  autoBtn.title = `Toggle Auto-queue for ${sp.name} (or right-click unit)`
  autoBtn.setAttribute('aria-label', `Auto-queue ${sp.name}`)
  autoBtn.onclick = () => issueCmd({ t: 'toggleAuto', team: myTeam, objId: o.id, kind: k })
  wrap.append(b, autoBtn)
  $('plans').append(wrap)
 }
 // Age-Up button in Town Center (Age I -> II -> III)
 if (o.type === 4 && teamAge[myTeam] < 3) {
  const nextAge = (teamAge[myTeam] + 1) as 2 | 3
  const spec = AGE_SPEC[nextAge]
  const ab = document.createElement('button')
  ab.id = 'ageUpBtn'; ab.className = 'ageup-btn'; ab.type = 'button'; ab.dataset.ageTarget = String(nextAge)
  const icon = new Image()
  icon.src = structure(4, TEAM_HUE[myTeam], nextAge - 1).image.toDataURL()
  const title = document.createElement('span')
  title.innerHTML = `<b class="age-lbl">Advance · ${spec.name}</b><small>${spec.food}f + ${spec.gold}g · ${spec.unlock}</small>`
  ab.append(icon, title)
  ab.title = `Advance to ${spec.name}: ${spec.unlock}`
  ab.onclick = () => {
   if (o.ageUp) return hint(`Advancing to ${AGE_SPEC[o.ageUp.target].name} (${Math.round(o.ageUp.prog * 100)}%)…`)
   const st = myStock()
   if (st.Food < spec.food || st.Gold < spec.gold) {
    return hint(`Gather ${spec.food} food + ${spec.gold} gold to advance to ${spec.name}.`)
   }
   issueCmd({ t: 'ageUp', team: myTeam, objId: o.id })
  }
  $('plans').append(ab)
 }
 updatePlansInPlace()
}

function openBuildMenu() {
 selectedObjId = -1; trainMenuObjId = -1
 uiMode = 'build'
 $('plans').hidden = false
 $('build').textContent = 'Cancel'
 $('plans').replaceChildren()
 for (const p of plans) {
  const b = document.createElement('button'), icon = new Image(), title = document.createElement('span')
  b.id = 'plan' + p.type; b.dataset.planType = String(p.type)
  const variant = p.type === 13 ? 3 : p.type === 12 ? gateAxis : 0
  icon.src = structure(p.type, TEAM_HUE[myTeam], variant).image.toDataURL()
  const [fw, fh] = footprint(p.type, p.type === 12 ? gateAxis : 0)
  title.textContent = `${names[p.type]} (${fw}×${fh})`
  const cost = document.createElement('small')
  const unitLabel = p.type === 13 ? ' / tile' : p.type === 12 ? ' on wall' : ''
  cost.textContent = [p.wood ? p.wood + ' wood' : '', p.stone ? p.stone + ' stone' : ''].filter(Boolean).join(' + ') + unitLabel
  title.append(cost); b.append(icon, title)
  b.onclick = () => {
   if (!affordable(p)) return hint('Gather ' + cost.textContent + ' for ' + names[p.type] + '.')
   if (!hasSelectedVillagers()) {
    const vils = units.filter(u => u.team === myTeam && u.kind === 'villager')
    if (!vils.length) return hint('Train a villager at the Town Center first.')
    const idle = vils.filter(v => !v.route.length && v.goalObj < 0 && !v.cargo)
    selected.add(idle[0] ?? vils[0])
   }
   plan = p; previewCell = -1; wallLine = []; manualGateAxis = false; box(false)
   updatePlansInPlace()
   if (p.type === 13) hint('Wall · Left-drag to snap a wall line (right-click to cancel).')
   else if (p.type === 12) hint('Gatehouse · Click onto a straight 5-tile wall to convert it into a gate.')
   else hint(names[p.type] + ' · Left-click open land to build, Shift+click to chain.')
  }
  $('plans').append(b)
 }
 updatePlansInPlace()
}

function updatePlansInPlace() {
 if (uiMode === 'none' || $('plans').hidden) return
 const st = myStock()
 if (uiMode === 'train') {
  const o = objs.get(trainMenuObjId)
  if (!o || o.site || o.team !== myTeam) { closePanels(); return }
  for (const el of Array.from($('plans').children) as HTMLElement[]) {
   if (el.id === 'ageUpBtn') {
    const nextAge = Number(el.dataset.ageTarget) as 2 | 3
    const spec = AGE_SPEC[nextAge]
    const canAfford = !o.ageUp && st.Food >= spec.food && st.Gold >= spec.gold
    el.classList.toggle('short', !o.ageUp && !canAfford)
    el.classList.toggle('active', !!o.ageUp)
    const lbl = el.querySelector('.age-lbl')
    if (lbl) lbl.textContent = o.ageUp ? `Advancing · ${Math.round(o.ageUp.prog * 100)}%` : `Advance · ${spec.name}`
    continue
   }
   const k = el.dataset.kind as UnitKind | undefined
   if (!k) continue
   const sp = UNIT_SPECS[k]
   const canAfford = st.Food >= sp.food && st.Wood >= sp.wood && st.Gold >= sp.gold && popUsed(myTeam) < popCap(myTeam)
   const isAuto = o.autoQueue.includes(k)
   el.classList.toggle('auto-on', isAuto)
   const btn = el.querySelector('button')
   if (btn) btn.classList.toggle('short', !canAfford)
   const autoBtn = el.querySelector('.auto-btn') as HTMLButtonElement | null
   if (autoBtn) autoBtn.setAttribute('aria-pressed', String(isAuto))
   const qb = el.querySelector('.qbadge') as HTMLElement | null
   if (qb) {
    const qCount = o.queue.filter(x => x === k).length
    qb.hidden = qCount === 0 && !isAuto
    if (qCount && isAuto) qb.textContent = `×${qCount} ↻`
    else if (qCount) qb.textContent = `×${qCount}`
    else if (isAuto) qb.textContent = '↻'
   }
  }
  return
 }
 for (const el of Array.from($('plans').children) as HTMLButtonElement[]) {
  const pt = Number(el.dataset.planType)
  const p = plans.find(x => x.type === pt)
  if (!p) continue
  el.classList.toggle('short', !affordable(p))
  el.classList.toggle('active', plan === p)
 }
}

$('build').onclick = () => {
 if (uiMode === 'build') { closeBuild(); selectText(); return }
 openBuildMenu()
 hint(hasSelectedVillagers() ? 'Choose a building' : 'Choose a building (auto-assigns a villager if none selected)')
}

const heldKeys = new Set<string>()
window.addEventListener('keydown', e => {
 if (!$('soloModal').hidden) {
  if (e.key === 'Escape') $('soloModal').hidden = true
  return
 }
 if (!$('lobby').hidden) return
 const k = e.key.toLowerCase()
 if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) heldKeys.add(k)
 if (e.key === 'Escape') {
  if (activeGodPower) { activeGodPower = null; syncHud(true); selectText(); return }
  if (uiMode !== 'none') { closePanels(); selectText() }
  else { selected.clear(); selectedObjId = -1; box(false); selectText() }
 }
 if (k === 'r' && plan?.type === 12) { gateAxis = gateAxis ? 0 : 1; manualGateAxis = true; openBuildMenu() }
 if (k === 'h' || e.key === 'Home') { home() }
 if (e.key === '.' && !editing) {
  cycleVillagers('idle', e.shiftKey)
 }
})
window.addEventListener('keyup', e => { heldKeys.delete(e.key.toLowerCase()) })
window.addEventListener('blur', () => heldKeys.clear())

function anchorForFootprint(centerCell: number, t: number, axis: 0 | 1): [number, number] {
 const [w, h] = footprint(t, axis)
 return [X(centerCell) - Math.floor(w / 2), Y(centerCell) - Math.floor(h / 2)]
}

function isFriendlyWall(gx: number, gy: number, team: Team = myTeam) {
 if (!valid(gx, gy)) return false
 const oid = occ[idx(gx, gy)]
 if (oid < 0) return false
 const o = objs.get(oid)
 return !!o && o.type === 13 && o.team === team
}

function autoGateAxisAt(centerCell: number, team: Team = myTeam): 0 | 1 {
 if (manualGateAxis || centerCell < 0) return gateAxis
 const gx = X(centerCell), gy = Y(centerCell)
 let scoreX = 0, scoreY = 0
 for (const d of [-2, -1, 1, 2]) {
  if (isFriendlyWall(gx + d, gy, team)) scoreX += 2
  if (isFriendlyWall(gx, gy + d, team)) scoreY += 2
 }
 if (scoreY > scoreX) return 1
 if (scoreX > scoreY) return 0
 return gateAxis
}

function footprintOpen(ax: number, ay: number, w: number, h: number) {
 for (let dy = 0; dy < h; dy++) {
  for (let dx = 0; dx < w; dx++) {
   const gx = ax + dx, gy = ay + dy
   if (!valid(gx, gy)) return false
   const ci = idx(gx, gy)
   if (terrainMap[ci] >= 3 || occ[ci] >= 0) return false
  }
 }
 return true
}

function gateWallConvertInfo(ax: number, ay: number, w: number, h: number, p: Plan, team: Team = myTeam) {
 const walls: WorldObj[] = []
 for (let dy = 0; dy < h; dy++) {
  for (let dx = 0; dx < w; dx++) {
   const gx = ax + dx, gy = ay + dy
   if (!valid(gx, gy)) return { ok: false, walls: [] as WorldObj[], woodCost: p.wood, stoneCost: p.stone }
   const oid = occ[idx(gx, gy)]
   const o = oid >= 0 ? objs.get(oid) : undefined
   if (!o || o.type !== 13 || o.team !== team) {
    return { ok: false, walls: [] as WorldObj[], woodCost: p.wood, stoneCost: p.stone }
   }
   walls.push(o)
  }
 }
 return { ok: walls.length === w * h, walls, woodCost: p.wood, stoneCost: p.stone }
}

function neighbors(i: number) {
 const x = X(i), y = Y(i), out: number[] = []
 if (x > 0) out.push(i - 1)
 if (x + 1 < N) out.push(i + 1)
 if (y > 0) out.push(i - N)
 if (y + 1 < N) out.push(i + N)
 return out
}

function borderCells(o: WorldObj, team: Team = myTeam): number[] {
 const seen = new Set<number>(), out: number[] = []
 for (let dy = 0; dy < o.h; dy++) {
  for (let dx = 0; dx < o.w; dx++) {
   const gx = o.x + dx, gy = o.y + dy
   for (const [nx, ny] of [[gx - 1, gy], [gx + 1, gy], [gx, gy - 1], [gx, gy + 1]]) {
    if (!valid(nx, ny)) continue
    if (nx >= o.x && nx < o.x + o.w && ny >= o.y && ny < o.y + o.h) continue
    const ci = idx(nx, ny)
    if (!seen.has(ci) && walkable(ci, team)) { seen.add(ci); out.push(ci) }
   }
  }
 }
 return out
}

function pathToCell(from: number, to: number, team: Team = myTeam): number[] | null {
 if (from < 0 || to < 0 || !walkable(to, team)) return null
 if (from === to) return []
 const prev = new Int32Array(count).fill(-1)
 const q = [from]; prev[from] = from
 for (let n = 0; n < q.length; n++) {
  const i = q[n]
  if (i === to) {
   const res: number[] = []
   let cur = i
   while (cur !== from) { res.push(cur); cur = prev[cur] }
   return res.reverse()
  }
  for (const j of neighbors(i)) if (prev[j] < 0 && walkable(j, team)) { prev[j] = i; q.push(j) }
 }
 return null
}

function pathToObj(from: number, o: WorldObj, team: Team = myTeam): number[] | null {
 const targets = new Set(borderCells(o, team))
 if (!targets.size || from < 0) return null
 if (targets.has(from)) return []
 const prev = new Int32Array(count).fill(-1)
 const q = [from]; prev[from] = from
 for (let n = 0; n < q.length; n++) {
  const i = q[n]
  if (targets.has(i)) {
   const res: number[] = []
   let cur = i
   while (cur !== from) { res.push(cur); cur = prev[cur] }
   return res.reverse()
  }
  for (const j of neighbors(i)) if (prev[j] < 0 && walkable(j, team)) { prev[j] = i; q.push(j) }
 }
 return null
}

function clearLine(x: number, y: number, tx: number, ty: number, team: Team) {
 const steps = Math.ceil(Math.hypot(tx - x, ty - y) / 3)
 for (let k = 1; k <= steps; k++) {
  const a = x + (tx - x) * k / steps, b = y + (ty - y) * k / steps
  for (const [u, v] of [[a - 2, b], [a + 2, b], [a, b - 1.2], [a, b + 1.2]])
   if (!walkable(cell(u, v), team)) return false
 }
 return true
}

function assignRoute(u: Unit, p: number[]) {
 if (!p.length) p.push(cell(u.x, u.y))
 const end = p[p.length - 1]
 const angle = u.id * 2.4, r = 3 + 1.5 * (u.id % 3)
 u.dx = Math.cos(angle) * r; u.dy = Math.sin(angle) * r * 0.55
 if (cell(px(end) + u.dx, py(end) + u.dy) !== end) { u.dx *= 0.5; u.dy *= 0.5 }
 u.route = p; u.time = 0
}

function goCell(u: Unit, to: number) {
 const p = pathToCell(cell(u.x, u.y), to, u.team)
 if (!p) return false
 assignRoute(u, p); return true
}

function goObj(u: Unit, o: WorldObj) {
 const from = cell(u.x, u.y)
 const borders = borderCells(o, u.team)
 if (!borders.length) return false
 const occupied = (j: number) => units.filter(v => v !== u && (v.route.at(-1) ?? cell(v.x, v.y)) === j).length
 const sorted = borders.slice().sort((a, b) =>
  (Math.hypot(X(a) - X(from), Y(a) - Y(from)) + occupied(a) * 2.8) -
  (Math.hypot(X(b) - X(from), Y(b) - Y(from)) + occupied(b) * 2.8)
 )
 for (const cand of sorted.slice(0, 6)) {
  const p = pathToCell(from, cand, u.team)
  if (p) { assignRoute(u, p); return true }
 }
 const fallback = pathToObj(from, o, u.team)
 if (!fallback) return false
 assignRoute(u, fallback); return true
}

function computeWallLine(startCell: number, endCell: number, firstAxis: -1 | 0 | 1): number[] {
 if (startCell < 0) return []
 if (endCell < 0 || startCell === endCell) return [startCell]
 const x0 = X(startCell), y0 = Y(startCell), x1 = X(endCell), y1 = Y(endCell)
 const adx = Math.abs(x1 - x0), ady = Math.abs(y1 - y0)
 const out: number[] = []
 const push = (x: number, y: number) => { if (valid(x, y)) out.push(idx(x, y)) }
 const stepRange = (a: number, b: number) => {
  const s = a <= b ? 1 : -1
  const arr: number[] = []
  for (let v = a; v !== b + s; v += s) arr.push(v)
  return arr
 }
 if (ady <= 1 && adx >= 3) { for (const x of stepRange(x0, x1)) push(x, y0) }
 else if (adx <= 1 && ady >= 3) { for (const y of stepRange(y0, y1)) push(x0, y) }
 else if (firstAxis === 1) { for (const y of stepRange(y0, y1)) push(x0, y); for (const x of stepRange(x0, x1).slice(1)) push(x, y1) }
 else { for (const x of stepRange(x0, x1)) push(x, y0); for (const y of stepRange(y0, y1).slice(1)) push(x1, y) }
 return out
}

function stepUnitsOff(o: WorldObj) {
 const exits = borderCells(o, o.team)
 if (!exits.length) return
 for (const u of units) {
  const c = cell(u.x, u.y)
  if (c >= 0 && occ[c] === o.id) {
   const nearest = exits.slice().sort((a, b) => Math.hypot(px(a) - u.x, py(a) - u.y) - Math.hypot(px(b) - u.x, py(b) - u.y))[0]
   u.x = px(nearest); u.y = py(nearest); u.i = nearest
  }
 }
}

// Unified deterministic Command Protocol (works identically in Solo and 2-4P LAN Multiplayer!)
type GameCmd =
 | { t: 'move'; team: Team; ids: number[]; ci: number; wx: number; wy: number }
 | { t: 'gather'; team: Team; ids: number[]; objId: number }
 | { t: 'attackUnit'; team: Team; ids: number[]; targetId: number }
 | { t: 'attackObj'; team: Team; ids: number[]; objId: number }
 | { t: 'repair'; team: Team; ids: number[]; objId: number }
 | { t: 'resume'; team: Team; ids: number[]; objId: number }
 | { t: 'dropOff'; team: Team; ids: number[]; objId: number }
 | { t: 'build'; team: Team; ids: number[]; planType: number; cell: number; axis: 0 | 1 }
 | { t: 'wallLine'; team: Team; ids: number[]; cells: number[] }
 | { t: 'train'; team: Team; objId: number; kind: UnitKind }
 | { t: 'toggleAuto'; team: Team; objId: number; kind: UnitKind }
 | { t: 'ageUp'; team: Team; objId: number }
 | { t: 'godPower'; team: Team; power: 'heal' | 'meteor'; wx: number; wy: number }
 | { t: 'rally'; team: Team; objId: number; x: number; y: number; targetObjId?: number }

function issueCmd(cmd: GameCmd) {
 if (!inMultiplayer) { applyCmd(cmd); return }
 if (!mpPid) return
 fetch('/api/cmd', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ room: mpRoom, pid: mpPid, cmd })
 }).catch(() => { })
}

function applyCmd(cmd: GameCmd) {
 const isMine = cmd.team === myTeam
 const pickUnits = (ids: number[]) => {
  const idSet = new Set(ids)
  return units.filter(u => u.team === cmd.team && idSet.has(u.id))
 }

 if (cmd.t === 'train') {
  const o = objs.get(cmd.objId)
  if (!o || o.site || o.team !== cmd.team) return
  const sp = UNIT_SPECS[cmd.kind]
  const st = stocks[cmd.team]
  if (popUsed(cmd.team) >= popCap(cmd.team) || o.queue.length >= 8) return
  if (st.Food < sp.food || st.Wood < sp.wood || st.Gold < sp.gold) return
  st.Food -= sp.food; st.Wood -= sp.wood; st.Gold -= sp.gold
  o.queue.push(cmd.kind)
  if (isMine) { refresh(); hint(`Training ${sp.name} (${o.queue.length} queued) · Right-click unit or tap ↻ for Auto-queue`) }
  return
 }

 if (cmd.t === 'toggleAuto') {
  const o = objs.get(cmd.objId)
  if (!o || o.site || o.team !== cmd.team) return
  const allowed: UnitKind[] = o.type === 4
   ? (teamAge[cmd.team] >= 3 ? ['villager', 'myth'] : ['villager'])
   : o.type === 14 ? ['infantry', 'ranged', 'cavalry'] : []
  if (!allowed.includes(cmd.kind)) return
  const idxAt = o.autoQueue.indexOf(cmd.kind)
  if (idxAt >= 0) {
   o.autoQueue.splice(idxAt, 1)
   if (o.autoIdx >= o.autoQueue.length) o.autoIdx = 0
   if (isMine) { playSfx('select'); refresh(); hint(`Auto-queue OFF · ${UNIT_SPECS[cmd.kind].name} (${names[o.type]})`) }
  } else {
   o.autoQueue.push(cmd.kind)
   tryAutoQueue(o)
   if (isMine) {
    playSfx('select')
    refresh()
    const listStr = o.autoQueue.map(k => UNIT_SPECS[k].name).join(' → ')
    hint(`Auto-queue ON · ${listStr} (${names[o.type]})`)
   }
  }
  return
 }

 if (cmd.t === 'ageUp') {
  const o = objs.get(cmd.objId)
  if (!o || o.site || o.type !== 4 || o.team !== cmd.team || o.ageUp) return
  const cur = teamAge[cmd.team]
  if (cur >= 3) return
  const target = (cur + 1) as 2 | 3
  const spec = AGE_SPEC[target], st = stocks[cmd.team]
  if (st.Food < spec.food || st.Gold < spec.gold) return
  st.Food -= spec.food; st.Gold -= spec.gold
  o.ageUp = { target, prog: 0 }
  if (isMine) { playSfx('cmd'); refresh(); hint(`Advancing to ${spec.name}…`) }
  return
 }

 if (cmd.t === 'godPower') {
  const curAge = teamAge[cmd.team]
  if (cmd.power === 'heal') {
   if (curAge < 2 || gpCooldown[cmd.team].heal > 0) return
   gpCooldown[cmd.team].heal = 75
   healSprings.push({ x: cmd.wx, y: cmd.wy, team: cmd.team, left: 25, pulse: 0 })
   spawnBurst(cmd.wx, cmd.wy, '#73fff0', 14)
   if (isMine) { activeGodPower = null; playSfx('heal'); refresh(); hint('Healing Spring summoned! Allied units inside recover health rapidly.') }
   else playSfx('heal')
  } else {
   if (curAge < 3 || gpCooldown[cmd.team].meteor > 0) return
   gpCooldown[cmd.team].meteor = 90
   meteors.push({ sx: cmd.wx - 150, sy: cmd.wy - 340, tx: cmd.wx, ty: cmd.wy, t: 0, dur: 0.65, team: cmd.team })
   if (isMine) { activeGodPower = null; playSfx('meteor'); refresh(); hint('Meteor Strike incoming!') }
   else playSfx('meteor')
  }
  return
 }

 if (cmd.t === 'rally') {
  const o = objs.get(cmd.objId)
  if (!o || o.team !== cmd.team) return
  o.rally = cmd.targetObjId ? { x: cmd.x, y: cmd.y, objId: cmd.targetObjId } : { x: cmd.x, y: cmd.y }
  if (isMine) {
   const targetObj = cmd.targetObjId ? objs.get(cmd.targetObjId) : undefined
   hint(targetObj ? `Rally point set to ${names[targetObj.type]} (new villagers will auto-gather)` : `${names[o.type]} rally point set`)
  }
  return
 }

 if (cmd.t === 'build') {
  const p = plans.find(x => x.type === cmd.planType)
  if (!p || cmd.cell < 0) return
  const [fw, fh] = footprint(p.type, cmd.axis)
  const [ax, ay] = anchorForFootprint(cmd.cell, p.type, cmd.axis)
  let replacedWalls: WorldObj[] = []
  if (p.type === 12) {
   const info = gateWallConvertInfo(ax, ay, fw, fh, p, cmd.team)
   if (!info.ok) { if (isMine) hint('Place Gatehouse onto a straight 5-tile wall segment.'); return }
   replacedWalls = info.walls
  } else if (!footprintOpen(ax, ay, fw, fh)) {
   if (isMine) hint('Choose empty open land.'); return
  }
  const builders = pickUnits(cmd.ids).filter(u => u.kind === 'villager')
  if (!builders.length || !affordableFor(cmd.team, p)) {
   if (isMine) hint(!builders.length ? 'Select at least one villager first.' : 'Not enough materials.')
   return
  }
  const replacedIds = new Set(replacedWalls.map(w => w.id))
  for (const rw of replacedWalls) removeObj(rw.id, false)

  const obj = addObj(p.type, ax, ay, cmd.axis, cmd.team, { plan: p, progress: 0 })
  stepUnitsOff(obj)
  const tc = objs.get(tcByTeam[cmd.team])
  const tcStart = tc ? (borderCells(tc, cmd.team)[0] ?? cell(builders[0].x, builders[0].y)) : cell(builders[0].x, builders[0].y)
  const crew = builders.filter(w => pathToObj(cell(w.x, w.y), obj, cmd.team) !== null)
  if (!crew.length || !pathToObj(tcStart, obj, cmd.team)) {
   removeObj(obj.id, false)
   for (const rw of replacedWalls) { objs.set(rw.id, rw); occ[idx(rw.x, rw.y)] = rw.id }
   if (isMine) hint('Keep a route open for villagers. Try another spot.')
   return
  }
  for (const u of units) {
   if (replacedIds.has(u.goalObj)) { u.goalObj = obj.id; u.goalAnchor = -1; if (!u.cargo) goObj(u, obj) }
   if (u.route.length && u.route.some(c => !walkable(c, u.team))) {
    const end = u.route.at(-1)!
    const r = walkable(end, u.team) ? pathToCell(cell(u.x, u.y), end, u.team) : null
    u.route = r ? (r.length ? r : [end]) : []
   }
  }
  stocks[cmd.team].Wood -= p.wood; stocks[cmd.team].Stone -= p.stone
  constructed = true
  for (const w of crew) {
   w.goalObj = obj.id; w.goalAnchor = -1; w.attackUnit = -1; w.attackObj = -1; w.repairObj = -1
   if (!w.cargo) goObj(w, obj)
  }
  if (isMine) {
   refresh()
   hint(p.type === 12 ? `${crew.length} converting wall to Gatehouse` : `${crew.length} building · ${names[p.type]}`)
  }
  return
 }

 if (cmd.t === 'wallLine') {
  const p = plans.find(x => x.type === 13)!
  const builders = pickUnits(cmd.ids).filter(u => u.kind === 'villager')
  if (!builders.length) return
  const validCells = cmd.cells.filter(ci => footprintOpen(X(ci), Y(ci), 1, 1))
  const toPlace = validCells.slice(0, Math.floor(stocks[cmd.team].Stone / p.stone))
  if (!toPlace.length) {
   if (isMine) hint(validCells.length ? 'Not enough stone for wall segments.' : 'Choose empty land for walls.')
   return
  }
  const created: WorldObj[] = []
  for (const ci of toPlace) {
   const o = addObj(13, X(ci), Y(ci), 0, cmd.team, { plan: p, progress: 0 })
   stepUnitsOff(o); created.push(o)
  }
  stocks[cmd.team].Stone -= p.stone * created.length
  constructed = true
  for (const u of units) {
   if (u.route.length && u.route.some(c => !walkable(c, u.team))) {
    const end = u.route.at(-1)!
    const r = walkable(end, u.team) ? pathToCell(cell(u.x, u.y), end, u.team) : null
    u.route = r ? (r.length ? r : [end]) : []
   }
  }
  let assigned = 0
  builders.forEach((w, k) => {
   const target = created[Math.floor(k * created.length / builders.length)]
   w.attackUnit = -1; w.attackObj = -1; w.repairObj = -1
   if (w.cargo) { w.goalObj = target.id; w.goalAnchor = -1; assigned++ }
   else if (goObj(w, target)) { w.goalObj = target.id; w.goalAnchor = -1; assigned++ }
  })
  if (isMine) {
   refresh()
   hint(`${assigned || builders.length} building · ${created.length} wall ${created.length === 1 ? 'segment' : 'segments'} (${p.stone * created.length} stone)`)
  }
  return
 }

 if (cmd.t === 'attackUnit') {
  const tu = units.find(u => u.id === cmd.targetId)
  if (!tu || !isEnemy(cmd.team, tu.team)) return
  const grp = pickUnits(cmd.ids)
  for (const u of grp) {
   u.attackUnit = tu.id; u.attackObj = -1; u.goalObj = -1; u.repairObj = -1
   goCell(u, cell(tu.x, tu.y))
  }
  if (isMine && grp.length) hint(`${grp.length} attacking ${TEAM_NAME[tu.team]} ${UNIT_SPECS[tu.kind].name}`)
  return
 }

 if (cmd.t === 'attackObj') {
  const to = objs.get(cmd.objId)
  if (!to || !building(to.type) || !isEnemy(cmd.team, to.team)) return
  const grp = pickUnits(cmd.ids)
  for (const u of grp) {
   u.attackObj = to.id; u.attackUnit = -1; u.goalObj = -1; u.repairObj = -1
   goObj(u, to)
  }
  if (isMine && grp.length) hint(`${grp.length} attacking ${TEAM_NAME[to.team]} ${names[to.type]}`)
  return
 }

 if (cmd.t === 'resume') {
  const siteObj = objs.get(cmd.objId)
  if (!siteObj?.site || siteObj.team !== cmd.team) return
  let assigned = 0
  for (const u of pickUnits(cmd.ids)) {
   if (u.kind !== 'villager') continue
   if (u.cargo ? pathToObj(cell(u.x, u.y), siteObj, cmd.team) : goObj(u, siteObj)) {
    u.goalObj = siteObj.id; u.goalAnchor = -1; u.attackUnit = -1; u.attackObj = -1; u.repairObj = -1; assigned++
   }
  }
  if (isMine) hint(`${names[siteObj.type]} · ${assigned ? assigned + ' builders assigned' : 'Select villagers to resume'}`)
  return
 }

 if (cmd.t === 'repair') {
  const ro = objs.get(cmd.objId)
  if (!ro || ro.site || !isAlly(ro.team, cmd.team) || ro.hp >= ro.maxHp) return
  let repairing = 0
  for (const u of pickUnits(cmd.ids)) {
   if (u.kind !== 'villager') continue
   if (goObj(u, ro)) { u.repairObj = ro.id; u.goalObj = -1; u.attackUnit = -1; u.attackObj = -1; repairing++ }
  }
  if (isMine && repairing) hint(`${repairing} repairing ${names[ro.type]}`)
  return
 }

 if (cmd.t === 'dropOff') {
  const drop = objs.get(cmd.objId)
  if (!drop || drop.site || drop.team !== cmd.team) return
  let dropping = 0
  for (const u of pickUnits(cmd.ids)) {
   if (u.cargo && (drop.type === 4 || u.cargo === 'Wood')) if (goObj(u, drop)) dropping++
  }
  if (isMine && dropping) hint(`${dropping} dropping off resources at ${names[drop.type]}`)
  return
 }

 if (cmd.t === 'gather') {
  const hitObj = objs.get(cmd.objId)
  if (!hitObj) return
  const resource = item[hitObj.type]
  if (!resource) return
  const vils = pickUnits(cmd.ids).filter(u => u.kind === 'villager')
  if (!vils.length) return
  const tc = objs.get(tcByTeam[cmd.team])
  const tcEdge = tc ? (borderCells(tc, cmd.team)[0] ?? cell(vils[0].x, vils[0].y)) : cell(vils[0].x, vils[0].y)
  if (resource !== 'Wood' && !pathToObj(tcEdge, hitObj, cmd.team)) {
   if (isMine) hint('No route back to the town center'); return
  }
  let sent = 0
  const anchor = idx(hitObj.x, hitObj.y)
  for (const w of vils) {
   w.attackUnit = -1; w.attackObj = -1; w.repairObj = -1
   if (w.cargo) {
    if (resource === 'Wood') {
     const tree = forestEdge(w, anchor)
     w.goalObj = tree ? tree.id : -1; w.goalAnchor = anchor
     if (tree) sent++
    } else { w.goalObj = hitObj.id; w.goalAnchor = -1; sent++ }
    continue
   }
   if (resource === 'Wood') {
    const tree = forestEdge(w, anchor)
    if (tree && goObj(w, tree)) { w.goalObj = tree.id; w.goalAnchor = anchor; sent++ }
   } else if (goObj(w, hitObj)) { w.goalObj = hitObj.id; w.goalAnchor = -1; sent++ }
  }
  if (isMine) {
   const label = (isTreeObj(hitObj) ? ['Shrub', 'Tree', 'Tall tree'][hitObj.tier] : names[hitObj.type]) + ' · ' + (hitObj.type === 6 ? 'Renewable food' : `${hitObj.left} ${resource}`)
   if (sent && resource === 'Wood') hint(`${sent} logging. Nearby trees are next.`)
   else hint(sent ? `${sent} assigned · ${label}` : 'No route or workers returning home')
  }
  return
 }

 if (cmd.t === 'move') {
  if (cmd.ci < 0 || !walkable(cmd.ci, cmd.team)) return
  const grp = pickUnits(cmd.ids).sort((a, b) => Math.hypot(a.x - cmd.wx, a.y - cmd.wy) - Math.hypot(b.x - cmd.wx, b.y - cmd.wy))
  if (!grp.length) return
  const cand: number[] = []
  const gx = X(cmd.ci), gy = Y(cmd.ci)
  for (let r = 0; r <= 6 && cand.length < grp.length * 2; r++) {
   for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
     if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
     if (valid(gx + dx, gy + dy) && walkable(idx(gx + dx, gy + dy), cmd.team)) cand.push(idx(gx + dx, gy + dy))
    }
   }
  }
  let sent = 0
  for (const u of grp) {
   const dest = cand.sort((a, b) => Math.hypot(px(a) - u.x, py(a) - u.y) - Math.hypot(px(b) - u.x, py(b) - u.y)).shift()
   if (dest !== undefined && goCell(u, dest)) {
    u.goalObj = -1; u.goalAnchor = -1; u.attackUnit = -1; u.attackObj = -1; u.repairObj = -1; sent++
   }
  }
  if (isMine) hint(sent ? `${sent} moving` : 'No route')
 }
}

function nextNearbySite(w: Unit, nearX: number, nearY: number): WorldObj | null {
 let best: WorldObj | null = null, bestD = 16
 for (const o of objs.values()) {
  if (!o.site || o.team !== w.team) continue
  const d = Math.hypot(o.x - nearX, o.y - nearY)
  if (d < bestD && pathToObj(cell(w.x, w.y), o, w.team)) { bestD = d; best = o }
 }
 return best
}

function workOn(w: Unit, o: WorldObj, dt: number) {
 const site = o.site!
 w.time += dt
 site.progress = Math.min(1, site.progress + dt / site.plan.work)
 o.hp = Math.max(o.hp, Math.round(o.maxHp * (0.15 + 0.85 * site.progress)))
 if (site.progress < 1) return
 delete o.site
 o.hp = o.maxHp
 const doneName = names[o.type]
 for (const v of units) {
  if (v.goalObj === o.id) {
   v.time = 0
   const next = nextNearbySite(v, o.x, o.y)
   if (next && !v.cargo && goObj(v, next)) v.goalObj = next.id
   else { v.goalObj = -1; if (!v.cargo) v.route = [] }
  }
 }
 if (o.team === myTeam) {
  playSfx('build')
  refresh()
  const remainingSites = [...objs.values()].some(x => x.site && x.team === myTeam && x.type === o.type)
  if (!remainingSites) hint(doneName + ' complete')
 }
}

function spawnBurst(wx: number, wy: number, color: string, countP = 7) {
 for (let k = 0; k < countP; k++) {
  const a = Math.random() * Math.PI * 2, spd = 18 + Math.random() * 44
  particles.push({
   x: wx, y: wy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd * 0.55,
   z: 6 + Math.random() * 12, vz: 35 + Math.random() * 45,
   color, age: 0, life: 0.45 + Math.random() * 0.25
  })
 }
}

function damageUnit(target: Unit, dmg: number) {
 target.hp -= dmg; target.flash = 0.16
 if (target.hp > 0) return
 spawnBurst(target.x, target.y, `hsl(${TEAM_HUE[target.team]} 76% 58%)`, 8)
 selected.delete(target)
 units = units.filter(u => u !== target)
 for (const u of units) if (u.attackUnit === target.id) u.attackUnit = -1
 refresh()
}

function damageObj(target: WorldObj, dmg: number) {
 target.hp -= dmg; target.flash = 0.16
 if (target.hp > 0) return
 spawnBurst(objCenterPx(target), objCenterPy(target), `hsl(${TEAM_HUE[target.team]} 76% 52%)`, 14)
 removeObj(target.id)
 for (const u of units) {
  if (u.attackObj === target.id) u.attackObj = -1
  if (u.goalObj === target.id) u.goalObj = -1
  if (u.repairObj === target.id) u.repairObj = -1
 }
 refresh()
}

function distUnitToObjCells(u: Unit, o: WorldObj) {
 const [gx, gy] = worldToGrid(u.x, u.y)
 const cx0 = Math.max(o.x, Math.min(o.x + o.w - 1, gx))
 const cy0 = Math.max(o.y, Math.min(o.y + o.h - 1, gy))
 return Math.hypot(gx - cx0, gy - cy0)
}
function distUnitsCells(a: Unit, b: Unit) {
 const [ax, ay] = worldToGrid(a.x, a.y), [bx, by] = worldToGrid(b.x, b.y)
 return Math.hypot(ax - bx, ay - by)
}

function findNearestEnemyUnit(u: Unit, maxCells: number): Unit | null {
 let best: Unit | null = null, bestD = maxCells
 for (const other of units) {
  if (!isEnemy(u.team, other.team) || other.hp <= 0) continue
  const d = distUnitsCells(u, other)
  if (d < bestD) { bestD = d; best = other }
 }
 return best
}
function findNearestEnemyObj(u: Unit, maxCells: number): WorldObj | null {
 let best: WorldObj | null = null, bestD = maxCells
 for (const o of objs.values()) {
  if (!building(o.type) || !isEnemy(u.team, o.team)) continue
  const d = distUnitToObjCells(u, o)
  if (d < bestD) { bestD = d; best = o }
 }
 return best
}

function fireProjectile(sx: number, sy: number, tx: number, ty: number, dmg: number, team: Team, targetUnit: number, targetObj: number, bonusVs?: UnitKind) {
 const dist = Math.hypot(tx - sx, ty - sy)
 projectiles.push({
  sx, sy, tx, ty, t: 0, dur: Math.max(0.16, Math.min(0.55, dist / 260)),
  dmg, team, bonusVs, targetUnit, targetObj,
  color: `hsl(${TEAM_HUE[team]} 90% 78%)`
 })
 if (team === myTeam || targetUnit >= 0 || targetObj >= 0) playSfx('arrow')
}

function tryAutoQueue(o: WorldObj) {
 if (o.site || !o.autoQueue.length || o.queue.length) return
 if (popUsed(o.team) >= popCap(o.team)) return
 const st = stocks[o.team], len = o.autoQueue.length
 for (let step = 0; step < len; step++) {
  const idxAt = (o.autoIdx + step) % len
  const k = o.autoQueue[idxAt], sp = UNIT_SPECS[k]
  if (st.Food < sp.food || st.Wood < sp.wood || st.Gold < sp.gold) continue
  st.Food -= sp.food; st.Wood -= sp.wood; st.Gold -= sp.gold
  o.queue.push(k)
  o.autoIdx = (idxAt + 1) % len
  if (o.team === myTeam) refresh()
  return
 }
}

function advanceTeamAge(team: Team, targetAge: 2 | 3) {
 const oldMult = ageHpMult(team)
 teamAge[team] = targetAge
 const newMult = ageHpMult(team)
 const ratio = newMult / oldMult
 for (const u of units) {
  if (u.team !== team || u.kind === 'villager') continue
  const oldMax = u.maxHp
  u.maxHp = Math.round(UNIT_SPECS[u.kind].hp * newMult)
  u.hp = Math.min(u.maxHp, u.hp + Math.max(0, u.maxHp - oldMax))
 }
 for (const b of objs.values()) {
  if (b.team !== team || !building(b.type)) continue
  const oldMax = b.maxHp
  b.maxHp = Math.round(buildingMaxHp(b.type) * newMult)
  if (!b.site) b.hp = Math.min(b.maxHp, Math.round(b.hp * ratio + Math.max(0, b.maxHp - oldMax) * 0.5))
 }
 const tc = objs.get(tcByTeam[team])
 if (tc) spawnBurst(objCenterPx(tc), objCenterPy(tc) - 30, '#ffdf6b', 20)
 if (team === myTeam) {
  playSfx('ageUp')
  const spec = AGE_SPEC[targetAge]
  if (uiMode === 'train' && tc && trainMenuObjId === tc.id) showTrainMenu(tc)
  refresh()
  hint(`${spec.name} reached! ${spec.unlock}`)
 }
}

function tickGodPowers(dt: number) {
 for (let t = 0; t < 6; t++) {
  if (gpCooldown[t].heal > 0) gpCooldown[t].heal = Math.max(0, gpCooldown[t].heal - dt)
  if (gpCooldown[t].meteor > 0) gpCooldown[t].meteor = Math.max(0, gpCooldown[t].meteor - dt)
 }
 for (let k = healSprings.length - 1; k >= 0; k--) {
  const hs = healSprings[k]
  hs.left -= dt
  hs.pulse += dt
  if (hs.left <= 0) { healSprings.splice(k, 1); continue }
  for (const u of units) {
   if (u.hp <= 0 || u.hp >= u.maxHp || !isAlly(hs.team, u.team)) continue
   if (Math.hypot(u.x - hs.x, (u.y - hs.y) * 1.45) <= 95) {
    u.hp = Math.min(u.maxHp, u.hp + 24 * dt)
   }
  }
  if (Math.random() < dt * 7) {
   const a = Math.random() * Math.PI * 2, r = Math.random() * 64
   particles.push({ x: hs.x + Math.cos(a) * r, y: hs.y + Math.sin(a) * r * 0.5, vx: 0, vy: -8, z: 2, vz: 28, color: '#84fff2', age: 0, life: 0.7 })
  }
 }
 for (let k = meteors.length - 1; k >= 0; k--) {
  const m = meteors[k]
  m.t += dt
  if (m.t < m.dur) continue
  meteors.splice(k, 1)
  shockwaves.push({ x: m.tx, y: m.ty, age: 0, dur: 0.55, maxR: 120, color: '#ff7a33' })
  spawnBurst(m.tx, m.ty, '#ff9d3b', 22)
  spawnBurst(m.tx, m.ty, '#ff4522', 14)
  for (const u of units.slice()) {
   if (u.hp <= 0 || !isEnemy(m.team, u.team)) continue
   const d = Math.hypot(u.x - m.tx, (u.y - m.ty) * 1.45)
   if (d <= 115) damageUnit(u, Math.round(160 * (1 - 0.35 * d / 115)))
  }
  for (const o of [...objs.values()]) {
   if (!building(o.type) || !isEnemy(m.team, o.team)) continue
   const d = Math.hypot(objCenterPx(o) - m.tx, (objCenterPy(o) - m.ty) * 1.45)
   if (d <= 125) damageObj(o, Math.round(220 * (1 - 0.3 * d / 125)))
  }
 }
 for (let k = shockwaves.length - 1; k >= 0; k--) {
  shockwaves[k].age += dt
  if (shockwaves[k].age >= shockwaves[k].dur) shockwaves.splice(k, 1)
 }
}

function tickBuildings(dt: number) {
 for (const o of objs.values()) {
  if (o.flash > 0) o.flash = Math.max(0, o.flash - dt)
  if (o.site) continue

  // Town Center Age-Up research progress
  if (o.ageUp) {
   const spec = AGE_SPEC[o.ageUp.target]
   o.ageUp.prog += dt / spec.time
   if (o.ageUp.prog >= 1) {
    const targetAge = o.ageUp.target
    delete o.ageUp
    advanceTeamAge(o.team, targetAge)
   }
  }

  if (!o.queue.length && o.autoQueue.length) tryAutoQueue(o)

  if (o.queue.length) {
   const kind = o.queue[0], sp = UNIT_SPECS[kind]
   o.trainProg += dt / sp.trainTime
   if (o.trainProg >= 1) {
    o.trainProg = 0; o.queue.shift()
    const exits = borderCells(o, o.team)
    const spawnCell = exits.length ? exits[Math.floor(nextRand() * Math.min(4, exits.length))] : idx(o.x, Math.min(N - 1, o.y + o.h))
    const nu = spawnUnit(kind, o.team, spawnCell)
    if (o.rally) {
     const rObj = o.rally.objId ? objs.get(o.rally.objId) : undefined
     if (kind === 'villager' && rObj && item[rObj.type]) {
      const anchor = idx(rObj.x, rObj.y)
      if (item[rObj.type] === 'Wood') {
       const tree = forestEdge(nu, anchor)
       if (tree && goObj(nu, tree)) { nu.goalObj = tree.id; nu.goalAnchor = anchor }
      } else if (goObj(nu, rObj)) nu.goalObj = rObj.id
     } else {
      const rc = cell(o.rally.x, o.rally.y)
      if (rc >= 0 && walkable(rc, o.team)) goCell(nu, rc)
     }
    }
    if (!o.queue.length && o.autoQueue.length) tryAutoQueue(o)
    if (o.team === myTeam) { playSfx('train'); refresh() }
   }
  }

  // Town Center (t=4) & Watch Tower (t=15) automatic defensive arrows
  if (o.type === 4 || o.type === 15) {
   if (o.fireCd > 0) o.fireCd -= dt
   if (o.fireCd <= 0) {
    const isTower = o.type === 15
    let target: Unit | null = null, bestD = isTower ? 7.5 : 6.5
    for (const u of units) {
     if (!isEnemy(o.team, u.team)) continue
     const d = distUnitToObjCells(u, o)
     if (d < bestD) { bestD = d; target = u }
    }
    if (target) {
     o.fireCd = isTower ? 1.05 : 1.25
     const baseDmg = isTower ? 14 : 12
     const dmg = Math.round(baseDmg * ageDmgMult(o.team))
     const fireZ = isTower ? 46 : 56 + (teamAge[o.team] - 1) * 14
     fireProjectile(objCenterPx(o), objCenterPy(o) - fireZ, target.x, target.y - 12, dmg, o.team, target.id, -1)
    }
   }
  }
 }
}

function sendUnitToObjOrWall(u: Unit, target: WorldObj) {
 u.attackObj = target.id
 if (!goObj(u, target)) {
  const blocker = [...objs.values()]
   .filter(o => isEnemy(u.team, o.team) && (o.type === 12 || o.type === 13))
   .sort((a, b) => distUnitToObjCells(u, a) - distUnitToObjCells(u, b))[0]
  if (blocker) { u.attackObj = blocker.id; goObj(u, blocker) }
 }
}

function aiFindResource(team: Team, res: 'Food' | 'Wood' | 'Stone' | 'Gold', tc: WorldObj): WorldObj | null {
 const tcx = tc.x + tc.w / 2, tcy = tc.y + tc.h / 2
 let best: WorldObj | null = null, bestD = res === 'Gold' ? 36 : 30
 for (const o of objs.values()) {
  if (res === 'Food') {
   if (o.team !== team || o.type !== 6 || o.site) continue
  } else if (res === 'Wood') {
   if (!isTreeObj(o)) continue
  } else if (res === 'Stone') {
   if (o.type !== 9) continue
  } else {
   if (o.type !== 10) continue
  }
  const d = Math.hypot(o.x + o.w / 2 - tcx, o.y + o.h / 2 - tcy)
  if (d < bestD) { bestD = d; best = o }
 }
 return best
}

function aiAssignVillager(v: Unit, spec: AiStyleSpec, tc: WorldObj, counts: Record<'Food' | 'Wood' | 'Stone' | 'Gold', number>) {
 const total = counts.Food + counts.Wood + counts.Stone + counts.Gold + 1
 const order: ('Food' | 'Wood' | 'Stone' | 'Gold')[] = ['Food', 'Wood', 'Gold', 'Stone']
 const ranked = order
  .map(res => ({ res, target: aiFindResource(v.team, res, tc), deficit: spec.ratios[res] - counts[res] / total }))
  .filter(x => x.target !== null)
  .sort((a, b) => b.deficit - a.deficit)

 for (const cand of ranked) {
  const obj = cand.target!
  if (cand.res === 'Wood') {
   const anchor = idx(obj.x, obj.y)
   const tree = forestEdge(v, anchor) ?? obj
   if (goObj(v, tree)) {
    v.goalObj = tree.id; v.goalAnchor = idx(tree.x, tree.y)
    counts.Wood++
    return true
   }
  } else if (goObj(v, obj)) {
   v.goalObj = obj.id; v.goalAnchor = -1
   counts[cand.res]++
   return true
  }
 }
 return false
}

function aiFindBuildSpot(tc: WorldObj, fw: number, fh: number, towardCenter: boolean): number {
 const tcx = tc.x + Math.floor(tc.w / 2), tcy = tc.y + Math.floor(tc.h / 2)
 let bestCell = -1, bestScore = Infinity
 for (let r = 4; r <= 14; r++) {
  for (let dy = -r; dy <= r; dy++) {
   for (let dx = -r; dx <= r; dx++) {
    if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue
    const gx = tcx + dx, gy = tcy + dy
    const ax = gx - Math.floor(fw / 2), ay = gy - Math.floor(fh / 2)
    if (!valid(ax, ay) || !valid(ax + fw - 1, ay + fh - 1)) continue
    if (!footprintOpen(ax, ay, fw, fh)) continue
    // Keep a 1-cell breathing margin around existing buildings so AI never traps units
    let crowded = false
    for (let by = -1; by <= fh && !crowded; by++) {
     for (let bx = -1; bx <= fw && !crowded; bx++) {
      if (bx >= 0 && bx < fw && by >= 0 && by < fh) continue
      const nx = ax + bx, ny = ay + by
      if (!valid(nx, ny)) continue
      const oid = occ[idx(nx, ny)]
      if (oid >= 0 && building(objs.get(oid)!.type)) crowded = true
     }
    }
    if (crowded) continue
    const score = towardCenter
     ? Math.hypot(gx - 36, gy - 36) + Math.hypot(dx, dy) * 0.45
     : Math.hypot(dx, dy)
    if (score < bestScore) { bestScore = score; bestCell = idx(gx, gy) }
   }
  }
  if (bestCell >= 0 && !towardCenter) break
 }
 return bestCell
}

function aiTryBuild(aiTeam: Team, planType: number, tc: WorldObj, vils: Unit[], towardCenter = false): boolean {
 const p = plans.find(x => x.type === planType)
 if (!p || !affordableFor(aiTeam, p)) return false
 for (const o of objs.values()) if (o.team === aiTeam && o.site && o.type === planType) return false
 const [fw, fh] = footprint(planType, 0)
 const spot = aiFindBuildSpot(tc, fw, fh, towardCenter)
 if (spot < 0) return false
 // Prefer an idle villager, otherwise borrow one wood/food villager
 const builder = vils.find(v => villagerTask(v) === 'idle')
  ?? vils.find(v => !v.cargo && villagerTask(v) === 'Wood')
  ?? vils.find(v => !v.cargo)
 if (!builder) return false
 applyCmd({ t: 'build', team: aiTeam, ids: [builder.id], planType, cell: spot, axis: 0 })
 return true
}

function tickAiEconomy(aiTeam: Team, spec: AiStyleSpec, tc: WorldObj) {
 const vils = units.filter(u => u.hp > 0 && u.team === aiTeam && u.kind === 'villager')
 const counts = { Food: 0, Wood: 0, Stone: 0, Gold: 0 }
 const idleVils: Unit[] = []
 for (const v of vils) {
  const t = villagerTask(v)
  if (t === 'Food' || t === 'Wood' || t === 'Stone' || t === 'Gold') counts[t]++
  else if (t === 'idle') idleVils.push(v)
 }

 // 1. Put idle villagers to work: finish sites -> repair safe damaged buildings -> gather needed resources
 const openSite = [...objs.values()].find(o => o.team === aiTeam && o.site)
 const damagedBld = [...objs.values()].find(o => o.team === aiTeam && building(o.type) && !o.site && o.hp < o.maxHp * 0.72)
 for (const v of idleVils) {
  if (openSite && vils.filter(x => x.goalObj === openSite.id).length < 2 && goObj(v, openSite)) {
   v.goalObj = openSite.id; v.goalAnchor = -1; continue
  }
  if (damagedBld && vils.filter(x => x.repairObj === damagedBld.id).length < 1 && goObj(v, damagedBld)) {
   v.repairObj = damagedBld.id; v.goalObj = -1; continue
  }
  aiAssignVillager(v, spec, tc, counts)
 }

 // 2. Construct needed structures using real Wood & Stone from stocks[aiTeam]
 const used = popUsed(aiTeam), cap = popCap(aiTeam)
 const myFarms = [...objs.values()].filter(o => o.team === aiTeam && o.type === 6).length
 const myBarracks = [...objs.values()].find(o => o.team === aiTeam && o.type === 14)
 const myTowers = [...objs.values()].filter(o => o.team === aiTeam && o.type === 15).length

 if (used >= cap - 2 && cap < 60) aiTryBuild(aiTeam, 5, tc, vils, false)
 else if (myFarms < 1 || (myFarms < 3 && counts.Food >= myFarms * 4 && stocks[aiTeam].Wood >= 90)) aiTryBuild(aiTeam, 6, tc, vils, false)
 else if (!myBarracks) aiTryBuild(aiTeam, 14, tc, vils, false)
 else if (myTowers < spec.maxTowers && !myBarracks.site) aiTryBuild(aiTeam, 15, tc, vils, true)

 // 3. Research Age II (Classical) & Age III (Heroic) fairly at TC using real Food & Gold!
 const st = stocks[aiTeam]
 const curAge = teamAge[aiTeam]
 if (!tc.ageUp && curAge < 3) {
  const nextAge = (curAge + 1) as 2 | 3
  const ageSpec = AGE_SPEC[nextAge]
  const minVilsForAge = curAge === 1 ? Math.min(8, spec.targetVils) : Math.min(10, spec.targetVils)
  if (vils.length >= minVilsForAge && st.Food >= ageSpec.food && st.Gold >= ageSpec.gold) {
   applyCmd({ t: 'ageUp', team: aiTeam, objId: tc.id })
  }
 }

 // Decide whether AI is actively saving resources for its next Age-Up
 const combatUnits = units.filter(u => u.hp > 0 && u.team === aiTeam && u.kind !== 'villager')
 let savingForAge = false
 if (!tc.ageUp && curAge < 3) {
  const nextSpec = AGE_SPEC[(curAge + 1) as 2 | 3]
  const readyToBoom = spec.id === 'boomer' ? vils.length >= 10 : (vils.length >= spec.targetVils && combatUnits.length >= 4)
  if (readyToBoom && (st.Food >= nextSpec.food * 0.45 || st.Gold >= nextSpec.gold * 0.45)) savingForAge = true
 }

 // 4. Train Villagers (or Heroic Age Colossus!) in TC queue using real resources
 if (tc.queue.length < 2 && popUsed(aiTeam) < popCap(aiTeam)) {
  if (vils.length < spec.targetVils && st.Food >= UNIT_SPECS.villager.food && !savingForAge) {
   applyCmd({ t: 'train', team: aiTeam, objId: tc.id, kind: 'villager' })
  } else if (curAge >= 3) {
   const myths = combatUnits.filter(u => u.kind === 'myth').length
   if (myths < 2 && st.Food >= UNIT_SPECS.myth.food && st.Gold >= UNIT_SPECS.myth.gold) {
    applyCmd({ t: 'train', team: aiTeam, objId: tc.id, kind: 'myth' })
   }
  }
 }

 // 5. Train Army in Barracks queue using real Food/Wood/Gold from stocks[aiTeam] (ZERO free spawns!)
 if (myBarracks && !myBarracks.site && myBarracks.queue.length < 2 && combatUnits.length < spec.maxArmy && popUsed(aiTeam) < popCap(aiTeam) && !savingForAge) {
  const len = spec.mix.length
  for (let step = 0; step < len; step++) {
   const idxAt = (aiTrainCursor[aiTeam] + step) % len
   const k = spec.mix[idxAt], sp = UNIT_SPECS[k]
   if (st.Food >= sp.food && st.Wood >= sp.wood && st.Gold >= sp.gold) {
    applyCmd({ t: 'train', team: aiTeam, objId: myBarracks.id, kind: k })
    aiTrainCursor[aiTeam] = (idxAt + 1) % len
    break
   }
  }
 }

 // 6. Age II+ fair God Power: cast Healing Spring if 3+ friendly soldiers are wounded together
 if (curAge >= 2 && gpCooldown[aiTeam].heal <= 0) {
  const hurt = combatUnits.filter(u => u.hp < u.maxHp * 0.68)
  if (hurt.length >= 3) {
   applyCmd({ t: 'godPower', team: aiTeam, power: 'heal', wx: hurt[0].x, wy: hurt[0].y })
  }
 }
}

function tickAI(dt: number) {
 if (gameOver || editing) return
 matchTime += dt

 for (const seat of seats) {
  if (seat.kind !== 'ai') continue
  const aiTeam = seat.team
  const spec = AI_STYLES[seat.aiStyle ?? 'balanced']
  const aiTc = objs.get(tcByTeam[aiTeam])

  // Real gathering, building, training & Age-Up economy loop (every ~1.5s)
  aiEconTimers[aiTeam] -= dt
  if (aiEconTimers[aiTeam] <= 0) {
   aiEconTimers[aiTeam] = 1.5
   if (aiTc) tickAiEconomy(aiTeam, spec, aiTc)
  }

  // Periodic base defense check: rally idle defenders if enemies approach our TC
  aiDefTimers[aiTeam] -= dt
  if (aiDefTimers[aiTeam] <= 0) {
   aiDefTimers[aiTeam] = 2.4
   if (aiTc) {
    const tcx = objCenterPx(aiTc), tcy = objCenterPy(aiTc)
    const maxPx = spec.defendRadius * CELL * 1.4
    const intruder = units
     .filter(u => u.hp > 0 && isEnemy(aiTeam, u.team))
     .map(u => ({ u, d: Math.hypot(u.x - tcx, u.y - tcy) }))
     .filter(x => x.d <= maxPx)
     .sort((a, b) => a.d - b.d)[0]?.u
    if (intruder) {
     for (const u of units) {
      if (u.team !== aiTeam || u.kind === 'villager') continue
      if (u.attackUnit < 0 && (!u.route.length || spec.id === 'turtle')) {
       u.attackObj = -1; u.attackUnit = intruder.id
      }
     }
    }
   }
  }

  // Fair Raid Dispatch: sends ONLY soldiers actually trained & paid for by this AI's economy!
  aiTimers[aiTeam] -= dt
  if (aiTimers[aiTeam] > 0) continue

  const enemyTcs = [...objs.values()].filter(o => o.type === 4 && isEnemy(aiTeam, o.team))
  if (!enemyTcs.length) { aiTimers[aiTeam] = 20; continue }

  const keepHome = spec.id === 'turtle' ? 5 : 0
  const idleSoldiers = units.filter(u => u.hp > 0 && u.team === aiTeam && u.kind !== 'villager' && !u.route.length && u.attackUnit < 0 && u.attackObj < 0)
  const available = idleSoldiers.slice(keepHome)
  if (available.length < spec.minRaidSize) {
   // Economy hasn't trained enough troops yet — check back soon instead of spawning free units!
   aiTimers[aiTeam] = 10
   continue
  }

  aiTimers[aiTeam] = spec.waveEvery
  aiWaves[aiTeam]++

  const originX = aiTc ? objCenterPx(aiTc) : available[0].x
  const originY = aiTc ? objCenterPy(aiTc) : available[0].y
  const sortedTcs = enemyTcs.slice().sort((a, b) =>
   Math.hypot(objCenterPx(a) - originX, objCenterPy(a) - originY) - Math.hypot(objCenterPx(b) - originX, objCenterPy(b) - originY)
  )
  const targetTc = (sortedTcs.length > 1 && nextRand() < 0.35)
   ? sortedTcs[Math.floor(nextRand() * sortedTcs.length)]
   : sortedTcs[0]

  const raiders = available.slice(0, spec.waveSize + 3)

  // Style-specific target selection!
  let targetUnit: Unit | undefined
  let targetObj: WorldObj = targetTc
  if (spec.targetPref === 'economy') {
   const econUnit = units
    .filter(u => u.hp > 0 && u.team === targetTc.team && u.kind === 'villager')
    .sort((a, b) => Math.hypot(a.x - originX, a.y - originY) - Math.hypot(b.x - originX, b.y - originY))[0]
   const econBld = [...objs.values()]
    .filter(o => o.team === targetTc.team && (o.type === 6 || o.type === 11 || o.type === 5))
    .sort((a, b) => Math.hypot(objCenterPx(a) - originX, objCenterPy(a) - originY) - Math.hypot(objCenterPx(b) - originX, objCenterPy(b) - originY))[0]
   if (econUnit && nextRand() < 0.6) targetUnit = econUnit
   else if (econBld && nextRand() < 0.5) targetObj = econBld
  } else if (spec.targetPref === 'army') {
   const armyUnit = units
    .filter(u => u.hp > 0 && u.team === targetTc.team && u.kind !== 'villager')
    .sort((a, b) => Math.hypot(a.x - originX, a.y - originY) - Math.hypot(b.x - originX, b.y - originY))[0]
   if (armyUnit) targetUnit = armyUnit
  }

  for (const r of raiders) {
   if (targetUnit) {
    r.attackObj = -1; r.attackUnit = targetUnit.id
    const tcCell = cell(targetUnit.x, targetUnit.y)
    if (tcCell >= 0) goCell(r, tcCell)
   } else {
    sendUnitToObjOrWall(r, targetObj)
   }
  }
  if (raiders.length && targetTc.team === myTeam) { playSfx('raid'); hint(`${teamLabel(aiTeam)} raiders spotted!`) }
 }
}

function tickProjectiles(dt: number) {
 for (let k = projectiles.length - 1; k >= 0; k--) {
  const pr = projectiles[k]
  pr.t += dt
  if (pr.t < pr.dur) continue
  projectiles.splice(k, 1)
  if (pr.targetUnit >= 0) {
   const tu = units.find(u => u.id === pr.targetUnit)
   if (tu) {
    const mult = pr.bonusVs && tu.kind === pr.bonusVs ? 1.6 : 1
    damageUnit(tu, Math.round(pr.dmg * mult))
   }
  } else if (pr.targetObj >= 0) {
   const to = objs.get(pr.targetObj)
   if (to) damageObj(to, pr.dmg)
  }
 }
}

function tickParticles(dt: number) {
 for (let k = particles.length - 1; k >= 0; k--) {
  const pt = particles[k]
  pt.age += dt
  if (pt.age >= pt.life) { particles.splice(k, 1); continue }
  pt.x += pt.vx * dt; pt.y += pt.vy * dt
  pt.z = Math.max(0, pt.z + pt.vz * dt); pt.vz -= 160 * dt
 }
}

type VillagerTask = 'Food' | 'Wood' | 'Stone' | 'Gold' | 'build' | 'idle' | 'other'
const RES_KEYS = ['Food', 'Wood', 'Stone', 'Gold'] as const

function villagerTask(u: Unit): VillagerTask {
 if (u.cargo) return u.cargo as VillagerTask
 if (u.repairObj >= 0 && objs.has(u.repairObj)) return 'build'
 if (u.goalObj >= 0) {
  const o = objs.get(u.goalObj)
  if (o?.site) return 'build'
  if (o && item[o.type]) return item[o.type] as VillagerTask
 }
 if (u.goalAnchor >= 0) return 'Wood'
 if (u.attackUnit >= 0 || u.attackObj >= 0 || u.route.length) return 'other'
 return 'idle'
}

function getVillagerCounts() {
 const c = { Food: 0, Wood: 0, Stone: 0, Gold: 0, build: 0, idle: 0 }
 for (const u of units) {
  if (u.hp <= 0 || u.team !== myTeam || u.kind !== 'villager') continue
  const t = villagerTask(u)
  if (t !== 'other') c[t]++
 }
 return c
}

const hudLastVals = {
 pop: '', full: false, age: 0,
 Food: -1, Wood: -1, Stone: -1, Gold: -1,
 vFood: -1, vWood: -1, vStone: -1, vGold: -1,
 build: -1, idle: -1, editing: false,
 healCd: -1, meteorCd: -1, gpActive: ''
}
let hudLastTime = 0

function setGatherBadge(el: HTMLElement, count: number) {
 // Keep the tiny cylinder dot span intact; update only the trailing text node
 if (el.childNodes.length < 2) el.append(document.createTextNode(String(count)))
 else el.childNodes[1].nodeValue = String(count)
 el.classList.toggle('zero', count === 0)
}

function syncHud(force = false) {
 const used = popUsed(myTeam), cap = popCap(myTeam)
 const popStr = `${used}/${cap}`
 const isFull = used >= cap
 if (force || hudLastVals.pop !== popStr) {
  hudLastVals.pop = popStr
  $('popVal').textContent = popStr
 }
 if (force || hudLastVals.full !== isFull) {
  hudLastVals.full = isFull
  $('popChip').classList.toggle('full', isFull)
 }

 const st = myStock()
 const vc = getVillagerCounts()
 for (const k of RES_KEYS) {
  const v = st[k]
  if (force || hudLastVals[k] !== v) {
   hudLastVals[k] = v
   $('val_' + k).textContent = String(v)
  }
  const vk = ('v' + k) as 'vFood' | 'vWood' | 'vStone' | 'vGold'
  const gv = vc[k]
  if (force || hudLastVals[vk] !== gv) {
   hudLastVals[vk] = gv
   setGatherBadge($('vil_' + k), gv)
   $('res_' + k).setAttribute('aria-label', `${k}: ${v}, ${gv} villagers`)
  }
 }

 const showBuild = !editing && vc.build > 0
 if (force || hudLastVals.build !== vc.build || hudLastVals.editing !== editing) {
  hudLastVals.build = vc.build
  $('buildChip').hidden = !showBuild
  setGatherBadge($('vil_Build'), vc.build)
 }

 const showIdle = !editing && vc.idle > 0
 if (force || hudLastVals.idle !== vc.idle || hudLastVals.editing !== editing) {
  hudLastVals.idle = vc.idle
  hudLastVals.editing = editing
  $('idleFlag').hidden = !showIdle
  $('idleCount').textContent = String(vc.idle)
 }

 const curAge = teamAge[myTeam]
 if (force || hudLastVals.age !== curAge) {
  hudLastVals.age = curAge
  const ab = $('ageBadge')
  ab.textContent = AGE_ROMAN[curAge]
  ab.title = `${AGE_NAME[curAge]} · Click to jump to Town Center`
 }

 const hCd = Math.ceil(gpCooldown[myTeam].heal)
 const mCd = Math.ceil(gpCooldown[myTeam].meteor)
 const gpAct = activeGodPower ?? ''
 if (force || hudLastVals.healCd !== hCd || hudLastVals.meteorCd !== mCd || hudLastVals.gpActive !== gpAct || hudLastVals.age !== curAge) {
  hudLastVals.healCd = hCd; hudLastVals.meteorCd = mCd; hudLastVals.gpActive = gpAct
  const hb = $('gpHeal'), mb = $('gpMeteor')
  hb.hidden = editing || curAge < 2
  hb.classList.toggle('cooling', hCd > 0)
  hb.classList.toggle('active', activeGodPower === 'heal')
  hb.textContent = hCd > 0 ? `✨ ${hCd}s` : '✨ Heal'
  mb.hidden = editing || curAge < 3
  mb.classList.toggle('cooling', mCd > 0)
  mb.classList.toggle('active', activeGodPower === 'meteor')
  mb.textContent = mCd > 0 ? `☄ ${mCd}s` : '☄ Meteor'
 }
 if (uiMode === 'train' && !$('plans').hidden) updatePlansInPlace()
}

const cycleLastId: Record<'idle' | 'Food' | 'Wood' | 'Stone' | 'Gold' | 'build', number> = {
 idle: -1, Food: -1, Wood: -1, Stone: -1, Gold: -1, build: -1
}
function cycleVillagers(task: 'idle' | 'Food' | 'Wood' | 'Stone' | 'Gold' | 'build', selectAll = false) {
 if (editing) return
 const list = units
  .filter(u => u.hp > 0 && u.team === myTeam && u.kind === 'villager' && villagerTask(u) === task)
  .sort((a, b) => a.id - b.id)
 if (!list.length) {
  return hint(task === 'idle' ? 'No idle villagers' : task === 'build' ? 'No active builders' : `No villagers gathering ${task}`)
 }
 const prevSingle = selected.size === 1 ? [...selected][0] : null
 selected.clear(); closePanels(); box(false)
 if (selectAll) {
  for (const w of list) selected.add(w)
  cx = list[0].x; cy = list[0].y
  return hint(task === 'idle'
   ? `${list.length} idle villager${list.length > 1 ? 's' : ''} selected · Right-click a resource or Build`
   : task === 'build'
    ? `${list.length} builder${list.length > 1 ? 's' : ''} selected`
    : `${list.length} ${task} gatherer${list.length > 1 ? 's' : ''} selected`)
 }
 // Rotate cleanly through every matching villager by ID without skipping when one leaves the list
 let nextIdx = 0
 if (prevSingle && list.some(u => u.id === prevSingle.id)) {
  nextIdx = (list.findIndex(u => u.id === prevSingle.id) + 1) % list.length
 } else if (cycleLastId[task] >= 0) {
  const after = list.findIndex(u => u.id > cycleLastId[task])
  nextIdx = after >= 0 ? after : 0
 }
 const w = list[nextIdx]
 cycleLastId[task] = w.id
 selected.add(w); cx = w.x; cy = w.y
 const pos = `${nextIdx + 1}/${list.length}`
 if (task === 'idle') hint(`Idle villager (${pos}) · Click flag or press . for next, Shift+click for all`)
 else if (task === 'build') hint(`Builder (${pos}) · Click again for next`)
 else hint(`${task} gatherer (${pos}) · Click again for next, Shift+click for all`)
}

function refresh() {
 if (!$('plans').hidden) updatePlansInPlace()
 syncHud(true)
}

function updateTeamBadge() {
 const badge = $('teamBadge')
 if (inMultiplayer) {
  const me = seats[myTeam]
  badge.hidden = false
  badge.style.background = TEAM_CSS[myTeam]
  badge.textContent = `${TEAM_NAME[myTeam]} · ${me.name || TEAM_NAME[myTeam]}`
  return
 }
 if (inSoloCustom) {
  const n = seats.filter(s => s.kind === 'ai').length
  badge.hidden = false
  badge.style.background = n === 0 ? '#2b8a57' : TEAM_CSS[myTeam]
  badge.textContent = n === 0
   ? 'Solo · Peaceful Sandbox'
   : `Solo · ${n} AI (${soloConfig.diplomacy === 'all_vs_me' ? 'All vs You' : 'FFA'})`
  return
 }
 badge.hidden = true
}

function spawnStartingForcesForTeam(t: Team, kind: 'human' | 'ai', isSoloClassic: boolean, aiStyle: AiStyle = 'balanced') {
 const tc = objs.get(tcByTeam[t])
 if (!tc) return
 if (isSoloClassic && t === 0) {
  for (const s of spawn) spawnUnit('villager', 0, s)
  return
 }
 if (isSoloClassic && t === 1 && aiStyle === 'balanced') {
  for (const [k, gx, gy] of [['infantry', 55, 19], ['infantry', 57, 19], ['ranged', 55, 17], ['ranged', 58, 18], ['cavalry', 53, 20]] as [UnitKind, number, number][]) {
   if (valid(gx, gy) && walkable(idx(gx, gy), 1)) spawnUnit(k, 1, idx(gx, gy), false)
  }
  // Spawn Red's real gathering villagers on Olive Bay Classic too!
  const exits = borderCells(tc, 1)
  const counts = { Food: 0, Wood: 0, Stone: 0, Gold: 0 }
  for (let j = 0; j < 6 && j < exits.length; j++) {
   const v = spawnUnit('villager', 1, exits[j])
   aiAssignVillager(v, AI_STYLES.balanced, tc, counts)
  }
  return
 }
 // Gather walkable cells around this team's Town Center
 const exits = borderCells(tc, t)
 const ring: number[] = [...exits]
 for (let r = 1; r <= 5 && ring.length < 28; r++) {
  for (let dy = -r; dy <= tc.h + r; dy++) {
   for (let dx = -r; dx <= tc.w + r; dx++) {
    const gx = tc.x + dx, gy = tc.y + dy
    if (!valid(gx, gy)) continue
    const ci = idx(gx, gy)
    if (walkable(ci, t) && !ring.includes(ci)) ring.push(ci)
   }
  }
 }
 if (kind === 'human') {
  for (let j = 0; j < 10 && j < ring.length; j++) spawnUnit('villager', t, ring[j])
 } else {
  const spec = AI_STYLES[aiStyle]
  let idxPos = 0
  for (const k of spec.startArmy) {
   if (idxPos >= ring.length) break
   spawnUnit(k, t, ring[idxPos++], false)
  }
  // Every AI starts with real villagers gathering Food, Wood, Stone & Gold by its style's ratio!
  const counts = { Food: 0, Wood: 0, Stone: 0, Gold: 0 }
  for (let j = 0; j < spec.startVillagers && idxPos < ring.length; j++) {
   const v = spawnUnit('villager', t, ring[idxPos++])
   aiAssignVillager(v, spec, tc, counts)
  }
 }
}

function centerOnMyTC() {
 const tc = objs.get(tcByTeam[myTeam])
 if (tc) {
  cx = objCenterPx(tc); cy = objCenterPy(tc) + 20
 } else { cx = 0; cy = 20 }
 z = Math.max(0.56, Math.min(W / 1060, H / 660, 1.35))
}

function resetMatchEffects() {
 teamAge.fill(1)
 for (const cd of gpCooldown) { cd.heal = 0; cd.meteor = 0 }
 healSprings.length = 0; meteors.length = 0; shockwaves.length = 0
 activeGodPower = null
 aiTrainCursor.fill(0)
 for (let t = 0; t < 6; t++) aiEconTimers[t] = 0.8 + t * 0.25
}

function reset() {
 inMultiplayer = false; inSoloCustom = false; myTeam = 0
 resetMatchEffects()
 seats = [
  { team: 0, kind: 'human', pid: 'local', name: 'Blue', allyGroup: 0 },
  { team: 1, kind: 'ai', pid: null, name: 'Red AI', allyGroup: 1, aiStyle: 'balanced' },
  { team: 2, kind: 'empty', pid: null, name: '', allyGroup: 2 },
  { team: 3, kind: 'empty', pid: null, name: '', allyGroup: 3 },
  { team: 4, kind: 'empty', pid: null, name: '', allyGroup: 4 },
  { team: 5, kind: 'empty', pid: null, name: '', allyGroup: 5 }
 ]
 seedRng(1337)
 constructed = false; gameOver = ''; $('banner').hidden = true
 closePanels(); selected.clear(); projectiles.length = 0; particles.length = 0
 matchTime = 0; aiTimers.fill(160); aiWaves.fill(0); aiDefTimers.fill(2)
 for (const st of stocks) for (const k in st) st[k] = 0
 loadObjectsFromLayout(layout)
 units = []; nextUnitId = 1
 spawnStartingForcesForTeam(0, 'human', true)
 spawnStartingForcesForTeam(1, 'ai', true, 'balanced')
 updateTeamBadge(); refresh(); ground(); centerOnMyTC()
 $('edit').hidden = false
 hint(editing ? 'Tap tiles to paint. Play restarts gathering.' : navigator.maxTouchPoints ? 'Select villagers by dragging from one. Drag terrain to pan.' : 'Select villagers by dragging. Right-click to command, right/middle-drag to pan.')
}

function startSoloMatch(cfg: SoloConfig) {
 soloConfig = { ...cfg, styles: cfg.styles.slice(0, 5) }
 editing = false; $('editbar').hidden = true; $('play').hidden = false; $('edit').hidden = false
 $('edit').textContent = 'Map editor'
 inMultiplayer = false; inSoloCustom = true; myTeam = 0
 resetMatchEffects()

 const enemyCount = Math.max(0, Math.min(5, Math.round(cfg.enemyCount)))
 const useMap = enemyCount > 1 && cfg.mapName !== 'six_shores' ? 'six_shores' : cfg.mapName
 soloConfig.mapName = useMap

 seats = [0, 1, 2, 3, 4, 5].map(i => {
  const t = i as Team
  if (i === 0) return { team: 0, kind: 'human', pid: 'local', name: 'Blue', allyGroup: 0 }
  if (i <= enemyCount) {
   const style = soloConfig.styles[i - 1] ?? AI_STYLE_ORDER[(i - 1) % AI_STYLE_ORDER.length]
   return {
    team: t, kind: 'ai', pid: null,
    name: `${TEAM_NAME[t]} (${AI_STYLES[style].name})`,
    allyGroup: cfg.diplomacy === 'all_vs_me' ? 1 : i,
    aiStyle: style
   }
  }
  return { team: t, kind: 'empty', pid: null, name: '', allyGroup: i }
 })

 seedRng(1337 + enemyCount * 97 + (cfg.diplomacy === 'all_vs_me' ? 31 : 7))
 constructed = false; gameOver = ''; $('banner').hidden = true; $('soloModal').hidden = true
 closePanels(); selected.clear(); projectiles.length = 0; particles.length = 0
 matchTime = 0; aiWaves.fill(0); aiDefTimers.fill(2)
 for (const s of seats) {
  aiTimers[s.team] = s.kind === 'ai' ? AI_STYLES[s.aiStyle ?? 'balanced'].firstWave + (s.team - 1) * 4 : 9999
 }
 for (const st of stocks) for (const k in st) st[k] = 0

 let matchLayout: MapLayout
 const isClassic = useMap === 'olive_bay'
 if (useMap === 'custom') {
  let saved = layout
  try { saved = decode(localStorage.oliveBayV3) } catch { }
  matchLayout = cloneLayout(saved)
  if (enemyCount === 0) matchLayout.objs = matchLayout.objs.filter(o => (o.m ?? 0) === 0)
 } else if (isClassic) {
  matchLayout = original()
  if (enemyCount === 0) matchLayout.objs = matchLayout.objs.filter(o => (o.m ?? 0) === 0)
 } else {
  matchLayout = skirmishRingLayout(seats)
 }

 loadObjectsFromLayout(matchLayout)
 units = []; nextUnitId = 1
 for (const s of seats) {
  if (s.kind !== 'empty') spawnStartingForcesForTeam(s.team, s.kind, isClassic, s.aiStyle ?? 'balanced')
 }
 updateTeamBadge(); refresh(); ground(); centerOnMyTC()
 if (enemyCount === 0) {
  hint('Peaceful Sandbox · No enemies — build, farm, and clear forests at your own pace.')
 } else {
  const rivals = seats.filter(s => s.kind === 'ai').map(s => `${TEAM_NAME[s.team]} ${AI_STYLES[s.aiStyle ?? 'balanced'].name}`).join(', ')
  hint(`Solo Skirmish (${cfg.diplomacy === 'all_vs_me' ? 'All AI vs You' : 'FFA'}) · Rivals: ${rivals}`)
 }
}

function startMultiplayerMatch(match: MatchConfig) {
 editing = false; $('editbar').hidden = true; $('play').hidden = false; $('edit').hidden = true
 inMultiplayer = true; inSoloCustom = false; mpTick = 0
 resetMatchEffects()
 seats = [0, 1, 2, 3, 4, 5].map(i => {
  const found = match.seats.find(s => s.team === i)
  return found ? { ...found, aiStyle: found.aiStyle ?? 'balanced' } : { team: i as Team, kind: 'empty', pid: null, name: '', allyGroup: i }
 })
 const mySeat = seats.find(s => s.pid === mpPid)
 myTeam = mySeat ? mySeat.team : 0
 seedRng(match.seed)
 constructed = false; gameOver = ''; $('banner').hidden = true; $('lobby').hidden = true; $('soloModal').hidden = true
 closePanels(); selected.clear(); projectiles.length = 0; particles.length = 0
 matchTime = 0; aiTimers.fill(160); aiWaves.fill(0); aiDefTimers.fill(2)
 for (const st of stocks) for (const k in st) st[k] = 0

 let matchLayout: MapLayout
 if (match.mapName === 'custom' && match.customLayout) {
  matchLayout = cloneLayout(match.customLayout)
 } else if (match.mapName === 'olive_bay') {
  matchLayout = original()
 } else {
  matchLayout = twinShoresLayout(seats)
 }
 loadObjectsFromLayout(matchLayout)
 units = []; nextUnitId = 1
 for (const s of seats) {
  if (s.kind !== 'empty') spawnStartingForcesForTeam(s.team, s.kind, false, s.aiStyle ?? 'balanced')
 }
 updateTeamBadge(); refresh(); ground(); centerOnMyTC()
 hint(`LAN Match started! You are ${TEAM_NAME[myTeam]} · ${match.mode === 'coop' ? 'Co-op vs AI' : 'Free-for-All'}`)
}

function forestEdge(w: Unit, anchorCell: number): WorldObj | null {
 const start = cell(w.x, w.y)
 if (start < 0 || anchorCell < 0) return null
 const queue = [start], seen = new Uint8Array(count)
 seen[start] = 1
 const ax = X(anchorCell), ay = Y(anchorCell), sx = X(start), sy = Y(start)
 let best: WorldObj | null = null, bestScore = Infinity
 const tried = new Set<number>()
 for (let n = 0; n < queue.length; n++) {
  const j = queue[n]
  for (const k of neighbors(j)) {
   if (seen[k]) continue
   seen[k] = 1
   if (walkable(k, w.team)) { queue.push(k); continue }
   const oid = occ[k]
   if (oid < 0 || tried.has(oid)) continue
   tried.add(oid)
   const o = objs.get(oid)
   if (!isTreeObj(o) || !o) continue
   const dist = Math.hypot(o.x - ax, o.y - ay)
   if (dist > 12) continue
   const load = units.filter(v => v !== w && v.goalObj === o.id).length
   const score = dist + load * 0.65 + Math.hypot(o.x - sx, o.y - sy) * 0.14
   if (score < bestScore) { bestScore = score; best = o }
  }
 }
 return best
}

function nextTree(w: Unit) {
 const tree = forestEdge(w, w.goalAnchor)
 w.time = 0
 if (tree && goObj(w, tree)) { w.goalObj = tree.id; w.goalAnchor = idx(tree.x, tree.y) }
 else { w.goalObj = -1; w.goalAnchor = -1 }
}

function returnLoad(w: Unit, wood: boolean) {
 const myTcId = tcByTeam[w.team]
 const tc = objs.get(myTcId)
 if (!tc) return false
 if (!wood) return goObj(w, tc)
 const from = cell(w.x, w.y)
 let drop: WorldObj | null = null, best = Infinity
 for (const o of objs.values()) {
  if (o.team !== w.team) continue
  if ((o.type === 11 && !o.site) || o.id === myTcId) {
   const r = pathToObj(from, o, w.team)
   if (r && r.length < best) { best = r.length; drop = o }
  }
 }
 return !!drop && goObj(w, drop)
}

function stepMovement(u: Unit, dt: number) {
 const spec = UNIT_SPECS[u.kind]
 const p = u.route
 for (let k = p.length - 1; k > 0; k--) {
  const final = k === p.length - 1
  if (clearLine(u.x, u.y, px(p[k]) + (final ? u.dx : 0), py(p[k]) + (final ? u.dy : 0), u.team)) {
   p.splice(0, k); break
  }
 }
 const j = p[0], tx = px(j) + (p.length === 1 ? u.dx : 0), ty = py(j) + (p.length === 1 ? u.dy : 0)
 let dx = tx - u.x, dy = ty - u.y
 const distance = Math.hypot(dx, dy), step = dt * (spec.speed + (u.id * 7) % 8)
 if (distance <= step) { u.x = tx; u.y = ty; u.i = p.shift()!; return }
 dx /= distance; dy /= distance
 let side = 0
 for (const other of units) {
  if (other === u) continue
  const ax = other.x - u.x, ay = other.y - u.y, d = Math.hypot(ax, ay)
  if (d < 13 && ax * dx + ay * dy >= 0) side += Math.sign(ax * dy - ay * dx || u.id - other.id) * (13 - d) / 11
 }
 side = Math.max(-0.65, Math.min(0.65, side)) * Math.min(1, distance / 14)
 const nx = u.x + (dx - dy * side) * step, ny = u.y + (dy + dx * side) * step
 if (side && clearLine(nx, ny, tx, ty, u.team) && walkable(cell(nx, ny), u.team)) { u.x = nx; u.y = ny }
 else { u.x += dx * step; u.y += dy * step }
 u.frame = (u.frame + step / 7) % 8
}

function tickUnit(u: Unit, dt: number) {
 if (u.flash > 0) u.flash = Math.max(0, u.flash - dt)
 if (u.atkCd > 0) u.atkCd = Math.max(0, u.atkCd - dt)
 const spec = UNIT_SPECS[u.kind]

 if (u.attackUnit >= 0) {
  const tu = units.find(v => v.id === u.attackUnit)
  if (!tu || !isEnemy(u.team, tu.team)) { u.attackUnit = -1 }
  else {
   const d = distUnitsCells(u, tu)
   if (d <= spec.range) {
    u.route = []
    if (u.atkCd <= 0) {
     u.atkCd = spec.reload; u.time = 0.25
     const scaledDmg = Math.round(spec.dmg * ageDmgMult(u.team))
     if (spec.range > 2) fireProjectile(u.x, u.y - 18, tu.x, tu.y - 12, scaledDmg, u.team, tu.id, -1, spec.bonusVs)
     else {
      damageUnit(tu, Math.round(scaledDmg * (spec.bonusVs && tu.kind === spec.bonusVs ? 1.6 : 1)))
      if (u.team === myTeam || tu.team === myTeam) playSfx('hit')
     }
    }
    return
   }
   const tc = cell(tu.x, tu.y)
   if (!u.route.length || Math.hypot(X(u.route.at(-1)!) - X(tc), Y(u.route.at(-1)!) - Y(tc)) > 1.5) {
    if (!goCell(u, tc)) {
     const blocker = findNearestEnemyObj(u, 6)
     if (blocker) { u.attackUnit = -1; u.attackObj = blocker.id; goObj(u, blocker); return }
     u.attackUnit = -1
    }
   }
   if (u.route.length) stepMovement(u, dt)
   return
  }
 }

 if (u.attackObj >= 0) {
  const to = objs.get(u.attackObj)
  if (!to || !isEnemy(u.team, to.team)) { u.attackObj = -1 }
  else {
   const defender = findNearestEnemyUnit(u, Math.max(3.5, spec.range))
   if (defender && u.kind !== 'villager') { u.attackUnit = defender.id; return }
   const d = distUnitToObjCells(u, to)
   if (d <= spec.range + 0.35) {
    u.route = []
    if (u.atkCd <= 0) {
     u.atkCd = spec.reload; u.time = 0.25
     const baseScaled = Math.round(spec.dmg * ageDmgMult(u.team) * (u.kind === 'myth' ? 1.8 : 1))
     if (spec.range > 2) fireProjectile(u.x, u.y - 18, objCenterPx(to), objCenterPy(to) - 18, baseScaled, u.team, -1, to.id)
     else {
      damageObj(to, baseScaled)
      if (u.team === myTeam || to.team === myTeam) playSfx('hit')
     }
    }
    return
   }
   if (!u.route.length) {
    if (!goObj(u, to)) {
     const blocker = [...objs.values()].filter(o => isEnemy(u.team, o.team) && (o.type === 12 || o.type === 13))
      .sort((a, b) => distUnitToObjCells(u, a) - distUnitToObjCells(u, b))[0]
     if (blocker && blocker.id !== to.id) { u.attackObj = blocker.id; goObj(u, blocker) }
     else u.attackObj = -1
    }
   }
   if (u.route.length) stepMovement(u, dt)
   return
  }
 }

 if (u.repairObj >= 0) {
  const ro = objs.get(u.repairObj)
  if (!ro || ro.site || ro.hp >= ro.maxHp || !isAlly(ro.team, u.team)) { u.repairObj = -1; u.time = 0 }
  else if (distUnitToObjCells(u, ro) <= 1.6) {
   u.route = []; u.time += dt
   ro.hp = Math.min(ro.maxHp, ro.hp + 26 * dt)
   if (ro.hp >= ro.maxHp) { u.repairObj = -1; u.time = 0; if (u.team === myTeam) hint(names[ro.type] + ' repaired') }
   return
  } else {
   if (!u.route.length) goObj(u, ro)
   if (u.route.length) stepMovement(u, dt)
   return
  }
 }

 if (u.kind !== 'villager' && !u.route.length) {
  const nearEnemy = findNearestEnemyUnit(u, 5.5)
  if (nearEnemy) { u.attackUnit = nearEnemy.id; return }
  const nearBld = findNearestEnemyObj(u, 4.2)
  if (nearBld) { u.attackObj = nearBld.id; return }
 }

 if (!u.cargo && u.goalObj >= 0 && !objs.has(u.goalObj)) {
  u.route = []
  if (u.goalAnchor >= 0) nextTree(u)
  else u.goalObj = -1
  return
 }
 if (u.route.length) { stepMovement(u, dt); return }

 if (u.kind !== 'villager') return
 if (u.cargo) {
  stocks[u.team][u.cargo] += u.amount
  u.cargo = ''
  if (u.team === myTeam) { playSfx('drop'); refresh() }
  const goal = objs.get(u.goalObj)
  if (goal && (goal.site || item[goal.type])) {
   if (!goObj(u, goal)) u.goalObj = -1
  } else if (u.goalAnchor >= 0) nextTree(u)
  else u.goalObj = -1
  return
 }
 const goal = objs.get(u.goalObj)
 if (!goal) {
  if (u.goalAnchor >= 0) nextTree(u)
  else u.goalObj = -1
  return
 }
 if (goal.site) { workOn(u, goal, dt); return }
 if (!item[goal.type]) { u.goalObj = -1; return }
 u.time += dt
 if (u.time < 1.8) return
 if (!returnLoad(u, isTreeObj(goal))) { u.goalObj = -1; return }
 u.cargo = item[goal.type]
 u.amount = goal.type === 6 ? 10 : Math.min(10, goal.left)
 if (goal.type !== 6 && (goal.left -= u.amount) <= 0) {
  const wasTree = isTreeObj(goal)
  const anchor = idx(goal.x, goal.y)
  removeObj(goal.id, false)
  if (wasTree) u.goalAnchor = anchor
 }
}

function simStep(dt: number) {
 if (editing || gameOver) return
 tickBuildings(dt)
 tickGodPowers(dt)
 tickAI(dt)
 tickProjectiles(dt)
 for (const u of units.slice()) {
  if (u.hp > 0) tickUnit(u, dt)
 }
}

// Offscreen terrain cache
let cx = 0, cy = 20, z = 1, W = 0, H = 0
const terrainCanvas = document.createElement('canvas'), g = terrainCanvas.getContext('2d')!
terrainCanvas.width = 2560; terrainCanvas.height = 1340

function ground() {
 g.setTransform(1, 0, 0, 1, 1280, 670); g.clearRect(-1280, -670, 2560, 1340)
 const palette = ['#9eb65d', '#e5bd80', '#f4d391', '#389fae']
 for (let i = 0; i < count; i++) {
  const x = px(i), y = py(i), t = terrainMap[i]
  g.fillStyle = palette[t]
  g.beginPath(); g.moveTo(x - 18, y); g.lineTo(x, y - 9.2); g.lineTo(x + 18, y); g.lineTo(x, y + 9.2); g.fill()
 }
 const soft = document.createElement('canvas')
 soft.width = terrainCanvas.width; soft.height = terrainCanvas.height
 const blur = soft.getContext('2d')!
 blur.filter = 'blur(5px)'; blur.drawImage(terrainCanvas, 0, 0)
 g.drawImage(soft, -1280, -670)

 let seed = 23
 const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
 for (let i = 0; i < count; i++) {
  const x = px(i), y = py(i), t = terrainMap[i]
  if (t === 3) {
   for (const k of neighbors(i)) if (terrainMap[k] !== 3) {
    const dx = (px(k) - x) / 2, dy = (py(k) - y) / 2
    for (let j = 0; j < 10; j++) {
     const f = rnd() * 2 - 1
     g.fillStyle = '#faffeb96'
     g.fillRect(x + dx - f * dx + rnd() * 4 - 2, y + dy + f * dy + rnd() * 3 - 1.5, rnd() * 5, 1.4)
    }
   }
  }
  for (let j = 0; j < 7; j++) {
   const a = rnd() - 0.5, b = rnd() - 0.5
   g.fillStyle = j % 2 ? '#fff8be38' : '#45513421'
   g.fillRect(x + (a - b) * CELL, y + (a + b) * (CELL / 2), rnd() * 3.5 + 1, 1.4)
  }
  if (t === 3 && rnd() < 0.35) { g.fillStyle = '#dcffff77'; g.fillRect(x - 8, y + rnd() * 5, 12, 1.3) }
  if (!t && rnd() < 0.08) {
   for (let j = 0; j < 3; j++) { g.fillStyle = j % 2 ? '#fffade' : '#fddd67'; g.fillRect(x + rnd() * 10 - 5, y + rnd() * 5 - 2.5, 2.4, 2.4) }
  }
 }
}

function resize() {
 W = innerWidth; H = innerHeight
 const ratio = Math.min(devicePixelRatio, 1.5)
 canvas.width = W * ratio; canvas.height = H * ratio
 ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
}
function home() { centerOnMyTC() }
function world(x: number, y: number) { return { x: cx + (x - W / 2) / z, y: cy + (y - H / 2) / z } }
function zoom(next: number, x = W / 2, y = H / 2) {
 const p = world(x, y); z = Math.max(0.38, Math.min(2.7, next))
 cx = p.x - (x - W / 2) / z; cy = p.y - (y - H / 2) / z
}
function ellipse(x: number, y: number, r: number, color: string) {
 ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.46, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill()
}

function drawFootprintDiamond(ax: number, ay: number, w: number, h: number, fill: string, stroke: string) {
 const p0 = [gxToPx(ax - 0.5, ay - 0.5), gyToPy(ax - 0.5, ay - 0.5)]
 const p1 = [gxToPx(ax + w - 0.5, ay - 0.5), gyToPy(ax + w - 0.5, ay - 0.5)]
 const p2 = [gxToPx(ax + w - 0.5, ay + h - 0.5), gyToPy(ax + w - 0.5, ay + h - 0.5)]
 const p3 = [gxToPx(ax - 0.5, ay + h - 0.5), gyToPy(ax - 0.5, ay + h - 0.5)]
 ctx.beginPath()
 ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]); ctx.closePath()
 ctx.fillStyle = fill; ctx.fill()
 ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke()
}

function drawBuildGridAround(gx: number, gy: number) {
 ctx.save(); ctx.strokeStyle = '#ffffff26'; ctx.lineWidth = 0.8
 for (let dy = -6; dy <= 6; dy++) {
  for (let dx = -6; dx <= 6; dx++) {
   const x = gx + dx, y = gy + dy
   if (!valid(x, y) || terrainMap[idx(x, y)] >= 3) continue
   const sx = gxToPx(x, y), sy = gyToPy(x, y)
   ctx.beginPath()
   ctx.moveTo(sx, sy - CELL / 2); ctx.lineTo(sx + CELL, sy); ctx.lineTo(sx, sy + CELL / 2); ctx.lineTo(sx - CELL, sy); ctx.closePath()
   ctx.stroke()
  }
 }
 ctx.restore()
}

function spriteForObj(o: WorldObj): Sprite {
 if (building(o.type)) {
  const variant = o.type === 13 ? wallMask(o.x, o.y, o.team) : o.type === 12 ? o.axis : o.type === 4 ? Math.max(0, Math.min(2, teamAge[o.team] - 1)) : 0
  return structure(o.type, TEAM_HUE[o.team], variant)
 }
 const [a, b, maxH] = resourceBox(o.type, o.tier)
 const frac = editing ? 1 : o.left / o.maxLeft
 const h = Math.max(3, maxH * (0.14 + 0.86 * frac))
 // resourcePrism quantizes height to Math.max(2, round(h)); color/size are fixed per object,
 // so reuse the sprite until that quantized height changes (vertical depletion).
 const rq = Math.round(h)
 if (o.spr && o.sprRq === rq) return o.spr
 const green = o.type === 7 ? 126 : 142
 const seed = o.y * N + o.x
 const shade = (seed * 137 + seed * seed * 17) % 23
 const color = isTreeObj(o) ? `hsl(${green + shade * 0.4} 57% ${32 + shade * 0.6}%)` : colors[o.type]
 o.spr = resourcePrism(a, b, h, color); o.sprRq = rq
 return o.spr
}

function drawObjSprite(o: WorldObj, sp: Sprite, now: number) {
 const x = objCenterPx(o), y = objCenterPy(o)
 if (o.id === selectedObjId) drawFootprintDiamond(o.x, o.y, o.w, o.h, '#fffac628', '#fffac6')
 if (building(o.type)) {
  const frac = o.site ? Math.max(0.05, o.site.progress) : o.hp / o.maxHp
  const pulse = !o.site && frac < 0.25 && Math.sin(now * 0.014) > 0
  drawFuelSprite(ctx, sp, x, y, frac, o.flash > 0, pulse)
  if (!o.site && o.team === myTeam && (o.queue.length || o.autoQueue.length || o.ageUp)) {
   const topY = y - sp.oy + 4
   if (o.ageUp) {
    const bw = 54
    ctx.fillStyle = '#132f39ee'; ctx.fillRect(x - bw / 2, topY - 8, bw, 6)
    ctx.fillStyle = '#ffdf6b'; ctx.fillRect(x - bw / 2 + 1, topY - 7, (bw - 2) * o.ageUp.prog, 4)
   }
   if (o.queue.length) {
    const bw = 44
    ctx.fillStyle = '#132f39dd'; ctx.fillRect(x - bw / 2, topY, bw, 5)
    ctx.fillStyle = o.autoQueue.length ? '#63f08d' : '#ffdb87'
    ctx.fillRect(x - bw / 2 + 1, topY + 1, (bw - 2) * o.trainProg, 3)
   }
   if (o.autoQueue.length) {
    const bx = o.queue.length ? x + 29 : x, by = topY + 2.5
    ctx.beginPath(); ctx.arc(bx, by, 6, 0, Math.PI * 2)
    ctx.fillStyle = o.queue.length ? '#22a650' : '#d68f22'; ctx.fill()
    ctx.strokeStyle = '#ffffffdd'; ctx.lineWidth = 1.4
    ctx.beginPath(); ctx.arc(bx, by, 3.3, -Math.PI * 0.75, Math.PI * 0.65); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(bx + 1.5, by - 3.6); ctx.lineTo(bx + 3.8, by - 2.3); ctx.lineTo(bx + 1.8, by - 0.6); ctx.stroke()
   }
  }
  return
 }
 ctx.drawImage(sp.image, x - sp.ox, y - sp.oy, sp.w, sp.h)
}

const cubeSprites: Record<string, Sprite> = {}
function drawUnit(u: Unit, now: number) {
 const { x, y } = u
 if (selected.has(u)) { ellipse(x, y, u.kind === 'myth' ? 14 : 10.5, '#fffac6'); ellipse(x, y, u.kind === 'myth' ? 11.5 : 8.5, '#2582a2') }
 ellipse(x, y, u.kind === 'myth' ? 11.5 : u.kind === 'cavalry' ? 9 : 7, '#382d2377')
 const bob = u.route.length ? -Math.abs(Math.sin(u.frame * Math.PI / 4)) * 2.2 : u.time ? Math.sin(u.time * 9) * 1.4 : 0
 const sp = unitSprite(u.kind, TEAM_HUE[u.team])
 const frac = u.hp / u.maxHp
 const pulse = frac < 0.25 && Math.sin(now * 0.016) > 0
 drawFuelSprite(ctx, sp, x, y + bob, frac, u.flash > 0, pulse)
 if (u.cargo) {
  let cubeSp = cubeSprites[u.cargo]
  if (!cubeSp) cubeSp = cubeSprites[u.cargo] = resourcePrism(6.5, 6.5, 6.5, cargoColors[u.cargo] ?? '#ffffff')
  ctx.drawImage(cubeSp.image, x - cubeSp.ox, y - 22 + bob - cubeSp.oy, cubeSp.w, cubeSp.h)
 }
}

function drawRallyFlags() {
 if (selectedObjId < 0) return
 const o = objs.get(selectedObjId)
 if (!o?.rally) return
 const { x, y } = o.rally
 ctx.save()
 ctx.strokeStyle = '#fffac6aa'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4])
 ctx.beginPath(); ctx.moveTo(objCenterPx(o), objCenterPy(o)); ctx.lineTo(x, y); ctx.stroke()
 ctx.setLineDash([])
 ctx.strokeStyle = '#fff6db'; ctx.lineWidth = 2
 ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 22); ctx.stroke()
 ctx.fillStyle = `hsl(${TEAM_HUE[myTeam]} 80% 60%)`
 ctx.beginPath(); ctx.moveTo(x, y - 22); ctx.lineTo(x + 13, y - 17); ctx.lineTo(x, y - 12); ctx.closePath(); ctx.fill()
 ctx.restore()
}

function buildingPreview() {
 if (!plan) return
 if (plan.type === 13) {
  const cells = wallLine.length ? wallLine : (previewCell >= 0 ? [previewCell] : [])
  if (!cells.length) return
  drawBuildGridAround(X(cells[cells.length - 1]), Y(cells[cells.length - 1]))
  const maxAfford = Math.floor(myStock().Stone / plan.stone)
  const validSet = new Set<number>()
  for (const ci of cells) if (validSet.size < maxAfford && footprintOpen(X(ci), Y(ci), 1, 1)) validSet.add(ci)
  for (const ci of cells) {
   const gx = X(ci), gy = Y(ci)
   const ok = validSet.has(ci)
   drawFootprintDiamond(gx, gy, 1, 1, ok ? '#67ff9caa' : '#f04141bb', '#ffffff')
   const sp = structure(13, TEAM_HUE[myTeam], wallMask(gx, gy, myTeam, validSet))
   ctx.save(); ctx.globalAlpha = ok ? 0.72 : 0.35
   ctx.drawImage(sp.image, px(ci) - sp.ox, py(ci) - sp.oy, sp.w, sp.h)
   ctx.restore()
  }
  return
 }
 if (previewCell < 0) return
 const axis: 0 | 1 = plan.type === 12 ? autoGateAxisAt(previewCell, myTeam) : 0
 const [fw, fh] = footprint(plan.type, axis)
 const [ax, ay] = anchorForFootprint(previewCell, plan.type, axis)
 drawBuildGridAround(X(previewCell), Y(previewCell))
 const ok = plan.type === 12
  ? gateWallConvertInfo(ax, ay, fw, fh, plan, myTeam).ok && affordable(plan)
  : footprintOpen(ax, ay, fw, fh) && affordable(plan)
 drawFootprintDiamond(ax, ay, fw, fh, ok ? '#67ff9caa' : '#f04141bb', '#ffffff')
 const sp = structure(plan.type, TEAM_HUE[myTeam], plan.type === 12 ? axis : 0)
 const x = gxToPx(ax + (fw - 1) / 2, ay + (fh - 1) / 2)
 const y = gyToPy(ax + (fw - 1) / 2, ay + (fh - 1) / 2)
 ctx.save(); ctx.globalAlpha = 0.68
 ctx.drawImage(sp.image, x - sp.ox, y - sp.oy, sp.w, sp.h)
 ctx.restore()
}

function objectAt(wx: number, wy: number): WorldObj | null {
 let hit: WorldObj | null = null, hitDepth = -Infinity
 for (const o of objs.values()) {
  const sp = spriteForObj(o)
  const ox = objCenterPx(o) - sp.ox, oy = objCenterPy(o) - sp.oy
  const u = Math.floor((wx - ox) * 2), v = Math.floor((wy - oy) * 2)
  if (u >= 0 && u < sp.image.width && v >= 0 && v < sp.image.height) {
   if (sp.mask[(v * sp.image.width + u) * 4 + 3] > 32) {
    const d = objCenterPy(o)
    if (d >= hitDepth) { hit = o; hitDepth = d }
   }
  }
 }
 if (hit) return hit
 const ci = cell(wx, wy)
 if (ci >= 0 && occ[ci] >= 0) return objs.get(occ[ci]) ?? null
 return null
}

// Draw items are pooled and reused every frame (no per-frame object/closure allocation).
// kind: 0 = world object sprite, 1 = unit, 2 = gatehouse part (back / arch / front).
interface DrawItem {
 x1: number; x2: number; y1: number; y2: number
 sx1: number; sx2: number; sy1: number; sy2: number; depth: number
 kind: 0 | 1 | 2; o: WorldObj | null; u: Unit | null; sp: Sprite | null; px: number; py: number
}
const itemPool: DrawItem[] = []
let itemCount = 0
function newItem(): DrawItem {
 if (itemCount === itemPool.length) {
  itemPool.push({ x1: 0, x2: 0, y1: 0, y2: 0, sx1: 0, sx2: 0, sy1: 0, sy2: 0, depth: 0, kind: 0, o: null, u: null, sp: null, px: 0, py: 0 })
 }
 return itemPool[itemCount++]
}

function drawGatePart(o: WorldObj, sp: Sprite, x: number, y: number, now: number) {
 const frac = o.site ? Math.max(0.05, o.site.progress) : o.hp / o.maxHp
 const pulse = !o.site && frac < 0.25 && Math.sin(now * 0.014) > 0
 drawFuelSprite(ctx, sp, x, y, frac, o.flash > 0, pulse)
}
function paintItem(it: DrawItem, now: number) {
 if (it.kind === 0) drawObjSprite(it.o!, it.sp!, now)
 else if (it.kind === 1) drawUnit(it.u!, now)
 else drawGatePart(it.o!, it.sp!, it.px, it.py, now)
}

// Isometric painter's ordering: topological sort over screen-overlapping items (a pair only needs an
// ordering edge if their sprites can overlap on screen), emitting the lowest-depth ready item first.
// Overlapping pairs come from a sweep over screen-y extents (output-sensitive, not all-pairs), and the
// two orderings use packed int32 keys on typed arrays (native numeric sort, no comparator calls).
const ISO_IDX = 4096, ISO_Q = 32
let isoCap = 0
let isoHead = new Int32Array(0), isoIndeg = new Int32Array(0), isoDone = new Uint8Array(0)
let isoKeys = new Int32Array(0), isoOrdDepth = new Int32Array(0), isoOrdTop = new Int32Array(0)
const isoEdgeTo: number[] = [], isoEdgeNext: number[] = [], isoHeap: number[] = [], isoOut: DrawItem[] = []
const isoSorted: DrawItem[] = [], isoActive: number[] = []
const isoQ = (v: number) => Math.max(0, Math.min(262143, Math.round((v + 4096) * ISO_Q)))

// Writes item indices ordered by depth (or by top edge `sy1`) into `out`; ties keep input order.
function isoOrder(items: DrawItem[], n: number, byTop: boolean, out: Int32Array) {
 if (n < ISO_IDX) {
  const k = isoKeys.subarray(0, n)
  for (let i = 0; i < n; i++) k[i] = isoQ(byTop ? items[i].sy1 : items[i].depth) * ISO_IDX + i
  k.sort()
  for (let i = 0; i < n; i++) out[i] = k[i] & (ISO_IDX - 1)
 } else {
  const ord = Array.from({ length: n }, (_, i) => i)
  const key = (i: number) => byTop ? items[i].sy1 : items[i].depth
  ord.sort((p, q) => key(p) - key(q) || p - q)
  for (let i = 0; i < n; i++) out[i] = ord[i]
 }
}

function sortIso(input: DrawItem[]): DrawItem[] {
 const n = input.length
 if (n <= 1) return input
 if (isoCap < n) {
  isoCap = Math.max(n, isoCap * 2, 1024)
  isoHead = new Int32Array(isoCap); isoIndeg = new Int32Array(isoCap); isoDone = new Uint8Array(isoCap)
  isoKeys = new Int32Array(isoCap); isoOrdDepth = new Int32Array(isoCap); isoOrdTop = new Int32Array(isoCap)
 }
 isoOrder(input, n, false, isoOrdDepth)
 const items = isoSorted
 items.length = n
 for (let i = 0; i < n; i++) items[i] = input[isoOrdDepth[i]]

 isoHead.fill(-1, 0, n); isoIndeg.fill(0, 0, n); isoDone.fill(0, 0, n)
 isoOrder(items, n, true, isoOrdTop)
 const eps = 0.02
 const act = isoActive
 act.length = 0
 let ec = 0
 // Visit items by increasing top edge; test each only against earlier items whose vertical extent is still
 // open. Edge direction depends only on the (lo, hi) depth-order pair, so visit order doesn't matter.
 for (let k = 0; k < n; k++) {
  const q = isoOrdTop[k]
  const bq = items[q]
  let w = 0
  for (let t = 0; t < act.length; t++) {
   const p = act[t]
   const ap = items[p]
   if (ap.sy2 < bq.sy1) continue
   act[w++] = p
   if (ap.sx2 < bq.sx1 || bq.sx2 < ap.sx1 || bq.sy2 < ap.sy1) continue
   const lo = p < q ? p : q, hi = p < q ? q : p
   const a = items[lo], b = items[hi]
   const aBehindB = a.x2 <= b.x1 + eps || a.y2 <= b.y1 + eps
   const bBehindA = b.x2 <= a.x1 + eps || b.y2 <= a.y1 + eps
   if (aBehindB && !bBehindA) { isoEdgeTo[ec] = hi; isoEdgeNext[ec] = isoHead[lo]; isoHead[lo] = ec++; isoIndeg[hi]++ }
   else if (bBehindA && !aBehindB) { isoEdgeTo[ec] = lo; isoEdgeNext[ec] = isoHead[hi]; isoHead[hi] = ec++; isoIndeg[lo]++ }
  }
  act.length = w
  act.push(q)
 }

 // Ready set as a binary min-heap of depth-order indices (smallest index == shallowest depth).
 const heap = isoHeap, out = isoOut
 heap.length = 0; out.length = 0
 const push = (v: number) => {
  let c = heap.length; heap.push(v)
  while (c > 0) { const pa = (c - 1) >> 1; if (heap[pa] <= v) break; heap[c] = heap[pa]; c = pa }
  heap[c] = v
 }
 for (let i = 0; i < n; i++) if (isoIndeg[i] === 0) push(i)
 while (heap.length) {
  const top = heap[0], lastV = heap.pop()!
  if (heap.length) {
   let c = 0
   for (;;) {
    let l = c * 2 + 1
    if (l >= heap.length) break
    if (l + 1 < heap.length && heap[l + 1] < heap[l]) l++
    if (heap[l] >= lastV) break
    heap[c] = heap[l]; c = l
   }
   heap[c] = lastV
  }
  out.push(items[top]); isoDone[top] = 1
  for (let e = isoHead[top]; e >= 0; e = isoEdgeNext[e]) { const v = isoEdgeTo[e]; if (--isoIndeg[v] === 0) push(v) }
 }
 // Cycle fallback (should not happen): append anything left in depth order.
 if (out.length < n) for (let i = 0; i < n; i++) if (!isoDone[i]) out.push(items[i])
 return out
}

let selecting = false, panning = false
let start: { x: number; y: number } | null = null, last = { x: 0, y: 0 }, drag = false
let downButton = 0, lastUnitClickTime = 0, lastUnitClickId = -1
let then = 0, fpsStart = 0, frames = 0
const drawList: DrawItem[] = []
const pings: { x: number; y: number; color: string; age: number }[] = []
function addPing(wx: number, wy: number, color = '#7bff9a') {
 pings.push({ x: wx, y: wy, color, age: 0 })
 if (pings.length > 12) pings.shift()
}

function draw(now: number) {
 const dt = Math.min(0.1, (now - then) / 1000); then = now
 if (hoverPending) updateHoverCursor(hoverX, hoverY)
 frames++
 if (now - fpsStart > 1000) { $('fps').textContent = Math.round(frames * 1000 / (now - fpsStart)) + ' FPS'; frames = 0; fpsStart = now }
 if (now - hudLastTime > 180) { hudLastTime = now; syncHud() }

 if (heldKeys.size) {
  const panSpeed = 520 / z * dt
  if (heldKeys.has('arrowleft') || heldKeys.has('a')) cx = Math.max(-960, cx - panSpeed)
  if (heldKeys.has('arrowright') || heldKeys.has('d')) cx = Math.min(960, cx + panSpeed)
  if (heldKeys.has('arrowup') || heldKeys.has('w')) cy = Math.max(-510, cy - panSpeed)
  if (heldKeys.has('arrowdown') || heldKeys.has('s')) cy = Math.min(510, cy + panSpeed)
 }

 // In Solo mode, advance simulation smoothly every frame; in Multiplayer, server turns step sim deterministically!
 if (!inMultiplayer) simStep(dt)
 tickParticles(dt)

 ctx.fillStyle = '#298e9e'; ctx.fillRect(0, 0, W, H); ctx.save()
 ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-cx, -cy)

 const sx = Math.max(0, 1280 + cx - W / 2 / z), sy = Math.max(0, 670 + cy - H / 2 / z)
 const sw = Math.min(terrainCanvas.width - sx, W / z), sh = Math.min(terrainCanvas.height - sy, H / z)
 ctx.drawImage(terrainCanvas, sx, sy, sw, sh, sx - 1280, sy - 670, sw, sh)

 for (let k = pings.length - 1; k >= 0; k--) {
  const pg = pings[k]
  pg.age += dt
  if (pg.age >= 0.4) { pings.splice(k, 1); continue }
  const t = pg.age / 0.4, r = 6 + t * 18
  ctx.save(); ctx.globalAlpha = 1 - t; ctx.strokeStyle = pg.color; ctx.lineWidth = 2.2
  ctx.beginPath(); ctx.ellipse(pg.x, pg.y, r, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.ellipse(pg.x, pg.y, r * 0.45, r * 0.225, 0, 0, Math.PI * 2); ctx.stroke()
  ctx.restore()
 }

 // Active Healing Springs on ground
 for (const hs of healSprings) {
  const alpha = Math.min(1, hs.left / 3)
  const wave = (hs.pulse * 0.9) % 1
  ctx.save(); ctx.globalAlpha = 0.24 * alpha
  ctx.fillStyle = '#5cf5e6'
  ctx.beginPath(); ctx.ellipse(hs.x, hs.y, 92, 46, 0, 0, Math.PI * 2); ctx.fill()
  ctx.globalAlpha = 0.85 * alpha
  ctx.strokeStyle = '#9efff5'; ctx.lineWidth = 2.2
  ctx.beginPath(); ctx.ellipse(hs.x, hs.y, 92, 46, 0, 0, Math.PI * 2); ctx.stroke()
  ctx.globalAlpha = (1 - wave) * 0.8 * alpha
  ctx.strokeStyle = '#ffef99'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.ellipse(hs.x, hs.y, 16 + wave * 76, 8 + wave * 38, 0, 0, Math.PI * 2); ctx.stroke()
  ctx.restore()
 }

 // Visible world rectangle (small margin for outlines, selection diamonds and shadows)
 const viewL = cx - W / 2 / z - 8, viewR = cx + W / 2 / z + 8, viewT = cy - H / 2 / z - 8, viewB = cy + H / 2 / z + 8
 const items = drawList
 items.length = 0; itemCount = 0

 for (const o of objs.values()) {
  const ox = objCenterPx(o), oy = objCenterPy(o)
  // Cheap reject first: no sprite reaches further than 130px sideways / 158px above / 60px below its anchor
  if (ox + 130 < viewL || ox - 130 > viewR || oy + 60 < viewT || oy - 158 > viewB) continue
  if (o.type === 12) {
   const parts = gateParts(TEAM_HUE[o.team], o.axis)
   const xEnd = o.x + o.w, yEnd = o.y + o.h
   // Gate parts share one 124x108 sprite box anchored at (62, 68)
   const sy1 = oy - 68, sy2 = oy + 40
   if (ox + 64 < viewL || ox - 64 > viewR || sy2 < viewT || sy1 > viewB) continue
   const back = newItem(), arch = newItem(), front = newItem()
   back.kind = arch.kind = front.kind = 2
   back.o = arch.o = front.o = o
   back.px = arch.px = front.px = ox; back.py = arch.py = front.py = oy
   back.sx1 = arch.sx1 = front.sx1 = ox - 64; back.sx2 = arch.sx2 = front.sx2 = ox + 64
   back.sy1 = arch.sy1 = front.sy1 = sy1; back.sy2 = arch.sy2 = front.sy2 = sy2
   back.sp = parts.back; arch.sp = parts.arch; front.sp = parts.front
   back.depth = oy - 16; arch.depth = oy + 2; front.depth = oy + 18
   if (o.axis === 0) {
    back.x1 = o.x; back.x2 = o.x + 1; back.y1 = o.y; back.y2 = yEnd
    arch.x1 = o.x + 1; arch.x2 = xEnd - 1; arch.y1 = o.y + 0.55; arch.y2 = yEnd + 0.1
    front.x1 = xEnd - 1; front.x2 = xEnd; front.y1 = o.y; front.y2 = yEnd
   } else {
    back.x1 = o.x; back.x2 = xEnd; back.y1 = o.y; back.y2 = o.y + 1
    arch.x1 = o.x + 0.55; arch.x2 = xEnd + 0.1; arch.y1 = o.y + 1; arch.y2 = yEnd - 1
    front.x1 = o.x; front.x2 = xEnd; front.y1 = yEnd - 1; front.y2 = yEnd
   }
   items.push(back, arch, front)
   continue
  }
  const sp = spriteForObj(o)
  if (ox - sp.ox + sp.w < viewL || ox - sp.ox > viewR || oy - sp.oy + sp.h < viewT || oy - sp.oy > viewB) continue
  const it = newItem()
  it.kind = 0; it.o = o; it.sp = sp
  it.x1 = o.x; it.x2 = o.x + o.w; it.y1 = o.y; it.y2 = o.y + o.h
  it.sx1 = ox - sp.ox; it.sx2 = ox - sp.ox + sp.w
  it.sy1 = oy - sp.oy; it.sy2 = oy - sp.oy + sp.h
  it.depth = oy
  items.push(it)
 }

 if (!editing) {
  for (const u of units) {
   if (u.hp <= 0) continue
   const [gx, gy] = worldToGrid(u.x, u.y)
   const it = newItem()
   it.kind = 1; it.u = u
   it.x1 = gx + 0.25; it.x2 = gx + 0.75; it.y1 = gy + 0.25; it.y2 = gy + 0.75
   it.sx1 = u.x - 20; it.sx2 = u.x + 27
   // Unit sprite + weapon, cargo cube (up to ~40 above), shadow and selection ring all fit in this band
   it.sy1 = u.y - 50; it.sy2 = u.y + 15
   it.depth = u.y
   items.push(it)
  }
 }

 for (const it of sortIso(items)) paintItem(it, now)

 for (const pr of projectiles) {
  const f = Math.min(1, pr.t / pr.dur)
  const x = pr.sx + (pr.tx - pr.sx) * f
  const y = pr.sy + (pr.ty - pr.sy) * f - Math.sin(f * Math.PI) * 26
  const pf = Math.max(0, f - 0.12)
  const px0 = pr.sx + (pr.tx - pr.sx) * pf
  const py0 = pr.sy + (pr.ty - pr.sy) * pf - Math.sin(pf * Math.PI) * 26
  ctx.strokeStyle = pr.color; ctx.lineWidth = 2.4
  ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(x, y); ctx.stroke()
 }
 for (const pt of particles) {
  ctx.save(); ctx.globalAlpha = 1 - pt.age / pt.life
  ctx.fillStyle = pt.color; ctx.fillRect(pt.x - 2.5, pt.y - pt.z - 2.5, 5, 5)
  ctx.restore()
 }

 // Falling Meteor Strikes & impact shockwaves
 for (const m of meteors) {
  const f = Math.min(1, m.t / m.dur)
  const mx = m.sx + (m.tx - m.sx) * f, my = m.sy + (m.ty - m.sy) * f
  ctx.save()
  ctx.strokeStyle = '#ff6238cc'; ctx.lineWidth = 2.4; ctx.setLineDash([6, 4])
  ctx.beginPath(); ctx.ellipse(m.tx, m.ty, 105 * (1 - 0.15 * f), 52 * (1 - 0.15 * f), 0, 0, Math.PI * 2); ctx.stroke()
  ctx.setLineDash([])
  // Glowing meteor trail + blazing core
  const tx0 = m.sx + (m.tx - m.sx) * Math.max(0, f - 0.35), ty0 = m.sy + (m.ty - m.sy) * Math.max(0, f - 0.35)
  ctx.strokeStyle = '#ff9c38aa'; ctx.lineWidth = 11; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.lineTo(mx, my); ctx.stroke()
  ctx.fillStyle = '#ff5722'; ctx.beginPath(); ctx.arc(mx, my, 12, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#fff199'; ctx.beginPath(); ctx.arc(mx, my, 6.5, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
 }
 for (const sw of shockwaves) {
  const f = sw.age / sw.dur
  ctx.save(); ctx.globalAlpha = 1 - f
  ctx.strokeStyle = sw.color; ctx.lineWidth = 5 * (1 - f) + 1.5
  ctx.beginPath(); ctx.ellipse(sw.x, sw.y, sw.maxR * f, sw.maxR * 0.5 * f, 0, 0, Math.PI * 2); ctx.stroke()
  ctx.restore()
 }

 drawRallyFlags()
 buildingPreview()
 ctx.restore()

 if (selecting && start && drag) {
  ctx.fillStyle = '#c2f4ff35'; ctx.fillRect(start.x, start.y, last.x - start.x, last.y - start.y)
  ctx.strokeStyle = 'white'; ctx.lineWidth = 1.5; ctx.strokeRect(start.x, start.y, last.x - start.x, last.y - start.y)
 }
 requestAnimationFrame(draw)
}

function selectText() {
 if (selected.size) {
  hint(navigator.maxTouchPoints
   ? `${selected.size} selected · Tap a target, resource, or open ground`
   : `${selected.size} selected · Right-click to move, gather, attack, or build`)
 } else {
  hint(navigator.maxTouchPoints
   ? 'Select villagers by dragging from one. Drag terrain to pan.'
   : 'Select villagers by dragging. Right-click to command, right/middle-drag to pan.')
 }
}
function box(on: boolean) { boxing = on; $('box').classList.toggle('active', on) }

// Populate Block Key legend
for (const k of ['villager', 'infantry', 'ranged', 'cavalry', 'myth'] as UnitKind[]) {
 const entry = document.createElement('div')
 entry.textContent = `${UNIT_SPECS[k].name} (${UNIT_SPECS[k].role})`
 const icon = document.createElement('img'); icon.alt = ''
 icon.src = unitSprite(k, TEAM_HUE[0]).image.toDataURL()
 entry.prepend(icon); $('legend').append(entry)
}
for (const t of [7, 9, 10, 6, 4, 5, 11, 14, 15, 12, 13]) {
 const entry = document.createElement('div')
 const [fw, fh] = footprint(t)
 entry.textContent = (t === 7 ? 'Wood' : t === 6 ? 'Farm / Food' : names[t]) + ` (${fw}×${fh})`
 const icon = document.createElement('img'); icon.alt = ''
 if (building(t)) icon.src = structure(t, TEAM_HUE[0], t === 13 ? 3 : 0).image.toDataURL()
 else { const [a, b, h] = resourceBox(t, 1); icon.src = resourcePrism(a, b, h, colors[t]).image.toDataURL() }
 entry.prepend(icon); $('legend').append(entry)
}

const brush = $('brush') as HTMLSelectElement
names.forEach((name, i) => { if (i !== 4) brush.add(new Option(name, String(i))) })
brush.add(new Option('Forest grove', '99'))

function commitLayout(next: MapLayout) {
 undo.push(cloneLayout(layout))
 if (undo.length > 60) undo.shift()
 layout = next; loadObjectsFromLayout(layout); ground()
}

function selectedIds() { return [...selected].map(u => u.id) }

function tap(x: number, y: number, shift: boolean, right: boolean, isTouch: boolean) {
 unlockSfx()
 const p = world(x, y)
 const ci = cell(p.x, p.y)

 if (activeGodPower) {
  if (right) { activeGodPower = null; syncHud(true); selectText(); return }
  const power = activeGodPower
  activeGodPower = null
  issueCmd({ t: 'godPower', team: myTeam, power, wx: p.x, wy: p.y })
  return
 }

 if (right && uiMode === 'build') { closeBuild(); selectText(); return }
 if (plan) {
  if (plan.type === 13) {
   if (ci >= 0) {
    issueCmd({ t: 'wallLine', team: myTeam, ids: selectedIds(), cells: [ci] })
    if (!shift) closeBuild()
   }
   return
  }
  if (!isTouch || ci === previewCell) {
   if (ci >= 0) {
    const axis: 0 | 1 = plan.type === 12 ? autoGateAxisAt(ci, myTeam) : 0
    // Client-side immediate validation feedback before dispatching
    const [fw, fh] = footprint(plan.type, axis)
    const [ax, ay] = anchorForFootprint(ci, plan.type, axis)
    if (plan.type === 12 && !gateWallConvertInfo(ax, ay, fw, fh, plan, myTeam).ok) {
     hint('Place Gatehouse onto a straight 5-tile wall segment.'); return
    }
    if (plan.type !== 12 && !footprintOpen(ax, ay, fw, fh)) {
     hint('Choose empty open land.'); return
    }
    issueCmd({ t: 'build', team: myTeam, ids: selectedIds(), planType: plan.type, cell: ci, axis })
    if (!shift) closeBuild()
   }
  } else {
   previewCell = ci
   const axis: 0 | 1 = plan.type === 12 ? autoGateAxisAt(ci, myTeam) : 0
   const [fw, fh] = footprint(plan.type, axis)
   const [ax, ay] = anchorForFootprint(ci, plan.type, axis)
   if (plan.type === 12) {
    const info = gateWallConvertInfo(ax, ay, fw, fh, plan, myTeam)
    hint(info.ok ? `Tap again to convert 5 walls to Gatehouse (${plan.wood}w + ${plan.stone}s)` : 'Place Gatehouse onto a straight 5-tile wall.')
   } else {
    hint(footprintOpen(ax, ay, fw, fh) ? `Tap the same spot again to build ${names[plan.type]}` : 'Choose empty open land.')
   }
  }
  return
 }

 // Rally point when Town Center or Barracks is selected
 if (selectedObjId >= 0 && (right || (isTouch && !selected.size))) {
  const selObj = objs.get(selectedObjId)
  if (selObj && selObj.team === myTeam && (selObj.type === 4 || selObj.type === 14)) {
   const targetObj = objectAt(p.x, p.y)
   if (targetObj && item[targetObj.type]) {
    addPing(objCenterPx(targetObj), objCenterPy(targetObj), '#ffdf38')
    issueCmd({ t: 'rally', team: myTeam, objId: selObj.id, x: objCenterPx(targetObj), y: objCenterPy(targetObj), targetObjId: targetObj.id })
    return
   }
   if (ci >= 0 && walkable(ci, myTeam)) {
    addPing(p.x, p.y, '#64d2ff')
    issueCmd({ t: 'rally', team: myTeam, objId: selObj.id, x: p.x, y: p.y })
    return
   }
  }
 }

 if (editing) {
  if (ci < 0) return
  const gx = X(ci), gy = Y(ci), bVal = +brush.value
  const touchesTC = (ax: number, ay: number, w: number, h: number) => !(ax + w <= TC_X || ax >= TC_X + 5 || ay + h <= TC_Y || ay >= TC_Y + 5)
  const touchesSpawn = (ax: number, ay: number, w: number, h: number) => {
   for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) if (spawnSet.has(idx(ax + dx, ay + dy))) return true
   return false
  }
  const next = cloneLayout(layout)
  if (bVal === 99) {
   for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const tx = gx + dx, ty = gy + dy
    if (!valid(tx, ty) || Math.hypot(dx, dy) > 4.2) continue
    const ti = idx(tx, ty)
    if (next.terrain[ti] !== 0 || spawnSet.has(ti) || touchesTC(tx, ty, 1, 1)) continue
    if (next.objs.some(o => { const [ow, oh] = footprint(o.t, o.a ?? 0); return tx >= o.x && tx < o.x + ow && ty >= o.y && ty < o.y + oh })) continue
    next.objs.push({ t: 7 + ((ti * 13) % 7) % 2, x: tx, y: ty })
   }
   commitLayout(next); hint('Grove planted on grass'); return
  }
  if (bVal < 4) {
   if (touchesTC(gx, gy, 1, 1) || (bVal === 3 && touchesSpawn(gx, gy, 1, 1))) return hint('Keep the town center and starting paths clear.')
   next.terrain[ci] = bVal
   next.objs = next.objs.filter(o => (o.t === 4 && (o.m ?? 0) === 0) || !(gx >= o.x && gx < o.x + footprint(o.t, o.a ?? 0)[0] && gy >= o.y && gy < o.y + footprint(o.t, o.a ?? 0)[1]))
   commitLayout(next); hint(names[bVal] + ' painted · Save to keep this layout'); return
  }
  const edAxis: 0 | 1 = bVal === 12 ? autoGateAxisAt(ci, 0) : 0
  const [fw, fh] = footprint(bVal, edAxis)
  const [ax, ay] = anchorForFootprint(ci, bVal, edAxis)
  if (!valid(ax, ay) || !valid(ax + fw - 1, ay + fh - 1) || touchesTC(ax, ay, fw, fh) || touchesSpawn(ax, ay, fw, fh)) {
   return hint('Keep the town center and starting paths clear.')
  }
  next.objs = next.objs.filter(o => (o.t === 4 && (o.m ?? 0) === 0) || ax + fw <= o.x || ax >= o.x + footprint(o.t, o.a ?? 0)[0] || ay + fh <= o.y || ay >= o.y + footprint(o.t, o.a ?? 0)[1])
  for (let dy = 0; dy < fh; dy++) for (let dx = 0; dx < fw; dx++) if (next.terrain[idx(ax + dx, ay + dy)] === 3) next.terrain[idx(ax + dx, ay + dy)] = 0
  next.objs.push(edAxis ? { t: bVal, x: ax, y: ay, a: edAxis } : { t: bVal, x: ax, y: ay })
  commitLayout(next); hint(names[bVal] + ' placed · Save to keep this layout'); return
 }

 // Select friendly unit on Left-click / Tap (Double-click selects all visible units of same kind)
 if (!right) {
  const friendly = units.filter(u => u.team === myTeam)
  const hitU = friendly.map(u => ({ u, d: Math.hypot(u.x - p.x, u.y - 10 - p.y) })).sort((a, b) => a.d - b.d)[0]
  if (hitU && hitU.d < Math.max(14, 12 / z)) {
   if (uiMode === 'train') closePanels()
   const now = performance.now()
   const isDouble = !isTouch && !shift && now - lastUnitClickTime < 350 && lastUnitClickId === hitU.u.id
   lastUnitClickTime = now; lastUnitClickId = hitU.u.id
   if (isDouble) {
    selected.clear()
    for (const u of friendly) {
     if (u.kind !== hitU.u.kind) continue
     const sx = (u.x - cx) * z + W / 2, sy = (u.y - 10 - cy) * z + H / 2
     if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) selected.add(u)
    }
    selectText(); return
   }
   if (!shift) selected.clear()
   if (shift && selected.has(hitU.u)) selected.delete(hitU.u); else selected.add(hitU.u)
   playSfx('select')
   selectText(); return
  }
 }

 // Enemy unit hit
 const enemyUnits = units.filter(u => isEnemy(myTeam, u.team))
 const hitEnemyU = enemyUnits.map(u => ({ u, d: Math.hypot(u.x - p.x, u.y - 10 - p.y) })).sort((a, b) => a.d - b.d)[0]
 if (hitEnemyU && hitEnemyU.d < Math.max(15, 13 / z)) {
  if ((right || isTouch) && selected.size) {
   addPing(hitEnemyU.u.x, hitEnemyU.u.y, '#ff5c5c')
   issueCmd({ t: 'attackUnit', team: myTeam, ids: selectedIds(), targetId: hitEnemyU.u.id })
   return
  }
  return hint(`${teamLabel(hitEnemyU.u.team)} ${UNIT_SPECS[hitEnemyU.u.kind].name} · ${Math.ceil(hitEnemyU.u.hp)}/${hitEnemyU.u.maxHp} HP`)
 }

 const hitObj = objectAt(p.x, p.y)

 // Left-click on desktop (or tap with nothing selected on touch): select TC/Barracks to train, or inspect/deselect
 if ((!isTouch && !right) || (isTouch && !selected.size && hitObj && hitObj.team === myTeam && (hitObj.type === 4 || hitObj.type === 14) && !hitObj.site)) {
  if (hitObj) {
   selected.clear()
   if (hitObj.team === myTeam && !hitObj.site && (hitObj.type === 4 || hitObj.type === 14)) {
    showTrainMenu(hitObj)
    return hint(`${names[hitObj.type]} · Train units below or right-click to set rally point`)
   }
   closePanels()
   const resource = item[hitObj.type]
   if (hitObj.site) return hint(`${names[hitObj.type]} · Under construction (${Math.round(hitObj.site.progress * 100)}%)`)
   if (resource) {
    const label = (isTreeObj(hitObj) ? ['Shrub', 'Tree', 'Tall tree'][hitObj.tier] : names[hitObj.type]) + ' · ' + (hitObj.type === 6 ? 'Renewable food' : `${hitObj.left} ${resource}`)
    return hint(label)
   }
   const ownerTag = building(hitObj.type) && hitObj.team !== myTeam ? `${teamLabel(hitObj.team)} ` : ''
   return hint(`${ownerTag}${names[hitObj.type]} (${hitObj.w}×${hitObj.h}) · ${Math.ceil(hitObj.hp)}/${hitObj.maxHp} HP`)
  }
  closePanels()
  if (selected.size) { selected.clear(); selectText() }
  return
 }

 // Attack Enemy Building
 if (hitObj && building(hitObj.type) && isEnemy(myTeam, hitObj.team) && selected.size) {
  addPing(objCenterPx(hitObj), objCenterPy(hitObj), '#ff5c5c')
  issueCmd({ t: 'attackObj', team: myTeam, ids: selectedIds(), objId: hitObj.id })
  return
 }

 // Resume friendly construction site
 if (hitObj?.site && hitObj.team === myTeam) {
  addPing(objCenterPx(hitObj), objCenterPy(hitObj), '#ffce70')
  issueCmd({ t: 'resume', team: myTeam, ids: selectedIds(), objId: hitObj.id })
  return
 }

 // Repair damaged allied building
 if (hitObj && building(hitObj.type) && isAlly(myTeam, hitObj.team) && !hitObj.site && hitObj.hp < hitObj.maxHp && hasSelectedVillagers()) {
  addPing(objCenterPx(hitObj), objCenterPy(hitObj), '#ffce70')
  issueCmd({ t: 'repair', team: myTeam, ids: selectedIds(), objId: hitObj.id })
  return
 }

 // Drop off cargo at own TC or Lumber Camp
 if (hitObj && !hitObj.site && hitObj.team === myTeam && (hitObj.type === 4 || hitObj.type === 11) && selected.size) {
  const hasCarrier = [...selected].some(u => u.cargo && (hitObj.type === 4 || u.cargo === 'Wood'))
  if (hasCarrier) {
   addPing(objCenterPx(hitObj), objCenterPy(hitObj), '#64d2ff')
   issueCmd({ t: 'dropOff', team: myTeam, ids: selectedIds(), objId: hitObj.id })
   return
  }
 }

 // Gather resource
 const resource = hitObj ? item[hitObj.type] : ''
 if (hitObj && resource) {
  if (!hasSelectedVillagers()) {
   const label = (isTreeObj(hitObj) ? ['Shrub', 'Tree', 'Tall tree'][hitObj.tier] : names[hitObj.type]) + ' · ' + (hitObj.type === 6 ? 'Renewable food' : `${hitObj.left} ${resource}`)
   return hint(label)
  }
  addPing(objCenterPx(hitObj), objCenterPy(hitObj), resource === 'Gold' ? '#ffdf38' : '#7bff9a')
  issueCmd({ t: 'gather', team: myTeam, ids: selectedIds(), objId: hitObj.id })
  return
 }

 // Move
 if (ci < 0 || !selected.size || !walkable(ci, myTeam)) return
 addPing(p.x, p.y, '#7bff9a')
 playSfx('cmd')
 issueCmd({ t: 'move', team: myTeam, ids: selectedIds(), ci, wx: p.x, wy: p.y })
}

const pointers = new Map<number, { x: number; y: number }>()
function pinch() {
 const [a, b] = Array.from(pointers.values())
 return Math.hypot(a.x - b.x, a.y - b.y)
}

let hoverX = 0, hoverY = 0, hoverPending = false
function updateHoverCursor(clientX: number, clientY: number) {
 hoverPending = false
 if (panning) { canvas.style.cursor = 'grabbing'; return }
 if (plan || boxing || activeGodPower) { canvas.style.cursor = 'crosshair'; return }
 if (editing) { canvas.style.cursor = 'cell'; return }
 const p = world(clientX, clientY)
 if (units.some(u => Math.hypot(u.x - p.x, u.y - 10 - p.y) < Math.max(14, 12 / z))) { canvas.style.cursor = 'pointer'; return }
 const obj = objectAt(p.x, p.y)
 if (obj && ((obj.team === myTeam && (obj.type === 4 || obj.type === 14)) || (selected.size && (obj.site || item[obj.type] || isEnemy(myTeam, obj.team) || obj.type === 11)))) {
  canvas.style.cursor = 'pointer'; return
 }
 canvas.style.cursor = 'default'
}

canvas.oncontextmenu = e => e.preventDefault()
canvas.onmousedown = e => { if (e.button === 1) e.preventDefault() }

canvas.onpointerdown = e => {
 canvas.setPointerCapture(e.pointerId)
 last = { x: e.clientX, y: e.clientY }; pointers.set(e.pointerId, last)
 start = pointers.size === 1 ? last : null; drag = false; downButton = e.button; panning = false

 if (e.button === 1 || e.button === 2) {
  selecting = false
  if (wallDragging) { wallDragging = false; wallLine = [] }
  return
 }
 if (plan?.type === 13 && e.button === 0 && pointers.size === 1) {
  const p = world(e.clientX, e.clientY), ci = cell(p.x, p.y)
  if (ci >= 0) { wallDragging = true; wallStartCell = ci; wallFirstAxis = -1; wallLine = [ci]; selecting = false; return }
 }
 selecting = !plan && !activeGodPower && !editing && e.button === 0 && (boxing || e.pointerType !== 'touch' ||
  units.some(u => u.team === myTeam && Math.hypot((u.x - cx) * z + W / 2 - last.x, (u.y - 10 - cy) * z + H / 2 - last.y) < 22))
}

canvas.onpointermove = e => {
 if (!pointers.has(e.pointerId)) {
  if (e.pointerType !== 'touch') {
   // Coalesce hover hit-testing to once per rendered frame (high-rate mice fire many moves per frame).
   hoverX = e.clientX; hoverY = e.clientY; hoverPending = true
   if (plan) {
    const p = world(e.clientX, e.clientY)
    previewCell = cell(p.x, p.y)
    if (plan.type === 12 && previewCell >= 0) {
     const axis = autoGateAxisAt(previewCell, myTeam)
     const [fw, fh] = footprint(12, axis)
     const [ax, ay] = anchorForFootprint(previewCell, 12, axis)
     const info = gateWallConvertInfo(ax, ay, fw, fh, plan, myTeam)
     if (info.ok) hint(`Convert 5 walls to Gatehouse (${plan.wood} wood + ${plan.stone} stone) — Left-click to build`)
     else hint('Place Gatehouse onto a straight 5-tile wall segment.')
    }
   }
  }
  return
 }
 const prev = pointers.size === 2 ? pinch() : 0
 const p = { x: e.clientX, y: e.clientY }; pointers.set(e.pointerId, p)
 if (prev) { wallDragging = false; wallLine = []; zoom(z * pinch() / prev); return }
 if (!start) return
 if (Math.hypot(p.x - start.x, p.y - start.y) > 5) drag = true

 if (wallDragging && plan?.type === 13) {
  const wp = world(p.x, p.y), ci = cell(wp.x, wp.y)
  if (ci >= 0 && wallStartCell >= 0) {
   if (wallFirstAxis < 0 && ci !== wallStartCell) {
    const adx = Math.abs(X(ci) - X(wallStartCell)), ady = Math.abs(Y(ci) - Y(wallStartCell))
    if (adx !== ady) wallFirstAxis = adx > ady ? 0 : 1
   }
   wallLine = computeWallLine(wallStartCell, ci, wallFirstAxis)
   const buildable = wallLine.filter(c => footprintOpen(X(c), Y(c), 1, 1)).length
   const afford = Math.min(buildable, Math.floor(myStock().Stone / plan.stone))
   hint(`Wall ×${afford} · ${afford * plan.stone} stone${buildable > afford ? ' (stone limit)' : ''} — Release to build`)
  }
  last = p; return
 }

 const canPan = downButton === 1 || downButton === 2 || (e.pointerType === 'touch' && !selecting)
 if (drag && canPan) {
  panning = true; canvas.style.cursor = 'grabbing'
  cx = Math.max(-960, Math.min(960, cx - (p.x - last.x) / z))
  cy = Math.max(-510, Math.min(510, cy - (p.y - last.y) / z))
 }
 last = p
}

canvas.onpointercancel = e => { pointers.delete(e.pointerId); start = null; wallDragging = false; wallLine = []; panning = false }

canvas.onpointerup = e => {
 pointers.delete(e.pointerId)
 panning = false
 if (wallDragging && plan?.type === 13) {
  const line = wallLine.slice()
  wallDragging = false; wallStartCell = -1; wallLine = []; wallFirstAxis = -1
  if (e.button === 0 && line.length) {
   issueCmd({ t: 'wallLine', team: myTeam, ids: selectedIds(), cells: line })
   if (!e.shiftKey) closeBuild()
  }
  start = null; updateHoverCursor(e.clientX, e.clientY); return
 }
 if (!start) return
 if (selecting && drag) {
  if (uiMode === 'train') closePanels()
  if (!e.shiftKey) selected.clear()
  for (const u of units) {
   if (u.team !== myTeam) continue
   const sx = (u.x - cx) * z + W / 2, sy = (u.y - 10 - cy) * z + H / 2
   if (sx >= Math.min(start.x, last.x) - 6 * z && sx <= Math.max(start.x, last.x) + 6 * z &&
       sy >= Math.min(start.y, last.y) - 10 * z && sy <= Math.max(start.y, last.y) + 10 * z) selected.add(u)
  }
  selectText(); box(false)
 } else if (!drag && e.button !== 1) {
  tap(e.clientX, e.clientY, e.shiftKey, e.button === 2, e.pointerType === 'touch')
 }
 start = null; updateHoverCursor(e.clientX, e.clientY)
}

canvas.onwheel = e => {
 e.preventDefault()
 if (e.shiftKey && plan?.type === 12) { gateAxis = gateAxis ? 0 : 1; manualGateAxis = true; openBuildMenu(); return }
 zoom(z * Math.exp(-0.001 * e.deltaY), e.clientX, e.clientY)
}

// ============================================================
// LAN MULTIPLAYER LOBBY & SSE CONNECTION
// ============================================================
const nameInput = $('playerName') as HTMLInputElement
const modeSelect = $('mpMode') as HTMLSelectElement
const mapSelect = $('mpMap') as HTMLSelectElement
try { nameInput.value = localStorage.oliveBayName || '' } catch { }

function renderLobby(l: LobbyState) {
 mpLobby = l
 const isHost = l.hostPid === mpPid
 $('lanBox').textContent = l.lanUrls.length
  ? 'Share on home Wi-Fi: ' + l.lanUrls.join('  ·  ')
  : 'Open on this computer: ' + location.origin
 $('lobbyStatus').textContent = isHost
  ? 'You are the Host — pick a mode & map, then press Start Match!'
  : 'Waiting for the Host to start the match… (click any open color to switch)'
 modeSelect.value = l.mode; modeSelect.disabled = !isHost
 mapSelect.value = l.mapName; mapSelect.disabled = !isHost
 $('startMpBtn').hidden = !isHost

 const seatsEl = $('seats')
 seatsEl.replaceChildren()
 for (const s of l.seats) {
  const row = document.createElement('div')
  const isMe = s.pid === mpPid
  row.className = 'seat' + (isMe ? ' mine' : '')
  const sw = document.createElement('span')
  sw.className = 'swatch'; sw.style.background = TEAM_CSS[s.team]
  const info = document.createElement('div'); info.className = 'seat-info'
  const nm = document.createElement('div'); nm.className = 'seat-name'
  const sub = document.createElement('div'); sub.className = 'seat-sub'
  if (s.kind === 'human') {
   nm.textContent = (s.name || TEAM_NAME[s.team]) + (isMe ? ' (You)' : '')
   sub.textContent = (s.pid === l.hostPid ? 'Host · ' : '') + TEAM_NAME[s.team] + (l.mode === 'coop' ? ' · Ally' : '')
  } else if (s.kind === 'ai') {
   nm.textContent = `${TEAM_NAME[s.team]} AI`
   sub.textContent = l.mode === 'coop' ? 'Computer Enemy' : 'Computer Bot'
  } else {
   nm.textContent = `Open (${TEAM_NAME[s.team]})`
   sub.textContent = 'Empty seat'
  }
  info.append(nm, sub)
  row.append(sw, info)

  if (s.kind !== 'human' && l.state === 'lobby') {
   const pickBtn = document.createElement('button')
   pickBtn.textContent = 'Join'
   pickBtn.onclick = () => lobbyAction({ action: 'pickSeat', team: s.team })
   row.append(pickBtn)
   if (isHost) {
    const aiBtn = document.createElement('button')
    aiBtn.textContent = s.kind === 'ai' ? 'Clear' : '+ AI'
    aiBtn.onclick = () => lobbyAction({ action: 'toggleAI', team: s.team })
    row.append(aiBtn)
   }
  }
  seatsEl.append(row)
 }
}

async function lobbyAction(payload: Record<string, unknown>) {
 if (!mpPid) return
 await fetch('/api/lobby', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ room: mpRoom, pid: mpPid, ...payload })
 }).catch(() => { })
}

async function openLobby() {
 $('lobby').hidden = false
 if (mpPid && mpEventSource) {
  if (mpLobby) renderLobby(mpLobby)
  return
 }
 const playerName = nameInput.value.trim() || `Player ${Math.floor(Math.random() * 90 + 10)}`
 nameInput.value = playerName
 try { localStorage.oliveBayName = playerName } catch { }

 try {
  const res = await fetch('/api/join', {
   method: 'POST', headers: { 'Content-Type': 'application/json' },
   body: JSON.stringify({ room: mpRoom, name: playerName })
  })
  const data = await res.json()
  if (!res.ok) { $('lobbyStatus').textContent = data.error || 'Could not join lobby.'; return }
  mpPid = data.pid
  renderLobby(data.lobby)

  mpEventSource = new EventSource(`/events?room=${encodeURIComponent(mpRoom)}&pid=${encodeURIComponent(mpPid!)}`)
  mpEventSource.onmessage = ev => {
   const msg = JSON.parse(ev.data)
   if (msg.type === 'lobby') {
    renderLobby(msg.lobby)
    if (msg.lobby.state === 'lobby' && inMultiplayer) {
     inMultiplayer = false
     $('banner').hidden = true
     $('lobby').hidden = false
    }
   } else if (msg.type === 'start') {
    startMultiplayerMatch(msg.match)
   } else if (msg.type === 'turn' && inMultiplayer) {
    mpTick = msg.tick
    for (const c of msg.cmds as GameCmd[]) applyCmd(c)
    // Two deterministic 40ms simulation steps per 80ms server turn
    simStep(0.04)
    simStep(0.04)
   }
  }
 } catch {
  $('lobbyStatus').textContent = 'Online GitHub Pages runs Solo Skirmish (0–5 AI) right in your browser. For LAN Multiplayer, run node software/world/serve.cjs on your home Wi-Fi.'
  $('lanBox').textContent = 'Local LAN server not detected at ' + location.origin
 }
}

async function leaveLobby(backToSolo = true) {
 const pid = mpPid
 mpPid = null
 if (mpEventSource) { mpEventSource.close(); mpEventSource = null }
 if (pid) {
  fetch('/api/leave', {
   method: 'POST', headers: { 'Content-Type': 'application/json' },
   body: JSON.stringify({ room: mpRoom, pid })
  }).catch(() => { })
 }
 $('lobby').hidden = true
 if (backToSolo) reset()
}

nameInput.onchange = () => {
 try { localStorage.oliveBayName = nameInput.value.trim() } catch { }
 lobbyAction({ action: 'name', name: nameInput.value.trim() })
}
modeSelect.onchange = () => lobbyAction({ action: 'mode', mode: modeSelect.value })
mapSelect.onchange = () => lobbyAction({ action: 'map', mapName: mapSelect.value })

$('startMpBtn').onclick = async () => {
 if (!mpPid) return
 let customLayout: MapLayout | null = null
 if (mapSelect.value === 'custom') {
  try { customLayout = decode(localStorage.oliveBayV3) } catch { customLayout = layout }
 }
 await fetch('/api/start', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ room: mpRoom, pid: mpPid, customLayout })
 }).catch(() => { })
}

// ============================================================
// SOLO SKIRMISH SETUP MODAL (0-5 AI ENEMIES WITH STYLES)
// ============================================================
const soloMapSelect = $('soloMap') as HTMLSelectElement
const soloDipSelect = $('soloDip') as HTMLSelectElement
let draftSolo: SoloConfig = { ...soloConfig, styles: soloConfig.styles.slice() }

function renderSoloModal() {
 // Highlight active enemy count button (0-5)
 $('soloCountBar').querySelectorAll<HTMLButtonElement>('.count-btn').forEach(btn => {
  btn.classList.toggle('active', Number(btn.dataset.n) === draftSolo.enemyCount)
 })

 // Olive Bay Classic & Custom only hold 0-1 enemy cleanly; auto-select Six Shores for 2-5 enemies
 const needRing = draftSolo.enemyCount > 1
 for (const opt of Array.from(soloMapSelect.options)) {
  if (opt.value !== 'six_shores') opt.disabled = needRing
 }
 if (needRing && draftSolo.mapName !== 'six_shores') draftSolo.mapName = 'six_shores'
 soloMapSelect.value = draftSolo.mapName
 soloDipSelect.value = draftSolo.diplomacy
 soloDipSelect.hidden = draftSolo.enemyCount < 2
 $('randAiBtn').hidden = draftSolo.enemyCount === 0

 const list = $('soloEnemies')
 list.replaceChildren()
 if (draftSolo.enemyCount === 0) {
  const note = document.createElement('div')
  note.className = 'sandbox-note'
  note.textContent = 'Peaceful Sandbox — No enemy bases or raids. Build, farm, wall up, and clear forests at your own pace.'
  list.append(note)
  return
 }

 for (let i = 0; i < draftSolo.enemyCount; i++) {
  const team = (i + 1) as Team
  const style = draftSolo.styles[i] ?? AI_STYLE_ORDER[i % AI_STYLE_ORDER.length]
  const spec = AI_STYLES[style]

  const row = document.createElement('div')
  row.className = 'ai-row'
  const sw = document.createElement('span')
  sw.className = 'swatch'; sw.style.background = TEAM_CSS[team]
  const meta = document.createElement('div'); meta.className = 'ai-meta'
  const title = document.createElement('div'); title.className = 'ai-title'
  title.textContent = `${TEAM_NAME[team]} AI`
  const desc = document.createElement('div'); desc.className = 'ai-desc'
  desc.textContent = spec.desc
  meta.append(title, desc)

  const sel = document.createElement('select')
  sel.dataset.aiIndex = String(i)
  sel.setAttribute('aria-label', `${TEAM_NAME[team]} AI style`)
  for (const key of AI_STYLE_ORDER) {
   const s = AI_STYLES[key]
   sel.add(new Option(s.name, key, false, key === style))
  }
  sel.onchange = () => {
   const nextStyle = sel.value as AiStyle
   draftSolo.styles[i] = nextStyle
   desc.textContent = AI_STYLES[nextStyle].desc
  }

  row.append(sw, meta, sel)
  list.append(row)
 }
}

function openSoloModal() {
 draftSolo = { ...soloConfig, styles: soloConfig.styles.slice() }
 $('banner').hidden = true
 $('lobby').hidden = true
 $('soloModal').hidden = false
 renderSoloModal()
}

$('soloCountBar').querySelectorAll<HTMLButtonElement>('.count-btn').forEach(btn => {
 btn.onclick = () => {
  draftSolo.enemyCount = Number(btn.dataset.n)
  renderSoloModal()
 }
})
soloMapSelect.onchange = () => { draftSolo.mapName = soloMapSelect.value as SoloConfig['mapName'] }
soloDipSelect.onchange = () => { draftSolo.diplomacy = soloDipSelect.value as SoloConfig['diplomacy'] }
$('randAiBtn').onclick = () => {
 for (let i = 0; i < 5; i++) {
  draftSolo.styles[i] = AI_STYLE_ORDER[Math.floor(Math.random() * AI_STYLE_ORDER.length)]
 }
 renderSoloModal()
}
$('cancelSoloBtn').onclick = () => { $('soloModal').hidden = true }
$('startSoloBtn').onclick = () => {
 if (mpPid) leaveLobby(false)
 startSoloMatch(draftSolo)
}
$('soloBtn').onclick = () => openSoloModal()
$('bannerSetupBtn').onclick = () => openSoloModal()

$('leaveMpBtn').onclick = () => leaveLobby(true)
$('mpBtn').onclick = () => openLobby()

// AoM-style top bar villager & resource management clicks
$('idleFlag').onclick = e => cycleVillagers('idle', e.shiftKey)
$('idleFlag').oncontextmenu = e => { e.preventDefault(); cycleVillagers('idle', true) }
$('buildChip').onclick = e => cycleVillagers('build', e.shiftKey)
$('buildChip').oncontextmenu = e => { e.preventDefault(); cycleVillagers('build', true) }
for (const k of RES_KEYS) {
 const chip = $('res_' + k)
 chip.onclick = e => cycleVillagers(k, e.shiftKey)
 chip.oncontextmenu = e => { e.preventDefault(); cycleVillagers(k, true) }
}
const jumpToMyTC = () => {
 home()
 const tc = objs.get(tcByTeam[myTeam])
 if (tc && !editing && !tc.site) {
  selected.clear(); showTrainMenu(tc)
  hint(`Town Center (${AGE_NAME[teamAge[myTeam]]}) · Train units or advance Age below`)
 }
}
$('popChip').onclick = jumpToMyTC
$('ageBadge').onclick = jumpToMyTC

const updateMuteBtn = () => { $('muteBtn').textContent = isMuted() ? '🔇' : '🔊' }
updateMuteBtn()
$('muteBtn').onclick = () => { toggleMute(); updateMuteBtn() }

$('gpHeal').onclick = () => {
 unlockSfx()
 if (teamAge[myTeam] < 2) return
 if (gpCooldown[myTeam].heal > 0) return hint(`Healing Spring recharging (${Math.ceil(gpCooldown[myTeam].heal)}s).`)
 closeBuild()
 activeGodPower = activeGodPower === 'heal' ? null : 'heal'
 syncHud(true)
 hint(activeGodPower ? 'Healing Spring · Click anywhere on the map to summon (right-click or Esc to cancel)' : 'God Power cancelled')
}
$('gpMeteor').onclick = () => {
 unlockSfx()
 if (teamAge[myTeam] < 3) return
 if (gpCooldown[myTeam].meteor > 0) return hint(`Meteor Strike recharging (${Math.ceil(gpCooldown[myTeam].meteor)}s).`)
 closeBuild()
 activeGodPower = activeGodPower === 'meteor' ? null : 'meteor'
 syncHud(true)
 hint(activeGodPower ? 'Meteor Strike · Click an enemy base or army to strike! (right-click or Esc to cancel)' : 'God Power cancelled')
}

$('plus').onclick = () => zoom(z * 1.25)
$('minus').onclick = () => zoom(z / 1.25)
$('home').onclick = home
$('box').onclick = () => { box(!boxing); hint(boxing ? 'Drag around units' : 'Drag on open terrain to pan') }
$('all').onclick = () => { if (uiMode === 'train') closePanels(); units.filter(u => u.team === myTeam).forEach(u => selected.add(u)); box(false); selectText() }
$('clear').onclick = () => { selected.clear(); closePanels(); box(false); selectText() }
$('restartBtn').onclick = () => {
 if (inMultiplayer) {
  $('banner').hidden = true
  if (mpLobby?.hostPid === mpPid) lobbyAction({ action: 'resetLobby' })
  else $('lobby').hidden = false
 } else if (inSoloCustom) {
  startSoloMatch(soloConfig)
 } else reset()
}
$('edit').onclick = () => {
 if (!editing && (constructed || Object.values(myStock()).some(Boolean) || units.some(u => u.team === myTeam && u.goalObj >= 0)) &&
  !confirm('Editing resets resources and removes buildings added during play. Continue?')) return
 editing = !editing; box(false); $('edit').textContent = editing ? 'Play map' : 'Map editor'
 $('editbar').hidden = !editing; $('play').hidden = editing; reset()
}
$('undo').onclick = () => { if (undo.length) { layout = undo.pop()!; loadObjectsFromLayout(layout); ground(); hint('Undone') } }
$('save').onclick = () => { try { localStorage.oliveBayV3 = JSON.stringify(layout); hint('Saved on this browser') } catch { hint('Storage unavailable. Export a copy.') } }
$('reset').onclick = () => { commitLayout(original()); hint('Original layout · Undo to restore') }
$('exportMap').onclick = () => {
 const a = document.createElement('a')
 a.href = URL.createObjectURL(new Blob([JSON.stringify(layout)], { type: 'application/json' }))
 a.download = 'olive-bay.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
const file = $('upload') as HTMLInputElement
file.onchange = async () => {
 try { const f = file.files![0]; if (f.size > 200000) throw Error(); commitLayout(decode(await f.text())); hint('Imported · Save to keep') }
 catch { hint('Invalid Olive Bay map') }
 file.value = ''
}

// Read-only inspection helper for Playwright verification tests
;(window as unknown as Record<string, unknown>).__oliveBay = {
 get stats() { return { ...myStock() } },
 get allStocks() { return stocks.map(s => ({ ...s })) },
 get age() { return teamAge[myTeam] },
 get gpCooldown() { return { ...gpCooldown[myTeam] } },
 get muted() { return isMuted() },
 get villagerCounts() { return getVillagerCounts() },
 get pop() { return { used: popUsed(myTeam), cap: popCap(myTeam) } },
 get myTeam() { return myTeam },
 get inMultiplayer() { return inMultiplayer },
 get mpTick() { return mpTick },
 get gridSize() { return N },
 get gameOver() { return gameOver },
 get seats() { return seats.map(s => ({ ...s })) },
 get aiTimers() { return aiTimers.slice() },
 get aiWaves() { return aiWaves.slice() },
 get objects() {
  return [...objs.values()].map(o => ({
   id: o.id, type: o.type, team: o.team, name: names[o.type], x: o.x, y: o.y, w: o.w, h: o.h, axis: o.axis,
   left: o.left, maxLeft: o.maxLeft, hp: o.hp, maxHp: o.maxHp, site: !!o.site, queue: o.queue.slice(), autoQueue: o.autoQueue.slice(),
   sx: (objCenterPx(o) - cx) * z + W / 2,
   sy: (objCenterPy(o) - cy) * z + H / 2,
   wallMask: o.type === 13 ? wallMask(o.x, o.y, o.team) : 0,
   renderH: !building(o.type) ? Math.max(3, resourceBox(o.type, o.tier)[2] * (0.14 + 0.86 * (o.left / o.maxLeft))) : 0,
   renderBase: !building(o.type) ? resourceBox(o.type, o.tier).slice(0, 2) : [o.w * CELL, o.h * CELL]
  }))
 },
 get workers() {
  return units.filter(u => u.team === myTeam && u.kind === 'villager').map(u => ({
   id: u.id, x: u.x, y: u.y, hp: u.hp, maxHp: u.maxHp, cargo: u.cargo, selected: selected.has(u),
   sx: (u.x - cx) * z + W / 2, sy: (u.y - 10 - cy) * z + H / 2
  }))
 },
 get units() {
  return units.map(u => ({
   id: u.id, team: u.team, kind: u.kind, x: u.x, y: u.y, hp: u.hp, maxHp: u.maxHp,
   cargo: u.cargo, selected: selected.has(u),
   sx: (u.x - cx) * z + W / 2, sy: (u.y - 10 - cy) * z + H / 2
  }))
 },
 cellToScreen(gx: number, gy: number) {
  return { x: (gxToPx(gx, gy) - cx) * z + W / 2, y: (gyToPy(gx, gy) - cy) * z + H / 2 }
 },
 focusCell(gx: number, gy: number) { cx = gxToPx(gx, gy); cy = gyToPy(gx, gy) }
}

window.onresize = resize
$('box').hidden = navigator.maxTouchPoints === 0
resize(); reset(); requestAnimationFrame(draw)
if (new URLSearchParams(location.search).has('lobby')) openLobby()

export {}
