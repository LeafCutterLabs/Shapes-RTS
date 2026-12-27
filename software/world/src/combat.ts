// Damage, targeting, projectiles, God Powers and winning.
import { abilityCooldownRate, abilityHealStats, abilityMasteryMult, abilityMeteorStats, BONUS_DAMAGE, GOD_POWER_ORDER, GOD_POWER_SPECS, HERO_VS_MYTH, MYTH_VS_HUMAN, T, TEAM_HUE, TEAM_NAME } from './config'
import type { GodPower, ProjectileKind, Team, UnitKind } from './config'
import { healSparkle, shockwaves, spawnBurst, tickShockwaves } from './effects'
import { emit } from './events'
import { cell, idx, px, py, toGridX, toGridY, valid, X, Y } from './grid'
import { walkable } from './paths'
import { footprintOpen } from './placement'
import {
 addObj, buildings, game, gpCooldown, healSprings, isAlly, isEnemy, lightningBolts, lightningStorms, meteors, nextRand, objs, occ, powerTraps, powerZones, projectiles, removeObj, removeUnit, spawnUnit, teamAbilities, tornadoes, unitById, units
} from './state'
import type { PowerZoneKind, Unit, WorldObj } from './state'

// ---------------------------------------------------------------- Distances (in cells)
export function distUnits(a: Unit, b: Unit) {
 const dx = toGridX(a.x, a.y) - toGridX(b.x, b.y), dy = toGridY(a.x, a.y) - toGridY(b.x, b.y)
 return Math.sqrt(dx * dx + dy * dy)
}
export function distToObj(u: Unit, o: WorldObj) {
 const gx = toGridX(u.x, u.y), gy = toGridY(u.x, u.y)
 const nx = gx < o.x ? o.x : gx > o.x + o.w - 1 ? o.x + o.w - 1 : gx
 const ny = gy < o.y ? o.y : gy > o.y + o.h - 1 ? o.y + o.h - 1 : gy
 const dx = gx - nx, dy = gy - ny
 return Math.sqrt(dx * dx + dy * dy)
}
export function distObjs(a: WorldObj, b: WorldObj) {
 const dx = Math.max(0, Math.max(a.x - (b.x + b.w - 1), b.x - (a.x + a.w - 1)))
 const dy = Math.max(0, Math.max(a.y - (b.y + b.h - 1), b.y - (a.y + a.h - 1)))
 return Math.sqrt(dx * dx + dy * dy)
}

// Grid distances are at least the offset along either axis, so far targets are skipped without a square root.
export function nearestEnemyUnit(u: Unit, maxCells: number): Unit | null {
 const gx = toGridX(u.x, u.y), gy = toGridY(u.x, u.y), hasZones = powerZones.length > 0
 let best: Unit | null = null, bestD = maxCells, bestD2 = maxCells * maxCells
 for (let i = 0; i < units.length; i++) {
  const v = units[i]
  if (v.hp <= 0 || !isEnemy(u.team, v.team)) continue
  const dx = gx - toGridX(v.x, v.y)
  if (dx >= bestD || dx <= -bestD) continue
  const dy = gy - toGridY(v.x, v.y)
  if (dy >= bestD || dy <= -bestD) continue
  const d2 = dx * dx + dy * dy
  if (d2 >= bestD2 || (hasZones && isUnitCloaked(v))) continue
  bestD2 = d2; bestD = Math.sqrt(d2); best = v
 }
 return best
}
export function nearestEnemyBuilding(u: Unit, maxCells: number, wanted?: (o: WorldObj) => boolean): WorldObj | null {
 const gx = toGridX(u.x, u.y), gy = toGridY(u.x, u.y)
 let best: WorldObj | null = null, bestD2 = maxCells * maxCells
 for (const o of buildings.values()) {
  if (!isEnemy(u.team, o.team) || (wanted && !wanted(o))) continue
  const nx = gx < o.x ? o.x : gx > o.x + o.w - 1 ? o.x + o.w - 1 : gx
  const ny = gy < o.y ? o.y : gy > o.y + o.h - 1 ? o.y + o.h - 1 : gy
  const dx = gx - nx, dy = gy - ny, d2 = dx * dx + dy * dy
  if (d2 < bestD2) { bestD2 = d2; best = o }
 }
 return best
}
export const nearestEnemyWall = (u: Unit) => nearestEnemyBuilding(u, Infinity, o => o.type === T.WALL || o.type === T.GATE)

