// Mouse, touch and keyboard on the battlefield.
import { sendEditorCursor } from './collab'
import { building, canTrain, HERD_SPECS, item, names, RELIC_SPECS, T, UNIT_SPECS } from './config'
import { GOD_POWERS } from './combat'
import { addPing } from './effects'
import { groundCell, lift, relief } from './elevation'
import { beginStroke, canRightPaint, draggableBrush, endStroke, extendStroke, paint } from './editor'
import { isHerdVisible, isObjExplored, isUnitVisible } from './fog'
import { px, py, X, Y } from './grid'
import { cycleIdleMilitary, cycleVillagers, selectAllMilitary } from './hud'
import { closeBuild, closeMenus, selectPlanByKey, showTrainMenu, triggerBuildingKey, turnGate } from './menus'
import { issueCmd } from './net'
import { walkable } from './paths'
import { canPlace, footprintOpen, wallLineCells } from './placement'
import { canFire } from './production'
import { objectAt } from './scene'
import { playSfx, unlockSfx } from './sfx'
import { buildings, game, herds, isAlly, isEnemy, myStock, resourceLabel, teamLabel, units } from './state'
import type { Herd, Unit, WorldObj } from './state'
import { assignControlGroup, hasSelectedVillagers, hint, myUnits, placementAxis, selectControlGroup, selected, selectedHerdIds, selectedHerds, selectedIds, selectText, setAttackMove, setBoxing, setPower, ui } from './ui'
import { $, canvas, home, lookAt, pan, toScreen, toWorld, view, zoomTo } from './view'

interface Point { x: number; y: number }
const HEAD = 10 // units are clicked around chest height, above their feet
const onScreen = (u: Unit) => toScreen(u.shown.x, u.shown.y - lift(u.shown.x, u.shown.y) - HEAD)
const ping = (o: WorldObj, color: string) => addPing(o.cx, o.cy, color)
const GOLD = '#ffdf38', BLUE = '#64d2ff', RED = '#ff5c5c', ORANGE = '#ffce70', GREEN = '#7bff9a'

function closestUnit(list: Unit[], p: Point, reach: number): Unit | undefined {
 let best: Unit | undefined, bestD = reach
 for (const u of list) { const d = Math.hypot(u.shown.x - p.x, u.shown.y - lift(u.shown.x, u.shown.y) - HEAD - p.y); if (d < bestD) { bestD = d; best = u } }
 return best
}

function closestHerd(list: Herd[], p: Point, reach: number): Herd | undefined {
 let best: Herd | undefined, bestD = reach
 for (const h of list) { const d = Math.hypot(h.shown.x - p.x, h.shown.y - lift(h.shown.x, h.shown.y) - 5 - p.y); if (d < bestD) { bestD = d; best = h } }
 return best
}

// ---------------------------------------------------------------- Clicks and taps
interface Tap { p: Point; at: number; shift: boolean; ctrl: boolean; right: boolean; touch: boolean }

function tap(e: PointerEvent) {
 if (game.watching) return
 unlockSfx()
 const p = toWorld(e.clientX, e.clientY), at = groundCell(p.x, p.y)
 const t: Tap = { p, at, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, right: e.button === 2, touch: e.pointerType === 'touch' }
 if (ui.power) return tapPower(t)
 if (ui.attackMove) return tapAttackMove(t)
 if (t.right && ui.menu === 'build') { closeBuild(); return selectText() }
 if (ui.plan) return tapPlan(t)
 if (draggableBrush()) { beginStroke(p, canRightPaint() && (t.right || e.shiftKey)); endStroke(); return }
 if (game.editing) return paint(at)
 if (tapBuildingTarget(t) || tapRally(t) || (!t.right && tapOwnUnit(t)) || tapEnemyUnit(t) || tapHerd(t)) return
 const rawObj = objectAt(p.x, p.y)
 const o = rawObj && isObjExplored(rawObj) ? rawObj : null
 if (t.touch ? !selected.size && !selectedHerds.size && o && isOwn(o) && building(o.type) : !t.right) return inspect(o)
 command(t, o ?? (rawObj && item[rawObj.type] ? rawObj : null))
}
const isOwn = (o: WorldObj) => o.team === game.myTeam

