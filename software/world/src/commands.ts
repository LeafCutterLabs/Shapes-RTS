// The command protocol: the only way a player or AI changes the match.
// In solo play commands run immediately. On a LAN they go through the server, which hands every device
// the same commands on the same turn, so each handler must behave identically everywhere.
// `mine` only decides who sees messages.
import {
 ABILITY_UPGRADES, AGE_SPEC, building, buildingUpgradeSpec, destroyRefund, HERD_SPECS, item, MAX_ABILITY_LEVEL, MAX_BUILDING_LEVEL, MAX_QUEUE, names, planFor, SIEGE_TOWER_SPECS, T, TEAM_HUE, TEAM_NAME, TECH_SPECS, TOWER_SPECS, trainableAt, UNIT_SPECS
} from './config'
import type { AbilityUpgrade, Axis, GodPower, NextAge, Team, TechId, TowerSpec, UnitKind } from './config'
import { castGodPower, damageUnit, distObjs, distToObj, distUnits, GOD_POWERS } from './combat'
import { spawnBurst } from './effects'
import { emit } from './events'
import { cell, idx, px, py, valid, X, Y } from './grid'
import { borderCells, canReach, cellOf, forestEdge, goCell, goHerdCell, goObj, homeCell, repairRoute, sendToGather, stepUnitsOff, walkable } from './paths'
import { anchorFor, canPlace, footprintOpen, settlementAt, wallsUnderGate } from './placement'
import { buildingArrowStats, tryAutoQueue } from './production'
import {
 addObj, buildingEffectiveMaxHp, buildings, canPay, game, gpCooldown, hasTech, herdById, herds, isAlly, isEnemy, objs, pay, placeObj, popCap, popUsed, removeObj, resourceLabel,
 setOrder, stocks, teamAbilities, teamAge, teamLabel, teamSiegeTowerSpec, teamTechs, unitById, unitHpMult, units
} from './state'
import type { Stance, Unit, WorldObj } from './state'

