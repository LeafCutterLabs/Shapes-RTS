// The command protocol: the only way a player or AI changes the match.
// In solo play commands run immediately. On a LAN they go through the server, which hands every device
// the same commands on the same turn, so each handler must behave identically everywhere.
// `mine` only decides who sees messages.
import { AGE_SPEC, building, item, MAX_QUEUE, names, planFor, T, TEAM_NAME, trainableAt, UNIT_SPECS } from './config'
import type { Axis, GodPower, NextAge, Team, UnitKind } from './config'
import { castGodPower, distObjs, distToObj, GOD_POWERS } from './combat'
import { emit } from './events'
import { idx, px, py, valid, X, Y } from './grid'
import { canReach, cellOf, forestEdge, goCell, goObj, homeCell, repairRoute, sendToGather, stepUnitsOff, walkable } from './paths'
import { anchorFor, canPlace, footprintOpen, wallsUnderGate } from './placement'
import { ARROWS, tryAutoQueue } from './production'
import {
 addObj, canPay, game, gpCooldown, isAlly, isEnemy, objs, pay, placeObj, popCap, popUsed, removeObj, resourceLabel,
 setOrder, stocks, teamAge, teamLabel, unitById, units
} from './state'
import type { Unit, WorldObj } from './state'

interface Commands {
 move: { ids: number[]; ci: number; wx: number; wy: number }
 gather: { ids: number[]; objId: number }
 attackUnit: { ids: number[]; targetId: number }
 attackObj: { ids: number[]; objId: number }
 repair: { ids: number[]; objId: number }
 resume: { ids: number[]; objId: number }
 dropOff: { ids: number[]; objId: number }
 build: { ids: number[]; planType: number; cell: number; axis: Axis }
 wallLine: { ids: number[]; cells: number[] }
 train: { objId: number; kind: UnitKind }
 toggleAuto: { objId: number; kind: UnitKind }
 ageUp: { objId: number }
 godPower: { power: GodPower; wx: number; wy: number }
 rally: { objId: number; x: number; y: number; targetObjId?: number }
 buildingTarget: { objId: number; targetObjId?: number; targetUnitId?: number }
}
export type GameCmd = { [K in keyof Commands]: { t: K; team: Team } & Commands[K] }[keyof Commands]

const pickUnits = (team: Team, ids: number[]) => {
 const wanted = new Set(ids)
 return units.filter(u => u.team === team && wanted.has(u.id))
}
const pickVillagers = (team: Team, ids: number[]) => pickUnits(team, ids).filter(u => u.kind === 'villager')
/** A finished building of the team's own. */
const ownBuilding = (team: Team, id: number) => {
 const o = objs.get(id)
 return o && !o.site && o.team === team ? o : undefined
}
const tell = (mine: boolean, msg: string) => { if (mine) emit.hint(msg) }