function tapAttackMove({ p, at, right }: Tap) {
 if (right) { setAttackMove(false); return selectText() }
 setAttackMove(false)
 const ids = selectedIds(), team = game.myTeam
 if (!ids.length) return selectText()
 const foe = closestUnit(units.filter(u => isEnemy(team, u.team) && isUnitVisible(u)), p, Math.max(15, 13 / view.zoom))
 if (foe) { addPing(foe.shown.x, foe.shown.y, RED); playSfx('cmd'); return issueCmd({ t: 'attackUnit', team, ids, targetId: foe.id }) }
 const rawObj = objectAt(p.x, p.y), o = rawObj && isObjExplored(rawObj) ? rawObj : null
 if (o && building(o.type) && isEnemy(team, o.team)) { ping(o, RED); playSfx('cmd'); return issueCmd({ t: 'attackObj', team, ids, objId: o.id }) }
 if (!walkable(at, team)) return hint('Choose walkable ground for Attack-Move.')
 addPing(p.x, p.y, '#ff7b47')
 playSfx('cmd')
 issueCmd({ t: 'attackMove', team, ids, ci: at, wx: p.x, wy: p.y })
}

function tapPower({ p, right, touch }: Tap) {
 const power = ui.power!
 if (right) { setPower(null); return selectText() }
 if (touch && (!ui.powerPos || Math.hypot(p.x - ui.powerPos.x, p.y - ui.powerPos.y) > Math.max(26, 26 / view.zoom))) {
  ui.powerPos = p
  return hint(`${GOD_POWERS[power].name} · Tap again to cast here, or tap elsewhere to aim`)
 }
 const at = touch && ui.powerPos ? ui.powerPos : p
 setPower(null)
 issueCmd({ t: 'godPower', team: game.myTeam, power, wx: at.x, wy: at.y })
}

function tapPlan({ at, shift, touch }: Tap) {
 const plan = ui.plan!, team = game.myTeam
 if (plan.type === T.WALL) {
  if (at < 0) return
  issueCmd({ t: 'wallLine', team, ids: selectedIds(), cells: [at] })
  if (!shift) closeBuild()
  return
 }
 const gate = plan.type === T.GATE, tc = plan.type === T.TOWN_CENTER, axis = placementAxis(plan.type, at), ok = at >= 0 && canPlace(plan.type, at, axis, team)
 // On touch the first tap previews and a second tap on the same spot builds.
 if (touch && at !== ui.previewCell) {
  ui.previewCell = at
  return hint(!ok ? (gate ? 'Place Gatehouse onto a straight 5-tile wall.' : tc ? 'Place Town Center onto a neutral Settlement foundation.' : 'Choose empty open land.')
   : gate ? `Tap again to convert 5 walls to Gatehouse (${plan.wood}w + ${plan.stone}s)`
   : tc ? `Tap again to claim Settlement (${plan.wood}w + ${plan.stone}s)`
   : `Tap the same spot again to build ${names[plan.type]}`)
 }
 if (at < 0) return
 if (!ok) return hint(gate ? 'Place Gatehouse onto a straight 5-tile wall segment.' : tc ? 'Place Town Center onto a neutral Settlement foundation.' : 'Choose empty open land.')
 issueCmd({ t: 'build', team, ids: selectedIds(), planType: plan.type, cell: at, axis })
 if (!shift) closeBuild()
}

/** With a Watch Tower or Town Center selected, right-clicking an enemy building or unit targets it. */
function tapBuildingTarget({ p, right, touch }: Tap) {
 const o = ui.building, team = game.myTeam
 if (!o || !isOwn(o) || o.site || !canFire(o.type) || !(right || (touch && !selected.size))) return false
 const foe = closestUnit(units.filter(u => isEnemy(team, u.team) && isUnitVisible(u)), p, Math.max(15, 13 / view.zoom))
 if (foe) {
  addPing(foe.shown.x, foe.shown.y, RED)
  issueCmd({ t: 'buildingTarget', team, objId: o.id, targetUnitId: foe.id })
  return true
 }
 const rawTarget = objectAt(p.x, p.y)
 const target = rawTarget && isObjExplored(rawTarget) ? rawTarget : null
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
 issueCmd({ t: 'rally', team, objId: o.id, x: game.heights ? px(at) : p.x, y: game.heights ? py(at) : p.y })
 return true
}