interface Commands {
 move: { ids: number[]; ci: number; wx: number; wy: number }
 attackMove: { ids: number[]; ci: number; wx: number; wy: number }
 roam: { ids: number[] }
 setStance: { ids: number[]; stance: Stance }
 pickupRelic: { ids: number[]; objId: number }
 gather: { ids: number[]; objId: number }
 attackUnit: { ids: number[]; targetId: number }
 attackObj: { ids: number[]; objId: number }
 repair: { ids: number[]; objId: number }
 resume: { ids: number[]; objId: number }
 dropOff: { ids: number[]; objId: number }
 build: { ids: number[]; planType: number; cell: number; axis: Axis }
 wallLine: { ids: number[]; cells: number[] }
 plantLine: { ids: number[]; cells: number[] }
 tend: { ids: number[]; objId: number }
 train: { objId: number; kind: UnitKind }
 toggleAuto: { objId: number; kind: UnitKind }
 ageUp: { objId: number }
 godPower: { power: GodPower; wx: number; wy: number }
 upgradeAbility: { ability: AbilityUpgrade }
 researchTech: { tech: TechId }
 rally: { objId: number; x: number; y: number; targetObjId?: number }
 buildingTarget: { objId: number; targetObjId?: number; targetUnitId?: number }
 upgradeBuilding: { objId: number }
 upgradeTowerSpec: { objId: number; spec: TowerSpec }
 chooseSiegeTowerSpec: { spec: TowerSpec }
 destroyBuilding: { objId: number }
 killUnits: { ids: number[] }
 moveHerd: { ids: number[]; ci: number; wx: number; wy: number; tcObjId?: number }
 harvestHerd: { ids: number[]; herdId: number }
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
  const o = ownBuilding(team, objId), arrows = o ? buildingArrowStats(o) : undefined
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
  const spec = GOD_POWERS[power]
  if (teamAge[team] < spec.age || gpCooldown[team][power] > 0 || !canPay(team, { favor: spec.favor })) return
  pay(team, { favor: spec.favor })
  castGodPower(team, power, wx, wy)
  if (mine) emit.changed()
  tell(mine, `${spec.icon} ${spec.name} cast (−${spec.favor}✦)! ${spec.desc}`)
 },

 upgradeAbility({ team, ability }, mine) {
  const spec = ABILITY_UPGRADES[ability], cur = teamAbilities[team][ability]
  if (teamAge[team] < spec.age || cur >= MAX_ABILITY_LEVEL) return
  const lvSpec = spec.levels[cur]
  if (!canPay(team, { food: lvSpec.food, gold: lvSpec.gold })) return
  pay(team, { food: lvSpec.food, gold: lvSpec.gold })
  teamAbilities[team][ability] = cur + 1
  if (mine) { emit.sound('ageUp'); emit.changed() }
  tell(mine, `${spec.name} upgraded to Lv ${cur + 1}! (${lvSpec.desc})`)
 },

 upgradeBuilding({ team, objId }, mine) {
  const o = ownBuilding(team, objId)
  if (!o || o.upgrade || o.level >= MAX_BUILDING_LEVEL) return
  const target = o.level + 1, spec = buildingUpgradeSpec(o.type, target)
  if (!spec) return
  if (!canPay(team, spec)) return
  pay(team, spec)
  o.upgrade = { target, prog: 0 }
  if (mine) { emit.sound('cmd'); emit.changed() }
  tell(mine, `Upgrading ${names[o.type]} to Lv ${target}…`)
 },

 upgradeTowerSpec({ team, objId, spec }, mine) {
  const o = ownBuilding(team, objId), def = TOWER_SPECS[spec]
  if (!o || !def || o.type !== T.TOWER || o.towerSpec || o.specProg) return
  if (!canPay(team, def)) return
  pay(team, def)
  o.specProg = { target: spec, prog: 0 }
  if (mine) { emit.sound('cmd'); emit.changed() }
  tell(mine, `Upgrading Watch Tower into ${def.name}…`)
 },

 chooseSiegeTowerSpec({ team, spec }, mine) {
  const def = SIEGE_TOWER_SPECS[spec]
  if (!def || teamSiegeTowerSpec[team]) return
  const hasBlacksmith = [...buildings.values()].some(b => b.team === team && !b.site && b.type === T.BLACKSMITH)
  if (!hasBlacksmith || !canPay(team, def)) return
  pay(team, def)
  teamSiegeTowerSpec[team] = spec
  if (mine) { emit.sound('ageUp'); emit.changed() }
  tell(mine, `${def.name} unlocked! ${def.desc}`)
 },

 destroyBuilding({ team, objId }, mine) {
  const o = objs.get(objId)
  if (!o || !building(o.type) || o.team !== team || o.type === T.TOWN_CENTER) return
  const refund = destroyRefund(o.type)
  const st = stocks[team]
  st.Wood += refund.wood
  st.Stone += refund.stone
  for (const kind of o.queue) {
   const spec = UNIT_SPECS[kind]
   st.Food += spec.food; st.Wood += spec.wood; st.Gold += spec.gold
  }
  if (o.upgrade) {
   const up = buildingUpgradeSpec(o.type, o.upgrade.target)
   if (up) { st.Wood += up.wood; st.Stone += up.stone; st.Gold += up.gold }
  }
  if (o.specProg) {
   const def = TOWER_SPECS[o.specProg.target]
   st.Wood += def.wood; st.Stone += def.stone; st.Gold += def.gold
  }
  const wasSite = !!o.site
  spawnBurst(o.cx, o.cy, `hsl(${TEAM_HUE[o.team]} 76% 52%)`, 14)
  removeObj(o)
  for (const u of units) {
   if (u.attackObj === o.id) u.attackObj = -1
   if (u.goalObj === o.id) u.goalObj = -1
   if (u.repairObj === o.id) u.repairObj = -1
  }
  for (const b of buildings.values()) if (b.targetObj === o.id) delete b.targetObj
  if (mine) { emit.sound('hit'); emit.changed() }
  const parts = [refund.wood ? `+${refund.wood} wood` : '', refund.stone ? `+${refund.stone} stone` : ''].filter(Boolean).join(', ')
  tell(mine, `${wasSite ? 'Cancelled' : 'Destroyed'} ${names[o.type]}${parts ? ` (${parts})` : ''}`)
 },

 killUnits({ team, ids }, mine) {
  const group = pickUnits(team, ids).filter(u => u.hp > 0)
  if (!group.length) return
  for (const u of group) damageUnit(u, u.hp + 1)
  if (mine) emit.sound('hit')
  const n = group.length
  tell(mine, `Deleted ${n} unit${n === 1 ? '' : 's'} (freed ${n} pop)`)
 },

 researchTech({ team, tech }, mine) {
  const spec = TECH_SPECS[tech]
  if (!spec || hasTech(team, tech) || teamAge[team] < spec.age) return
  if (!canPay(team, spec)) return
  pay(team, spec)
  teamTechs[team][tech] = true
  if (tech === 'copperArmor' || tech === 'divineFavor') {
   for (const u of units) {
    if (u.team !== team) continue
    if (tech === 'divineFavor' ? u.kind !== 'myth' : (u.kind === 'villager' || u.kind === 'myth')) continue
    const oldMax = u.maxHp
    u.maxHp = Math.round(UNIT_SPECS[u.kind].hp * unitHpMult(team, u.kind))
    u.hp = Math.min(u.maxHp, u.hp + Math.max(0, u.maxHp - oldMax))
   }
  } else if (tech === 'masonry') {
   for (const o of buildings.values()) {
    if (o.team !== team) continue
    const oldMax = o.maxHp
    o.maxHp = buildingEffectiveMaxHp(o.type, team, o.level, o.towerSpec)
    if (!o.site) o.hp = Math.min(o.maxHp, o.hp + Math.max(0, o.maxHp - oldMax))
   }
  }
  if (mine) { emit.sound('ageUp'); emit.changed() }
  tell(mine, `${spec.name} researched! ${spec.desc}`)
 },

 // ---------------------------------------------------------------- Building
 build({ team, ids, planType, cell: at, axis }, mine) {
  const plan = planFor(planType)
  if (!plan || at < 0) return
  const isGate = planType === T.GATE, isTc = planType === T.TOWN_CENTER
  if (!canPlace(planType, at, axis, team)) {
   return tell(mine, isGate ? 'Place Gatehouse onto a straight 5-tile wall segment.'
    : isTc ? 'Place Town Center onto a neutral Settlement foundation.'
    : 'Choose empty open land.')
  }
  const builders = pickVillagers(team, ids)
  if (!builders.length) return tell(mine, 'Select at least one villager first.')
  if (!canPay(team, { wood: plan.wood, stone: plan.stone })) return tell(mine, 'Not enough materials.')

  const replaced = isGate ? wallsUnderGate(at, axis, team)! : isTc ? [settlementAt(at)!] : []
  const [ax, ay] = anchorFor(at, planType, axis)
  replaced.forEach(removeObj)
  const site = addObj(planType, ax, ay, axis, team, { plan, progress: 0 })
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
  tell(mine, isGate ? `${crew.length} converting wall to Gatehouse`
   : isTc ? `${crew.length} claiming Settlement for a new Town Center!`
   : `${crew.length} building · ${names[planType]}`)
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
   u.attackUnit = -1; u.attackObj = -1; u.repairObj = -1; u.tendObj = -1; u.seekResource = ''
   if (u.cargo || goObj(u, target)) { u.goalObj = target.id; u.goalAnchor = -1; assigned++ }
  })
  if (mine) emit.changed()
  tell(mine, `${assigned || builders.length} building · ${walls.length} wall ${walls.length === 1 ? 'segment' : 'segments'} (${plan.stone * walls.length} stone)`)
 },

 plantLine({ team, ids, cells }, mine) {
  const plan = planFor(T.OLIVE)!, planters = pickVillagers(team, ids)
  if (!planters.length) return
  const open = cells.filter(i => footprintOpen(X(i), Y(i), 1, 1))
  const affordable = open.slice(0, Math.floor(stocks[team].Wood / plan.wood))
  if (!affordable.length) return tell(mine, open.length ? 'Not enough wood to plant trees.' : 'Choose open land to plant trees.')
  const saplings = affordable.map(i => {
   const o = addObj(T.OLIVE, X(i), Y(i), 0, team, { plan, progress: 0 })
   o.tier = 2; o.maxLeft = 90; o.left = 15
   stepUnitsOff(o)
   return o
  })
  pay(team, { wood: plan.wood * saplings.length })
  game.built = true
  units.forEach(repairRoute)
  let assigned = 0
  planters.forEach((u, k) => {
   const target = saplings[Math.floor(k * saplings.length / planters.length)]
   u.attackUnit = -1; u.attackObj = -1; u.repairObj = -1; u.tendObj = -1; u.seekResource = ''
   if (u.cargo || goObj(u, target)) { u.goalObj = target.id; u.goalAnchor = -1; assigned++ }
  })
  if (mine) emit.changed()
  tell(mine, `${assigned || planters.length} planting · ${saplings.length} tree ${saplings.length === 1 ? 'sapling' : 'saplings'} (${plan.wood * saplings.length} wood)`)
 },

 tend({ team, ids, objId }, mine) {
  const o = objs.get(objId)
  if (!o || o.site || !o.growing) return
  let sent = 0
  for (const u of pickVillagers(team, ids)) if (goObj(u, o)) { setOrder(u, { tendObj: o.id }); sent++ }
  if (sent) tell(mine, `${sent} tending forest (${Math.round(o.left / o.maxLeft * 100)}% grown)`)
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
  if (!drop || (drop.type !== T.TOWN_CENTER && drop.type !== T.LUMBER_CAMP)) return
  let sent = 0
  for (const u of pickUnits(team, ids)) if (u.cargo && goObj(u, drop)) sent++
  if (sent) tell(mine, `${sent} dropping off resources at ${names[drop.type]}`)
 },

 gather({ team, ids, objId }, mine) {
  const o = objs.get(objId), resource = o && item[o.type]
  if (!o || !resource) return
  if (o.type === T.TEMPLE && (o.team !== team || o.site)) return
  const villagers = pickVillagers(team, ids)
  if (!villagers.length) return
  const hasDropRoute = () => {
   if (canReach(homeCell(team, villagers[0]), o, team)) return true
   for (const b of buildings.values()) {
    if (b.team === team && !b.site && b.type === T.LUMBER_CAMP && canReach(idx(b.x, b.y), o, team)) return true
   }
   return false
  }
  if (resource !== 'Wood' && resource !== 'Favor' && !hasDropRoute()) return tell(mine, 'No route back to a Town Center or Resource Depot')
  let sent = 0
  for (const u of villagers) {
   u.attackUnit = -1; u.attackObj = -1; u.repairObj = -1; u.tendObj = -1; u.seekResource = ''
   if (!u.cargo) { if (sendToGather(u, o)) sent++; continue }
   // Already carrying something: deliver it first, then go.
   const target: WorldObj | null = resource === 'Wood' ? forestEdge(u, idx(o.x, o.y)) : o
   u.goalObj = target ? target.id : -1
   u.goalAnchor = resource === 'Wood' ? idx(o.x, o.y) : -1
   if (target) sent++
  }
  tell(mine, !sent ? 'No route or workers returning home'
   : resource === 'Favor' ? `${sent} praying at Temple (+Favor)`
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
   if (spot !== undefined && goCell(u, spot)) {
    setOrder(u); u.goalAnchor = -1
    if (u.stance === 'defensive') u.guardCell = spot
    sent++
   }
  }
  tell(mine, sent ? `${sent} moving` : 'No route')
 },

 attackMove({ team, ids, ci, wx, wy }, mine) {
  if (!walkable(ci, team)) return
  const group = pickUnits(team, ids).sort((a, b) => Math.hypot(a.x - wx, a.y - wy) - Math.hypot(b.x - wx, b.y - wy))
  if (!group.length) return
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
   if (spot !== undefined && goCell(u, spot)) {
    setOrder(u, { attackMoveCell: spot }); u.goalAnchor = -1
    if (u.stance === 'defensive') u.guardCell = spot
    sent++
   }
  }
  tell(mine, sent ? `${sent} attack-moving (will engage enemies on sight)` : 'No route')
 },

 setStance({ team, ids, stance }, mine) {
  const soldiers = pickUnits(team, ids).filter(u => u.kind !== 'villager')
  if (!soldiers.length) return
  for (const u of soldiers) {
   u.stance = stance
   if (stance === 'defensive') {
    u.guardCell = u.route.length ? u.route[u.route.length - 1] : cellOf(u)
   } else if (stance === 'stand') {
    u.guardCell = -1
    u.attackMoveCell = -1
    const range = UNIT_SPECS[u.kind].range
    const foe = u.attackUnit >= 0 ? unitById.get(u.attackUnit) : undefined
    if (foe && distUnits(u, foe) > range) { u.attackUnit = -1; u.route = [] }
    const target = u.attackObj >= 0 ? objs.get(u.attackObj) : undefined
    if (target && distToObj(u, target) > range + 0.35) { u.attackObj = -1; u.route = [] }
   } else {
    u.guardCell = -1
   }
  }
  if (!mine) return
  emit.sound('select')
  emit.changed()
  const label = stance === 'aggressive' ? 'Aggressive (chase enemies on sight)'
   : stance === 'defensive' ? 'Defensive (guard post & return)'
   : 'Stand Ground (hold position)'
  tell(mine, `${soldiers.length} soldier${soldiers.length === 1 ? '' : 's'} set to ${label}`)
 },

 roam({ team, ids }, mine) {
  const group = pickUnits(team, ids)
  if (!group.length) return
  const stop = group.every(u => u.roaming)
  for (const u of group) {
   if (stop) { u.roaming = false; u.route = [] }
   else { setOrder(u, { roaming: true }); u.goalAnchor = -1; u.route = [] }
  }
  if (mine) { emit.sound('cmd'); emit.changed() }
  tell(mine, stop ? `${group.length} stopped roaming` : `${group.length} auto-scouting unexplored areas (press O again or right-click to stop)`)
 },

 pickupRelic({ team, ids, objId }, mine) {
  const relic = objs.get(objId)
  if (!relic || relic.type !== T.RELIC) return
  const carriers = pickUnits(team, ids).filter(u => u.kind !== 'villager' && u.relic < 0)
  if (!carriers.length) return tell(mine, 'Send a soldier (Hoplite, Toxotes, Hippeus, or Colossus) to pick up this Relic!')
  const carrier = carriers.sort((a, b) => distToObj(a, relic) - distToObj(b, relic))[0]
  if (!goObj(carrier, relic)) return tell(mine, 'No route to Relic')
  setOrder(carrier, { goalObj: relic.id }); carrier.goalAnchor = -1
  if (mine) emit.sound('cmd')
  tell(mine, `${UNIT_SPECS[carrier.kind].name} heading to pick up Relic`)
 },

 moveHerd({ team, ids, ci, wx, wy, tcObjId }, mine) {
  const wanted = new Set(ids)
  const group = herds.filter(h => h.owner === team && wanted.has(h.id))
   .sort((a, b) => Math.hypot(a.x - wx, a.y - wy) - Math.hypot(b.x - wx, b.y - wy))
  if (!group.length) return
  const spots: number[] = []
  const tc = tcObjId !== undefined ? objs.get(tcObjId) : undefined
  if (tc && tc.type === T.TOWN_CENTER && tc.team === team && !tc.site) {
   for (const i of borderCells(tc, team)) spots.push(i)
  } else if (walkable(ci, team)) {
   const gx = X(ci), gy = Y(ci)
   for (let r = 0; r <= 5 && spots.length < group.length * 2; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
     if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !valid(gx + dx, gy + dy)) continue
     const i = idx(gx + dx, gy + dy)
     if (walkable(i, team)) spots.push(i)
    }
   }
  }
  if (!spots.length) return
  let sent = 0
  for (const h of group) {
   const spot = spots.sort((a, b) => Math.hypot(px(a) - h.x, py(a) - h.y) - Math.hypot(px(b) - h.x, py(b) - h.y)).shift()
   if (spot !== undefined && goHerdCell(h, spot)) sent++
  }
  if (sent && mine) emit.sound('cmd')
  tell(mine, !sent ? 'No route for livestock'
   : tc ? `Herding ${sent} livestock to Town Center (will fatten nearby)`
   : `Herding ${sent} livestock`)
 },

 harvestHerd({ team, ids, herdId }, mine) {
  const h = herdById.get(herdId)
  if (!h) return
  const villagers = pickVillagers(team, ids)
  if (!villagers.length) return tell(mine, 'Select villagers to harvest livestock.')
  const targetCell = cell(h.x, h.y)
  let sent = 0
  for (const u of villagers) {
   setOrder(u, { goalHerd: h.id }); u.goalAnchor = -1
   if (!u.cargo) { if (goCell(u, targetCell)) sent++ }
   else sent++
  }
  if (sent && mine) emit.sound('cmd')
  const spec = HERD_SPECS[h.kind] ?? HERD_SPECS[0]
  tell(mine, sent ? `${sent} harvesting ${spec.name} (${Math.round(h.food)}/${h.maxFood} Food)` : 'No route to livestock')
 }
}

export function applyCmd(cmd: GameCmd) {
 // Commands from the LAN server are untrusted JSON.
 if (!Object.hasOwn(handlers, cmd.t)) return
 const run = handlers[cmd.t] as (c: GameCmd, mine: boolean) => void
 run(cmd, cmd.team === game.myTeam)
}
