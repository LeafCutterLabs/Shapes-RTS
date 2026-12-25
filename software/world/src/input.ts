// Mouse, touch and keyboard on the battlefield.
import { building, canTrain, item, names, T, UNIT_SPECS } from './config'
import { addPing } from './effects'
import { paint } from './editor'
import { cell, X, Y } from './grid'
import { cycleVillagers } from './hud'
import { closeBuild, closeMenus, showTrainMenu, turnGate } from './menus'
import { issueCmd } from './net'
import { walkable } from './paths'
import { canPlace, footprintOpen, wallLineCells } from './placement'
import { canFire } from './production'
import { objectAt } from './scene'
import { playSfx, unlockSfx } from './sfx'
import { game, isAlly, isEnemy, myStock, resourceLabel, teamLabel, units } from './state'
import type { Unit, WorldObj } from './state'
import { hasSelectedVillagers, hint, myUnits, placementAxis, selected, selectedIds, selectText, setBoxing, ui } from './ui'
import { $, canvas, home, pan, toScreen, toWorld, view, zoomTo } from './view'

interface Point { x: number; y: number }
const HEAD = 10 // units are clicked around chest height, above their feet
const onScreen = (u: Unit) => toScreen(u.shown.x, u.shown.y - HEAD)
const ping = (o: WorldObj, color: string) => addPing(o.cx, o.cy, color)
const GOLD = '#ffdf38', BLUE = '#64d2ff', RED = '#ff5c5c', ORANGE = '#ffce70', GREEN = '#7bff9a'

function closestUnit(list: Unit[], p: Point, reach: number): Unit | undefined {
 let best: Unit | undefined, bestD = reach
 for (const u of list) { const d = Math.hypot(u.shown.x - p.x, u.shown.y - HEAD - p.y); if (d < bestD) { bestD = d; best = u } }
 return best
}

// ---------------------------------------------------------------- Clicks and taps
interface Tap { p: Point; at: number; shift: boolean; right: boolean; touch: boolean }

function tap(e: PointerEvent) {
 unlockSfx()
 const p = toWorld(e.clientX, e.clientY), at = cell(p.x, p.y)
 const t: Tap = { p, at, shift: e.shiftKey, right: e.button === 2, touch: e.pointerType === 'touch' }
 if (ui.power) return tapPower(t)
 if (t.right && ui.menu === 'build') { closeBuild(); return selectText() }
 if (ui.plan) return tapPlan(t)
 if (game.editing) return paint(at)
 if (tapBuildingTarget(t) || tapRally(t) || (!t.right && tapOwnUnit(t)) || tapEnemyUnit(t)) return
 const o = objectAt(p.x, p.y)
 if (t.touch ? !selected.size && o && isOwn(o) && (canTrain(o.type) || canFire(o.type)) && !o.site : !t.right) return inspect(o)
 command(t, o)
}
const isOwn = (o: WorldObj) => o.team === game.myTeam

function tapPower({ p, right }: Tap) {
 const power = ui.power!
 ui.power = null; ui.hudDirty = true
 if (right) selectText()
 else issueCmd({ t: 'godPower', team: game.myTeam, power, wx: p.x, wy: p.y })
}

function tapPlan({ at, shift, touch }: Tap) {
 const plan = ui.plan!, team = game.myTeam
 if (plan.type === T.WALL) {
  if (at < 0) return
  issueCmd({ t: 'wallLine', team, ids: selectedIds(), cells: [at] })
  if (!shift) closeBuild()
  return
 }
 const gate = plan.type === T.GATE, axis = placementAxis(plan.type, at), ok = at >= 0 && canPlace(plan.type, at, axis, team)
 // On touch the first tap previews and a second tap on the same spot builds.
 if (touch && at !== ui.previewCell) {
  ui.previewCell = at
  return hint(!ok ? (gate ? 'Place Gatehouse onto a straight 5-tile wall.' : 'Choose empty open land.')
   : gate ? `Tap again to convert 5 walls to Gatehouse (${plan.wood}w + ${plan.stone}s)` : `Tap the same spot again to build ${names[plan.type]}`)
 }
 if (at < 0) return
 if (!ok) return hint(gate ? 'Place Gatehouse onto a straight 5-tile wall segment.' : 'Choose empty open land.')
 issueCmd({ t: 'build', team, ids: selectedIds(), planType: plan.type, cell: at, axis })
 if (!shift) closeBuild()
}

