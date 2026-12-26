// Computer opponents. They gather, pay for everything and issue the same commands as a player.
import { AGE_SPEC, aiSpec, footprint, isSiegeKind, MAX_POP, planFor, T, UNIT_SPECS } from './config'
import type { AiStyleSpec, GatherResource, NextAge, Team } from './config'
import { applyCmd } from './commands'
import { nearestEnemyWall } from './combat'
import { emit } from './events'
import { CELL, idx, valid } from './grid'
import { cellOf, forestEdge, goCell, goObj } from './paths'
import { footprintOpen } from './placement'
import {
 buildings, canPay, game, gpCooldown, isEnemy, isTree, nextRand, objs, occ, popCap, popUsed, stocks, teamAge, teamLabel,
 townCenter, units, villagerTask
} from './state'
import type { Unit, WorldObj } from './state'

type Counts = Record<GatherResource, number>
const noCounts = (): Counts => ({ Food: 0, Wood: 0, Stone: 0, Gold: 0 })
const GATHER_RESOURCES: GatherResource[] = ['Food', 'Wood', 'Stone', 'Gold']

// Seconds until each team's next economy check, defense check and raid. `planned` is the team it has announced a raid on.
interface Brain { economy: number; defense: number; raid: number; raids: number; trainNext: number; planned: number }
export const brains: Brain[] = Array.from({ length: 6 }, () => ({ economy: 0, defense: 2, raid: 0, raids: 0, trainNext: 0, planned: -1 }))
export function resetAI(firstRaid: (team: Team) => number) {
 brains.forEach((b, t) => Object.assign(b, { economy: 0.8 + t * 0.25, defense: 2, raid: firstRaid(t as Team), raids: 0, trainNext: 0, planned: -1 }))
}

const closest = <V>(list: V[], distance: (v: V) => number): V | undefined => {
 let best: V | undefined, bestD = Infinity
 for (const v of list) { const d = distance(v); if (d < bestD) { bestD = d; best = v } }
 return best
}

// ---------------------------------------------------------------- Gathering
function findResource(team: Team, res: GatherResource, tc: WorldObj): WorldObj | null {
 const x = tc.x + tc.w / 2, y = tc.y + tc.h / 2
 let best: WorldObj | null = null, bestD = res === 'Gold' ? 36 : 30
 for (const o of res === 'Food' ? buildings.values() : objs.values()) {
  if (res === 'Food' ? o.type !== T.FARM || o.team !== team || o.site
   : res === 'Wood' ? !isTree(o)
   : o.type !== (res === 'Stone' ? T.STONE : T.GOLD)) continue
  const d = Math.hypot(o.x + o.w / 2 - x, o.y + o.h / 2 - y)
  if (d < bestD) { bestD = d; best = o }
 }
 return best
}

const GATHER_ORDER: GatherResource[] = ['Food', 'Wood', 'Gold', 'Stone']
/** What to gather. Every village opens the same way (wood, a farm, stone for the Barracks), then follows its style. */
function shares(spec: AiStyleSpec, team: Team, own: WorldObj[]): Counts {
 const has = (type: number) => own.some(o => o.type === type && !o.site)
 if (!has(T.FARM)) return { Food: 0, Wood: 1, Stone: 0, Gold: 0 }
 if (own.some(o => o.type === T.BARRACKS)) return spec.ratios
 return stocks[team].Stone < planFor(T.BARRACKS)!.stone ? { Food: 0.4, Wood: 0.4, Stone: 0.2, Gold: 0 } : { Food: 0.5, Wood: 0.5, Stone: 0, Gold: 0 }
}

