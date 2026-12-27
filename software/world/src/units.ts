// What each unit does every step: fight, repair, build, gather and walk.
import { farmFoodLoad, HERD_SPECS, isSiegeKind, item, lumberCampBonus, names, RELIC_SPECS, SIEGE_TOWER_SPECS, T, templeFavorMult, UNIT_SPECS } from './config'
import type { Resource, Team } from './config'
import { damageObj, damageUnit, distToObj, distUnits, isUnitInZone, nearestEnemyBuilding, nearestEnemyUnit, nearestEnemyWall, shoot, withBonus } from './combat'
import { addBeam, shockwaves, spawnBurst } from './effects'
import { emit } from './events'
import { cell, idx, N, px, py, X, Y } from './grid'
import { canReach, cellOf, clearLine, forestEdge, goCell, goHerdCell, goObj, homeCell, pathToObj, sendToGather, walkable } from './paths'
import {
 addFavor, buildings, game, growingTrees, hasTech, herdById, herds, isAlly, isEnemy, isTree, markScouted, nextRand, objs, relicGatherMult, removeHerd, removeObj, SCOUT_N, SCOUT_STEP, stocks, teamRelics, teamScouted, teamSiegeTowerSpec, techFavorMult, techGatherMult, townCenter, unitById, unitDamageMult, unitRange, units
} from './state'
import type { Herd, Unit, WorldObj } from './state'

const GATHER_TIME = 1.8, HERD_GATHER_TIME = 1.35, LOAD = 10, REPAIR_PER_SECOND = 26, SEEK_SIGHT = 8, DEFENSIVE_LEASH = 6.5
const TREE_PASSIVE_GROW = 1.8, TREE_TEND_GROW = 8.0

function distFromCell(u: Unit, c: number) {
 const at = cellOf(u)
 return at < 0 || c < 0 ? 0 : Math.hypot(X(at) - X(c), Y(at) - Y(c))
}
function objDistFromCell(o: WorldObj, c: number) {
 if (c < 0) return 0
 const gx = X(c), gy = Y(c)
 const nx = Math.max(o.x, Math.min(o.x + o.w - 1, gx)), ny = Math.max(o.y, Math.min(o.y + o.h - 1, gy))
 return Math.hypot(gx - nx, gy - ny)
}

// ---------------------------------------------------------------- Walking
function faceToward(u: Unit, dx: number, dy: number) {
 if (dx * dx + dy * dy < 0.01) return
 u.facing = dx >= 0 ? (dy >= 0 ? 0 : 3) : (dy >= 0 ? 1 : 2)
}

function step(u: Unit, dt: number) {
 const route = u.route
 // Skip ahead to the farthest waypoint in a clear straight line.
 for (let k = route.length - 1; k > 0; k--) {
  const last = k === route.length - 1
  if (clearLine(u.x, u.y, px(route[k]) + (last ? u.dx : 0), py(route[k]) + (last ? u.dy : 0), u.team)) { route.splice(0, k); break }
 }
 const last = route.length === 1
 const tx = px(route[0]) + (last ? u.dx : 0), ty = py(route[0]) + (last ? u.dy : 0)
 let dx = tx - u.x, dy = ty - u.y
 faceToward(u, dx, dy)
 const speedMult = (u.slowLeft && u.slowLeft > 0 ? 0.35 : 1) * (isUnitInZone(u, 'warcry') ? 1.35 : 1)
 const distance = Math.sqrt(dx * dx + dy * dy), reach = dt * (UNIT_SPECS[u.kind].speed + (u.id * 7) % 8) * speedMult
 if (distance <= reach) { u.x = tx; u.y = ty; u.i = route.shift()!; return }
 dx /= distance; dy /= distance
 // Lean sideways around anyone close ahead.
 let side = 0
 for (let k = 0; k < units.length; k++) {
  const v = units[k]
  const ax = v.x - u.x, ay = v.y - u.y
  if (ax >= 13 || ax <= -13 || ay >= 13 || ay <= -13 || v === u) continue
  const d2 = ax * ax + ay * ay
  if (d2 < 169 && ax * dx + ay * dy >= 0) side += Math.sign(ax * dy - ay * dx || u.id - v.id) * (13 - Math.sqrt(d2)) / 11
 }
 side = Math.max(-0.65, Math.min(0.65, side)) * Math.min(1, distance / 14)
 const nx = u.x + (dx - dy * side) * reach, ny = u.y + (dy + dx * side) * reach
 if (side && clearLine(nx, ny, tx, ty, u.team) && walkable(cell(nx, ny), u.team)) { u.x = nx; u.y = ny }
 else { u.x += dx * reach; u.y += dy * reach }
 u.frame = (u.frame + reach / 7) % 8
}

