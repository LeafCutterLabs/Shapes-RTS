// The map editor: painting terrain, placing objects, undo, save, import and export.
import { footprint, names, T, WATER } from './config'
import { CELL, cell, count, idx, N, valid, X, Y } from './grid'
import { myMap, setEditing, startClassic } from './match'
import { cloneLayout, decode, fitsSlope, MAX_HEIGHT, isMine, oliveBayLayout, randomLayout } from './maps'
import type { MapLayout, SavedObj } from './maps'
import { anchorFor } from './placement'
import { game, loadObjects, myStock } from './state'
import { paintTerrain } from './terrain'
import { hint, myUnits, placementAxis, setBoxing } from './ui'
import { mirrorLayout, reflectHeight } from './mirror'
import type { Copies } from './mirror'
import { $, view } from './view'
import { brushCells, editable, groundCell, relief } from './elevation'

const GROVE = 99, MAX_UNDO = 60
const brush = $('brush') as HTMLSelectElement
names.forEach((name, i) => { if (i !== T.TOWN_CENTER) brush.add(new Option(name, String(i))) })
brush.add(new Option('Forest grove', String(GROVE)))

const undo: { layout: MapLayout; restart: boolean }[] = []
const size = $('mapSize') as HTMLSelectElement
function show(layout: MapLayout, restart = false) {
 const resized = layout.n !== myMap.layout.n
 myMap.layout = layout
 size.value = String(layout.n)
 if (restart || resized) startClassic()
 else { loadObjects(layout); paintTerrain() }
}
function commit(next: MapLayout, msg: string, restart = false) {
 undo.push({ layout: myMap.layout, restart })
 if (undo.length > MAX_UNDO) undo.shift()
 show(relief.live ? mirrorLayout(next, relief.live) : next, restart)
 hint(msg)
}

interface Area { x: number; y: number; w: number; h: number }
const overlap = (a: Area, b: Area) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const areaOf = (o: SavedObj): Area => { const [w, h] = footprint(o.t, o.a); return { x: o.x, y: o.y, w, h } }
const towns = () => myMap.layout.objs.filter(o => o.t === T.TOWN_CENTER && (myMap.layout.players || isMine(o)))
const onTown = (a: Area) => towns().some(o => overlap(a, areaOf(o)))
const onSpawn = (a: Area) => towns().some(o => overlap(a, relief.live
 ? { x: o.x-2, y: o.y-2, w: 9, h: 9 }
 : { x: o.x, y: o.y+6, w: 5, h: 1 }))
/** Removes whatever is in an area, except Blue's Town Center. */
const clear = (l: MapLayout, a: Area) => { l.objs = l.objs.filter(o => (o.t === T.TOWN_CENTER && isMine(o)) || !overlap(areaOf(o), a)) }

/** Applies the selected brush at a cell. */
export function paint(at: number) {
 if (at < 0) return
 if (!editable(at)) return hint(guide())
 const tool = Number(brush.value), next = cloneLayout(myMap.layout), one: Area = { x: X(at), y: Y(at), w: 1, h: 1 }
 if (tool === GROVE) {
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
   const a = { x: one.x + dx, y: one.y + dy, w: 1, h: 1 }, i = idx(a.x, a.y)
   if (!valid(a.x, a.y) || !editable(i) || Math.hypot(dx, dy) > 4.2 || next.terrain[i] !== 0 || onSpawn(a) || onTown(a)) continue
   if (!next.objs.some(o => overlap(areaOf(o), a))) next.objs.push({ t: ((i * 13) % 7) % 2 ? T.PINE : T.OLIVE, x: a.x, y: a.y })
  }
  return commit(next, 'Grove planted on grass')
 }
 if (tool <= WATER) {
  if (onTown(one) || (tool === WATER && onSpawn(one))) return hint('Keep the town center and starting paths clear.')
  next.terrain[at] = tool
  clear(next, one)
  return commit(next, names[tool] + ' painted · Save to keep this layout')
 }
 const axis = placementAxis(tool, at, 0), [x, y] = anchorFor(at, tool, axis), [w, h] = footprint(tool, axis), area = { x, y, w, h }
 if (!valid(x, y) || !valid(x + w - 1, y + h - 1) || onTown(area) || onSpawn(area)) return hint('Keep the town center and starting paths clear.')
 if (!editable(idx(x, y+h-1)) || !editable(idx(x+w-1, y+h-1)) || (relief.live === 8 && w+h > 2 && x === y+h-1)) return hint('Keep the full footprint inside the highlighted area.')
 clear(next, area)
 for (let gy = y; gy < y + h; gy++) for (let gx = x; gx < x + w; gx++) if (next.terrain[idx(gx, gy)] === WATER) next.terrain[idx(gx, gy)] = 0
 next.objs.push(axis ? { t: tool, x, y, a: axis } : { t: tool, x, y })
 commit(next, names[tool] + ' placed · Save to keep this layout')
}