/** With a Watch Tower or Town Center selected, right-clicking an enemy building or unit targets it. */
function tapBuildingTarget({ p, right, touch }: Tap) {
 const o = ui.building, team = game.myTeam
 if (!o || !isOwn(o) || o.site || !canFire(o.type) || !(right || (touch && !selected.size))) return false
 const foe = closestUnit(units.filter(u => isEnemy(team, u.team)), p, Math.max(15, 13 / view.zoom))
 if (foe) {
  addPing(foe.shown.x, foe.shown.y, RED)
  issueCmd({ t: 'buildingTarget', team, objId: o.id, targetUnitId: foe.id })
  return true
 }
 const target = objectAt(p.x, p.y)
 if (target && building(target.type) && isEnemy(team, target.team)) {
  ping(target, RED)
  issueCmd({ t: 'buildingTarget', team, objId: o.id, targetObjId: target.id })
  return true
 }
 return false
}

/** With a Town Center or Barracks selected, sets where new units go. */
function tapRally({ p, at, right, touch }: Tap) {
 const o = ui.building, team = game.myTeam
 if (!o || !isOwn(o) || !canTrain(o.type) || !(right || (touch && !selected.size))) return false
 const target = objectAt(p.x, p.y)
 if (target && item[target.type]) {
  ping(target, GOLD)
  issueCmd({ t: 'rally', team, objId: o.id, x: target.cx, y: target.cy, targetObjId: target.id })
  return true
 }
 if (!walkable(at, team)) return false
 addPing(p.x, p.y, BLUE)
 issueCmd({ t: 'rally', team, objId: o.id, x: p.x, y: p.y })
 return true
}

let lastClick = { time: 0, id: -1 }
function tapOwnUnit({ p, shift, touch }: Tap) {
 const mine = myUnits(), u = closestUnit(mine, p, Math.max(14, 12 / view.zoom))
 if (!u) return false
 if (ui.menu === 'train') closeMenus()
 const now = performance.now(), double = !touch && !shift && now - lastClick.time < 350 && lastClick.id === u.id
 lastClick = { time: now, id: u.id }
 if (!shift) selected.clear()
 if (double) {
  // Everyone of the same kind on screen.
  for (const v of mine) {
   const s = onScreen(v)
   if (v.kind === u.kind && s.x >= 0 && s.x <= view.w && s.y >= 0 && s.y <= view.h) selected.add(v)
  }
 } else {
  if (!selected.delete(u)) selected.add(u)
  playSfx('select')
 }
 selectText()
 return true
}

function tapEnemyUnit({ p, right, touch }: Tap) {
 const foe = closestUnit(units.filter(u => isEnemy(game.myTeam, u.team)), p, Math.max(15, 13 / view.zoom))
 if (!foe) return false
 if ((right || touch) && selected.size) {
  addPing(foe.shown.x, foe.shown.y, RED)
  issueCmd({ t: 'attackUnit', team: game.myTeam, ids: selectedIds(), targetId: foe.id })
 } else hint(`${teamLabel(foe.team)} ${UNIT_SPECS[foe.kind].name} · ${Math.ceil(foe.hp)}/${foe.maxHp} HP`)
 return true
}

/** Left-click: open a Train menu, select a Watch Tower, describe what was clicked, or deselect. */
function inspect(o: WorldObj | null) {
 const had = selected.size
 selected.clear()
 if (o && isOwn(o) && !o.site && canTrain(o.type)) {
  showTrainMenu(o)
  return hint(canFire(o.type)
   ? `${names[o.type]} · Train units below, or right-click to set rally or target enemy buildings`
   : `${names[o.type]} · Train units below or right-click to set rally point`)
 }
 closeMenus()
 if (o && isOwn(o) && !o.site && canFire(o.type)) {
  ui.building = o
  playSfx('select')
  const act = navigator.maxTouchPoints > 0 ? 'Tap' : 'Right-click'
  return hint(`${names[o.type]} (${o.w}×${o.h}) · ${Math.ceil(o.hp)}/${o.maxHp} HP · ${act} an enemy building or unit in range to target`)
 }
 if (!o) { if (had) selectText() }
 else if (o.site) hint(`${names[o.type]} · Under construction (${Math.round(o.site.progress * 100)}%)`)
 else if (item[o.type]) hint(resourceLabel(o))
 else hint(`${isOwn(o) ? '' : teamLabel(o.team) + ' '}${names[o.type]} (${o.w}×${o.h}) · ${Math.ceil(o.hp)}/${o.maxHp} HP`)
}

