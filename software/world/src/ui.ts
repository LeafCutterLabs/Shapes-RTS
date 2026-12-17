// What the local player has selected and which menu or tool is active. Never read by the simulation.
import { T } from './config'
import type { Axis, GodPower, Plan, Team } from './config'
import { gateAxisAt } from './placement'
import { game, units } from './state'
import type { Unit, WorldObj } from './state'
import { $ } from './view'

export const selected = new Set<Unit>()
export const ui = {
 menu: 'none' as 'none' | 'build' | 'train',
 building: null as WorldObj | null,   // selected building
 plan: null as Plan | null,           // building being placed
 previewCell: -1,
 gateAxis: 0 as Axis,
 gateTurned: false,                   // the player chose the gate direction by hand
 wall: null as { from: number; axis: -1 | Axis; cells: number[] } | null, // wall being dragged
 power: null as GodPower | null,      // God Power waiting for a target
 boxing: false,
 hudDirty: true
}

export const hint = (msg: string) => { const el = $('hint'); if (el.textContent !== msg) el.textContent = msg }
export const selectedIds = () => [...selected].map(u => u.id)
export const hasSelectedVillagers = () => [...selected].some(u => u.kind === 'villager')
export const myUnits = () => units.filter(u => u.team === game.myTeam)

/** Direction to place a building: only gates turn, and they follow nearby walls unless turned by hand. */
export const placementAxis = (type: number, at: number, team: Team = game.myTeam): Axis =>
 type !== T.GATE ? 0 : ui.gateTurned ? ui.gateAxis : gateAxisAt(at, team, ui.gateAxis)

export function setBoxing(on: boolean) { ui.boxing = on; $('box').classList.toggle('active', on) }

/** Puts back the default instructions for the current selection. */
export function selectText() {
 const touch = navigator.maxTouchPoints > 0
 if (selected.size) hint(`${selected.size} selected · ${touch ? 'Tap a target, resource, or open ground' : 'Right-click to move, gather, attack, or build'}`)
 else hint(touch ? 'Select villagers by dragging from one. Drag terrain to pan.' : 'Select villagers by dragging. Right-click to command, right/middle-drag to pan.')
}
