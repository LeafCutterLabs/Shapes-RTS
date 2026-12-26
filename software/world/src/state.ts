// Everything that makes up a running match. Simulation modules read and change it; rendering reads it.
// LAN play is deterministic lockstep: each device simulates the match itself from the same commands.
// So simulation code must not use Math.random, the clock, or anything about the local player
// to decide what happens. Use nextRand() for gameplay randomness.
import {
 AGE_SPEC, AI_STYLES, building, buildingLevelHpMult, buildingMaxHp, EASY_DAMAGE, footprint, GOD_POWER_ORDER, HERD_SPECS, housePopBonus, isSiegeKind, isTreeType, item, MAX_POP, names, resourceCapacity, SIEGE_TOWER_SPECS, T,
 TEAM_NAME, TEAMS, TOWER_SPECS, treeNames, UNIT_SPECS
} from './config'
import type { AbilityUpgrade, AiLevel, AiStyle, Axis, GodPower, NextAge, Plan, ProjectileKind, Resource, Team, TechId, TowerSpec, UnitKind } from './config'
import { emit } from './events'
import { capacity, N, gxToPx, gyToPy, idx, px, py } from './grid'
import { sourceIndex } from './mirror'
import type { MapLayout } from './maps'
import type { Sprite } from './sprites'

export interface SeatInfo { team: Team; kind: 'empty' | 'human' | 'ai'; pid: string | null; name: string; allyGroup: number; aiStyle?: AiStyle; aiLevel?: AiLevel }

export interface WorldObj {
 id: number; type: number; team: Team
 x: number; y: number; w: number; h: number; axis: Axis
 cx: number; cy: number                        // center in world pixels
 tier: number; left: number; maxLeft: number; growing?: boolean   // resources only
 hp: number; maxHp: number; flash: number; fireCd: number; oilCd?: number
 level: number
 site?: { plan: Plan; progress: number }       // present while under construction
 queue: UnitKind[]; trainProg: number; autoQueue: UnitKind[]; autoIdx: number
 rally?: { x: number; y: number; objId?: number; resource?: Resource }
 targetObj?: number; targetUnit?: number       // manual focus-fire target for defensive buildings
 ageUp?: { target: NextAge; prog: number }
 upgrade?: { target: number; prog: number }
 towerSpec?: TowerSpec; specProg?: { target: TowerSpec; prog: number }
 relicKind?: number                            // for T.RELIC (0..3)
 frozenLeft?: number                           // Frost Nova freeze timer on defensive buildings
 tempLeft?: number                             // Stone Ring temporary wall lifetime
 // Render-only caches.
 spr?: Sprite; sprKey?: number; wallMask?: number; wallVersion?: number
}
export type Stance = 'aggressive' | 'defensive' | 'stand'
export type Facing = 0 | 1 | 2 | 3 // 0=SE (+X), 1=SW (+Y), 2=NW (-X), 3=NE (-Y)
export interface Unit {
 id: number; team: Team; kind: UnitKind; i: number
 x: number; y: number; dx: number; dy: number; facing: Facing
 route: number[]; goalObj: number; goalAnchor: number; goalHerd: number; seekResource: '' | Resource
 attackUnit: number; attackObj: number; repairObj: number; tendObj: number; attackMoveCell: number
 stance: Stance; guardCell: number; roaming: boolean
 relic: number                                 // -1 if none, else RELIC_SPECS id
 time: number; atkCd: number; oilCd?: number; cargo: '' | Resource; amount: number
 hp: number; maxHp: number; flash: number; frame: number
 stunLeft?: number; slowLeft?: number; illusionLeft?: number
 shown: { x: number; y: number; bob: number }   // where it is drawn; see smooth.ts
}
export interface Herd {
 id: number; kind: number; owner: -1 | Team; i: number
 x: number; y: number; dx: number; dy: number
 route: number[]; food: number; maxFood: number
 fattening: boolean; wanderCd: number; frame: number
 shown: { x: number; y: number; bob: number }
}
export interface Projectile {
 sx: number; sy: number; tx: number; ty: number; t: number; dur: number
 dmg: number; team: Team; bonusVs?: UnitKind; targetUnit: number; targetObj: number; color: string
 kind?: ProjectileKind; splash?: number; buildingMult?: number
}

