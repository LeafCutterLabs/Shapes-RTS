// The map editor: painting terrain, forest, water, elevation, objects, classic presets, undo, save, import and export.
import { AOM_MAPS, classicAomLayout, isAomMapId } from './aom_maps'
import { footprint, isTreeType, names, T, WATER } from './config'
import type { Team } from './config'
import { CELL, cell, count, idx, N, valid, X, Y } from './grid'
import { myMap, setEditing, startClassic } from './match'
import { cloneLayout, decode, fitsSlope, MAX_HEIGHT, isMine, oliveBayLayout, randomLayout, sixShoresLayout, twinShoresLayout } from './maps'
import type { MapLayout, SavedObj } from './maps'
import { anchorFor } from './placement'
import { game, loadObjects, myStock } from './state'
import type { SeatInfo } from './state'
import { paintTerrain } from './terrain'
import { hint, myUnits, placementAxis, setBoxing } from './ui'
import { mirrorLayout, reflectHeight } from './mirror'
import type { Copies } from './mirror'
import { $, view } from './view'
import { brushCells, editable, groundCell, relief } from './elevation'

const ELEVATION = -1, GROVE = 99, MAX_UNDO = 60
const brush = $('brush') as HTMLSelectElement
// Put Forest and Water right at the top alongside Elevation for quick access.
brush.add(new Option('Forest', String(GROVE)))
brush.add(new Option('Water', String(WATER)))
names.forEach((name, i) => { if (i !== T.TOWN_CENTER && i !== WATER) brush.add(new Option(name, String(i))) })

const undo: { layout: MapLayout; restart: boolean }[] = []
const size = $('mapSize') as HTMLSelectElement
const preset = $('mapPreset') as HTMLSelectElement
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

const isTerrainBrush = (t: number) => t >= 0 && t <= WATER
const isSizedBrush = (t: number) => t === ELEVATION || t === GROVE || isTerrainBrush(t)
export const sculpting = () => game.editing && Number(brush.value) === ELEVATION
export const draggableBrush = () => game.editing && isSizedBrush(Number(brush.value))
export const canRightPaint = () => {
 if (!game.editing) return false
 const t = Number(brush.value)
 return t === ELEVATION || t === GROVE || t === WATER
}

/** Applies a single-click object brush at a cell (buildings, resources, relics, settlements). */
export function paint(at: number) {
 if (at < 0) return
 if (!editable(at)) return hint(guide())
 const tool = Number(brush.value), next = cloneLayout(myMap.layout)
 const axis = placementAxis(tool, at, 0), [x, y] = anchorFor(at, tool, axis), [w, h] = footprint(tool, axis), area = { x, y, w, h }
 if (!valid(x, y) || !valid(x + w - 1, y + h - 1) || onTown(area) || onSpawn(area)) return hint('Keep the town center and starting paths clear.')
 if (!editable(idx(x, y+h-1)) || !editable(idx(x+w-1, y+h-1)) || (relief.live === 8 && w+h > 2 && x === y+h-1)) return hint('Keep the full footprint inside the highlighted area.')
 clear(next, area)
 for (let gy = y; gy < y + h; gy++) for (let gx = x; gx < x + w; gx++) if (next.terrain[idx(gx, gy)] === WATER) next.terrain[idx(gx, gy)] = 0
 next.objs.push(axis ? { t: tool, x, y, a: axis } : { t: tool, x, y })
 commit(next, names[tool] + ' placed · Save to keep this layout')
}

// One immutable starting surface for picking and one undo entry per drag stroke.
type Point = { x: number; y: number }
interface Stroke {
 tool: number
 before: MapLayout
 seen: Set<number>
 alt: boolean
 last: Point
 changed: boolean
}
let stroke: Stroke | null = null

export function beginStroke(p: Point, alt: boolean) {
 stroke = { tool: Number(brush.value), before: myMap.layout, seen: new Set(), alt, last: p, changed: false }
 extendStroke(p)
}