export function nearestEnemyTo(o: WorldObj, maxCells: number): Unit | null {
 const ox0 = o.x, ox1 = o.x + o.w - 1, oy0 = o.y, oy1 = o.y + o.h - 1, hasZones = powerZones.length > 0
 let best: Unit | null = null, bestD2 = maxCells * maxCells
 for (let i = 0; i < units.length; i++) {
  const u = units[i]
  if (!isEnemy(o.team, u.team)) continue
  const gx = toGridX(u.x, u.y), gy = toGridY(u.x, u.y)
  const nx = gx < ox0 ? ox0 : gx > ox1 ? ox1 : gx
  const ny = gy < oy0 ? oy0 : gy > oy1 ? oy1 : gy
  const dx = gx - nx, dy = gy - ny, d2 = dx * dx + dy * dy
  if (d2 >= bestD2 || (hasZones && isUnitCloaked(u))) continue
  bestD2 = d2; best = u
 }
 return best
}
export function nearestEnemyBuildingTo(o: WorldObj, maxCells: number): WorldObj | null {
 let best: WorldObj | null = null, bestD2 = maxCells * maxCells
 for (const b of buildings.values()) {
  if (!isEnemy(o.team, b.team)) continue
  const dx = Math.max(0, Math.max(o.x - (b.x + b.w - 1), b.x - (o.x + o.w - 1)))
  const dy = Math.max(0, Math.max(o.y - (b.y + b.h - 1), b.y - (o.y + o.h - 1)))
  const d2 = dx * dx + dy * dy
  if (d2 <= bestD2 && (best === null || d2 < bestD2)) { bestD2 = d2; best = b }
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
 const actual = target.illusionLeft && target.illusionLeft > 0 ? Math.max(1, dmg) : Math.max(1, Math.round(dmg * aegisMult(target.team, target.x, target.y)))
 target.hp -= actual; target.flash = 0.16
 if (target.hp > 0) return
 spawnBurst(target.x, target.y, target.illusionLeft ? '#d8b4ff' : `hsl(${TEAM_HUE[target.team]} 76% 58%)`, 8)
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
 target.hp -= Math.max(1, Math.round(dmg * aegisMult(target.team, target.cx, target.cy))); target.flash = 0.16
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
export const GOD_POWERS = GOD_POWER_SPECS
export const cooldownRate = (team: Team) => abilityCooldownRate(teamAbilities[team].cooldown)
export const masteryMult = (team: Team) => abilityMasteryMult(teamAbilities[team].mastery)
export const powerRadius = (team: Team, power: GodPower) => {
 if (power === 'heal') return abilityHealStats(teamAbilities[team].heal).radius
 if (power === 'meteor') return abilityMeteorStats(teamAbilities[team].meteor).radius
 if (power === 'goldvein') return GOD_POWER_SPECS.goldvein.radius
 return Math.round(GOD_POWER_SPECS[power].radius * masteryMult(team))
}
export const powerBuildingRadius = (team: Team, power: GodPower) => {
 if (power === 'meteor') return abilityMeteorStats(teamAbilities[team].meteor).buildingRadius
 const base = GOD_POWER_SPECS[power].buildingRadius
 return base > 0 ? Math.round(base * masteryMult(team)) : 0
}

// Areas of effect are squashed vertically to match the isometric ground.
export const AREA_SQUASH = 1.45
export const areaDistance = (x: number, y: number, ax: number, ay: number) => {
 const dx = x - ax, dy = (y - ay) * AREA_SQUASH
 return Math.sqrt(dx * dx + dy * dy)
}

export function isUnitInZone(u: Unit, kind: PowerZoneKind): boolean {
 if (!powerZones.length) return false
 for (let i = 0; i < powerZones.length; i++) {
  const z = powerZones[i]
  if (z.kind === kind && isAlly(z.team, u.team) && areaDistance(u.x, u.y, z.x, z.y) <= z.radius) return true
 }
 return false
}
export const isUnitCloaked = (u: Unit) => powerZones.length > 0 && isUnitInZone(u, 'mist')
export function aegisMult(team: Team, x: number, y: number): number {
 if (!powerZones.length) return 1
 for (let i = 0; i < powerZones.length; i++) {
  const z = powerZones[i]
  if (z.kind === 'aegis' && isAlly(z.team, team) && areaDistance(x, y, z.x, z.y) <= z.radius) return 0.3
 }
 return 1
}

function unitAtCell(c: number): boolean {
 for (const u of units) if (cell(u.x, u.y) === c) return true
 return false
}

export function castGodPower(team: Team, power: GodPower, x: number, y: number) {
 gpCooldown[team][power] = GOD_POWER_SPECS[power].cooldown
 const m = masteryMult(team), r = powerRadius(team, power), br = powerBuildingRadius(team, power)
 const gx = Math.round(toGridX(x, y)), gy = Math.round(toGridY(x, y))

 switch (power) {
  case 'heal': {
   const s = abilityHealStats(teamAbilities[team].heal)
   healSprings.push({ x, y, team, left: s.duration, pulse: 0, radius: s.radius, rate: s.rate })
   spawnBurst(x, y, '#73fff0', 14)
   emit.sound('heal')
   break
  }
  case 'meteor': {
   const s = abilityMeteorStats(teamAbilities[team].meteor)
   meteors.push({ sx: x - 150, sy: y - 340, tx: x, ty: y, t: 0, dur: 0.65, team, radius: s.radius, buildingRadius: s.buildingRadius, unitDmg: s.unitDmg, buildingDmg: s.buildingDmg })
   emit.sound('meteor')
   break
  }
  case 'forest': {
   const span = Math.ceil(r / 18) + 2
   let grown = 0
   const maxTrees = Math.round(14 * m)
   for (let dy = -span; dy <= span && grown < maxTrees; dy++) {
    for (let dx = -span; dx <= span && grown < maxTrees; dx++) {
     const nx = gx + dx, ny = gy + dy
     if (!valid(nx, ny)) continue
     const ci = idx(nx, ny)
     if (game.terrain[ci] >= 3 || occ[ci] >= 0 || unitAtCell(ci)) continue
     if (areaDistance(px(ci), py(ci), x, y) > r) continue
     const treeType = nextRand() < 0.55 ? T.OLIVE : T.PINE
     const tree = addObj(treeType, nx, ny)
     tree.tier = m > 1.1 ? 2 : (nextRand() < 0.5 ? 2 : 1)
     tree.left = tree.maxLeft = 30 * (tree.tier + 1)
     grown++
    }
   }
   spawnBurst(x, y, '#46c96b', 18)
   emit.sound('heal')
   break
  }
  case 'goldvein': {
   let refilled = false
   for (const o of objs.values()) {
    if (o.type === T.GOLD && Math.hypot(o.cx - x, o.cy - y) <= 65) {
     const add = Math.round(300 * m)
     o.left += add; o.maxLeft = Math.max(o.maxLeft, o.left)
     spawnBurst(o.cx, o.cy, '#ffd43b', 16)
     refilled = true; break
    }
   }
   if (!refilled) {
    let placed = false
    for (let rad = 0; rad <= 5 && !placed; rad++) {
     for (let dy = -rad; dy <= rad && !placed; dy++) for (let dx = -rad; dx <= rad && !placed; dx++) {
      const nx = gx + dx - 1, ny = gy + dy - 1
      if (!footprintOpen(nx, ny, 2, 3)) continue
      const g = addObj(T.GOLD, nx, ny)
      g.left = g.maxLeft = Math.round(450 * m)
      spawnBurst(g.cx, g.cy, '#ffd43b', 18)
      placed = true
     }
    }
   }
   emit.sound('ageUp')
   break
  }
  case 'harvest':
   powerZones.push({ kind: 'harvest', x, y, team, left: 20 * m, dur: 20 * m, pulse: 0, radius: r })
   spawnBurst(x, y, '#ffe066', 14); emit.sound('heal'); break
  case 'skyeye':
   powerZones.push({ kind: 'skyeye', x, y, team, left: 25 * m, dur: 25 * m, pulse: 0, radius: r })
   spawnBurst(x, y, '#8ce3ff', 14); emit.sound('select'); break
  case 'mist':
   powerZones.push({ kind: 'mist', x, y, team, left: 14 * m, dur: 14 * m, pulse: 0, radius: r })
   spawnBurst(x, y, '#d4eef7', 16); emit.sound('heal'); break
  case 'aegis':
   powerZones.push({ kind: 'aegis', x, y, team, left: 10 * m, dur: 10 * m, pulse: 0, radius: r })
   spawnBurst(x, y, '#ffd970', 18); emit.sound('ageUp'); break
  case 'warcry':
   powerZones.push({ kind: 'warcry', x, y, team, left: 15 * m, dur: 15 * m, pulse: 0, radius: r })
   shockwaves.push({ x, y, age: 0, dur: 0.45, maxR: r, color: '#ff7043' })
   spawnBurst(x, y, '#ff8a50', 16); emit.sound('raid'); break
  case 'quicksand':
   powerTraps.push({ kind: 'quicksand', x, y, team, radius: r, triggered: false, left: 90, pulse: 0, power: m })
   if (isAlly(game.myTeam, team)) spawnBurst(x, y, '#e6b85c', 10)
   emit.sound('build'); break
  case 'shock':
   powerTraps.push({ kind: 'shock', x, y, team, radius: r, triggered: false, left: 90, pulse: 0, power: m })
   if (isAlly(game.myTeam, team)) spawnBurst(x, y, '#5ce1ff', 10)
   emit.sound('select'); break
  case 'mirage': {
   const roster: UnitKind[] = ['infantry', 'ranged', 'cavalry', 'infantry', 'ranged', 'cavalry', 'infantry', 'ranged']
   const count = Math.min(roster.length, 5 + teamAbilities[team].mastery)
   let spawned = 0
   for (let rad = 0; rad <= 4 && spawned < count; rad++) {
    for (let dy = -rad; dy <= rad && spawned < count; dy++) for (let dx = -rad; dx <= rad && spawned < count; dx++) {
     const nx = gx + dx, ny = gy + dy
     if (!valid(nx, ny)) continue
     const ci = idx(nx, ny)
     if (!walkable(ci, team)) continue
     const u = spawnUnit(roster[spawned], team, ci)
     u.hp = 1; u.illusionLeft = 20 * m
     spawned++
    }
   }
   spawnBurst(x, y, '#c084ff', 18); emit.sound('heal'); break
  }
  case 'stonering': {
   const inner = 2.6 * Math.sqrt(m), outer = 3.7 * Math.sqrt(m), span = Math.ceil(outer) + 1
   for (let dy = -span; dy <= span; dy++) for (let dx = -span; dx <= span; dx++) {
    const d = Math.hypot(dx, dy)
    if (d < inner || d > outer) continue
    const nx = gx + dx, ny = gy + dy
    if (!valid(nx, ny)) continue
    const ci = idx(nx, ny)
    if (game.terrain[ci] >= 3 || occ[ci] >= 0 || unitAtCell(ci)) continue
    const w = addObj(T.WALL, nx, ny, 0, team)
    w.tempLeft = 16 * m
   }
   shockwaves.push({ x, y, age: 0, dur: 0.4, maxR: r, color: '#b8c4d4' })
   spawnBurst(x, y, '#b8c4d4', 18); emit.sound('build'); break
  }
  case 'frost': {
   const dur = 7 * m
   for (const u of units) {
    if (isEnemy(team, u.team) && areaDistance(u.x, u.y, x, y) <= r) u.stunLeft = Math.max(u.stunLeft ?? 0, dur)
   }
   for (const o of buildings.values()) {
    if (isEnemy(team, o.team) && areaDistance(o.cx, o.cy, x, y) <= br) o.frozenLeft = Math.max(o.frozenLeft ?? 0, dur)
   }
   shockwaves.push({ x, y, age: 0, dur: 0.5, maxR: r, color: '#7ee8ff' })
   spawnBurst(x, y, '#a8f0ff', 22); emit.sound('heal'); break
  }
  case 'tornado': {
   const ang = nextRand() * Math.PI * 2, spd = 34
   tornadoes.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd * 0.6, team, left: 12 * m, radius: r, dps: 35 * m, bldgDps: 55 * m, pulse: 0, turnCd: 1.1 })
   spawnBurst(x, y, '#d0ecff', 18); emit.sound('meteor'); break
  }
  case 'storm': {
   lightningStorms.push({ x, y, team, left: 10 * m, radius: r, boltCd: 0.1, dmg: Math.round(95 * m), pulse: 0 })
   spawnBurst(x, y, '#80d8ff', 18); emit.sound('meteor'); break
  }
 }
}