// ---------------------------------------------------------------- Fighting
/** Starts the reload and returns true if the unit can strike now. */
function strike(u: Unit) {
 u.route = []
 if (u.atkCd > 0) return false
 u.atkCd = UNIT_SPECS[u.kind].reload / (isUnitInZone(u, 'warcry') ? 1.35 : 1); u.time = 0.25
 return true
}
const hitSound = (u: Unit, target: { team: number }) => { if (u.team === game.myTeam || target.team === game.myTeam) emit.sound('hit') }

function fightUnit(u: Unit, foe: Unit, dt: number) {
 const spec = UNIT_SPECS[u.kind], range = unitRange(u.team, u.kind)
 if (distUnits(u, foe) <= range) {
  faceToward(u, foe.x - u.x, foe.y - u.y)
  if (!strike(u)) return
  if (u.illusionLeft && u.illusionLeft > 0) return
  const dmg = Math.round(spec.dmg * unitDamageMult(u.team, u.kind) * (isUnitInZone(u, 'warcry') ? 1.4 : 1))
  if (u.kind === 'siege_tower' && teamSiegeTowerSpec[u.team] === 'sun') {
   addBeam(u.x, u.y - 54, foe.x, foe.y - 12)
   spawnBurst(foe.x, foe.y - 12, '#ffea75', 8)
   damageUnit(foe, dmg)
   if (u.team === game.myTeam || foe.team === game.myTeam) emit.sound('laser')
   return
  }
  const stOil = u.kind === 'siege_tower' && teamSiegeTowerSpec[u.team] === 'oil'
  if (range > 2) shoot(u, u.x, u.y - 22, foe, dmg, spec.bonusVs, {
   kind: stOil ? 'fireboulder' : spec.projectile,
   splash: stOil ? SIEGE_TOWER_SPECS.oil.splash : spec.splash,
   buildingMult: spec.buildingMult
  })
  else { damageUnit(foe, withBonus(dmg, spec.bonusVs, foe, u.kind)); hitSound(u, foe) }
  return
 }
 if (u.stance === 'stand') { u.attackUnit = -1; u.route = []; return }
 if (u.stance === 'defensive' && u.attackMoveCell < 0 && u.guardCell >= 0) {
  const foeCell = cellOf(foe)
  const foeDist = foeCell >= 0 ? Math.hypot(X(foeCell) - X(u.guardCell), Y(foeCell) - Y(u.guardCell)) : Infinity
  if (distFromCell(u, u.guardCell) > DEFENSIVE_LEASH || foeDist > DEFENSIVE_LEASH + range) {
   u.attackUnit = -1
   goCell(u, u.guardCell)
   return
  }
 }
 const at = cellOf(foe), end = u.route[u.route.length - 1]
 if (!u.route.length || Math.hypot(X(end) - X(at), Y(end) - Y(at)) > 1.5) {
  if (!goCell(u, at)) {
   // Can't get there: break through whatever building is in the way.
   const blocker = nearestEnemyBuilding(u, 6)
   u.attackUnit = -1
   if (blocker) { u.attackObj = blocker.id; goObj(u, blocker); return }
  }
 }
 if (u.route.length) step(u, dt)
}

function fightBuilding(u: Unit, target: WorldObj, dt: number) {
 const spec = UNIT_SPECS[u.kind], range = unitRange(u.team, u.kind)
 const defendRange = u.stance === 'stand' ? range : Math.max(3.5, range)
 const defender = u.kind !== 'villager' && !isSiegeKind(u.kind) && nearestEnemyUnit(u, defendRange)
 if (defender) { u.attackUnit = defender.id; return }
 if (distToObj(u, target) <= range + 0.35) {
  faceToward(u, target.cx - u.x, target.cy - u.y)
  if (!strike(u)) return
  if (u.illusionLeft && u.illusionLeft > 0) return
  const baseDmg = Math.round(spec.dmg * unitDamageMult(u.team, u.kind) * (isUnitInZone(u, 'warcry') ? 1.4 : 1))
  if (u.kind === 'siege_tower' && teamSiegeTowerSpec[u.team] === 'sun') {
   addBeam(u.x, u.y - 54, target.cx, target.cy - 18)
   spawnBurst(target.cx, target.cy - 18, '#ffea75', 8)
   damageObj(target, Math.round(baseDmg * (spec.buildingMult ?? 1)))
   if (u.team === game.myTeam || target.team === game.myTeam) emit.sound('laser')
   return
  }
  const stOil = u.kind === 'siege_tower' && teamSiegeTowerSpec[u.team] === 'oil'
  if (range > 2) shoot(u, u.x, u.y - 24, target, baseDmg, undefined, {
   kind: stOil ? 'fireboulder' : spec.projectile,
   splash: stOil ? SIEGE_TOWER_SPECS.oil.splash : spec.splash,
   buildingMult: spec.buildingMult
  })
  else { damageObj(target, Math.round(baseDmg * (spec.buildingMult ?? 1))); hitSound(u, target) }
  return
 }
 if (u.stance === 'stand') { u.attackObj = -1; u.route = []; return }
 if (u.stance === 'defensive' && u.attackMoveCell < 0 && u.guardCell >= 0 && distFromCell(u, u.guardCell) > DEFENSIVE_LEASH) {
  u.attackObj = -1
  goCell(u, u.guardCell)
  return
 }
 if (!u.route.length && !goObj(u, target)) {
  const wall = nearestEnemyWall(u)
  if (wall && wall !== target) { u.attackObj = wall.id; goObj(u, wall) }
  else u.attackObj = -1
 }
 if (u.route.length) step(u, dt)
}