type Handlers = { [K in keyof Commands]: (c: Commands[K] & { team: Team }, mine: boolean) => void }
const handlers: Handlers = {
 // ---------------------------------------------------------------- Production
 train({ team, objId, kind }, mine) {
  const o = ownBuilding(team, objId), spec = UNIT_SPECS[kind]
  if (!o || o.queue.length >= MAX_QUEUE || popUsed(team) >= popCap(team) || !canPay(team, spec)) return
  pay(team, spec)
  o.queue.push(kind)
  if (mine) emit.changed()
  tell(mine, `Training ${spec.name} (${o.queue.length} queued) · Right-click unit or tap ↻ for Auto-queue`)
 },

 toggleAuto({ team, objId, kind }, mine) {
  const o = ownBuilding(team, objId)
  if (!o || !trainableAt(o.type, teamAge[team]).includes(kind)) return
  const at = o.autoQueue.indexOf(kind)
  if (at >= 0) {
   o.autoQueue.splice(at, 1)
   if (o.autoIdx >= o.autoQueue.length) o.autoIdx = 0
  } else {
   o.autoQueue.push(kind)
   tryAutoQueue(o)
  }
  if (!mine) return
  emit.sound('select')
  emit.changed()
  emit.hint(at >= 0
   ? `Auto-queue OFF · ${UNIT_SPECS[kind].name} (${names[o.type]})`
   : `Auto-queue ON · ${o.autoQueue.map(k => UNIT_SPECS[k].name).join(' → ')} (${names[o.type]})`)
 },

 ageUp({ team, objId }, mine) {
  const o = ownBuilding(team, objId)
  if (!o || o.type !== T.TOWN_CENTER || o.ageUp || teamAge[team] >= 3) return
  const target = (teamAge[team] + 1) as NextAge, spec = AGE_SPEC[target]
  if (!canPay(team, { food: spec.food, gold: spec.gold })) return
  pay(team, { food: spec.food, gold: spec.gold })
  o.ageUp = { target, prog: 0 }
  if (mine) { emit.sound('cmd'); emit.changed() }
  tell(mine, `Advancing to ${spec.name}…`)
 },

 rally({ team, objId, x, y, targetObjId }, mine) {
  const o = objs.get(objId)
  if (!o || o.team !== team) return
  const target = targetObjId ? objs.get(targetObjId) : undefined
  const resource = target && item[target.type] || undefined
  o.rally = targetObjId ? { x, y, objId: targetObjId, resource } : { x, y }
  tell(mine, target ? `Rally point set to ${names[target.type]} (new villagers will auto-gather)` : `${names[o.type]} rally point set`)
 },

 buildingTarget({ team, objId, targetObjId, targetUnitId }, mine) {
  const o = ownBuilding(team, objId), arrows = o ? ARROWS[o.type] : undefined
  if (!o || !arrows) return
  if (targetObjId !== undefined) {
   const target = objs.get(targetObjId)
   if (!target || !building(target.type) || !isEnemy(team, target.team)) return
   if (distObjs(o, target) > arrows.range) {
    return tell(mine, `${names[o.type]} target is out of range (max ${arrows.range} tiles)`)
   }
   o.targetObj = target.id
   delete o.targetUnit
   if (mine) emit.sound('cmd')
   tell(mine, `${names[o.type]} targeting ${teamLabel(target.team)} ${names[target.type]}`)
  } else if (targetUnitId !== undefined) {
   const target = unitById.get(targetUnitId)
   if (!target || target.hp <= 0 || !isEnemy(team, target.team)) return
   if (distToObj(target, o) > arrows.range) {
    return tell(mine, `${names[o.type]} target is out of range (max ${arrows.range} tiles)`)
   }
   o.targetUnit = target.id
   delete o.targetObj
   if (mine) emit.sound('cmd')
   tell(mine, `${names[o.type]} targeting ${teamLabel(target.team)} ${UNIT_SPECS[target.kind].name}`)
  }
 },

 godPower({ team, power, wx, wy }, mine) {
  if (teamAge[team] < GOD_POWERS[power].age || gpCooldown[team][power] > 0) return
  castGodPower(team, power, wx, wy)
  if (mine) emit.changed()
  tell(mine, power === 'heal' ? 'Healing Spring summoned! Allied units inside recover health rapidly.' : 'Meteor Strike incoming!')
 },

 // ---------------------------------------------------------------- Building
 build({ team, ids, planType, cell: at, axis }, mine) {
  const plan = planFor(planType)
  if (!plan || at < 0) return
  const isGate = planType === T.GATE
  if (!canPlace(planType, at, axis, team)) return tell(mine, isGate ? 'Place Gatehouse onto a straight 5-tile wall segment.' : 'Choose empty open land.')
  const builders = pickVillagers(team, ids)
  if (!builders.length) return tell(mine, 'Select at least one villager first.')
  if (!canPay(team, { wood: plan.wood, stone: plan.stone })) return tell(mine, 'Not enough materials.')

  const replaced = isGate ? wallsUnderGate(at, axis, team)! : []
  replaced.forEach(removeObj)
  const site = addObj(planType, ...anchorFor(at, planType, axis), axis, team, { plan, progress: 0 })
  stepUnitsOff(site)
  const home = homeCell(team, builders[0])
  const crew = builders.filter(u => canReach(cellOf(u), site, team))
  if (!crew.length || !canReach(home, site, team)) {
   removeObj(site)
   replaced.forEach(placeObj)
   return tell(mine, 'Keep a route open for villagers. Try another spot.')
  }
  const replacedIds = new Set(replaced.map(o => o.id))
  for (const u of units) {
   if (replacedIds.has(u.goalObj)) {
    u.goalObj = site.id; u.goalAnchor = -1
    if (!u.cargo) goObj(u, site)
   }
   repairRoute(u)
  }
  pay(team, { wood: plan.wood, stone: plan.stone })
  game.built = true
  for (const u of crew) {
   setOrder(u, { goalObj: site.id }); u.goalAnchor = -1
   if (!u.cargo) goObj(u, site)
  }
  if (mine) emit.changed()
  tell(mine, isGate ? `${crew.length} converting wall to Gatehouse` : `${crew.length} building · ${names[planType]}`)
 },

 wallLine({ team, ids, cells }, mine) {
  const plan = planFor(T.WALL)!, builders = pickVillagers(team, ids)
  if (!builders.length) return
  const open = cells.filter(i => footprintOpen(X(i), Y(i), 1, 1))
  const affordable = open.slice(0, Math.floor(stocks[team].Stone / plan.stone))
  if (!affordable.length) return tell(mine, open.length ? 'Not enough stone for wall segments.' : 'Choose empty land for walls.')
  const walls = affordable.map(i => {
   const o = addObj(T.WALL, X(i), Y(i), 0, team, { plan, progress: 0 })
   stepUnitsOff(o)
   return o
  })
  pay(team, { stone: plan.stone * walls.length })
  game.built = true
  units.forEach(repairRoute)
  // Spread the builders along the line.
  let assigned = 0
  builders.forEach((u, k) => {
   const target = walls[Math.floor(k * walls.length / builders.length)]
   u.attackUnit = -1; u.attackObj = -1; u.repairObj = -1; u.seekResource = ''
   if (u.cargo || goObj(u, target)) { u.goalObj = target.id; u.goalAnchor = -1; assigned++ }
  })
  if (mine) emit.changed()
  tell(mine, `${assigned || builders.length} building · ${walls.length} wall ${walls.length === 1 ? 'segment' : 'segments'} (${plan.stone * walls.length} stone)`)
 },

 resume({ team, ids, objId }, mine) {
  const site = objs.get(objId)
  if (!site?.site || site.team !== team) return
  let assigned = 0
  for (const u of pickVillagers(team, ids)) {
   if (!(u.cargo ? canReach(cellOf(u), site, team) : goObj(u, site))) continue
   setOrder(u, { goalObj: site.id }); u.goalAnchor = -1; assigned++
  }
  tell(mine, `${names[site.type]} · ${assigned ? assigned + ' builders assigned' : 'Select villagers to resume'}`)
 },

 repair({ team, ids, objId }, mine) {
  const o = objs.get(objId)
  if (!o || o.site || !isAlly(o.team, team) || o.hp >= o.maxHp) return
  let sent = 0
  for (const u of pickVillagers(team, ids)) if (goObj(u, o)) { setOrder(u, { repairObj: o.id }); sent++ }
  if (sent) tell(mine, `${sent} repairing ${names[o.type]}`)
 },

 // ---------------------------------------------------------------- Gathering
 dropOff({ team, ids, objId }, mine) {
  const drop = ownBuilding(team, objId)
  if (!drop) return
  let sent = 0
  for (const u of pickUnits(team, ids)) if (u.cargo && (drop.type === T.TOWN_CENTER || u.cargo === 'Wood') && goObj(u, drop)) sent++
  if (sent) tell(mine, `${sent} dropping off resources at ${names[drop.type]}`)
 },

 gather({ team, ids, objId }, mine) {
  const o = objs.get(objId), resource = o && item[o.type]
  if (!o || !resource) return
  const villagers = pickVillagers(team, ids)
  if (!villagers.length) return
  if (resource !== 'Wood' && !canReach(homeCell(team, villagers[0]), o, team)) return tell(mine, 'No route back to the town center')
  let sent = 0
  for (const u of villagers) {
   u.attackUnit = -1; u.attackObj = -1; u.repairObj = -1; u.seekResource = ''
   if (!u.cargo) { if (sendToGather(u, o)) sent++; continue }
   // Already carrying something: deliver it first, then go.
   const target: WorldObj | null = resource === 'Wood' ? forestEdge(u, idx(o.x, o.y)) : o
   u.goalObj = target ? target.id : -1
   u.goalAnchor = resource === 'Wood' ? idx(o.x, o.y) : -1
   if (target) sent++
  }
  tell(mine, !sent ? 'No route or workers returning home'
   : resource === 'Wood' ? `${sent} logging. Nearby trees are next.`
   : `${sent} assigned · ${resourceLabel(o)}`)
 },

 // ---------------------------------------------------------------- Fighting and moving
 attackUnit({ team, ids, targetId }, mine) {
  const foe = unitById.get(targetId)
  if (!foe || !isEnemy(team, foe.team)) return
  const group = pickUnits(team, ids)
  for (const u of group) { setOrder(u, { attackUnit: foe.id }); goCell(u, cellOf(foe)) }
  if (group.length) tell(mine, `${group.length} attacking ${TEAM_NAME[foe.team]} ${UNIT_SPECS[foe.kind].name}`)
 },

 attackObj({ team, ids, objId }, mine) {
  const target = objs.get(objId)
  if (!target || !building(target.type) || !isEnemy(team, target.team)) return
  const group = pickUnits(team, ids)
  for (const u of group) { setOrder(u, { attackObj: target.id }); goObj(u, target) }
  if (group.length) tell(mine, `${group.length} attacking ${TEAM_NAME[target.team]} ${names[target.type]}`)
 },

 move({ team, ids, ci, wx, wy }, mine) {
  if (!walkable(ci, team)) return
  const group = pickUnits(team, ids).sort((a, b) => Math.hypot(a.x - wx, a.y - wy) - Math.hypot(b.x - wx, b.y - wy))
  if (!group.length) return
  // Spread over growing square rings around the target so everyone gets a cell.
  const spots: number[] = [], gx = X(ci), gy = Y(ci)
  for (let r = 0; r <= 6 && spots.length < group.length * 2; r++) {
   for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !valid(gx + dx, gy + dy)) continue
    const i = idx(gx + dx, gy + dy)
    if (walkable(i, team)) spots.push(i)
   }
  }
  let sent = 0
  const far = (u: Unit, i: number) => Math.hypot(px(i) - u.x, py(i) - u.y)
  for (const u of group) {
   const spot = spots.sort((a, b) => far(u, a) - far(u, b)).shift()
   if (spot !== undefined && goCell(u, spot)) { setOrder(u); u.goalAnchor = -1; sent++ }
  }
  tell(mine, sent ? `${sent} moving` : 'No route')
 }
}

export function applyCmd(cmd: GameCmd) {
 // Commands from the LAN server are untrusted JSON.
 if (!Object.hasOwn(handlers, cmd.t)) return
 const run = handlers[cmd.t] as (c: GameCmd, mine: boolean) => void
 run(cmd, cmd.team === game.myTeam)
}