let lastClick = { time: 0, id: -1 }
function tapOwnUnit({ p, shift, touch }: Tap) {
 const mine = myUnits(), u = closestUnit(mine, p, Math.max(14, 12 / view.zoom))
 if (!u) return false
 if (ui.menu === 'train') closeMenus()
 const now = performance.now(), double = !touch && !shift && now - lastClick.time < 350 && lastClick.id === u.id
 lastClick = { time: now, id: u.id }
 if (!shift) { selected.clear(); selectedHerds.clear() }
 else selectedHerds.clear()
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
 const foe = closestUnit(units.filter(u => isEnemy(game.myTeam, u.team) && isUnitVisible(u)), p, Math.max(15, 13 / view.zoom))
 if (!foe) return false
 if ((right || touch) && selected.size) {
  addPing(foe.shown.x, foe.shown.y, RED)
  issueCmd({ t: 'attackUnit', team: game.myTeam, ids: selectedIds(), targetId: foe.id })
 } else hint(`${teamLabel(foe.team)} ${UNIT_SPECS[foe.kind].name} · ${Math.ceil(foe.hp)}/${foe.maxHp} HP`)
 return true
}

 let lastHerdClick = { time: 0, id: -1 }
function tapHerd({ p, shift, right, touch }: Tap) {
 const visible = herds.filter(isHerdVisible)
 const h = closestHerd(visible, p, Math.max(13, 11 / view.zoom))
 if (!h) return false
 const spec = HERD_SPECS[h.kind] ?? HERD_SPECS[0]
 if ((right || touch) && hasSelectedVillagers()) {
  addPing(h.shown.x, h.shown.y, GOLD)
  issueCmd({ t: 'harvestHerd', team: game.myTeam, ids: selectedIds(), herdId: h.id })
  return true
 }
 if (right) return false
 if (h.owner === game.myTeam) {
  if (ui.menu === 'train') closeMenus()
  selected.clear()
  const now = performance.now(), double = !touch && !shift && now - lastHerdClick.time < 350 && lastHerdClick.id === h.id
  lastHerdClick = { time: now, id: h.id }
  if (!shift) selectedHerds.clear()
  if (double) {
   for (const other of visible) {
    if (other.owner !== game.myTeam) continue
    const s = toScreen(other.shown.x, other.shown.y - lift(other.shown.x, other.shown.y) - 5)
    if (s.x >= 0 && s.x <= view.w && s.y >= 0 && s.y <= view.h) selectedHerds.add(other)
   }
  } else {
   if (!selectedHerds.delete(h)) selectedHerds.add(h)
   playSfx('select')
  }
  ui.hudDirty = true
  hint(`${spec.name} (${Math.round(h.food)}/${h.maxFood} Food${h.fattening ? ' · Fattening' : ''}) · Right-click ground or Town Center to herd`)
  return true
 }
 const ownerTxt = h.owner === -1 ? 'Wild' : teamLabel(h.owner)
 hint(`${ownerTxt} ${spec.name} · ${Math.round(h.food)}/${h.maxFood} Food · Move any unit near to claim, or right-click with villagers to harvest`)
 return true
}