// ---------------------------------------------------------------- Working
function repair(u: Unit, o: WorldObj, dt: number) {
 if (distToObj(u, o) <= 1.6) {
  u.route = []; u.time += dt
  o.hp = Math.min(o.maxHp, o.hp + REPAIR_PER_SECOND * dt)
  if (o.hp < o.maxHp) return
  u.repairObj = -1; u.time = 0
  if (u.team === game.myTeam) emit.hint(names[o.type] + ' repaired')
  return
 }
 if (!u.route.length) goObj(u, o)
 if (u.route.length) step(u, dt)
}

function nextSite(u: Unit, near: WorldObj): WorldObj | null {
 let best: WorldObj | null = null, bestD = 16
 for (const o of (isTree(near) ? objs : buildings).values()) {
  if (!o.site || o.team !== u.team) continue
  const d = Math.hypot(o.x - near.x, o.y - near.y)
  if (d < bestD && canReach(cellOf(u), o, u.team)) { bestD = d; best = o }
 }
 return best
}

function nextGrowingTree(u: Unit, near: WorldObj): WorldObj | null {
 let best: WorldObj | null = null, bestD = 14
 for (const o of growingTrees) {
  if (o.site || !o.growing) continue
  const d = Math.hypot(o.x - near.x, o.y - near.y)
  if (d < bestD && canReach(cellOf(u), o, u.team)) { bestD = d; best = o }
 }
 return best
}

function tend(u: Unit, o: WorldObj, dt: number) {
 if (distToObj(u, o) <= 1.6) {
  u.route = []; u.time += dt
  o.left = Math.min(o.maxLeft, o.left + TREE_TEND_GROW * dt)
  if (u.time >= 0.8) {
   u.time = 0
   spawnBurst(o.cx, o.cy - 10, '#7ef58a', 2)
  }
  if (o.left < o.maxLeft) return
  o.growing = false
  growingTrees.delete(o)
  u.time = 0
  const next = nextGrowingTree(u, o)
  if (next && goObj(u, next)) { u.tendObj = next.id; return }
  u.tendObj = -1
  if (u.team === game.myTeam) emit.hint('Forest mature')
  return
 }
 if (!u.route.length) goObj(u, o)
 if (u.route.length) step(u, dt)
}

/** Grows all planted saplings passively toward full Tall Tree maturity. */
export function tickTrees(dt: number) {
 if (!growingTrees.size) return
 for (const o of [...growingTrees]) {
  if (!objs.has(o.id) || o.site) continue
  o.left = Math.min(o.maxLeft, o.left + TREE_PASSIVE_GROW * dt)
  if (o.left >= o.maxLeft) {
   o.growing = false
   growingTrees.delete(o)
  }
 }
}

function herdDistToCell(h: Herd, c: number) {
 const hc = cell(h.x, h.y)
 return hc < 0 || c < 0 ? Infinity : Math.hypot(X(hc) - X(c), Y(hc) - Y(c))
}

function stepHerd(h: Herd, dt: number) {
 const route = h.route
 if (!route.length) return
 const team: Team = h.owner !== -1 ? h.owner : 0
 for (let k = route.length - 1; k > 0; k--) {
  const last = k === route.length - 1
  if (clearLine(h.x, h.y, px(route[k]) + (last ? h.dx : 0), py(route[k]) + (last ? h.dy : 0), team)) { route.splice(0, k); break }
 }
 const last = route.length === 1
 const tx = px(route[0]) + (last ? h.dx : 0), ty = py(route[0]) + (last ? h.dy : 0)
 const dx = tx - h.x, dy = ty - h.y
 const dist = Math.hypot(dx, dy), speed = (HERD_SPECS[h.kind] ?? HERD_SPECS[0]).speed
 const reach = dt * speed
 if (dist <= reach) { h.x = tx; h.y = ty; h.i = route.shift()!; return }
 h.x += (dx / dist) * reach
 h.y += (dy / dist) * reach
 h.frame = (h.frame + reach / 6.5) % 8
}

