// Damage, targeting, projectiles, God Powers and winning.
import { abilityCooldownRate, abilityHealStats, abilityMeteorStats, BONUS_DAMAGE, HERO_VS_MYTH, MYTH_VS_HUMAN, T, TEAM_HUE, TEAM_NAME } from './config'
import type { GodPower, ProjectileKind, Team, UnitKind } from './config'
import { healSparkle, shockwaves, spawnBurst, tickShockwaves } from './effects'
import { emit } from './events'
import { cell, idx, toGridX, toGridY, valid, X, Y } from './grid'
import {
 addObj, buildings, game, gpCooldown, healSprings, isAlly, isEnemy, meteors, objs, occ, projectiles, removeObj, removeUnit, teamAbilities, unitById, units
} from './state'
import type { Unit, WorldObj } from './state'

// ---------------------------------------------------------------- Distances (in cells)
export function distUnits(a: Unit, b: Unit) {
 return Math.hypot(toGridX(a.x, a.y) - toGridX(b.x, b.y), toGridY(a.x, a.y) - toGridY(b.x, b.y))
}
export function distToObj(u: Unit, o: WorldObj) {
 const gx = toGridX(u.x, u.y), gy = toGridY(u.x, u.y)
 const nx = Math.max(o.x, Math.min(o.x + o.w - 1, gx)), ny = Math.max(o.y, Math.min(o.y + o.h - 1, gy))
 return Math.hypot(gx - nx, gy - ny)
}
export function distObjs(a: WorldObj, b: WorldObj) {
 const dx = Math.max(0, Math.max(a.x - (b.x + b.w - 1), b.x - (a.x + a.w - 1)))
 const dy = Math.max(0, Math.max(a.y - (b.y + b.h - 1), b.y - (a.y + a.h - 1)))
 return Math.hypot(dx, dy)
}

// Grid distances are at least the offset along either axis, so far targets are skipped without a square root.
export function nearestEnemyUnit(u: Unit, maxCells: number): Unit | null {
 const gx = toGridX(u.x, u.y), gy = toGridY(u.x, u.y)
 let best: Unit | null = null, bestD = maxCells
 for (const v of units) {
  const dx = gx - toGridX(v.x, v.y)
  if (dx >= bestD || dx <= -bestD) continue
  const dy = gy - toGridY(v.x, v.y)
  if (dy >= bestD || dy <= -bestD || v.hp <= 0 || !isEnemy(u.team, v.team)) continue
  const d = Math.hypot(dx, dy)
  if (d < bestD) { bestD = d; best = v }
 }
 return best
}
export function nearestEnemyBuilding(u: Unit, maxCells: number, wanted?: (o: WorldObj) => boolean): WorldObj | null {
 let best: WorldObj | null = null, bestD = maxCells
 for (const o of buildings.values()) {
  if (!isEnemy(u.team, o.team) || (wanted && !wanted(o))) continue
  const d = distToObj(u, o)
  if (d < bestD) { bestD = d; best = o }
 }
 return best
}
export const nearestEnemyWall = (u: Unit) => nearestEnemyBuilding(u, Infinity, o => o.type === T.WALL || o.type === T.GATE)

export function nearestEnemyTo(o: WorldObj, maxCells: number): Unit | null {
 let best: Unit | null = null, bestD = maxCells
 for (const u of units) {
  if (!isEnemy(o.team, u.team)) continue
  const d = distToObj(u, o)
  if (d < bestD) { bestD = d; best = u }
 }
 return best
}
export function nearestEnemyBuildingTo(o: WorldObj, maxCells: number): WorldObj | null {
 let best: WorldObj | null = null, bestD = maxCells
 for (const b of buildings.values()) {
  if (!isEnemy(o.team, b.team)) continue
  const d = distObjs(o, b)
  if (d <= bestD && (best === null || d < bestD)) { bestD = d; best = b }
 }
 return best
}

// ---------------------------------------------------------------- Damage
const isHumanSoldier = (k: UnitKind) => k === 'infantry' || k === 'ranged' || k === 'cavalry'
export function withBonus(dmg: number, bonusVs: UnitKind | undefined, target: Unit, attackerKind?: UnitKind) {
 if (attackerKind === 'hero' && target.kind === 'myth') return Math.round(dmg * HERO_VS_MYTH)
 if (attackerKind === 'myth' && isHumanSoldier(target.kind)) return Math.round(dmg * MYTH_VS_HUMAN)
 return Math.round(dmg * (bonusVs === target.kind ? BONUS_DAMAGE : 1))
}