/** Sends a villager to whatever is shortest. */
function assignVillager(u: Unit, ratios: Counts, tc: WorldObj, counts: Counts) {
 const total = GATHER_RESOURCES.reduce((n, r) => n + counts[r], 1)
 const shortage = (r: GatherResource) => ratios[r] - counts[r] / total
 for (const res of GATHER_ORDER.slice().sort((a, b) => shortage(b) - shortage(a))) {
  const found = findResource(u.team, res, tc)
  if (!found) continue
  const target = res === 'Wood' ? forestEdge(u, idx(found.x, found.y)) ?? found : found
  if (!goObj(u, target)) continue
  u.goalObj = target.id; u.goalAnchor = res === 'Wood' ? idx(target.x, target.y) : -1
  counts[res]++
  return
 }
}

/** Moves one empty-handed villager at a time from the most crowded job to the most neglected one. */
function rebalance(villagers: Unit[], ratios: Counts, tc: WorldObj, counts: Counts) {
 const workers = GATHER_RESOURCES.reduce((n, r) => n + counts[r], 0)
 const extra = (r: GatherResource) => counts[r] - ratios[r] * workers
 const from = GATHER_RESOURCES.reduce((a, b) => extra(b) > extra(a) ? b : a)
 if (extra(from) < 1 || !GATHER_RESOURCES.some(r => extra(r) <= -1)) return
 const u = villagers.find(v => !v.cargo && villagerTask(v) === from)
 if (!u) return
 counts[from]--
 assignVillager(u, ratios, tc, counts)
}

// ---------------------------------------------------------------- Building
/** Open spot near a building or tree with a 1-cell gap around other buildings, so units never get trapped. */
function findBuildSpot(near: WorldObj, w: number, h: number, towardCenter: boolean): number {
 const tcx = near.x + Math.floor(near.w / 2), tcy = near.y + Math.floor(near.h / 2)
 const crowded = (ax: number, ay: number) => {
  for (let y = ay - 1; y <= ay + h; y++) for (let x = ax - 1; x <= ax + w; x++) if (valid(x, y) && buildings.has(occ[idx(x, y)])) return true
  return false
 }
 let best = -1, bestScore = Infinity
 for (let r = near.w > 1 ? 4 : 1; r <= 14; r++) {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
   if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue
   const gx = tcx + dx, gy = tcy + dy, ax = gx - Math.floor(w / 2), ay = gy - Math.floor(h / 2)
   if (!footprintOpen(ax, ay, w, h) || crowded(ax, ay)) continue
   const score = towardCenter ? Math.hypot(gx - 36, gy - 36) + Math.hypot(dx, dy) * 0.45 : Math.hypot(dx, dy)
   if (score < bestScore) { bestScore = score; best = idx(gx, gy) }
  }
  if (best >= 0 && !towardCenter) break
 }
 return best
}

function tryBuild(team: Team, planType: number, near: WorldObj, own: WorldObj[], villagers: Unit[], towardCenter = false) {
 const plan = planFor(planType)!
 if (!canPay(team, { wood: plan.wood, stone: plan.stone }) || own.some(o => o.site && o.type === planType)) return
 const [w, h] = footprint(planType)
 const spot = findBuildSpot(near, w, h, towardCenter)
 if (spot < 0) return
 const builder = villagers.find(v => villagerTask(v) === 'idle')
  ?? villagers.find(v => !v.cargo && villagerTask(v) === 'Wood')
  ?? villagers.find(v => !v.cargo)
 if (builder) applyCmd({ t: 'build', team, ids: [builder.id], planType, cell: spot, axis: 0 })
}