// ---------------------------------------------------------------- Match state
export const game = {
 watching: false, watchSpeed: 1,
 myTeam: 0 as Team,
 mode: 'classic' as 'classic' | 'solo' | 'lan',
 editing: false,
 over: '' as '' | 'victory' | 'defeat',
 built: false,          // anything constructed since the match began
 terrain: new Uint8Array(capacity),
 players: undefined as MapLayout['players'],
 heights: undefined as number[] | undefined,
 seats: [] as SeatInfo[],
 /** Goes up whenever something that can block movement changes. Caches compare against it. */
 mapVersion: 0
}

export const objs = new Map<number, WorldObj>()
/** The subset of `objs` that are buildings, in the same order. Skips the ~1000 trees. */
export const buildings = new Map<number, WorldObj>()
/** Planted trees currently growing toward full Tall Tree maturity. */
export const growingTrees = new Set<WorldObj>()
/** Object id covering each cell, or -1. */
export const occ = new Int32Array(capacity).fill(-1)
export const tcByTeam: number[] = TEAMS.map(() => -1)
export const units: Unit[] = []
export const unitById = new Map<number, Unit>()
export const herds: Herd[] = []
export const herdById = new Map<number, Herd>()
export const projectiles: Projectile[] = []
export const healSprings: { x: number; y: number; team: Team; left: number; pulse: number; radius: number; rate: number }[] = []
export const meteors: { sx: number; sy: number; tx: number; ty: number; t: number; dur: number; team: Team; radius: number; buildingRadius: number; unitDmg: number; buildingDmg: number }[] = []
export type PowerZoneKind = 'mist' | 'skyeye' | 'harvest' | 'aegis' | 'warcry'
export interface PowerZone { kind: PowerZoneKind; x: number; y: number; team: Team; left: number; dur: number; pulse: number; radius: number }
export interface PowerTrap { kind: 'quicksand' | 'shock'; x: number; y: number; team: Team; radius: number; triggered: boolean; left: number; pulse: number; power: number }
export interface Tornado { x: number; y: number; vx: number; vy: number; team: Team; left: number; radius: number; dps: number; bldgDps: number; pulse: number; turnCd: number }
export interface LightningStorm { x: number; y: number; team: Team; left: number; radius: number; boltCd: number; dmg: number; pulse: number }
export interface LightningBolt { x: number; y: number; age: number; dur: number; seed: number }
export const powerZones: PowerZone[] = []
export const powerTraps: PowerTrap[] = []
export const tornadoes: Tornado[] = []
export const lightningStorms: LightningStorm[] = []
export const lightningBolts: LightningBolt[] = []
export const stocks: Record<Resource, number>[] = TEAMS.map(() => ({ Food: 0, Wood: 0, Stone: 0, Gold: 0, Favor: 0 }))
export const favorAcc: number[] = TEAMS.map(() => 0)
export const teamAge: number[] = TEAMS.map(() => 1)
export const teamRelics: number[][] = TEAMS.map(() => [])
const emptyCooldowns = () => Object.fromEntries(GOD_POWER_ORDER.map(k => [k, 0])) as Record<GodPower, number>
export const gpCooldown: Record<GodPower, number>[] = TEAMS.map(emptyCooldowns)
export const teamAbilities: Record<AbilityUpgrade, number>[] = TEAMS.map(() => ({ cooldown: 0, heal: 0, meteor: 0, mastery: 0 }))
const emptyTechs = (): Record<TechId, boolean> => ({
 longSight: false, economyTools: false, plow: false,
 copperWeapons: false, copperArmor: false, masonry: false, divineFavor: false, siegeEngineers: false
})
export const teamTechs: Record<TechId, boolean>[] = TEAMS.map(emptyTechs)
export const hasTech = (team: Team, id: TechId) => teamTechs[team][id]
export const SCOUT_STEP = 4
export let SCOUT_N = 18
export const teamScouted: Uint16Array[] = TEAMS.map(() => new Uint16Array(capacity / SCOUT_STEP ** 2))
const scoutTick: number[] = TEAMS.map(() => 0)
export function markScouted(team: Team, gx: number, gy: number) {
 const sx = Math.floor(gx / SCOUT_STEP), sy = Math.floor(gy / SCOUT_STEP)
 const stamp = ++scoutTick[team] & 0xffff || 1
 const grid = teamScouted[team]
 for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
  const nx = sx + dx, ny = sy + dy
  if (nx >= 0 && nx < SCOUT_N && ny >= 0 && ny < SCOUT_N) grid[ny * SCOUT_N + nx] = stamp
 }
}
export const teamSiegeTowerSpec: ('' | TowerSpec)[] = TEAMS.map(() => '')

