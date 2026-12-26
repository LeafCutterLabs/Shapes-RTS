// window.__oliveBay: read-only game state for the automated tests.
import { brains } from './ai'
import { building, names, resourceBox, T } from './config'
import { powerRadius } from './combat'
import { fog } from './fog'
import { CELL, gxToPx, gyToPy, idx, N } from './grid'
import { villagerCounts } from './hud'
import { lan } from './net'
import { wallMask } from './placement'
import { resourceHeight } from './scene'
import { isMuted } from './sfx'
import { game, gpCooldown, isIdleMilitary, isMilitary, myStock, objs, popCap, popUsed, stocks, teamAbilities, teamAge, teamRelics, teamSiegeTowerSpec, teamTechs, units } from './state'
import type { Unit, WorldObj } from './state'
import { controlGroups, selected, ui } from './ui'
import { lookAtCell, toScreen, view } from './view'

const screen = (x: number, y: number) => { const s = toScreen(x, y); return { sx: s.x, sy: s.y } }
const describeUnit = (u: Unit) => ({
 id: u.id, team: u.team, kind: u.kind, x: u.x, y: u.y, hp: u.hp, maxHp: u.maxHp,
 cargo: u.cargo, relic: u.relic, attackMoveCell: u.attackMoveCell, stance: u.stance, guardCell: u.guardCell, roaming: u.roaming, shown: { ...u.shown }, selected: selected.has(u), ...screen(u.x, u.y - 10)
})
const describeObj = (o: WorldObj) => ({
 id: o.id, type: o.type, team: o.team, name: names[o.type], x: o.x, y: o.y, w: o.w, h: o.h, axis: o.axis,
 left: o.left, maxLeft: o.maxLeft, growing: !!o.growing, hp: o.hp, maxHp: o.maxHp, level: o.level, upgrading: !!o.upgrade, towerSpec: o.towerSpec ?? '', specUpgrading: o.specProg?.target ?? '', site: !!o.site, queue: o.queue.slice(), autoQueue: o.autoQueue.slice(),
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
 get workers() { return units.filter(u => u.team === game.myTeam && u.kind === 'villager').map(describeUnit) },
 cellToScreen: (gx: number, gy: number) => toScreen(gxToPx(gx, gy), gyToPy(gx, gy)),
 focusCell: lookAtCell
}
