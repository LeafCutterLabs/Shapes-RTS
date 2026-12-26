// What the local player has selected and which menu or tool is active. Never read by the simulation.
import { T } from './config'
import type { Axis, GodPower, Plan, Team } from './config'
import { gateAxisAt } from './placement'
import { game, units } from './state'
import type { Herd, Unit, WorldObj } from './state'
import { $, lookAt } from './view'

export const selected = new Set<Unit>()
export const selectedHerds = new Set<Herd>()
export const controlGroups: Set<Unit>[] = Array.from({ length: 10 }, () => new Set())
export const ui = {
 menu: 'none' as 'none' | 'build' | 'train' | 'powers',
 building: null as WorldObj | null,   // selected building
 plan: null as Plan | null,           // building being placed
 previewCell: -1,
 gateAxis: 0 as Axis,
 gateTurned: false,                   // the player chose the gate direction by hand
 wall: null as { from: number; axis: -1 | Axis; cells: number[] } | null, // wall being dragged
 power: null as GodPower | null,      // God Power waiting for a target
 powerPos: null as { x: number; y: number } | null, // world point where the armed God Power is aimed
 attackMove: false,                   // Attack-Move targeting armed
 boxing: false,
 hudDirty: true
}

export const hint = (msg: string) => { const el = $('hint'); if (el.textContent !== msg) el.textContent = msg }
export const selectedIds = () => [...selected].map(u => u.id)
export const selectedHerdIds = () => [...selectedHerds].map(h => h.id)
export const hasSelectedVillagers = () => [...selected].some(u => u.kind === 'villager')
export const myUnits = () => units.filter(u => u.team === game.myTeam)

/** Direction to place a building: only gates turn, and they follow nearby walls unless turned by hand. */
export const placementAxis = (type: number, at: number, team: Team = game.myTeam): Axis =>
 type !== T.GATE ? 0 : ui.gateTurned ? ui.gateAxis : gateAxisAt(at, team, ui.gateAxis)

export function setPower(power: GodPower | null) { ui.power = power; ui.powerPos = null; if (power) ui.attackMove = false; ui.hudDirty = true }
export function setAttackMove(on: boolean) {
 ui.attackMove = on && selected.size > 0
 if (ui.attackMove) { ui.power = null; ui.powerPos = null }
 $('atkMove')?.classList.toggle('active', ui.attackMove)
 ui.hudDirty = true
}
export function setBoxing(on: boolean) { ui.boxing = on; $('box').classList.toggle('active', on) }

export function clearControlGroups() { for (const g of controlGroups) g.clear(); ui.hudDirty = true }
export function removeUnitFromGroups(u: Unit) {
 let changed = false
 for (const g of controlGroups) if (g.delete(u)) changed = true
 if (changed) ui.hudDirty = true
}
export function assignControlGroup(n: number, add = false) {
 if (n < 1 || n > 9) return
 const own = [...selected].filter(u => u.team === game.myTeam && u.hp > 0)
 if (!own.length) return hint(`Select units first, then press Ctrl+${n} to assign Group ${n}.`)
 if (!add) controlGroups[n].clear()
 for (const u of own) controlGroups[n].add(u)
 ui.hudDirty = true
 hint(`Control Group ${n} assigned (${controlGroups[n].size} unit${controlGroups[n].size === 1 ? '' : 's'}) · Press ${n} to select, double-tap ${n} to center`)
}
export function selectControlGroup(n: number, center = false) {
 if (n < 1 || n > 9) return false
 const group = controlGroups[n]
 for (const u of [...group]) if (u.hp <= 0 || u.team !== game.myTeam) group.delete(u)
 if (!group.size) { ui.hudDirty = true; hint(`Control Group ${n} is empty · Select units and press Ctrl+${n}`); return false }
 selected.clear()
 let sx = 0, sy = 0
 for (const u of group) { selected.add(u); sx += u.x; sy += u.y }
 if (center) lookAt(sx / group.size, sy / group.size)
 setBoxing(false); setAttackMove(false)
 ui.hudDirty = true
 hint(`Group ${n} selected (${group.size} unit${group.size === 1 ? '' : 's'}) · Press Q for Attack-Move`)
 return true
}

/** Puts back the default instructions for the current selection. */
export function selectText() {
 ui.hudDirty = true
 const touch = navigator.maxTouchPoints > 0
 if (selected.size) hint(`${selected.size} selected · ${touch ? 'Tap a target, resource, or open ground' : 'Right-click to move, gather, attack, or build'}`)
 else if (selectedHerds.size) hint(`${selectedHerds.size} livestock selected · ${touch ? 'Tap ground or your Town Center to herd & fatten' : 'Right-click ground or your Town Center to herd & fatten'}`)
 else hint(touch ? 'Select villagers by dragging from one. Drag terrain to pan.' : 'Select villagers by dragging. Right-click to command, right/middle-drag to pan.')
}