const harvestedHerds = new Set<number>()
function hasNearbyFinishedTc(team: Team, hc: number, maxDist: number): boolean {
 if (hc < 0) return false
 const gx = X(hc), gy = Y(hc), maxD2 = maxDist * maxDist
 for (const o of buildings.values()) {
  if (o.type !== T.TOWN_CENTER || o.team !== team || o.site) continue
  const nx = gx < o.x ? o.x : gx > o.x + o.w - 1 ? o.x + o.w - 1 : gx
  const ny = gy < o.y ? o.y : gy > o.y + o.h - 1 ? o.y + o.h - 1 : gy
  const dx = gx - nx, dy = gy - ny
  if (dx * dx + dy * dy <= maxD2) return true
 }
 return false
}

/** Updates all field livestock: proximity claiming/stealing, gentle grazing, herding movement, and TC fattening. */
export function tickHerds(dt: number) {
 if (!herds.length) return
 harvestedHerds.clear()
 for (let i = 0; i < units.length; i++) {
  const u = units[i]
  if (u.hp > 0 && u.kind === 'villager' && u.goalHerd >= 0 && !u.cargo) {
   const h = herdById.get(u.goalHerd)
   if (h && herdDistToCell(h, cellOf(u)) <= 2.2) harvestedHerds.add(h.id)
  }
 }
 for (let hi = 0; hi < herds.length; hi++) {
  const h = herds[hi]
  const spec = HERD_SPECS[h.kind] ?? HERD_SPECS[0]
  const hc = cell(h.x, h.y)
  const hx = hc >= 0 ? X(hc) : 0, hy = hc >= 0 ? Y(hc) : 0

  // 1. Claim neutral livestock or steal unguarded enemy livestock (AoM-style)
  if (h.owner === -1) {
   let claimer: Unit | null = null, bestD2 = 4.5 * 4.5
   for (let i = 0; i < units.length; i++) {
    const u = units[i]
    if (u.hp <= 0) continue
    const uc = cellOf(u)
    if (uc < 0) continue
    const dx = X(uc) - hx, dy = Y(uc) - hy, d2 = dx * dx + dy * dy
    if (d2 < bestD2) { bestD2 = d2; claimer = u }
   }
   if (claimer) {
    h.owner = claimer.team
    if (claimer.team === game.myTeam) {
     emit.sound('select')
     emit.hint(`Claimed ${spec.name} (${Math.round(h.food)}/${h.maxFood} Food) · Select and right-click your Town Center to fatten & harvest`)
    }
   }
  } else {
   let guarded = hasNearbyFinishedTc(h.owner, hc, 5.5)
   if (!guarded) {
    for (let i = 0; i < units.length; i++) {
     const u = units[i]
     if (u.hp <= 0 || !isAlly(u.team, h.owner)) continue
     const uc = cellOf(u)
     if (uc < 0) continue
     const dx = X(uc) - hx, dy = Y(uc) - hy
     if (dx * dx + dy * dy <= 4.5 * 4.5) { guarded = true; break }
    }
   }
   if (!guarded) {
    let stealer: Unit | null = null, bestD2 = 3.5 * 3.5
    for (let i = 0; i < units.length; i++) {
     const u = units[i]
     if (u.hp <= 0 || !isEnemy(u.team, h.owner)) continue
     const uc = cellOf(u)
     if (uc < 0) continue
     const dx = X(uc) - hx, dy = Y(uc) - hy, d2 = dx * dx + dy * dy
     if (d2 < bestD2) { bestD2 = d2; stealer = u }
    }
    if (stealer) {
     h.owner = stealer.team
     h.route = []
     if (stealer.team === game.myTeam) {
      emit.sound('select')
      emit.hint(`Captured ${spec.name}! Send it to your Town Center to fatten & harvest.`)
     }
    }
   }
  }

  // 2. Fattening near friendly finished Town Center (when not being harvested)
  h.fattening = false
  if (h.owner !== -1 && !harvestedHerds.has(h.id) && hasNearbyFinishedTc(h.owner, hc, 6.5)) {
   h.fattening = true
   if (h.food < h.maxFood) h.food = Math.min(h.maxFood, h.food + spec.fattenRate * dt)
  }

  // 3. Movement / gentle grazing
  if (harvestedHerds.has(h.id)) {
   h.route = []
  } else if (h.route.length) {
   stepHerd(h, dt)
  } else {
   h.wanderCd -= dt
   if (h.wanderCd <= 0) {
    h.wanderCd = 4 + nextRand() * 5
    if (!h.fattening && hc >= 0) {
     const team: Team = h.owner !== -1 ? h.owner : 0
     const dx = Math.floor(nextRand() * 5) - 2, dy = Math.floor(nextRand() * 5) - 2
     const gx = hx + dx, gy = hy + dy
     if ((dx || dy) && gx >= 1 && gx < N - 1 && gy >= 1 && gy < N - 1) {
      const target = idx(gx, gy)
      if (walkable(target, team)) goHerdCell(h, target)
     }
    }
   }
  }
 }
}