let nextObjId = 1, nextUnitId = 1, nextHerdId = 1

// ---------------------------------------------------------------- Deterministic random numbers
let rngState = 1337
export function seedRng(s: number) { rngState = (s >>> 0) || 1 }
export function nextRand() {
 rngState = (rngState + 0x6d2b79f5) >>> 0
 let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState)
 t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
 return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// ---------------------------------------------------------------- Teams
const allyGroup = (t: Team) => game.seats[t]?.allyGroup ?? t
export const isAlly = (a: Team, b: Team) => allyGroup(a) === allyGroup(b)
export const isEnemy = (a: Team, b: Team) => allyGroup(a) !== allyGroup(b)
export const teamLabel = (t: Team) => {
 const s = game.seats[t]
 return s?.kind === 'ai' && s.aiStyle ? `${TEAM_NAME[t]} (${AI_STYLES[s.aiStyle].name})` : TEAM_NAME[t]
}
export const myStock = () => stocks[game.myTeam]
export function townCenters(t: Team, finishedOnly = false): WorldObj[] {
 const list: WorldObj[] = []
 for (const o of buildings.values()) if (o.type === T.TOWN_CENTER && o.team === t && (!finishedOnly || !o.site)) list.push(o)
 return list
}
export function townCenter(t: Team) {
 const primary = objs.get(tcByTeam[t])
 if (primary && primary.type === T.TOWN_CENTER && primary.team === t) return primary
 const fallback = townCenters(t, true)[0] ?? townCenters(t)[0]
 if (fallback) tcByTeam[t] = fallback.id
 return fallback
}

export const relicCount = (team: Team, kind: number) => teamRelics[team].filter(r => r === kind).length
export const relicVisionBonus = (team: Team) => 2 * relicCount(team, 0)
export const relicGatherMult = (team: Team) => 1 + 0.15 * relicCount(team, 2)
export const relicTowerMult = (team: Team) => 1 + 0.2 * relicCount(team, 3)

const ageMult = (team: Team, key: 'dmgMult' | 'hpMult') => teamAge[team] >= 2 ? AGE_SPEC[teamAge[team] as NextAge][key] : 1
/** Damage dealt by a team's soldiers and arrows. Easy computer players hit softly. */
export const damageMult = (team: Team) => ageMult(team, 'dmgMult') * (1 + 0.15 * relicCount(team, 1)) * (game.seats[team]?.kind === 'ai' && game.seats[team].aiLevel === 'easy' ? EASY_DAMAGE : 1)
export const unitDamageMult = (team: Team, kind: UnitKind) => {
 const base = damageMult(team) * (
  kind === 'myth' ? (hasTech(team, 'divineFavor') ? 1.2 : 1)
   : isSiegeKind(kind) ? (hasTech(team, 'siegeEngineers') ? 1.25 : 1)
   : kind !== 'villager' && hasTech(team, 'copperWeapons') ? 1.2 : 1
 )
 const stSpec = kind === 'siege_tower' ? teamSiegeTowerSpec[team] : ''
 return base * (stSpec ? SIEGE_TOWER_SPECS[stSpec].dmgMult : 1)
}
export const unitRange = (team: Team, kind: UnitKind) => {
 const stSpec = kind === 'siege_tower' ? teamSiegeTowerSpec[team] : ''
 return UNIT_SPECS[kind].range + (isSiegeKind(kind) && hasTech(team, 'siegeEngineers') ? 1.5 : 0) + (stSpec ? SIEGE_TOWER_SPECS[stSpec].rangeAdd : 0)
}
export const ageHpMult = (team: Team) => ageMult(team, 'hpMult')
export const unitHpMult = (team: Team, kind: UnitKind) =>
 kind === 'villager' ? 1 : ageHpMult(team) * (kind === 'myth' ? (hasTech(team, 'divineFavor') ? 1.2 : 1) : hasTech(team, 'copperArmor') ? 1.2 : 1)