export function extendStroke(p: Point) {
 if (!stroke || !draggableBrush()) return
 const { tool, before, seen, alt, last } = stroke
 const steps = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / 3))
 let dirtyTerrain = false, dirtyObjs = false

 const ensureWorkingCopy = () => {
  if (myMap.layout !== before) return
  undo.push({ layout: before, restart: false })
  if (undo.length > MAX_UNDO) undo.shift()
  if (tool === ELEVATION) {
   const heights = before.heights ? before.heights.slice() : Array(count).fill(0)
   myMap.layout = { ...before, heights }
   game.heights = myMap.layout.heights
   game.mapVersion++
  } else {
   myMap.layout = cloneLayout(before)
  }
  stroke!.changed = true
 }

 for (let k = 1; k <= steps; k++) {
  const x = last.x + (p.x - last.x) * k / steps, y = last.y + (p.y - last.y) * k / steps
  const center = relief.hover = before.heights ? groundCell(x, y, before.heights) : cell(x, y)
  if (center < 0) continue
  if (!editable(center)) { hint(guide()); continue }
  const cells = brushCells(center)

  if (tool === ELEVATION) {
   const delta = alt ? -1 : 1
   // Change lower tiles first when raising a slope and higher tiles first when lowering.
   if (before.heights) cells.sort((a, b) => delta * (before.heights![a] - before.heights![b]))
   for (const i of cells) {
    if (seen.has(i)) continue
    seen.add(i)
    const heights = myMap.layout.heights ?? Array(count).fill(0)
    const nextZ = heights[i] + delta
    if (Math.abs(nextZ) > MAX_HEIGHT || !fitsSlope(heights, i, nextZ, N)) {
     hint(Math.abs(nextZ) > MAX_HEIGHT ? 'Height limit reached' : 'Two-level limit. Paint the surrounding tiles first.')
     continue
    }
    ensureWorkingCopy()
    myMap.layout.heights![i] = nextZ
    if (relief.live) reflectHeight(myMap.layout.heights!, i, N, relief.live)
    hint('One level per stroke. Undo restores the whole stroke.')
   }
  } else if (tool === GROVE) {
   for (const i of cells) {
    if (seen.has(i)) continue
    seen.add(i)
    const one: Area = { x: X(i), y: Y(i), w: 1, h: 1 }
    if (alt) {
     // Right-drag clears trees
     const hadTree = myMap.layout.objs.some(o => isTreeType(o.t) && overlap(areaOf(o), one))
     if (!hadTree) continue
     ensureWorkingCopy()
     myMap.layout.objs = myMap.layout.objs.filter(o => !isTreeType(o.t) || !overlap(areaOf(o), one))
     dirtyObjs = true
    } else {
     // Left-drag plants mixed Olive & Pine forest on any non-water land
     if (myMap.layout.terrain[i] === WATER || onTown(one) || onSpawn(one)) continue
     if (myMap.layout.objs.some(o => overlap(areaOf(o), one))) continue
     ensureWorkingCopy()
     myMap.layout.objs.push({ t: ((i * 13) % 7) % 2 ? T.PINE : T.OLIVE, x: one.x, y: one.y })
     dirtyObjs = true
    }
   }
  } else if (isTerrainBrush(tool)) {
   // Right-drag on Water erases back to Grass (0)
   const paintType = tool === WATER && alt ? 0 : tool
   for (const i of cells) {
    if (seen.has(i)) continue
    seen.add(i)
    const one: Area = { x: X(i), y: Y(i), w: 1, h: 1 }
    if (onTown(one) || (paintType === WATER && onSpawn(one))) {
     hint('Keep the town center and starting paths clear.')
     continue
    }
    const hadObj = myMap.layout.objs.some(o => !(o.t === T.TOWN_CENTER && isMine(o)) && overlap(areaOf(o), one))
    const needsFlatten = paintType === WATER && myMap.layout.heights && myMap.layout.heights[i] !== 0 && fitsSlope(myMap.layout.heights, i, 0, N)
    if (myMap.layout.terrain[i] === paintType && !hadObj && !needsFlatten) continue
    ensureWorkingCopy()
    myMap.layout.terrain[i] = paintType
    if (needsFlatten && myMap.layout.heights) myMap.layout.heights[i] = 0
    if (hadObj) { clear(myMap.layout, one); dirtyObjs = true }
    dirtyTerrain = true
   }
  }
 }

 if (dirtyObjs || dirtyTerrain) {
  loadObjects(myMap.layout)
  if (dirtyTerrain) paintTerrain()
  if (tool === GROVE) hint(alt ? 'Forest cleared · Undo restores the stroke' : 'Grove planted · Right-drag to clear trees')
  else if (tool === WATER) hint(alt ? 'Water erased to grass · Undo restores the stroke' : 'Water painted · Right-drag to erase to grass')
  else hint(names[tool] + ' painted · Save to keep this layout')
 }
 stroke.last = p
}