function nextHerd(u: Unit) {
 const uc = cellOf(u)
 if (uc < 0) { u.goalHerd = -1; return }
 let best: Herd | null = null, bestD = 8
 for (const h of herds) {
  if (h.owner !== -1 && h.owner !== u.team) continue
  const d = herdDistToCell(h, uc)
  if (d < bestD) { bestD = d; best = h }
 }
 if (best && goCell(u, cell(best.x, best.y))) { u.goalHerd = best.id; u.time = 0 }
 else u.goalHerd = -1
}

function harvestHerd(u: Unit, h: Herd, dt: number) {
 const dist = herdDistToCell(h, cellOf(u))
 if (dist <= 1.75) {
  u.route = []
  h.route = []
  if (h.owner === -1) h.owner = u.team
  if ((u.time += dt * relicGatherMult(u.team) * techGatherMult(u.team, 'Food')) < HERD_GATHER_TIME) return
  u.time = 0
  if (!returnLoad(u)) { u.goalHerd = -1; return }
  const take = Math.min(LOAD, h.food)
  u.cargo = 'Food'
  u.amount = Math.max(1, Math.round(take))
  h.food -= take
  if (h.food <= 0.01) removeHerd(h)
  return
 }
 const hc = cell(h.x, h.y)
 const end = u.route[u.route.length - 1]
 if (!u.route.length || (hc >= 0 && Math.hypot(X(end) - X(hc), Y(end) - Y(hc)) > 1.8)) {
  if (hc < 0 || !goCell(u, hc)) { u.goalHerd = -1; return }
 }
 if (u.route.length) step(u, dt)
}

function postBuildTask(v: Unit, o: WorldObj) {
 if (v.cargo) return false
 if (isTree(o) && o.growing) {
  if (goObj(v, o)) { v.tendObj = o.id; v.goalObj = -1; return true }
  return false
 }
 if (o.type === T.FARM || o.type === T.TEMPLE) return sendToGather(v, o)
 if (o.type === T.LUMBER_CAMP || o.type === T.TOWN_CENTER) {
  const from = cellOf(v)
  let best: WorldObj | null = null, bestD = 10
  for (const r of objs.values()) {
   const res = item[r.type]
   if (!res || res === 'Favor' || r.site || r.growing || (r.type === T.FARM && r.team !== v.team)) continue
   const d = distToObj(v, r)
   if (d < bestD && canReach(from, r, v.team)) { bestD = d; best = r }
  }
  if (best) return sendToGather(v, best)
 }
 return false
}

function construct(u: Unit, o: WorldObj, site: NonNullable<WorldObj['site']>, dt: number) {
 u.time += dt
 site.progress = Math.min(1, site.progress + dt / site.plan.work)
 o.hp = Math.max(o.hp, Math.round(o.maxHp * (0.15 + 0.85 * site.progress)))
 if (site.progress < 1) return
 delete o.site
 o.hp = o.maxHp
 if (isTree(o)) {
  o.growing = true
  growingTrees.add(o)
 }
 game.mapVersion++ // a finished gate opens
 for (const v of units) {
  if (v.goalObj !== o.id) continue
  v.time = 0
  const next = nextSite(v, o)
  if (next && !v.cargo && goObj(v, next)) v.goalObj = next.id
  else if (!postBuildTask(v, o)) { v.goalObj = -1; if (!v.cargo) v.route = [] }
 }
 if (o.team !== game.myTeam) return
 emit.sound('build')
 emit.changed()
 const tree = o.type === T.OLIVE || o.type === T.PINE
 for (const b of (tree ? objs : buildings).values()) if (b.site && b.team === o.team && b.type === o.type) return
 emit.hint(tree ? 'Saplings planted · Villagers will tend them into a full forest' : names[o.type] + ' complete')
}

function nextTree(u: Unit) {
 const tree = forestEdge(u, u.goalAnchor)
 u.time = 0
 if (tree && goObj(u, tree)) { u.goalObj = tree.id; u.goalAnchor = idx(tree.x, tree.y) }
 else { u.goalObj = -1; u.goalAnchor = -1 }
}
/** The current job is gone: carry on with the forest, or stop. */
function nextJob(u: Unit) {
 if (u.goalAnchor >= 0) nextTree(u)
 else u.goalObj = -1
}