/** Left-click: open a building menu, describe what was clicked, or deselect. */
function inspect(o: WorldObj | null) {
 const had = selected.size + selectedHerds.size
 selected.clear(); selectedHerds.clear()
 if (o && isOwn(o) && building(o.type)) {
  showTrainMenu(o)
  playSfx('select')
  if (o.site) return hint(`${names[o.type]} · Under construction (${Math.round(o.site.progress * 100)}%)`)
  const lvl = o.type === T.TOWN_CENTER ? '' : ` (Lv ${o.level})`
  if (canTrain(o.type)) {
   return hint(canFire(o.type)
    ? `${names[o.type]} · Train units below, or right-click to set rally or target enemy buildings`
    : `${names[o.type]}${lvl} · Train units, upgrade, or right-click to set rally point`)
  }
  if (canFire(o.type)) {
   const act = navigator.maxTouchPoints > 0 ? 'Tap' : 'Right-click'
   return hint(`${names[o.type]}${lvl} · ${Math.ceil(o.hp)}/${o.maxHp} HP · ${act} an enemy building or unit in range to target`)
  }
  return hint(`${names[o.type]}${lvl} · ${Math.ceil(o.hp)}/${o.maxHp} HP · Upgrade or destroy below`)
 }
 closeMenus()
 if (!o) { if (had) selectText() }
 else if (o.type === T.SETTLEMENT) hint('Settlement (5×5) · Select villagers and build a Town Center here to expand (+10 pop)!')
 else if (o.type === T.RELIC) {
  const spec = RELIC_SPECS[o.relicKind ?? 0] ?? RELIC_SPECS[0]
  hint(`Relic · ${spec.name} (${spec.bonus}) · Right-click with a soldier to carry to your Town Center`)
 }
 else if (o.site) hint(`${names[o.type]} · Under construction (${Math.round(o.site.progress * 100)}%)`)
 else if (item[o.type]) hint(resourceLabel(o))
 else hint(`${isOwn(o) ? '' : teamLabel(o.team) + ' '}${names[o.type]} (${o.w}×${o.h}) · ${Math.ceil(o.hp)}/${o.maxHp} HP`)
}

/** Tells the selected units what to do with whatever is under the pointer. */
function command({ p, at, ctrl }: Tap, o: WorldObj | null) {
 const team = game.myTeam, ids = selectedIds()
 if (!ids.length && selectedHerds.size) {
  const herdIds = selectedHerdIds()
  if (o && isOwn(o) && !o.site && o.type === T.TOWN_CENTER) {
   ping(o, GOLD)
   return issueCmd({ t: 'moveHerd', team, ids: herdIds, ci: at, wx: o.cx, wy: o.cy, tcObjId: o.id })
  }
  if (walkable(at, team)) {
   addPing(p.x, p.y, GREEN)
   return issueCmd({ t: 'moveHerd', team, ids: herdIds, ci: at, wx: p.x, wy: p.y })
  }
  return
 }
 if (o) {
  const order = { team, ids, objId: o.id }, built = building(o.type)
  if (o.type === T.RELIC && ids.length) { ping(o, '#e08cff'); return issueCmd({ t: 'pickupRelic', ...order }) }
  if (built && isEnemy(team, o.team) && ids.length) { ping(o, RED); return issueCmd({ t: 'attackObj', ...order }) }
  if (o.site && isOwn(o)) { ping(o, ORANGE); return issueCmd({ t: 'resume', ...order }) }
  if (built && !o.site && isAlly(team, o.team) && o.hp < o.maxHp && hasSelectedVillagers()) { ping(o, ORANGE); return issueCmd({ t: 'repair', ...order }) }
  const takesAll = o.type === T.TOWN_CENTER || o.type === T.LUMBER_CAMP
  if (!o.site && isOwn(o) && takesAll && [...selected].some(u => u.cargo)) {
   ping(o, BLUE); return issueCmd({ t: 'dropOff', ...order })
  }
  const resource = item[o.type]
  if (resource) {
   if (!hasSelectedVillagers()) return hint(resourceLabel(o))
   if (o.growing) { ping(o, '#7ef58a'); return issueCmd({ t: 'tend', ...order }) }
   ping(o, resource === 'Gold' ? GOLD : GREEN)
   return issueCmd({ t: 'gather', ...order })
  }
 }
 if (!ids.length || !walkable(at, team)) return
 if (ctrl) {
  addPing(p.x, p.y, '#ff7b47')
  playSfx('cmd')
  return issueCmd({ t: 'attackMove', team, ids, ci: at, wx: p.x, wy: p.y })
 }
 addPing(p.x, p.y, GREEN)
 playSfx('cmd')
 issueCmd({ t: 'move', team, ids, ci: at, wx: p.x, wy: p.y })
}