export function tickGodPowers(dt: number) {
 for (let t = 0; t < gpCooldown.length; t++) {
  const step = dt * cooldownRate(t as Team), cd = gpCooldown[t]
  for (const p of GOD_POWER_ORDER) if (cd[p] > 0) cd[p] = Math.max(0, cd[p] - step)
 }

 // Unit status timers (stun, slow, mirage illusions) without per-tick array allocation.
 let expiredUnits: Unit[] | null = null
 for (let i = 0; i < units.length; i++) {
  const u = units[i]
  if (u.stunLeft && u.stunLeft > 0) u.stunLeft = Math.max(0, u.stunLeft - dt)
  if (u.slowLeft && u.slowLeft > 0) u.slowLeft = Math.max(0, u.slowLeft - dt)
  if (u.illusionLeft !== undefined) {
   u.illusionLeft -= dt
   if (u.illusionLeft <= 0) (expiredUnits ??= []).push(u)
  }
 }
 if (expiredUnits) {
  for (const u of expiredUnits) {
   spawnBurst(u.x, u.y, '#d8b4ff', 6)
   removeUnit(u)
   for (const other of units) if (other.attackUnit === u.id) other.attackUnit = -1
   for (const b of buildings.values()) if (b.targetUnit === u.id) delete b.targetUnit
  }
 }

 // Building status timers (Frost Nova freeze, Stone Ring temporary walls) without per-tick array allocation.
 let expiredBldgs: WorldObj[] | null = null
 for (const o of buildings.values()) {
  if (o.frozenLeft && o.frozenLeft > 0) o.frozenLeft = Math.max(0, o.frozenLeft - dt)
  if (o.tempLeft !== undefined) {
   o.tempLeft -= dt
   if (o.tempLeft <= 0) (expiredBldgs ??= []).push(o)
  }
 }
 if (expiredBldgs) {
  for (const o of expiredBldgs) {
   spawnBurst(o.cx, o.cy, '#b8c4d4', 6)
   removeObj(o)
  }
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

 for (let k = powerZones.length - 1; k >= 0; k--) {
  const z = powerZones[k]
  z.left -= dt; z.pulse += dt
  if (z.left <= 0) powerZones.splice(k, 1)
 }

 // Hidden traps (Quicksand & Shock Rune).
 for (let k = powerTraps.length - 1; k >= 0; k--) {
  const tr = powerTraps[k]
  tr.left -= dt; tr.pulse += dt
  if (tr.left <= 0) { powerTraps.splice(k, 1); continue }
  if (!tr.triggered) {
   const hit = units.some(u => isEnemy(tr.team, u.team) && areaDistance(u.x, u.y, tr.x, tr.y) <= tr.radius * 0.85)
   if (!hit) continue
   tr.triggered = true
   if (tr.kind === 'quicksand') {
    tr.left = 9 * tr.power
    spawnBurst(tr.x, tr.y, '#e6b85c', 18)
    shockwaves.push({ x: tr.x, y: tr.y, age: 0, dur: 0.45, maxR: tr.radius, color: '#e6b85c' })
    emit.sound('build')
   } else {
    tr.left = 0.85
    shockwaves.push({ x: tr.x, y: tr.y, age: 0, dur: 0.45, maxR: tr.radius, color: '#5ce1ff' })
    for (const u of units.slice()) {
     if (!isEnemy(tr.team, u.team) || areaDistance(u.x, u.y, tr.x, tr.y) > tr.radius) continue
     u.stunLeft = Math.max(u.stunLeft ?? 0, 3.5 * tr.power)
     lightningBolts.push({ x: u.x, y: u.y, age: 0, dur: 0.35, seed: Math.floor(nextRand() * 1e6) })
     damageUnit(u, Math.round(45 * tr.power))
    }
    emit.sound('laser')
   }
  } else if (tr.kind === 'quicksand') {
   for (const u of units.slice()) {
    if (!isEnemy(tr.team, u.team) || areaDistance(u.x, u.y, tr.x, tr.y) > tr.radius) continue
    u.slowLeft = Math.max(u.slowLeft ?? 0, 0.35)
    damageUnit(u, Math.max(1, Math.round(6 * tr.power * dt * 4)) / 4)
   }
  }
 }

 // Roaming Tornadoes.
 for (let k = tornadoes.length - 1; k >= 0; k--) {
  const tw = tornadoes[k]
  tw.left -= dt; tw.pulse += dt; tw.turnCd -= dt
  if (tw.left <= 0) { tornadoes.splice(k, 1); continue }
  if (tw.turnCd <= 0) {
   tw.turnCd = 0.9 + nextRand() * 0.7
   const ang = Math.atan2(tw.vy, tw.vx) + (nextRand() - 0.5) * 1.4, spd = 34
   tw.vx = Math.cos(ang) * spd; tw.vy = Math.sin(ang) * spd * 0.6
  }
  const nx = tw.x + tw.vx * dt, ny = tw.y + tw.vy * dt
  if (cell(nx, ny) >= 0) { tw.x = nx; tw.y = ny } else { tw.vx = -tw.vx; tw.vy = -tw.vy }
  for (const u of units.slice()) {
   const d = areaDistance(u.x, u.y, tw.x, tw.y)
   if (d > tw.radius || !isEnemy(tw.team, u.team)) continue
   const pull = dt * 26, angle = Math.atan2(tw.y - u.y, tw.x - u.x) + 1.15
   const ux = u.x + Math.cos(angle) * pull, uy = u.y + Math.sin(angle) * pull * 0.6
   if (walkable(cell(ux, uy), u.team)) { u.x = ux; u.y = uy }
   u.slowLeft = Math.max(u.slowLeft ?? 0, 0.25)
   damageUnit(u, tw.dps * dt)
  }
  for (const o of [...buildings.values()]) {
   if (isEnemy(tw.team, o.team) && areaDistance(o.cx, o.cy, tw.x, tw.y) <= tw.radius * 1.1) {
    damageObj(o, tw.bldgDps * dt)
   }
  }
 }

 // Lightning Storms.
 for (let k = lightningStorms.length - 1; k >= 0; k--) {
  const st = lightningStorms[k]
  st.left -= dt; st.pulse += dt; st.boltCd -= dt
  if (st.left <= 0) { lightningStorms.splice(k, 1); continue }
  if (st.boltCd > 0) continue
  st.boltCd = 0.42
  const foeUnits = units.filter(u => isEnemy(st.team, u.team) && areaDistance(u.x, u.y, st.x, st.y) <= st.radius)
  const foeBldgs = [...buildings.values()].filter(o => isEnemy(st.team, o.team) && areaDistance(o.cx, o.cy, st.x, st.y) <= st.radius * 1.05)
  let bx = st.x, by = st.y
  if (foeUnits.length && (nextRand() < 0.72 || !foeBldgs.length)) {
   const target = foeUnits[Math.floor(nextRand() * foeUnits.length)]
   bx = target.x; by = target.y
   target.stunLeft = Math.max(target.stunLeft ?? 0, 0.6)
   damageUnit(target, st.dmg)
  } else if (foeBldgs.length) {
   const target = foeBldgs[Math.floor(nextRand() * foeBldgs.length)]
   bx = target.cx; by = target.cy
   damageObj(target, Math.round(st.dmg * 1.15))
  } else {
   const ang = nextRand() * Math.PI * 2, dist = Math.sqrt(nextRand()) * st.radius * 0.85
   bx = st.x + Math.cos(ang) * dist; by = st.y + Math.sin(ang) * dist / AREA_SQUASH
  }
  lightningBolts.push({ x: bx, y: by, age: 0, dur: 0.34, seed: Math.floor(nextRand() * 1e6) })
  spawnBurst(bx, by, '#aee8ff', 10)
  shockwaves.push({ x: bx, y: by, age: 0, dur: 0.28, maxR: 36, color: '#80d8ff' })
  emit.sound('laser')
 }

 for (let k = lightningBolts.length - 1; k >= 0; k--) {
  if ((lightningBolts[k].age += dt) >= lightningBolts[k].dur) lightningBolts.splice(k, 1)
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
