// Town Centers, Barracks and Watch Towers: training, ageing up and defensive fire.
import { AGE_SPEC, buildingMaxHp, item, T, UNIT_SPECS } from './config'
import type { NextAge, Team } from './config'
import { distObjs, distToObj, nearestEnemyBuildingTo, nearestEnemyTo, shoot } from './combat'
import { spawnBurst } from './effects'
import { emit } from './events'
import { cell, idx, N } from './grid'
import { borderCells, goCell, sendToGather } from './paths'
import {
 damageMult, ageHpMult, buildings, canPay, game, isEnemy, nextRand, objs, pay, popCap, popUsed, spawnUnit, teamAge, townCenter, unitById, units
} from './state'
import type { WorldObj } from './state'

/** Queues the next affordable auto-queued unit, rotating through them. */
export function tryAutoQueue(o: WorldObj) {
 const len = o.autoQueue.length
 if (o.site || !len || o.queue.length || popUsed(o.team) >= popCap(o.team)) return
 for (let k = 0; k < len; k++) {
  const at = (o.autoIdx + k) % len, kind = o.autoQueue[at]
  if (!canPay(o.team, UNIT_SPECS[kind])) continue
  pay(o.team, UNIT_SPECS[kind])
  o.queue.push(kind)
  o.autoIdx = (at + 1) % len
  if (o.team === game.myTeam) emit.changed()
  return
 }
}

function finishTraining(o: WorldObj) {
 const kind = o.queue.shift()!
 o.trainProg = 0
 const exits = borderCells(o, o.team)
 const at = exits.length ? exits[Math.floor(nextRand() * Math.min(4, exits.length))] : idx(o.x, Math.min(N - 1, o.y + o.h))
 const u = spawnUnit(kind, o.team, at)
 if (o.rally) {
  const target = o.rally.objId ? objs.get(o.rally.objId) : undefined
  if (kind === 'villager' && target && item[target.type]) {
   u.seekResource = item[target.type]!
   if (!sendToGather(u, target)) goCell(u, cell(o.rally.x, o.rally.y))
  } else {
   if (kind === 'villager' && o.rally.resource) u.seekResource = o.rally.resource
   goCell(u, cell(o.rally.x, o.rally.y))
  }
 }
 tryAutoQueue(o)
 if (o.team === game.myTeam) { emit.sound('train'); emit.changed() }
}

function reachAge(team: Team, age: NextAge) {
 const before = ageHpMult(team)
 teamAge[team] = age
 const mult = ageHpMult(team)
 for (const u of units) {
  if (u.team !== team || u.kind === 'villager') continue
  const oldMax = u.maxHp
  u.maxHp = Math.round(UNIT_SPECS[u.kind].hp * mult)
  u.hp = Math.min(u.maxHp, u.hp + Math.max(0, u.maxHp - oldMax))
 }
 for (const o of buildings.values()) {
  if (o.team !== team) continue
  const oldMax = o.maxHp
  o.maxHp = Math.round(buildingMaxHp(o.type) * mult)
  if (!o.site) o.hp = Math.min(o.maxHp, Math.round(o.hp * (mult / before) + Math.max(0, o.maxHp - oldMax) * 0.5))
 }
 const tc = townCenter(team)
 if (tc) spawnBurst(tc.cx, tc.cy - 30, '#ffdf6b', 20)
 emit.ageReached(team, age)
}

export const ARROWS: Record<number, { range: number; reload: number; dmg: number }> = {
 [T.TOWN_CENTER]: { range: 6.5, reload: 1.25, dmg: 12 },
 [T.TOWER]: { range: 7.5, reload: 1.05, dmg: 14 }
}
export const canFire = (type: number) => type in ARROWS

function pickBuildingTarget(o: WorldObj, range: number) {
 if (o.targetObj !== undefined) {
  const b = objs.get(o.targetObj)
  if (b && isEnemy(o.team, b.team) && distObjs(o, b) <= range) return b
  delete o.targetObj
 }
 if (o.targetUnit !== undefined) {
  const u = unitById.get(o.targetUnit)
  if (u && u.hp > 0 && isEnemy(o.team, u.team) && distToObj(u, o) <= range) return u
  delete o.targetUnit
 }
 return nearestEnemyTo(o, range) ?? nearestEnemyBuildingTo(o, range)
}

function defend(o: WorldObj, dt: number) {
 const arrows = ARROWS[o.type]
 if (!arrows) return
 if (o.fireCd > 0) o.fireCd -= dt
 if (o.fireCd > 0) return
 const target = pickBuildingTarget(o, arrows.range)
 if (!target) return
 o.fireCd = arrows.reload
 const height = o.type === T.TOWER ? 46 : 56 + (teamAge[o.team] - 1) * 14
 shoot(o, o.cx, o.cy - height, target, Math.round(arrows.dmg * damageMult(o.team)))
}

export function tickBuildings(dt: number) {
 for (const o of buildings.values()) {
  o.flash = Math.max(0, o.flash - dt)
  if (o.site) continue
  if (o.ageUp && (o.ageUp.prog += dt / AGE_SPEC[o.ageUp.target].time) >= 1) {
   const { target } = o.ageUp
   delete o.ageUp
   reachAge(o.team, target)
  }
  tryAutoQueue(o)
  if (o.queue.length && (o.trainProg += dt / UNIT_SPECS[o.queue[0]].trainTime) >= 1) finishTraining(o)
  defend(o, dt)
 }
}