export function damageUnit(target: Unit, dmg: number) {
 target.hp -= dmg; target.flash = 0.16
 if (target.hp > 0) return
 spawnBurst(target.x, target.y, `hsl(${TEAM_HUE[target.team]} 76% 58%)`, 8)
 if (target.relic >= 0) {
  const c = cell(target.x, target.y)
  const gx = c >= 0 ? X(c) : 36, gy = c >= 0 ? Y(c) : 36
  let placed = false
  for (let r = 0; r <= 4 && !placed; r++) {
   for (let dy = -r; dy <= r && !placed; dy++) for (let dx = -r; dx <= r && !placed; dx++) {
    const nx = gx + dx, ny = gy + dy
    if (!valid(nx, ny) || game.terrain[idx(nx, ny)] >= 3 || occ[idx(nx, ny)] >= 0) continue
    const dropped = addObj(T.RELIC, nx, ny)
    dropped.relicKind = target.relic
    placed = true
   }
  }
  target.relic = -1
 }
 removeUnit(target)
 for (const u of units) if (u.attackUnit === target.id) u.attackUnit = -1
 for (const b of buildings.values()) if (b.targetUnit === target.id) delete b.targetUnit
 emit.changed()
}

export function damageObj(target: WorldObj, dmg: number) {
 target.hp -= dmg; target.flash = 0.16
 if (target.hp > 0) return
 spawnBurst(target.cx, target.cy, `hsl(${TEAM_HUE[target.team]} 76% 52%)`, 14)
 removeObj(target)
 if (target.type === T.TOWN_CENTER) addObj(T.SETTLEMENT, target.x, target.y)
 for (const u of units) {
  if (u.attackObj === target.id) u.attackObj = -1
  if (u.goalObj === target.id) u.goalObj = -1
  if (u.repairObj === target.id) u.repairObj = -1
 }
 for (const b of buildings.values()) if (b.targetObj === target.id) delete b.targetObj
 if (target.type === T.TOWN_CENTER) {
  emit.hint(`${game.seats[target.team].name || TEAM_NAME[target.team]} Town Center destroyed!`)
  checkMatchEnd()
 }
 emit.changed()
}

/** The last alliance with a Town Center wins. With a single alliance (sandbox) the match never ends. */
function checkMatchEnd() {
 if (game.over || game.editing) return
 const playing = game.seats.filter(s => s.kind !== 'empty')
 if (new Set(playing.map(s => s.allyGroup)).size <= 1) return
 const alive = new Set<number>()
 for (const o of buildings.values()) {
  if (o.type === T.TOWN_CENTER && game.seats[o.team].kind !== 'empty') alive.add(game.seats[o.team].allyGroup)
 }
 const survived = game.watching || alive.has(game.seats[game.myTeam].allyGroup)
 if (survived && alive.size > 1) return
 const winners = playing.filter(s => alive.has(s.allyGroup)).map(s => s.name || TEAM_NAME[s.team])
 game.over = survived ? 'victory' : 'defeat'
 emit.gameOver(game.over, survived ? winners.join(' & ') : winners.length === 1 ? winners[0] : '')
}

// ---------------------------------------------------------------- Projectiles
export function shoot(
 from: { team: Team }, sx: number, sy: number, target: Unit | WorldObj, dmg: number, bonusVs?: UnitKind,
 opts?: { kind?: ProjectileKind; splash?: number; buildingMult?: number }
) {
 const atUnit = 'kind' in target
 const tx = atUnit ? target.x : target.cx, ty = atUnit ? target.y - 12 : target.cy - 18
 const kind = opts?.kind ?? 'arrow'
 const speed = kind === 'fireboulder' ? 185 : kind === 'boulder' ? 210 : kind === 'bolt' ? 320 : 260
 const maxDur = kind === 'fireboulder' || kind === 'boulder' ? 1.1 : 0.55
 projectiles.push({
  sx, sy, tx, ty, t: 0, dur: Math.max(0.16, Math.min(maxDur, Math.hypot(tx - sx, ty - sy) / speed)),
  dmg, team: from.team, bonusVs, targetUnit: atUnit ? target.id : -1, targetObj: atUnit ? -1 : target.id,
  color: kind === 'fireboulder' ? '#ff7a29' : kind === 'boulder' ? '#8c96a6' : kind === 'bolt' ? '#e8f4ff' : `hsl(${TEAM_HUE[from.team]} 90% 78%)`,
  kind, splash: opts?.splash, buildingMult: opts?.buildingMult
 })
 emit.sound('arrow')
}