export const buildingEffectiveMaxHp = (type: number, team: Team, level: number, towerSpec?: TowerSpec) =>
 Math.round(buildingMaxHp(type) * ageHpMult(team) * buildingLevelHpMult(type, level) * (hasTech(team, 'masonry') ? 1.3 : 1) * (towerSpec ? TOWER_SPECS[towerSpec].hpMult : 1))
export const techGatherMult = (team: Team, res: Resource) =>
 res === 'Food' ? (hasTech(team, 'plow') ? 1.25 : 1) : (res === 'Wood' || res === 'Stone' || res === 'Gold') && hasTech(team, 'economyTools') ? 1.25 : 1
export const techFavorMult = (team: Team) => hasTech(team, 'divineFavor') ? 1.4 : 1
export const techVisionBonus = (team: Team, buildingType: number) =>
 hasTech(team, 'longSight') ? (buildingType === T.TOWER ? 4 : buildingType === T.TOWN_CENTER ? 2 : 0) : 0

export function addFavor(team: Team, amount: number) {
 favorAcc[team] += amount
 if (favorAcc[team] < 1) return
 const whole = Math.floor(favorAcc[team])
 favorAcc[team] -= whole
 stocks[team].Favor += whole
 if (team === game.myTeam) emit.changed()
}

export const canPay = (team: Team, cost: { food?: number; wood?: number; stone?: number; gold?: number; favor?: number }) => {
 const st = stocks[team]
 return st.Food >= (cost.food ?? 0) && st.Wood >= (cost.wood ?? 0) && st.Stone >= (cost.stone ?? 0) && st.Gold >= (cost.gold ?? 0) && st.Favor >= (cost.favor ?? 0)
}
export const pay = (team: Team, cost: { food?: number; wood?: number; stone?: number; gold?: number; favor?: number }) => {
 const st = stocks[team]
 st.Food -= cost.food ?? 0; st.Wood -= cost.wood ?? 0; st.Stone -= cost.stone ?? 0; st.Gold -= cost.gold ?? 0; st.Favor -= cost.favor ?? 0
}

export function popCap(team: Team) {
 let cap = 0
 for (const o of buildings.values()) {
  if (o.team !== team || o.site) continue
  if (o.type === T.TOWN_CENTER) cap += 10
  else if (o.type === T.HOUSE) cap += housePopBonus(o.level)
 }
 return Math.min(MAX_POP, cap)
}
/** Living units plus everything already queued. */
export function popUsed(team: Team) {
 let used = 0
 for (const u of units) if (u.team === team && !(u.illusionLeft && u.illusionLeft > 0)) used++
 for (const o of buildings.values()) if (o.team === team) used += o.queue.length
 return used
}

// ---------------------------------------------------------------- Buildings and resources
export const isTree = (o: WorldObj | undefined): o is WorldObj => !!o && isTreeType(o.type)

/** "Tall tree · 90 Wood", "Farm · Renewable food". */
export function resourceLabel(o: WorldObj) {
 if (o.site && isTreeType(o.type)) return `Sapling · Planting (${Math.round(o.site.progress * 100)}%)`
 if (o.growing) return `Sapling · Growing (${Math.round(o.left / o.maxLeft * 100)}%) · Right-click with villager to tend`
 const name = isTreeType(o.type) ? treeNames[o.tier] : names[o.type]
 return `${name} · ${o.type === T.FARM ? 'Renewable food' : `${Math.round(o.left)} ${item[o.type]}`}`
}