// ---------------------------------------------------------------- Dragging: select, pan, walls and pinch zoom
const pointers = new Map<number, Point>()
let start: Point | null = null, last: Point = { x: 0, y: 0 }
let button = 0, dragged = false, selecting = false, panning = false
let hover: Point | null = null, lastMouse: Point | null = null

const pinch = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
export const marquee = () => selecting && start && dragged ? { x: start.x, y: start.y, w: last.x - start.x, h: last.y - start.y } : null

canvas.oncontextmenu = e => e.preventDefault()
canvas.onmousedown = e => { if (e.button === 1) e.preventDefault() }

let painting: number | null = null
canvas.onpointerdown = e => {
 canvas.setPointerCapture(e.pointerId)
 last = { x: e.clientX, y: e.clientY }
 pointers.set(e.pointerId, last)
 start = pointers.size === 1 ? last : null
 button = e.button; dragged = panning = selecting = false
 if (game.watching) return
 if (draggableBrush() && e.pointerType !== 'touch' && (button === 0 || (button === 2 && canRightPaint()))) {
  lastMouse = last
  painting = e.pointerId
  beginStroke(toWorld(last.x, last.y), canRightPaint() && (button === 2 || e.shiftKey))
  return
 }
 if (button !== 0) { ui.wall = null; return }
 if ((ui.plan?.type === T.WALL || ui.plan?.type === T.OLIVE) && pointers.size === 1) {
  const p = toWorld(last.x, last.y), at = groundCell(p.x, p.y)
  if (at >= 0) { ui.wall = { from: at, axis: -1, cells: [at] }; return }
 }
 if (ui.plan || ui.power || ui.attackMove || game.editing) return
 // A finger on open ground pans; on one of your units it starts a selection.
 selecting = ui.boxing || e.pointerType !== 'touch' || myUnits().some(u => { const s = onScreen(u); return Math.hypot(s.x - last.x, s.y - last.y) < 22 })
}

canvas.onpointermove = e => {
 const p = { x: e.clientX, y: e.clientY }
 if (game.editing && e.pointerType !== 'touch') lastMouse = p
 if (painting === e.pointerId) { extendStroke(toWorld(p.x, p.y)); return }
 if (!pointers.has(e.pointerId)) {
  if (e.pointerType !== 'touch') { hover = lastMouse = p; previewPlan(p); previewPower(p) }
  return
 }
 const before = pointers.size === 2 ? pinch() : 0
 pointers.set(e.pointerId, p)
 if (before) { ui.wall = null; zoomTo(view.zoom * pinch() / before); return }
 if (!start) return
 if (Math.hypot(p.x - start.x, p.y - start.y) > 5) dragged = true
 if (ui.wall) dragWall(p)
 else if (dragged && (game.watching || button !== 0 || (e.pointerType === 'touch' && !selecting))) {
  panning = true
  canvas.style.cursor = 'grabbing'
  pan((last.x - p.x) / view.zoom, (last.y - p.y) / view.zoom)
 }
 last = p
}

canvas.onpointerleave = e => {
 relief.hover = -1
 if (game.editing) sendEditorCursor(-1, 0)
 if (e.pointerType !== 'touch') { lastMouse = null; if (ui.power) ui.powerPos = null }
}
canvas.onpointercancel = e => {
 if (painting === e.pointerId) { endStroke(); painting = null }
 pointers.delete(e.pointerId); start = null; ui.wall = null; panning = false
}