export function endStroke() {
 const s = stroke
 stroke = null
 if (s && s.changed && s.tool !== ELEVATION && relief.live) {
  show(mirrorLayout(myMap.layout, relief.live), false)
 }
}

const width = $('brushWidth') as HTMLSelectElement
width.onchange = () => { relief.radius = Number(width.value) }
function syncBrushUi() {
 const t = Number(brush.value)
 relief.sculpt = t === ELEVATION
 relief.sized = isSizedBrush(t)
 width.hidden = !relief.sized
 const help = $('heightHelp')
 help.hidden = false
 if (t === ELEVATION) help.textContent = 'Left drag +1   Right drag −1   Middle drag to pan'
 else if (t === GROVE) help.textContent = 'Left drag plant forest   Right drag clear trees   Middle drag pan'
 else if (t === WATER) help.textContent = 'Left drag paint water   Right drag land (grass)   Middle drag pan'
 else if (isTerrainBrush(t)) help.textContent = 'Left drag paint   Middle drag pan'
 else help.textContent = 'Click to place   Right drag pan'
}
brush.onchange = syncBrushUi
$('flatGrid').onclick = () => {
 relief.flat = !relief.flat
 $('flatGrid').setAttribute('aria-pressed', String(relief.flat))
 hint(relief.flat ? 'Flat grid shows tile heights. Click Flat grid again for 3D.' : '3D terrain view')
}

// ---------------------------------------------------------------- Classic map presets & editor buttons
function editorSeats(players: number): SeatInfo[] {
 return Array.from({ length: players }, (_, team) => ({
  team: team as Team,
  kind: team === 0 ? 'human' : 'ai',
  pid: team === 0 ? 'local' : null,
  name: '',
  allyGroup: team
 }))
}

preset.onchange = () => {
 const id = preset.value
 if (!id) return
 stopLive(); endStroke()
 const n = Number(size.value)
 let layout: MapLayout
 let label = id
 if (id === 'olive_bay') { layout = oliveBayLayout(); label = 'Olive Bay' }
 else if (id === 'twin_shores') { layout = twinShoresLayout(editorSeats(4)); label = 'Twin Shores' }
 else if (id === 'six_shores') { layout = sixShoresLayout(editorSeats(6)); label = 'Six Shores' }
 else if (isAomMapId(id)) {
  layout = classicAomLayout(id, editorSeats(6), n)
  label = AOM_MAPS.find(m => m.id === id)?.name ?? id
 } else return
 commit(layout, `Loaded ${label} (${layout.n}×${layout.n}) · Edit, Mirror, or Save map`, true)
 overview()
}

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
 preset.value = ''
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
 syncBrushUi()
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
$('reset').onclick = () => { preset.value = ''; stopLive(); commit(oliveBayLayout(), 'Original layout · Undo to restore', true) }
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
  preset.value = ''
  stopLive()
  commit(imported, 'Imported · Save to keep', true)
 } catch { hint('Invalid Olive Bay map') }
 upload.value = ''
}