/** Heads for the closest Town Center or Resource Depot (accepts Wood, Stone, Gold, and Food). */
function returnLoad(u: Unit) {
 const from = cellOf(u)
 let drop: WorldObj | null = null, best = Infinity
 for (const o of buildings.values()) {
  if (o.team !== u.team || o.site) continue
  if (o.type !== T.TOWN_CENTER && o.type !== T.LUMBER_CAMP) continue
  const length = pathToObj(from, o, u.team)?.length ?? Infinity
  if (length < best) { best = length; drop = o }
 }
 if (drop) return goObj(u, drop)
 const tc = townCenter(u.team)
 return !!tc && goObj(u, tc)
}

function nearestFriendlyTc(u: Unit): WorldObj | null {
 let best: WorldObj | null = null, bestD = Infinity
 for (const o of buildings.values()) {
  if (o.type !== T.TOWN_CENTER || o.team !== u.team || o.site) continue
  const d = distToObj(u, o)
  if (d < bestD) { bestD = d; best = o }
 }
 return best
}

function work(u: Unit, dt: number) {
 const goal = objs.get(u.goalObj)
 if (u.cargo) {
  let delivered = u.amount
  let bestMult = 1
  for (const b of buildings.values()) {
   if (b.team === u.team && !b.site && b.type === T.LUMBER_CAMP && b.level > 1 && distToObj(u, b) <= 2.2) {
    bestMult = Math.max(bestMult, lumberCampBonus(b.level))
   }
  }
  if (bestMult > 1) delivered = Math.round(delivered * bestMult)
  stocks[u.team][u.cargo] += delivered
  u.cargo = ''
  if (u.team === game.myTeam) { emit.sound('drop'); emit.changed() }
  if (u.goalHerd >= 0) {
   const h = herdById.get(u.goalHerd)
   if (h) { if (!goCell(u, cell(h.x, h.y))) u.goalHerd = -1 }
   else nextHerd(u)
   return
  }
  if (goal && (goal.site || item[goal.type])) { if (!goObj(u, goal)) u.goalObj = -1 }
  else nextJob(u)
  return
 }
 if (!goal) { nextJob(u); return }
 if (goal.site) { construct(u, goal, goal.site, dt); return }
 if (goal.type === T.TEMPLE) {
  if (goal.team !== u.team) { u.goalObj = -1; return }
  u.time += dt
  addFavor(u.team, 1.2 * templeFavorMult(goal.level) * techFavorMult(u.team) * dt)
  return
 }
 const resource = item[goal.type]
 if (!resource) { u.goalObj = -1; return }
 const harvestMult = isUnitInZone(u, 'harvest') ? 2 : 1
 if ((u.time += dt * relicGatherMult(u.team) * techGatherMult(u.team, resource) * harvestMult) < GATHER_TIME) return
 if (!returnLoad(u)) { u.goalObj = -1; return }
 u.cargo = resource
 if (goal.type === T.FARM) { u.amount = farmFoodLoad(goal.level) + (hasTech(u.team, 'plow') ? 3 : 0); return }
 u.amount = Math.min(LOAD, goal.left)
 goal.left -= u.amount
 if (goal.left > 0) return
 removeObj(goal)
 if (isTree(goal)) u.goalAnchor = idx(goal.x, goal.y)
}

function validSeekTarget(u: Unit, o: WorldObj, res: Resource) {
 if (item[o.type] !== res || o.site || o.growing) return false
 if (o.type === T.FARM && o.team !== u.team) return false
 return true
}

function nearestSeekTarget(u: Unit, res: Resource, maxDist = Infinity): WorldObj | null {
 const from = cellOf(u)
 if (from < 0) return null
 const home = res === 'Wood' ? -1 : homeCell(u.team, u)
 let best: WorldObj | null = null, bestD = maxDist
 for (const o of objs.values()) {
  if (!validSeekTarget(u, o, res)) continue
  const d = distToObj(u, o)
  if (d >= bestD) continue
  if (!canReach(from, o, u.team)) continue
  if (home >= 0 && !canReach(home, o, u.team)) continue
  bestD = d; best = o
 }
 return best
}

/** Meanders outward from an exhausted rally point until spotting another deposit of the same resource. */
function meanderForResource(u: Unit) {
 const res = u.seekResource
 if (!res) return
 const best = nearestSeekTarget(u, res)
 if (!best) { u.seekResource = ''; return }
 if (distToObj(u, best) <= SEEK_SIGHT && sendToGather(u, best)) return
 const from = cellOf(u)
 if (from < 0) { u.seekResource = ''; return }
 const fx = X(from), fy = Y(from)
 const baseAngle = Math.atan2(best.y + best.h / 2 - fy, best.x + best.w / 2 - fx)
 let moved = false
 for (let tries = 0; tries < 4 && !moved; tries++) {
  const spread = tries === 0 ? 2.4 : 3.2
  const angle = baseAngle + (nextRand() - 0.5) * spread
  const dist = 5 + nextRand() * 3.5
  const tx = Math.max(0, Math.min(N - 1, Math.round(fx + Math.cos(angle) * dist)))
  const ty = Math.max(0, Math.min(N - 1, Math.round(fy + Math.sin(angle) * dist)))
  const to = idx(tx, ty)
  if (to !== from) moved = goCell(u, to)
 }
 if (!moved) {
  const path = pathToObj(from, best, u.team)
  if (path && path.length) moved = goCell(u, path[Math.min(path.length - 1, 6)])
 }
 if (!moved) u.seekResource = ''
}

