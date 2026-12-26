// window.__oliveBay: read-only game state for the automated tests.
import { brains } from './ai'
import { building, HERD_SPECS, names, resourceBox, T } from './config'
import { powerRadius } from './combat'
import { fog } from './fog'
import { CELL, gxToPx, gyToPy, idx, N, toGridX, toGridY } from './grid'
import { villagerCounts } from './hud'
import { lan } from './net'
import { wallMask } from './placement'
import { resourceHeight } from './scene'
import { isMuted } from './sfx'
import { game, gpCooldown, herds, isIdleMilitary, isMilitary, lightningStorms, myStock, objs, popCap, popUsed, powerTraps, powerZones, stocks, teamAbilities, teamAge, teamRelics, teamSiegeTowerSpec, teamTechs, tornadoes, units } from './state'
import type { Herd, Unit, WorldObj } from './state'
import { controlGroups, selected, selectedHerds, ui } from './ui'
import { lookAtCell, toScreen, view } from './view'

const screen = (x: number, y: number) => { const s = toScreen(x, y); return { sx: s.x, sy: s.y } }
const describeUnit = (u: Unit) => ({
 id: u.id, team: u.team, kind: u.kind, x: u.x, y: u.y, hp: u.hp, maxHp: u.maxHp,
 cargo: u.cargo, relic: u.relic, attackMoveCell: u.attackMoveCell, stance: u.stance, guardCell: u.guardCell, roaming: u.roaming, stunLeft: u.stunLeft ?? 0, slowLeft: u.slowLeft ?? 0, illusionLeft: u.illusionLeft ?? 0, shown: { ...u.shown }, selected: selected.has(u), ...screen(u.x, u.y - 10)
})
const describeHerd = (h: Herd) => {
 const spec = HERD_SPECS[h.kind] ?? HERD_SPECS[0]
 return {
  id: h.id, kind: h.kind, name: spec.name, owner: h.owner, radius: spec.radius, height: spec.height,
  gx: Math.round(toGridX(h.x, h.y)), gy: Math.round(toGridY(h.x, h.y)),
  x: h.x, y: h.y, food: h.food, maxFood: h.maxFood, fattening: h.fattening,
  selected: selectedHerds.has(h), ...screen(h.shown.x, h.shown.y - 5)
 }
}
const describeObj = (o: WorldObj) => ({
 id: o.id, type: o.type, team: o.team, name: names[o.type], x: o.x, y: o.y, w: o.w, h: o.h, axis: o.axis,
 left: o.left, maxLeft: o.maxLeft, growing: !!o.growing, hp: o.hp, maxHp: o.maxHp, level: o.level, upgrading: !!o.upgrade, towerSpec: o.towerSpec ?? '', specUpgrading: o.specProg?.target ?? '', site: !!o.site, frozenLeft: o.frozenLeft ?? 0, tempLeft: o.tempLeft ?? 0, queue: o.queue.slice(), autoQueue: o.autoQueue.slice(),
 targetObj: o.targetObj ?? -1,
 ...screen(o.cx, o.cy),
 wallMask: o.type === T.WALL ? wallMask(o.x, o.y, o.team) : 0,
 renderH: building(o.type) ? 0 : resourceHeight(o),
 renderBase: building(o.type) ? [o.w * CELL, o.h * CELL] : resourceBox(o.type, o.tier).slice(0, 2)
})

;(window as unknown as Record<string, unknown>).__oliveBay = {
 get stats() { return { ...myStock() } },
 get allStocks() { return stocks.map(s => ({ ...s })) },
 get age() { return teamAge[game.myTeam] },
 get relics() { return teamRelics[game.myTeam].slice() },
 get attackMove() { return ui.attackMove },
 get controlGroups() { return controlGroups.map((g, n) => ({ group: n, count: g.size })).filter(x => x.group > 0 && x.count > 0) },
 fogAt: (gx: number, gy: number) => fog[idx(gx, gy)],
 get gpCooldown() { return { ...gpCooldown[game.myTeam] } },
 get abilities() { return { ...teamAbilities[game.myTeam] } },
 get powerZones() { return powerZones.map(z => ({ kind: z.kind, team: z.team, x: z.x, y: z.y, left: z.left, radius: z.radius })) },
 get powerTraps() { return powerTraps.map(t => ({ kind: t.kind, team: t.team, x: t.x, y: t.y, triggered: t.triggered, left: t.left, radius: t.radius })) },
 get tornadoes() { return tornadoes.map(t => ({ team: t.team, x: t.x, y: t.y, left: t.left })) },
 get lightningStorms() { return lightningStorms.map(s => ({ team: s.team, x: s.x, y: s.y, left: s.left })) },
 get techs() { return { ...teamTechs[game.myTeam] } },
 get siegeTowerSpec() { return teamSiegeTowerSpec[game.myTeam] },
 get powerPreview() { return ui.power ? { power: ui.power, radius: powerRadius(game.myTeam, ui.power), pos: ui.powerPos ? { ...ui.powerPos } : null } : null },
 get muted() { return isMuted() },
 get villagerCounts() { const { other: _, ...counts } = villagerCounts(); return counts },
 get militaryCounts() {
  const mine = units.filter(u => u.team === game.myTeam && isMilitary(u))
  return { total: mine.length, idle: mine.filter(isIdleMilitary).length }
 },
 get pop() { return { used: popUsed(game.myTeam), cap: popCap(game.myTeam) } },
 get myTeam() { return game.myTeam },
 get inMultiplayer() { return game.mode === 'lan' },
 get mpTick() { return lan.tick },
 get camera() { return { x: view.x, y: view.y, zoom: view.zoom } },
 get gridSize() { return N },
 get gameOver() { return game.over },
 get seats() { return game.seats.map(s => ({ ...s })) },
 get aiTimers() { return brains.map(b => b.raid) },
 get aiWaves() { return brains.map(b => b.raids) },
 get objects() { return [...objs.values()].map(describeObj) },
 get units() { return units.map(describeUnit) },
 get herds() { return herds.map(describeHerd) },
 get workers() { return units.filter(u => u.team === game.myTeam && u.kind === 'villager').map(describeUnit) },
 cellToScreen: (gx: number, gy: number) => toScreen(gxToPx(gx, gy), gyToPy(gx, gy)),
 focusCell: lookAtCell
}