export function tickProjectiles(dt: number) {
 for (let k = projectiles.length - 1; k >= 0; k--) {
  const p = projectiles[k]
  if ((p.t += dt) < p.dur) continue
  projectiles.splice(k, 1)
  const u = unitById.get(p.targetUnit), o = objs.get(p.targetObj)
  const bMult = p.buildingMult ?? 1
  if (u) damageUnit(u, withBonus(p.dmg, p.bonusVs, u))
  else if (o) damageObj(o, Math.round(p.dmg * bMult))
  if (p.splash && p.splash > 0) {
   const sx = u ? u.x : o ? o.cx : p.tx, sy = u ? u.y : o ? o.cy : p.ty
   const gx = toGridX(sx, sy), gy = toGridY(sx, sy)
   const fire = p.kind === 'fireboulder'
   spawnBurst(p.tx, p.ty, fire ? '#ff7a29' : '#9aa4b2', fire ? 14 : 9)
   if (fire) shockwaves.push({ x: sx, y: sy, age: 0, dur: 0.35, maxR: 48, color: '#ff8a3d' })
   for (const v of units.slice()) {
    if (v.id === p.targetUnit || v.hp <= 0 || !isEnemy(p.team, v.team)) continue
    if (Math.hypot(toGridX(v.x, v.y) - gx, toGridY(v.x, v.y) - gy) <= p.splash) {
     damageUnit(v, Math.max(1, Math.round(p.dmg * 0.5)))
    }
   }
   for (const b of [...buildings.values()]) {
    if (b.id === p.targetObj || !isEnemy(p.team, b.team)) continue
    const nx = Math.max(b.x, Math.min(b.x + b.w - 1, gx)), ny = Math.max(b.y, Math.min(b.y + b.h - 1, gy))
    if (Math.hypot(gx - nx, gy - ny) <= p.splash) {
     damageObj(b, Math.max(1, Math.round(p.dmg * bMult * 0.5)))
    }
   }
  }
 }
}

// ---------------------------------------------------------------- God Powers
export const GOD_POWERS: Record<GodPower, { name: string; age: number; cooldown: number; radius: number; buildingRadius: number }> = {
 heal: { name: 'Healing Spring', age: 2, cooldown: 75, radius: 95, buildingRadius: 0 },
 meteor: { name: 'Meteor Strike', age: 3, cooldown: 90, radius: 115, buildingRadius: 125 }
}
export const cooldownRate = (team: Team) => abilityCooldownRate(teamAbilities[team].cooldown)
export const powerRadius = (team: Team, power: GodPower) =>
 power === 'heal' ? abilityHealStats(teamAbilities[team].heal).radius : abilityMeteorStats(teamAbilities[team].meteor).radius
export const powerBuildingRadius = (team: Team, power: GodPower) =>
 power === 'meteor' ? abilityMeteorStats(teamAbilities[team].meteor).buildingRadius : 0

export function castGodPower(team: Team, power: GodPower, x: number, y: number) {
 gpCooldown[team][power] = GOD_POWERS[power].cooldown
 if (power === 'heal') {
  const s = abilityHealStats(teamAbilities[team].heal)
  healSprings.push({ x, y, team, left: s.duration, pulse: 0, radius: s.radius, rate: s.rate })
  spawnBurst(x, y, '#73fff0', 14)
 } else {
  const s = abilityMeteorStats(teamAbilities[team].meteor)
  meteors.push({ sx: x - 150, sy: y - 340, tx: x, ty: y, t: 0, dur: 0.65, team, radius: s.radius, buildingRadius: s.buildingRadius, unitDmg: s.unitDmg, buildingDmg: s.buildingDmg })
 }
 emit.sound(power)
}

// Areas of effect are squashed vertically to match the isometric ground.
export const AREA_SQUASH = 1.45
export const areaDistance = (x: number, y: number, ax: number, ay: number) => Math.hypot(x - ax, (y - ay) * AREA_SQUASH)

export function tickGodPowers(dt: number) {
 for (let t = 0; t < gpCooldown.length; t++) {
  const step = dt * cooldownRate(t as Team)
  gpCooldown[t].heal = Math.max(0, gpCooldown[t].heal - step)
  gpCooldown[t].meteor = Math.max(0, gpCooldown[t].meteor - step)
 }

 for (let k = healSprings.length - 1; k >= 0; k--) {
  const hs = healSprings[k]
  hs.left -= dt; hs.pulse += dt
  if (hs.left <= 0) { healSprings.splice(k, 1); continue }
  for (const u of units) {
   if (u.hp < u.maxHp && isAlly(hs.team, u.team) && areaDistance(u.x, u.y, hs.x, hs.y) <= hs.radius) u.hp = Math.min(u.maxHp, u.hp + hs.rate * dt)
  }
  if (Math.random() < dt * 7) healSparkle(hs.x, hs.y)
 }

 for (let k = meteors.length - 1; k >= 0; k--) {
  const m = meteors[k]
  if ((m.t += dt) < m.dur) continue
  meteors.splice(k, 1)
  shockwaves.push({ x: m.tx, y: m.ty, age: 0, dur: 0.55, maxR: Math.round(m.radius * 1.05), color: '#ff7a33' })
  spawnBurst(m.tx, m.ty, '#ff9d3b', 22)
  spawnBurst(m.tx, m.ty, '#ff4522', 14)
  for (const u of units.slice()) {
   const d = areaDistance(u.x, u.y, m.tx, m.ty)
   if (d <= m.radius && isEnemy(m.team, u.team)) damageUnit(u, Math.round(m.unitDmg * (1 - 0.35 * d / m.radius)))
  }
  for (const o of [...buildings.values()]) {
   const d = areaDistance(o.cx, o.cy, m.tx, m.ty)
   if (d <= m.buildingRadius && isEnemy(m.team, o.team)) damageObj(o, Math.round(m.buildingDmg * (1 - 0.3 * d / m.buildingRadius)))
  }
 }
 tickShockwaves(dt)
}