/** Tells the selected units what to do with whatever is under the pointer. */
function command({ p, at }: Tap, o: WorldObj | null) {
 const team = game.myTeam, ids = selectedIds()
 if (o) {
  const order = { team, ids, objId: o.id }, built = building(o.type)
  if (built && isEnemy(team, o.team) && ids.length) { ping(o, RED); return issueCmd({ t: 'attackObj', ...order }) }
  if (o.site && isOwn(o)) { ping(o, ORANGE); return issueCmd({ t: 'resume', ...order }) }
  if (built && !o.site && isAlly(team, o.team) && o.hp < o.maxHp && hasSelectedVillagers()) { ping(o, ORANGE); return issueCmd({ t: 'repair', ...order }) }
  const takesAll = o.type === T.TOWN_CENTER
  if (!o.site && isOwn(o) && (takesAll || o.type === T.LUMBER_CAMP) && [...selected].some(u => u.cargo && (takesAll || u.cargo === 'Wood'))) {
   ping(o, BLUE); return issueCmd({ t: 'dropOff', ...order })
  }
  const resource = item[o.type]
  if (resource) {
   if (!hasSelectedVillagers()) return hint(resourceLabel(o))
   ping(o, resource === 'Gold' ? GOLD : GREEN)
   return issueCmd({ t: 'gather', ...order })
  }
 }
 if (!ids.length || !walkable(at, team)) return
 addPing(p.x, p.y, GREEN)
 playSfx('cmd')
 issueCmd({ t: 'move', team, ids, ci: at, wx: p.x, wy: p.y })
}

// ---------------------------------------------------------------- Dragging: select, pan, walls and pinch zoom
const pointers = new Map<number, Point>()
let start: Point | null = null, last: Point = { x: 0, y: 0 }
let button = 0, dragged = false, selecting = false, panning = false
let hover: Point | null = null

const pinch = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
export const marquee = () => selecting && start && dragged ? { x: start.x, y: start.y, w: last.x - start.x, h: last.y - start.y } : null

canvas.oncontextmenu = e => e.preventDefault()
canvas.onmousedown = e => { if (e.button === 1) e.preventDefault() }

canvas.onpointerdown = e => {
 canvas.setPointerCapture(e.pointerId)
 last = { x: e.clientX, y: e.clientY }
 pointers.set(e.pointerId, last)
 start = pointers.size === 1 ? last : null
 button = e.button; dragged = panning = selecting = false
 if (button !== 0) { ui.wall = null; return }
 if (ui.plan?.type === T.WALL && pointers.size === 1) {
  const p = toWorld(last.x, last.y), at = cell(p.x, p.y)
  if (at >= 0) { ui.wall = { from: at, axis: -1, cells: [at] }; return }
 }
 if (ui.plan || ui.power || game.editing) return
 // A finger on open ground pans; on one of your units it starts a selection.
 selecting = ui.boxing || e.pointerType !== 'touch' || myUnits().some(u => { const s = onScreen(u); return Math.hypot(s.x - last.x, s.y - last.y) < 22 })
}

canvas.onpointermove = e => {
 const p = { x: e.clientX, y: e.clientY }
 if (!pointers.has(e.pointerId)) {
  if (e.pointerType !== 'touch') { hover = p; previewPlan(p) }
  return
 }
 const before = pointers.size === 2 ? pinch() : 0
 pointers.set(e.pointerId, p)
 if (before) { ui.wall = null; zoomTo(view.zoom * pinch() / before); return }
 if (!start) return
 if (Math.hypot(p.x - start.x, p.y - start.y) > 5) dragged = true
 if (ui.wall) dragWall(p)
 else if (dragged && (button !== 0 || (e.pointerType === 'touch' && !selecting))) {
  panning = true
  canvas.style.cursor = 'grabbing'
  pan((last.x - p.x) / view.zoom, (last.y - p.y) / view.zoom)
 }
 last = p
}

canvas.onpointercancel = e => { pointers.delete(e.pointerId); start = null; ui.wall = null; panning = false }

canvas.onpointerup = e => {
 pointers.delete(e.pointerId)
 panning = false
 if (ui.wall) {
  const { cells } = ui.wall
  ui.wall = null
  if (e.button === 0) {
   issueCmd({ t: 'wallLine', team: game.myTeam, ids: selectedIds(), cells })
   if (!e.shiftKey) closeBuild()
  }
 } else if (!start) return
 else if (selecting && dragged) selectBox(start, last, e.shiftKey)
 else if (!dragged && e.button !== 1) tap(e)
 start = null
 hover = null
 updateCursor({ x: e.clientX, y: e.clientY })
}