// Trees get one of three stable heights from their position.
function treeTier(i: number) {
 const n = Math.imul(i + 1, 0x9e3779b1)
 return ((n ^ (n >>> 16)) >>> 0) % 3
}

/** Puts an object on the map. Also used to restore walls when a gate conversion is rejected. */
export function placeObj(o: WorldObj) {
 objs.set(o.id, o)
 if (building(o.type)) buildings.set(o.id, o)
 for (let dy = 0; dy < o.h; dy++) for (let dx = 0; dx < o.w; dx++) occ[idx(o.x + dx, o.y + dy)] = o.id
 game.mapVersion++
}

export function addObj(t: number, x: number, y: number, axis: Axis = 0, team: Team = 0, site?: WorldObj['site']): WorldObj {
 const [w, h] = footprint(t, axis)
 const tier = treeTier(game.players ? sourceIndex(x, y, N, game.players) : idx(x, y)), maxLeft = resourceCapacity(t, tier)
 const maxHp = building(t) ? buildingEffectiveMaxHp(t, team, 1) : 100
 const gx = x + (w - 1) / 2, gy = y + (h - 1) / 2
 const o: WorldObj = {
  id: nextObjId++, type: t, team, x, y, w, h, axis, cx: gxToPx(gx, gy), cy: gyToPy(gx, gy),
  tier, left: maxLeft, maxLeft,
  hp: site ? Math.max(10, Math.round(maxHp * 0.15)) : maxHp, maxHp,
  flash: 0, fireCd: 0, level: 1, site, queue: [], trainProg: 0, autoQueue: [], autoIdx: 0,
  relicKind: t === T.RELIC ? ((x * 13 + y * 29) & 3) : undefined
 }
 placeObj(o)
 if (t === T.TOWN_CENTER && tcByTeam[team] < 0) tcByTeam[team] = o.id
 return o
}

export function removeObj(o: WorldObj) {
 if (!objs.delete(o.id)) return
 buildings.delete(o.id)
 growingTrees.delete(o)
 for (let dy = 0; dy < o.h; dy++) for (let dx = 0; dx < o.w; dx++) {
  const i = idx(o.x + dx, o.y + dy)
  if (occ[i] === o.id) occ[i] = -1
 }
 if (tcByTeam[o.team] === o.id) tcByTeam[o.team] = -1
 game.mapVersion++
 emit.objRemoved(o)
}

// ---------------------------------------------------------------- Units
export function spawnUnit(kind: UnitKind, team: Team, i: number, jitter = true): Unit {
 const hp = Math.round(UNIT_SPECS[kind].hp * unitHpMult(team, kind))
 const id = nextUnitId++
 const x = px(i) + (jitter ? 4 * Math.cos(id * 2.4) : 0), y = py(i) + (jitter ? 2.5 * Math.sin(id * 2.4) : 0)
 const u: Unit = {
  id, team, kind, i, x, y, shown: { x, y, bob: 0 },
  dx: 0, dy: 0, facing: 0, route: [],
  goalObj: -1, goalAnchor: -1, goalHerd: -1, seekResource: '', attackUnit: -1, attackObj: -1, repairObj: -1, tendObj: -1, attackMoveCell: -1,
  stance: 'aggressive', guardCell: -1, roaming: false,
  relic: -1,
  time: 0, atkCd: 0, cargo: '', amount: 0,
  hp, maxHp: hp, flash: 0, frame: 0
 }
 units.push(u); unitById.set(id, u)
 return u
}

export function removeUnit(u: Unit) {
 units.splice(units.indexOf(u), 1)
 unitById.delete(u.id)
 emit.unitDied(u)
}