/** Picks the nearest unexplored (or oldest-visited) walkable land sector for a roaming scout. */
function nextRoamTarget(u: Unit) {
 const at = cellOf(u)
 if (at < 0) return
 const fx = X(at), fy = Y(at)
 markScouted(u.team, fx, fy)
 const grid = teamScouted[u.team]
 const candidates: { cell: number; score: number }[] = []
 // Prefer sectors never explored (stamp === 0); once all explored, revisit oldest-visited sectors.
 for (let sy = 1; sy < SCOUT_N - 1; sy++) for (let sx = 1; sx < SCOUT_N - 1; sx++) {
  const cx = sx * SCOUT_STEP + 2, cy = sy * SCOUT_STEP + 2
  const ci = idx(cx, cy)
  if (!walkable(ci, u.team)) continue
  const d = Math.hypot(cx - fx, cy - fy)
  if (d < 5) continue
  const stamp = grid[sy * SCOUT_N + sx]
  // Unexplored sectors (stamp === 0) always beat explored ones; add small deterministic jitter so multiple scouts fan out.
  const score = (stamp === 0 ? 0 : 1000 + stamp) + d + nextRand() * 6
  candidates.push({ cell: ci, score })
 }
 candidates.sort((a, b) => a.score - b.score)
 for (const c of candidates.slice(0, 8)) {
  if (goCell(u, c.cell)) return
 }
 // Fallback: random nearby walkable step if boxed in
 for (let tries = 0; tries < 6; tries++) {
  const angle = nextRand() * Math.PI * 2, dist = 6 + nextRand() * 8
  const tx = Math.max(4, Math.min(N - 5, Math.round(fx + Math.cos(angle) * dist)))
  const ty = Math.max(4, Math.min(N - 5, Math.round(fy + Math.sin(angle) * dist)))
  if (goCell(u, idx(tx, ty))) return
 }
}