canvas.onpointerup = e => {
 pointers.delete(e.pointerId)
 if (painting === e.pointerId) {
  extendStroke(toWorld(e.clientX, e.clientY))
  endStroke(); painting = null; start = null
  return
 }
 panning = false
 if (ui.wall) {
  const { cells } = ui.wall
  const plant = ui.plan?.type === T.OLIVE
  ui.wall = null
  if (e.button === 0) {
   issueCmd({ t: plant ? 'plantLine' : 'wallLine', team: game.myTeam, ids: selectedIds(), cells })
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
 else { zoomTo(view.zoom * Math.exp(-0.001 * e.deltaY), e.clientX, e.clientY); if (ui.power && lastMouse) previewPower(lastMouse) }
}

function selectBox(a: Point, b: Point, add: boolean) {
 if (ui.menu === 'train') closeMenus()
 if (!add) { selected.clear(); selectedHerds.clear() }
 const mx = 6 * view.zoom, my = 10 * view.zoom
 for (const u of myUnits()) {
  const s = onScreen(u)
  if (s.x >= Math.min(a.x, b.x) - mx && s.x <= Math.max(a.x, b.x) + mx && s.y >= Math.min(a.y, b.y) - my && s.y <= Math.max(a.y, b.y) + my) selected.add(u)
 }
 if (!selected.size) {
  for (const h of herds) {
   if (h.owner !== game.myTeam) continue
   const s = toScreen(h.shown.x, h.shown.y - lift(h.shown.x, h.shown.y) - 5)
   if (s.x >= Math.min(a.x, b.x) - mx && s.x <= Math.max(a.x, b.x) + mx && s.y >= Math.min(a.y, b.y) - my && s.y <= Math.max(a.y, b.y) + my) selectedHerds.add(h)
  }
 } else selectedHerds.clear()
 selectText(); setBoxing(false)
}

function dragWall(to: Point) {
 const wall = ui.wall, plan = ui.plan, p = toWorld(to.x, to.y), at = groundCell(p.x, p.y)
 if (!wall || !plan || at < 0) return
 if (wall.axis < 0) {
  // The first direction dragged decides which way an L-shaped wall bends.
  const dx = Math.abs(X(at) - X(wall.from)), dy = Math.abs(Y(at) - Y(wall.from))
  if (dx !== dy) wall.axis = dx > dy ? 0 : 1
 }
 wall.cells = wallLineCells(wall.from, at, wall.axis)
 const open = wall.cells.filter(i => footprintOpen(X(i), Y(i), 1, 1)).length
 if (plan.type === T.OLIVE) {
  const n = Math.min(open, Math.floor(myStock().Wood / plan.wood))
  hint(`Plant Tree ×${n} · ${n * plan.wood} wood${open > n ? ' (wood limit)' : ''} — Release to plant`)
 } else {
  const n = Math.min(open, Math.floor(myStock().Stone / plan.stone))
  hint(`Wall ×${n} · ${n * plan.stone} stone${open > n ? ' (stone limit)' : ''} — Release to build`)
 }
}

function previewPower(s: Point) {
 if (ui.power) ui.powerPos = toWorld(s.x, s.y)
}

function previewPlan(s: Point) {
 const { plan } = ui
 if (!plan) return
 const p = toWorld(s.x, s.y), at = ui.previewCell = groundCell(p.x, p.y)
 if (at < 0) return
 if (plan.type === T.GATE) {
  hint(canPlace(T.GATE, at, placementAxis(T.GATE, at), game.myTeam)
   ? `Convert 5 walls to Gatehouse (${plan.wood} wood + ${plan.stone} stone) — Left-click to build`
   : 'Place Gatehouse onto a straight 5-tile wall segment.')
 } else if (plan.type === T.TOWN_CENTER) {
  hint(canPlace(T.TOWN_CENTER, at, 0, game.myTeam)
   ? `Claim Settlement for Town Center (${plan.wood} wood + ${plan.stone} stone) — Left-click to build`
   : 'Place Town Center onto a neutral Settlement foundation.')
 }
}

function updateCursor(s: Point) {
 const pick = () => {
  if (panning) return 'grabbing'
  if (ui.plan || ui.boxing || ui.power || ui.attackMove) return 'crosshair'
  if (game.editing) return 'cell'
  const p = toWorld(s.x, s.y)
  if (closestUnit(units.filter(isUnitVisible), p, Math.max(14, 12 / view.zoom))) return 'pointer'
  const rawObj = objectAt(p.x, p.y)
  const o = rawObj && isObjExplored(rawObj) ? rawObj : null
  if (!o) return 'default'
  if (o.type === T.RELIC || o.type === T.SETTLEMENT) return 'pointer'
  if (isOwn(o) && building(o.type)) return 'pointer'
  return selected.size && (o.site || item[o.type] || isEnemy(game.myTeam, o.team) || o.type === T.LUMBER_CAMP) ? 'pointer' : 'default'
 }
 canvas.style.cursor = pick()
}

// ---------------------------------------------------------------- Keyboard
const held = new Set<string>()
let lastGroupKey = { n: 0, time: 0 }, lastMilKey = 0, lastProdIdx = -1
const PAN_KEYS: Record<string, [number, number]> = {
 arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1]
}

function cycleProductionBuilding(reverse: boolean) {
 const list = [...buildings.values()]
  .filter(o => o.team === game.myTeam && !o.site && canTrain(o.type))
  .sort((a, b) => a.type - b.type || a.id - b.id)
 if (!list.length) return
 lastProdIdx = (lastProdIdx + (reverse ? -1 : 1) + list.length) % list.length
 const b = list[lastProdIdx]
 selected.clear()
 showTrainMenu(b)
 lookAt(b.cx, b.cy)
 hint(`${names[b.type]} selected (Tab for next) · Press U to upgrade, or hotkey a unit below`)
}

function centerSelection() {
 if (selected.size) {
  let sx = 0, sy = 0
  for (const u of selected) { sx += u.x; sy += u.y }
  lookAt(sx / selected.size, sy / selected.size)
 } else if (ui.building) {
  lookAt(ui.building.cx, ui.building.cy)
 } else home()
}

window.addEventListener('keydown', e => {
 if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return
 const k = e.key.toLowerCase()
 if (game.editing && (e.ctrlKey || e.metaKey) && k === 'z') {
  e.preventDefault()
  if (!e.repeat && painting === null) $('undo').click()
  return
 }
 if (!$('keysModal').hidden) { if (k === 'escape' || k === '?' || k === '/') $('keysModal').hidden = true; return }
 if (!$('soloModal').hidden) { if (k === 'escape') $('soloModal').hidden = true; return }
 if (!$('lobby').hidden) return
 if (k === '?' || (k === '/' && !game.editing)) {
  e.preventDefault(); $('keysModal').hidden = false; return
 }
 if (game.watching) {
  if (k in PAN_KEYS) held.add(k)
  else if (k === 'h' || k === 'home') home()
  else if (k === 'n') $('muteBtn').click()
  else if (['=', '+', '-', '_'].includes(k)) zoomTo(view.zoom * ('=+'.includes(k) ? 1.25 : 0.8))
  return
 }
 // Ctrl+A selects all own units
 if ((e.ctrlKey || e.metaKey) && k === 'a' && !game.editing) {
  e.preventDefault(); $('all').click(); return
 }
 // Alt+H / Alt+M casts God Powers anytime
 if (e.altKey && !game.editing) {
  if (k === 'h') { e.preventDefault(); $('gpHeal').click(); return }
  if (k === 'm') { e.preventDefault(); $('gpMeteor').click(); return }
 }
 const digit = e.code.startsWith('Digit') ? Number(e.code.slice(5)) : (k >= '1' && k <= '9' ? Number(k) : 0)
 if (digit >= 1 && digit <= 9 && !game.editing) {
  e.preventDefault()
  if (e.ctrlKey || e.metaKey) assignControlGroup(digit, false)
  else if (e.shiftKey && selected.size) assignControlGroup(digit, true)
  else {
   const now = performance.now()
   const dbl = lastGroupKey.n === digit && now - lastGroupKey.time < 350
   lastGroupKey = { n: digit, time: now }
   if (ui.menu === 'train') closeMenus()
   selectControlGroup(digit, dbl)
  }
  return
 }
 // Tab cycles production buildings (TC -> Barracks -> Blacksmith -> Temple)
 if (k === 'tab' && !game.editing) {
  e.preventDefault()
  cycleProductionBuilding(e.shiftKey)
  return
 }
 // Space centers camera on selected units or building (or Home TC)
 if (k === ' ' && !game.editing) {
  e.preventDefault()
  centerSelection()
  return
 }
 // Zoom shortcuts (+ / = and -)
 if (k === '=' || k === '+') { e.preventDefault(); zoomTo(view.zoom * 1.25); return }
 if (k === '-' || k === '_') { e.preventDefault(); zoomTo(view.zoom / 1.25); return }
 // Building menu hotkeys (U = upgrade/age-up, X = destroy, unit train + Shift auto-queue, techs & specs)
 if (!game.editing && !e.ctrlKey && !e.metaKey && !e.altKey && ui.menu === 'train') {
  if (triggerBuildingKey(k, e.shiftKey)) {
   e.preventDefault()
   held.delete(k)
   return
  }
 }
 if (!game.editing && !e.ctrlKey && !e.metaKey && !e.altKey && (ui.menu === 'build' || hasSelectedVillagers())) {
  if (selectPlanByKey(k)) {
   e.preventDefault()
   held.delete(k)
   if (lastMouse) previewPlan(lastMouse)
   return
  }
 }
 // Military stance shortcuts (Z = Aggressive, X = Defensive, C = Stand Ground) when military selected without villagers
 if (!game.editing && !e.ctrlKey && !e.metaKey && !e.altKey && ui.menu === 'none' && !hasSelectedVillagers() && [...selected].some(u => u.kind !== 'villager')) {
  if (k === 'z') { e.preventDefault(); $('stanceAgg').click(); return }
  if (k === 'x') { e.preventDefault(); $('stanceDef').click(); return }
  if (k === 'c') { e.preventDefault(); $('stanceHold').click(); return }
 }
 // Quick God Powers (F = Heal, G = Meteor) & Mute (N) when not in Build mode and no villagers selected
 if (!game.editing && !e.ctrlKey && !e.metaKey && !e.altKey && ui.menu === 'none' && !hasSelectedVillagers()) {
  if (k === 'f' && !$('gpHeal').hidden) { e.preventDefault(); $('gpHeal').click(); return }
  if (k === 'g' && !$('gpMeteor').hidden) { e.preventDefault(); $('gpMeteor').click(); return }
  if (k === 'n') { e.preventDefault(); $('muteBtn').click(); return }
 }
 if (k === 'q' && !game.editing && selected.size) {
  setAttackMove(!ui.attackMove)
  hint(ui.attackMove ? 'Attack-Move · Click anywhere on the map (right-click or Esc to cancel)' : 'Attack-Move cancelled')
  return
 }
 if (k === 'o' && !game.editing && !e.ctrlKey && !e.metaKey && !e.altKey && selected.size && ui.menu === 'none') {
  e.preventDefault()
  issueCmd({ t: 'roam', team: game.myTeam, ids: selectedIds() })
  return
 }
 if (k in PAN_KEYS) held.add(k)
 else if (k === 'escape') {
  if (ui.power) setPower(null)
  else if (ui.attackMove) setAttackMove(false)
  else if (ui.menu !== 'none') closeMenus()
  else { selected.clear(); setBoxing(false) }
  selectText()
 }
 else if (k === 'r' && ui.plan?.type === T.GATE) turnGate()
 else if (k === 'delete' || k === 'backspace') {
  if (ui.menu === 'train') {
   const btn = document.getElementById('destroyBtn') as HTMLButtonElement | null
   if (btn && !btn.disabled) btn.click()
  } else if (!game.editing && selected.size) {
   $('killBtn').click()
  }
 }
 else if (k === 'h' || k === 'home') home()
 else if (k === '.' || k === '>') cycleVillagers('idle', e.shiftKey)
 else if (k === ',' || k === '<') cycleIdleMilitary(e.shiftKey)
 else if (k === 'm' && !game.editing) {
  const now = performance.now()
  const dbl = now - lastMilKey < 350
  lastMilKey = now
  selectAllMilitary(dbl)
 }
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
 if (game.editing && lastMouse && painting === null) {
  const w = toWorld(lastMouse.x, lastMouse.y)
  relief.hover = groundCell(w.x, w.y)
  sendEditorCursor(relief.hover, relief.sized ? relief.radius : 0)
 } else if (game.editing && painting !== null) {
  sendEditorCursor(relief.hover, relief.sized ? relief.radius : 0)
 }
 if (dirs.size && ui.power && lastMouse) previewPower(lastMouse)
 if (hover) { const at = hover; hover = null; updateCursor(at) }
}