// One immutable starting surface for picking and one undo entry per drag.
const ELEVATION = -1
export const sculpting = () => game.editing && Number(brush.value) === ELEVATION
type Point = { x: number; y: number }
let stroke: { before: MapLayout; seen: Set<number>; delta: number; last: Point } | null = null
export function beginStroke(p: Point, lower: boolean) {
 stroke = { before: myMap.layout, seen: new Set(), delta: lower ? -1 : 1, last: p }
 extendStroke(p)
}
export function extendStroke(p: Point) {
 if (!stroke || !sculpting()) return
 const { before, seen, delta, last } = stroke
 const steps = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / 3))
 for (let k = 1; k <= steps; k++) {
  const x = last.x + (p.x - last.x) * k / steps, y = last.y + (p.y - last.y) * k / steps
  const center = relief.hover = before.heights ? groundCell(x, y, before.heights) : cell(x, y)
  if (center < 0) continue
  if (!editable(center)) { hint(guide()); continue }
  const cells = brushCells(center)
  // Change lower tiles first when raising a slope and higher tiles first when lowering.
  if (before.heights) cells.sort((a, b) => delta * (before.heights![a] - before.heights![b]))
  for (const i of cells) apply(i)
 }
 stroke.last = p

 function apply(i: number) {
  if (seen.has(i)) return
  seen.add(i)
  const heights = myMap.layout.heights ?? Array(count).fill(0)
  const next = heights[i] + delta
  if (Math.abs(next) > MAX_HEIGHT || !fitsSlope(heights, i, next, N)) {
   hint(Math.abs(next) > MAX_HEIGHT ? 'Height limit reached' : 'Two-level limit. Paint the surrounding tiles first.')
   return
  }
  if (myMap.layout === before) {
   undo.push({ layout: before, restart: false })
   if (undo.length > MAX_UNDO) undo.shift()
   myMap.layout = { ...before, heights: heights.slice() }
   game.heights = myMap.layout.heights
   game.mapVersion++
   hint('One level per stroke. Undo restores the whole stroke.')
  }
  myMap.layout.heights![i] = next
  if (relief.live) reflectHeight(myMap.layout.heights!, i, N, relief.live)
 }
}
export function endStroke() { stroke = null }
const width = $('brushWidth') as HTMLSelectElement
width.onchange = () => { relief.radius = Number(width.value) }
brush.onchange = () => {
 relief.sculpt = Number(brush.value) === ELEVATION
 width.hidden = $('heightHelp').hidden = !relief.sculpt
}
$('flatGrid').onclick = () => {
 relief.flat = !relief.flat
 $('flatGrid').setAttribute('aria-pressed', String(relief.flat))
 hint(relief.flat ? 'Flat grid shows tile heights. Click Flat grid again for 3D.' : '3D terrain view')
}

// ---------------------------------------------------------------- Buttons
const mirrorCount = $('mirrorCount') as HTMLSelectElement
const live = $('liveMirror') as HTMLInputElement
const copies = () => Number(mirrorCount.value) as Copies
const guide = () => relief.live === 8 ? 'Edit the highlighted top-right triangle. All 8 regions update together.' : 'Edit the highlighted top diamond. All 4 quarters update together.'
function overview() {
 view.x = 0
 view.zoom = Math.max(.18, Math.min((view.w-48)/(2*N*CELL), (view.h-240)/(N*CELL)))
 view.y = 48 / view.zoom
}
function stopLive() { live.checked = false; relief.live = undefined }
function mirror() {
 endStroke()
 relief.live = live.checked ? copies() : undefined
 const next = relief.live ? myMap.layout : mirrorLayout(myMap.layout, copies())
 commit(next, relief.live ? guide() : 'Mirrored for ' + copies() + ' players. Undo restores the previous map.', true)
 overview()
}
$('mirrorMap').onclick = mirror
mirrorCount.onchange = () => {
 if (live.checked) mirror()
 else hint(copies() === 8 ? 'Mirror copies the right half of the top diamond.' : 'Mirror copies the top diamond.')
}
live.onchange = () => {
 if (live.checked) mirror()
 else { stopLive(); hint('Live mirror off. Edit anywhere.') }
}
$('randomMap').onclick = () => {
 commit(randomLayout(Number(size.value)), relief.live ? guide() : 'Random terrain ready. Undo to restore or Save map to keep.', true)
 overview()
}
$('edit').onclick = () => {
 size.value = String(myMap.layout.n)
 if (myMap.layout.players) mirrorCount.value = String(myMap.layout.players)
 const started = game.built || Object.values(myStock()).some(Boolean) || myUnits().some(u => u.goalObj >= 0)
 if (!game.editing && started && !confirm('Editing resets resources and removes buildings added during play. Continue?')) return
 stopLive(); endStroke(); relief.hover = -1
 setBoxing(false)
 setEditing(!game.editing)
 startClassic()
}
$('undo').onclick = () => {
 const last = undo.pop()
 if (!last) return
 if (last.restart) stopLive()
 show(last.layout, last.restart)
 hint('Undone')
}
$('save').onclick = () => {
 try { localStorage.oliveBayV3 = JSON.stringify(myMap.layout); hint('Saved on this browser') }
 catch { hint('Storage unavailable. Export a copy.') }
}
$('reset').onclick = () => { stopLive(); commit(oliveBayLayout(), 'Original layout · Undo to restore', true) }
$('exportMap').onclick = () => {
 const a = document.createElement('a')
 a.href = URL.createObjectURL(new Blob([JSON.stringify(myMap.layout)], { type: 'application/json' }))
 a.download = 'olive-bay.json'; a.click()
 setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
const upload = $('upload') as HTMLInputElement
upload.onchange = async () => {
 const f = upload.files?.[0]
 try {
  if (!f || f.size > 500000) throw Error('Too large')
  const imported = decode(await f.text())
  stopLive()
  commit(imported, 'Imported · Save to keep', true)
 } catch { hint('Invalid Olive Bay map') }
 upload.value = ''
}