// ----------------------------------------------------------------
export function tickUnit(u: Unit, dt: number) {
 u.flash = Math.max(0, u.flash - dt)
 u.atkCd = Math.max(0, u.atkCd - dt)
 if (u.stunLeft && u.stunLeft > 0) return
 if (u.kind === 'hero' && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 2.5 * dt)
 // Oil & Volley Siege Tower: pours boiling tar onto nearby enemy attackers.
 if (u.kind === 'siege_tower' && teamSiegeTowerSpec[u.team] === 'oil') {
  u.oilCd = Math.max(0, (u.oilCd ?? 0) - dt)
  if (u.oilCd <= 0) {
   const close = units.filter(v => v.hp > 0 && isEnemy(u.team, v.team) && distUnits(u, v) <= 2.2)
   if (close.length) {
    u.oilCd = 1.4
    const oilDmg = Math.round(16 * unitDamageMult(u.team, 'siege_tower'))
    for (const v of close) damageUnit(v, oilDmg)
    spawnBurst(u.x, u.y - 10, '#ff6a1a', 10)
    shockwaves.push({ x: u.x, y: u.y, age: 0, dur: 0.35, maxR: 42, color: '#ff7b24' })
    if (u.team === game.myTeam) emit.sound('hit')
   }
  }
 }

 if (u.attackUnit >= 0) {
  const foe = unitById.get(u.attackUnit)
  if (foe && isEnemy(u.team, foe.team)) { fightUnit(u, foe, dt); return }
  u.attackUnit = -1
  if (u.attackMoveCell >= 0) goCell(u, u.attackMoveCell)
 }
 if (u.attackObj >= 0) {
  const target = objs.get(u.attackObj)
  if (target && isEnemy(u.team, target.team)) { fightBuilding(u, target, dt); return }
  u.attackObj = -1
  if (u.attackMoveCell >= 0) goCell(u, u.attackMoveCell)
 }
 if (u.repairObj >= 0) {
  const o = objs.get(u.repairObj)
  if (o && !o.site && o.hp < o.maxHp && isAlly(o.team, u.team)) { repair(u, o, dt); return }
  u.repairObj = -1; u.time = 0
 }
 if (u.tendObj >= 0) {
  const o = objs.get(u.tendObj)
  if (o && !o.site && o.growing) { tend(u, o, dt); return }
  u.tendObj = -1; u.time = 0
 }
 // Relic pickup & garrisoning at a friendly Town Center.
 if (u.relic >= 0) {
  const tc = nearestFriendlyTc(u)
  if (tc && distToObj(u, tc) <= 1.8) {
   const kind = u.relic
   teamRelics[u.team].push(kind)
   u.relic = -1; u.goalObj = -1; u.route = []
   spawnBurst(tc.cx, tc.cy - 26, '#e08cff', 16)
   if (u.team === game.myTeam) {
    const spec = RELIC_SPECS[kind] ?? RELIC_SPECS[0]
    emit.sound('ageUp'); emit.changed()
    emit.hint(`Relic garrisoned! ${spec.name} (${spec.bonus})`)
   }
   return
  }
  if (!u.route.length && tc) goObj(u, tc)
 } else if (u.kind !== 'villager' && u.goalObj >= 0) {
  const target = objs.get(u.goalObj)
  if (target?.type === T.RELIC) {
   if (distToObj(u, target) <= 1.65) {
    const kind = target.relicKind ?? 0
    u.relic = kind
    removeObj(target)
    u.goalObj = -1; u.route = []
    const tc = nearestFriendlyTc(u)
    if (tc) goObj(u, tc)
    if (u.team === game.myTeam) {
     const spec = RELIC_SPECS[kind] ?? RELIC_SPECS[0]
     emit.sound('drop')
     emit.hint(`Picked up ${spec.name} (${spec.bonus}) · Carrying to Town Center!`)
    }
    return
   } else if (!u.route.length && !goObj(u, target)) {
    u.goalObj = -1
   }
  } else u.goalObj = -1
 }
 // Auto-Scout / Roam: explores unexplored & obscured areas without getting stuck fighting.
 if (u.roaming) {
  if (u.route.length) {
   step(u, dt)
   if ((u.time += dt) >= 0.45) {
    u.time = 0
    const at = cellOf(u)
    if (at >= 0) markScouted(u.team, X(at), Y(at))
   }
  } else {
   nextRoamTarget(u)
  }
  return
 }
 // Attack-moving soldiers engage enemies spotted along the way; idle soldiers also pick fights per stance.
 if (u.kind !== 'villager' && u.relic < 0 && (!u.route.length || u.attackMoveCell >= 0)) {
  const range = unitRange(u.team, u.kind)
  const unitSight = u.stance === 'stand' ? range : Math.max(u.attackMoveCell >= 0 ? 6.0 : 5.5, range)
  const bldSight = u.stance === 'stand' ? range + 0.35 : Math.max(u.attackMoveCell >= 0 ? 4.5 : 4.2, range + 0.35)
  if (u.stance === 'defensive' && u.guardCell < 0 && !u.route.length) u.guardCell = cellOf(u)
  const leashed = u.stance === 'defensive' && u.attackMoveCell < 0 && u.guardCell >= 0
  const foe = nearestEnemyUnit(u, unitSight)
  if (foe && (!leashed || distFromCell(foe, u.guardCell) <= DEFENSIVE_LEASH + range)) {
   u.attackUnit = foe.id; return
  }
  const target = nearestEnemyBuilding(u, bldSight)
  if (target && (!leashed || objDistFromCell(target, u.guardCell) <= DEFENSIVE_LEASH + range)) {
   u.attackObj = target.id; return
  }
  if (!u.route.length && leashed && distFromCell(u, u.guardCell) > 1.5) {
   goCell(u, u.guardCell)
  }
  if (!u.route.length && u.attackMoveCell >= 0) {
   const at = cellOf(u)
   if (at < 0 || Math.hypot(X(at) - X(u.attackMoveCell), Y(at) - Y(u.attackMoveCell)) <= 2.5 || !goCell(u, u.attackMoveCell)) {
    u.attackMoveCell = -1
   }
  }
 }
 if (!u.cargo && u.goalObj >= 0 && !objs.has(u.goalObj)) { u.route = []; nextJob(u); return }
 if (u.kind === 'villager' && !u.cargo && u.goalHerd >= 0) {
  const h = herdById.get(u.goalHerd)
  if (h) { harvestHerd(u, h, dt); return }
  nextHerd(u)
  return
 }
 if (u.route.length) {
  step(u, dt)
  if (u.kind === 'villager' && u.seekResource && u.goalObj < 0 && !u.cargo && (u.time += dt) >= 0.4) {
   u.time = 0
   const near = nearestSeekTarget(u, u.seekResource, SEEK_SIGHT)
   if (near) sendToGather(u, near)
  }
 } else if (u.kind === 'villager') {
  if (u.goalObj < 0 && !u.cargo && u.seekResource) meanderForResource(u)
  else work(u, dt)
 }
}
