// The map editor: painting terrain, placing objects, undo, save, import and export.
import { footprint, names, T, WATER } from './config'
import { idx, valid, X, Y } from './grid'
import { myMap, setEditing, startClassic } from './match'
import { cloneLayout, decode, isMine, oliveBayLayout, randomLayout } from './maps'
import type { MapLayout, SavedObj } from './maps'
import { anchorFor } from './placement'
import { game, loadObjects, myStock } from './state'
import { paintTerrain } from './terrain'
import { hint, myUnits, placementAxis, setBoxing } from './ui'
import { $ } from './view'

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
 show(next, restart)
 hint(msg)
}

interface Area { x: number; y: number; w: number; h: number }
const overlap = (a: Area, b: Area) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const areaOf = (o: SavedObj): Area => { const [w, h] = footprint(o.t, o.a); return { x: o.x, y: o.y, w, h } }
const town = () => areaOf(myMap.layout.objs.find(o => o.t === T.TOWN_CENTER && isMine(o))!)
const onTown = (a: Area) => overlap(a, town())
const onSpawn = (a: Area) => overlap(a, { ...town(), y: town().y + 6, h: 1 })
/** Removes whatever is in an area, except Blue's Town Center. */
const clear = (l: MapLayout, a: Area) => { l.objs = l.objs.filter(o => (o.t === T.TOWN_CENTER && isMine(o)) || !overlap(areaOf(o), a)) }

/** Applies the selected brush at a cell. */
export function paint(at: number) {
 if (at < 0) return
 const tool = Number(brush.value), next = cloneLayout(myMap.layout), one: Area = { x: X(at), y: Y(at), w: 1, h: 1 }
 if (tool === GROVE) {
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
   const a = { x: one.x + dx, y: one.y + dy, w: 1, h: 1 }, i = idx(a.x, a.y)
   if (!valid(a.x, a.y) || Math.hypot(dx, dy) > 4.2 || next.terrain[i] !== 0 || onSpawn(a) || onTown(a)) continue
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
 clear(next, area)
 for (let gy = y; gy < y + h; gy++) for (let gx = x; gx < x + w; gx++) if (next.terrain[idx(gx, gy)] === WATER) next.terrain[idx(gx, gy)] = 0
 next.objs.push(axis ? { t: tool, x, y, a: axis } : { t: tool, x, y })
 commit(next, names[tool] + ' placed · Save to keep this layout')
}

// ---------------------------------------------------------------- Buttons
$('randomMap').onclick = () => commit(randomLayout(Number(size.value)), 'Random map ready - Undo to restore or Save map to keep', true)
$('edit').onclick = () => {
 size.value = String(myMap.layout.n)
 const started = game.built || Object.values(myStock()).some(Boolean) || myUnits().some(u => u.goalObj >= 0)
 if (!game.editing && started && !confirm('Editing resets resources and removes buildings added during play. Continue?')) return
 setBoxing(false)
 setEditing(!game.editing)
 startClassic()
}
$('undo').onclick = () => { const last = undo.pop(); if (last) { show(last.layout, last.restart); hint('Undone') } }
$('save').onclick = () => {
 try { localStorage.oliveBayV3 = JSON.stringify(myMap.layout); hint('Saved on this browser') }
 catch { hint('Storage unavailable. Export a copy.') }
}
$('reset').onclick = () => commit(oliveBayLayout(), 'Original layout · Undo to restore', true)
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
  commit(decode(await f.text()), 'Imported · Save to keep', true)
 } catch { hint('Invalid Olive Bay map') }
 upload.value = ''
}