export function spawnHerd(kind: number, i: number, owner: -1 | Team = -1): Herd {
 const spec = HERD_SPECS[kind] ?? HERD_SPECS[0]
 const id = nextHerdId++
 const x = px(i) + 3.5 * Math.cos(id * 2.1), y = py(i) + 2.0 * Math.sin(id * 2.1)
 const h: Herd = {
  id, kind, owner, i, x, y, dx: 0, dy: 0, route: [],
  food: spec.foodStart, maxFood: spec.foodMax,
  fattening: false, wanderCd: 2 + (id % 5), frame: 0,
  shown: { x, y, bob: 0 }
 }
 herds.push(h); herdById.set(id, h)
 return h
}

export function removeHerd(h: Herd) {
 const at = herds.indexOf(h)
 if (at >= 0) herds.splice(at, 1)
 herdById.delete(h.id)
}

/** Replaces a unit's target. Anything not given is cleared; `goalAnchor` is left for the caller. */
export function setOrder(u: Unit, order: { goalObj?: number; goalHerd?: number; attackUnit?: number; attackObj?: number; repairObj?: number; tendObj?: number; attackMoveCell?: number; roaming?: boolean } = {}) {
 u.goalObj = order.goalObj ?? -1
 u.goalHerd = order.goalHerd ?? -1
 u.attackUnit = order.attackUnit ?? -1
 u.attackObj = order.attackObj ?? -1
 u.repairObj = order.repairObj ?? -1
 u.tendObj = order.tendObj ?? -1
 u.attackMoveCell = order.attackMoveCell ?? -1
 u.roaming = order.roaming ?? false
 u.seekResource = ''
}

export const isMilitary = (u: Unit) => u.kind !== 'villager'
export const isIdleMilitary = (u: Unit) =>
 u.kind !== 'villager' && !u.roaming && u.attackUnit < 0 && u.attackObj < 0 && !u.route.length && u.attackMoveCell < 0 && u.goalObj < 0 && u.relic < 0

export type VillagerTask = Resource | 'build' | 'idle' | 'other'
export function villagerTask(u: Unit): VillagerTask {
 if (u.cargo) return u.cargo
 if (u.repairObj >= 0 && objs.has(u.repairObj)) return 'build'
 if (u.tendObj >= 0 && objs.get(u.tendObj)?.growing) return 'build'
 if (u.goalHerd >= 0 && herdById.has(u.goalHerd)) return 'Food'
 const o = objs.get(u.goalObj)
 if (o?.site) return 'build'
 const resource = o && item[o.type]
 if (resource) return resource
 if (u.goalAnchor >= 0) return 'Wood'
 return u.roaming || u.attackUnit >= 0 || u.attackObj >= 0 || u.route.length || u.seekResource ? 'other' : 'idle'
}

// ---------------------------------------------------------------- Starting over
export function loadObjects(l: MapLayout) {
 SCOUT_N = l.n / SCOUT_STEP
 objs.clear(); buildings.clear(); growingTrees.clear(); occ.fill(-1); tcByTeam.fill(-1); nextObjId = 1
 game.terrain = Uint8Array.from(l.terrain)
 game.players = l.players
 game.heights = l.heights
 game.mapVersion++
 for (const o of l.objs) addObj(o.t, o.x, o.y, o.a ?? 0, o.m ?? 0)
}

export function clearMatch() {
 game.over = ''; game.built = false
 units.length = 0; unitById.clear(); nextUnitId = 1
 herds.length = 0; herdById.clear(); nextHerdId = 1
 projectiles.length = 0; healSprings.length = 0; meteors.length = 0
 powerZones.length = 0; powerTraps.length = 0; tornadoes.length = 0; lightningStorms.length = 0; lightningBolts.length = 0
 teamAge.fill(1)
 favorAcc.fill(0)
 for (const g of teamScouted) g.fill(0)
 scoutTick.fill(0)
 for (const r of teamRelics) r.length = 0
 for (let t = 0; t < gpCooldown.length; t++) gpCooldown[t] = emptyCooldowns()
 for (const ab of teamAbilities) ab.cooldown = ab.heal = ab.meteor = ab.mastery = 0
 for (let t = 0; t < teamTechs.length; t++) teamTechs[t] = emptyTechs()
 teamSiegeTowerSpec.fill('')
 for (const st of stocks) st.Food = st.Wood = st.Stone = st.Gold = st.Favor = 0
}