canvas.onwheel = e => {
 e.preventDefault()
 if (e.shiftKey && ui.plan?.type === T.GATE) turnGate()
 else zoomTo(view.zoom * Math.exp(-0.001 * e.deltaY), e.clientX, e.clientY)
}

function selectBox(a: Point, b: Point, add: boolean) {
 if (ui.menu === 'train') closeMenus()
 if (!add) selected.clear()
 const mx = 6 * view.zoom, my = 10 * view.zoom
 for (const u of myUnits()) {
  const s = onScreen(u)
  if (s.x >= Math.min(a.x, b.x) - mx && s.x <= Math.max(a.x, b.x) + mx && s.y >= Math.min(a.y, b.y) - my && s.y <= Math.max(a.y, b.y) + my) selected.add(u)
 }
 selectText(); setBoxing(false)
}

function dragWall(to: Point) {
 const wall = ui.wall, plan = ui.plan, p = toWorld(to.x, to.y), at = cell(p.x, p.y)
 if (!wall || !plan || at < 0) return
 if (wall.axis < 0) {
  // The first direction dragged decides which way an L-shaped wall bends.
  const dx = Math.abs(X(at) - X(wall.from)), dy = Math.abs(Y(at) - Y(wall.from))
  if (dx !== dy) wall.axis = dx > dy ? 0 : 1
 }
 wall.cells = wallLineCells(wall.from, at, wall.axis)
 const open = wall.cells.filter(i => footprintOpen(X(i), Y(i), 1, 1)).length
 const n = Math.min(open, Math.floor(myStock().Stone / plan.stone))
 hint(`Wall ×${n} · ${n * plan.stone} stone${open > n ? ' (stone limit)' : ''} — Release to build`)
}

function previewPlan(s: Point) {
 const { plan } = ui
 if (!plan) return
 const p = toWorld(s.x, s.y), at = ui.previewCell = cell(p.x, p.y)
 if (plan.type !== T.GATE || at < 0) return
 hint(canPlace(T.GATE, at, placementAxis(T.GATE, at), game.myTeam)
  ? `Convert 5 walls to Gatehouse (${plan.wood} wood + ${plan.stone} stone) — Left-click to build`
  : 'Place Gatehouse onto a straight 5-tile wall segment.')
}

function updateCursor(s: Point) {
 const pick = () => {
  if (panning) return 'grabbing'
  if (ui.plan || ui.boxing || ui.power) return 'crosshair'
  if (game.editing) return 'cell'
  const p = toWorld(s.x, s.y)
  if (closestUnit(units, p, Math.max(14, 12 / view.zoom))) return 'pointer'
  const o = objectAt(p.x, p.y)
  if (!o) return 'default'
  if (isOwn(o) && canTrain(o.type)) return 'pointer'
  return selected.size && (o.site || item[o.type] || isEnemy(game.myTeam, o.team) || o.type === T.LUMBER_CAMP) ? 'pointer' : 'default'
 }
 canvas.style.cursor = pick()
}

// ---------------------------------------------------------------- Keyboard
const held = new Set<string>()
const PAN_KEYS: Record<string, [number, number]> = {
 arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1]
}

window.addEventListener('keydown', e => {
 const k = e.key.toLowerCase()
 if (!$('soloModal').hidden) { if (k === 'escape') $('soloModal').hidden = true; return }
 if (!$('lobby').hidden) return
 if (k in PAN_KEYS) held.add(k)
 else if (k === 'escape') {
  if (ui.power) { ui.power = null; ui.hudDirty = true }
  else if (ui.menu !== 'none') closeMenus()
  else { selected.clear(); setBoxing(false) }
  selectText()
 }
 else if (k === 'r' && ui.plan?.type === T.GATE) turnGate()
 else if (k === 'h' || k === 'home') home()
 else if (k === '.' || k === '>') cycleVillagers('idle', e.shiftKey)
})
window.addEventListener('keyup', e => held.delete(e.key.toLowerCase()))
window.addEventListener('blur', () => held.clear())

/** Once per frame: keyboard panning, and at most one hover check however fast the mouse reports. */
export function tickInput(dt: number) {
 const dirs = new Set([...held].map(k => PAN_KEYS[k].join()))
 for (const d of dirs) {
  const [x, y] = d.split(',').map(Number), speed = 520 / view.zoom * dt
  pan(x * speed, y * speed)
 }
 if (hover) { const at = hover; hover = null; updateCursor(at) }
}