// ---------------------------------------------------------------- Economy
function runEconomy(team: Team, spec: AiStyleSpec, tc: WorldObj) {
 const st = stocks[team], brain = brains[team]
 const villagers: Unit[] = [], soldiers: Unit[] = [], idle: Unit[] = []
 const counts = noCounts()
 for (const u of units) {
  if (u.team !== team) continue
  if (u.kind !== 'villager') { soldiers.push(u); continue }
  villagers.push(u)
  const task = villagerTask(u)
  if (task === 'idle') idle.push(u)
  else if (task !== 'build' && task !== 'other' && task !== 'Favor') counts[task]++
 }
 const own = [...buildings.values()].filter(o => o.team === team)

 const ratios = shares(spec, team, own)

 // 1. Idle villagers finish sites, then repair, then gather.
 const site = own.find(o => o.site), damaged = own.find(o => !o.site && o.hp < o.maxHp * 0.72)
 for (const u of idle) {
  if (site && villagers.filter(v => v.goalObj === site.id).length < 2 && goObj(u, site)) { u.goalObj = site.id; u.goalAnchor = -1; continue }
  if (damaged && !villagers.some(v => v.repairObj === damaged.id) && goObj(u, damaged)) { u.repairObj = damaged.id; u.goalObj = -1; continue }
  assignVillager(u, ratios, tc, counts)
 }
 if (!idle.length) rebalance(villagers, ratios, tc, counts)

 // 1b. Assign 1-2 villagers to pray at a completed Temple in Age II+ so Favor flows for Colossi.
 const templeReady = own.find(o => o.type === T.TEMPLE && !o.site)
 if (templeReady && teamAge[team] >= 2 && villagers.length >= 9) {
  const targetPrayers = teamAge[team] >= 3 ? 2 : 1
  const praying = villagers.filter(v => villagerTask(v) === 'Favor').length
  if (praying < targetPrayers) {
   const devotee = villagers.find(v => !v.cargo && villagerTask(v) !== 'Favor' && villagerTask(v) !== 'build')
   if (devotee && goObj(devotee, templeReady)) { devotee.goalObj = templeReady.id; devotee.goalAnchor = -1 }
  }
 }

 // 2. Build whatever is needed most: room to grow, food, an army, Temple, Blacksmith, defenses.
 const cap = popCap(team), farms = own.filter(o => o.type === T.FARM).length
 const barracks = own.find(o => o.type === T.BARRACKS), temple = own.find(o => o.type === T.TEMPLE)
 const blacksmith = own.find(o => o.type === T.BLACKSMITH)
 const towers = own.filter(o => o.type === T.TOWER).length
 const age = teamAge[team]
 const tree = own.filter(o => o.type === T.LUMBER_CAMP).length < 3 ? findResource(team, 'Wood', tc) : null
 // Woodcutters walk too far when the nearest tree is a long way from anywhere to unload.
 const farTree = tree && !own.some(o => (o === tc || o.type === T.LUMBER_CAMP) && Math.hypot(o.cx - tree.cx, o.cy - tree.cy) < 7 * CELL) ? tree : null
 if (popUsed(team) >= cap - 2 && cap < MAX_POP) tryBuild(team, T.HOUSE, tc, own, villagers)
 else if (farms < 1 || (farms < 3 && counts.Food >= farms * 4 && st.Wood >= 90)) tryBuild(team, T.FARM, tc, own, villagers)
 else if (!barracks) tryBuild(team, T.BARRACKS, tc, own, villagers)
 else if (farTree) tryBuild(team, T.LUMBER_CAMP, farTree, own, villagers)
 else if (age >= 2 && !temple && !barracks.site) tryBuild(team, T.TEMPLE, tc, own, villagers)
 else if (age >= 2 && !blacksmith && !barracks.site) tryBuild(team, T.BLACKSMITH, tc, own, villagers)
 else if (towers < spec.maxTowers && !barracks.site && (spec.id !== 'rusher' || brain.raids >= 1)) tryBuild(team, T.TOWER, tc, own, villagers, true)

 // 3. Advance an Age, or save up for it.
 let saving = false
 if (age < spec.maxAge && !tc.ageUp) {
  const next = AGE_SPEC[(age + 1) as NextAge]
  if (villagers.length >= Math.min(age === 1 ? 8 : 10, spec.targetVils)) applyCmd({ t: 'ageUp', team, objId: tc.id })
  const established = spec.id === 'boomer' ? villagers.length >= 10 : villagers.length >= spec.targetVils && soldiers.length >= 4
  saving = !tc.ageUp && established && (st.Food >= next.food * 0.45 || st.Gold >= next.gold * 0.45)
 }

 // 4. Train villagers & Heroes at the Town Center, and Colossi at the Temple.
 if (tc.queue.length < 2) {
  if (villagers.length < spec.targetVils && !saving && canPay(team, UNIT_SPECS.villager)) applyCmd({ t: 'train', team, objId: tc.id, kind: 'villager' })
  else if (age >= 2 && !saving && soldiers.filter(u => u.kind === 'hero').length < 1 && units.some(u => isEnemy(team, u.team) && u.kind === 'myth') && canPay(team, UNIT_SPECS.hero)) {
   applyCmd({ t: 'train', team, objId: tc.id, kind: 'hero' })
  }
 }
 if (temple && !temple.site && temple.queue.length < 2 && age >= 3 && soldiers.filter(u => u.kind === 'myth').length < 2 && canPay(team, UNIT_SPECS.myth)) {
  applyCmd({ t: 'train', team, objId: temple.id, kind: 'myth' })
 }
 const maxSiege = age >= 3 ? 4 : 3
 if (blacksmith && !blacksmith.site && blacksmith.queue.length < 1 && !saving && soldiers.filter(u => isSiegeKind(u.kind)).length < maxSiege && popUsed(team) < popCap(team)) {
  const siegeKind = age >= 3 && canPay(team, UNIT_SPECS.trebuchet) ? 'trebuchet'
   : canPay(team, UNIT_SPECS.catapult) ? 'catapult'
   : age >= 2 && canPay(team, UNIT_SPECS.siege_tower) ? 'siege_tower'
   : canPay(team, UNIT_SPECS.ballista) ? 'ballista' : null
  if (siegeKind) applyCmd({ t: 'train', team, objId: blacksmith.id, kind: siegeKind })
 }

 // 5. Train the style's army mix at the Barracks.
 if (barracks && !barracks.site && barracks.queue.length < 2 && soldiers.length < spec.maxArmy && popUsed(team) < popCap(team) && !saving) {
  const len = spec.mix.length
  for (let k = 0; k < len; k++) {
   const at = (brain.trainNext + k) % len
   if (!canPay(team, UNIT_SPECS[spec.mix[at]])) continue
   applyCmd({ t: 'train', team, objId: barracks.id, kind: spec.mix[at] })
   brain.trainNext = (at + 1) % len
   break
  }
 }

 // 6. Cast God Powers: Healing Spring for hurt squads, Meteor Strike in Age III on enemy bases/armies.
 if (age >= 2 && gpCooldown[team].heal <= 0) {
  const hurt = soldiers.filter(u => u.hp < u.maxHp * 0.68)
  if (hurt.length >= 3) applyCmd({ t: 'godPower', team, power: 'heal', wx: hurt[0].x, wy: hurt[0].y })
 }
 if (age >= 3 && gpCooldown[team].meteor <= 0) {
  const foes = units.filter(u => u.hp > 0 && u.kind !== 'villager' && isEnemy(team, u.team))
  if (foes.length >= 3) applyCmd({ t: 'godPower', team, power: 'meteor', wx: foes[0].x, wy: foes[0].y })
 }
}

// ---------------------------------------------------------------- Army
function defendBase(team: Team, spec: AiStyleSpec, tc: WorldObj) {
 const range = spec.defendRadius * CELL * 1.4, far = (u: Unit) => Math.hypot(u.x - tc.cx, u.y - tc.cy)
 const intruder = closest(units.filter(u => isEnemy(team, u.team) && far(u) <= range), far)
 if (!intruder) return
 for (const u of units) {
  if (u.team !== team || u.kind === 'villager' || u.attackUnit >= 0) continue
  if (!u.route.length) { u.attackObj = -1; u.attackUnit = intruder.id }
 }
}

function march(u: Unit, target: WorldObj) {
 u.attackObj = target.id
 if (goObj(u, target)) return
 const wall = nearestEnemyWall(u)
 if (wall) { u.attackObj = wall.id; goObj(u, wall) }
}

/** Sends trained, idle soldiers at an enemy. Returns seconds until the next attempt. */
function raid(team: Team, spec: AiStyleSpec, tc: WorldObj | undefined): number {
 const enemyTcs = [...buildings.values()].filter(o => o.type === T.TOWN_CENTER && isEnemy(team, o.team))
 if (!enemyTcs.length) return 20
 const ready = units.filter(u => u.team === team && u.kind !== 'villager' && !u.route.length && u.attackUnit < 0 && u.attackObj < 0).slice(spec.keepHome)
 const brain = brains[team]
 const need = Math.min(spec.raidMax, spec.minRaidSize + Math.min(4, Math.floor(brain.raids / 2)))
 if (ready.length < need) return 10

 // Usually the closest rival, sometimes a random one.
 const ox = tc ? tc.cx : ready[0].x, oy = tc ? tc.cy : ready[0].y
 const farObj = (o: WorldObj) => Math.hypot(o.cx - ox, o.cy - oy), farUnit = (u: Unit) => Math.hypot(u.x - ox, u.y - oy)
 const jitter = new Map(enemyTcs.map(o => [o.id, farObj(o) + (nextRand() - 0.5) * 4 * CELL]))
 enemyTcs.sort((a, b) => jitter.get(a.id)! - jitter.get(b.id)!)
 let victim = enemyTcs.length > 1 && nextRand() < 0.35 ? enemyTcs[Math.floor(nextRand() * enemyTcs.length)] : enemyTcs[0]
 if (spec.raidWarning && brain.planned < 0) {
  // Give notice first, and set off when the time is up.
  brain.planned = victim.team
  if (victim.team === game.myTeam) { emit.sound('raid'); emit.hint(`${teamLabel(team)} will attack soon! Keep soldiers near your Town Center.`) }
  return spec.raidWarning
 }
 victim = enemyTcs.find(o => o.team === brain.planned) ?? victim
 brain.planned = -1
 brain.raids++

 let targetUnit: Unit | undefined, targetObj = victim
 const theirs = units.filter(u => u.team === victim.team)
 if (spec.targetPref === 'economy') {
  const worker = closest(theirs.filter(u => u.kind === 'villager'), farUnit)
  const shop = closest([...buildings.values()].filter(o => o.team === victim.team && (o.type === T.FARM || o.type === T.LUMBER_CAMP || o.type === T.HOUSE)), farObj)
  if (worker && nextRand() < 0.6) targetUnit = worker
  else if (shop && nextRand() < 0.5) targetObj = shop
 } else if (spec.targetPref === 'outskirts') {
  // Houses, farms and so on. The Town Center only once nothing else is left.
  targetObj = closest([...buildings.values()].filter(o => o.team === victim.team && o !== victim && o.type !== T.WALL && o.type !== T.GATE), farObj) ?? victim
 } else if (spec.targetPref === 'army') targetUnit = closest(theirs.filter(u => u.kind !== 'villager'), farUnit)

 for (const u of ready.slice(0, spec.raidMax)) {
  if (!targetUnit) { march(u, targetObj); continue }
  u.attackObj = -1; u.attackUnit = targetUnit.id
  goCell(u, cellOf(targetUnit))
 }
 if (victim.team === game.myTeam) { emit.sound('raid'); emit.hint(`${teamLabel(team)} raiders spotted!`) }
 return spec.waveEvery
}

export function tickAI(dt: number) {
 if (game.over) return
 for (const { team, kind, aiStyle, aiLevel } of game.seats) {
  if (kind !== 'ai') continue
  const spec = aiSpec(aiStyle, aiLevel), brain = brains[team], tc = townCenter(team)
  if ((brain.economy -= dt) <= 0) { brain.economy = spec.think; if (tc) runEconomy(team, spec, tc) }
  if ((brain.defense -= dt) <= 0) { brain.defense = 2.4; if (tc) defendBase(team, spec, tc) }
  if ((brain.raid -= dt) <= 0) brain.raid = raid(team, spec, tc)
 }
}
