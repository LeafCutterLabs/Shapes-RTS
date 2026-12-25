// Rules for where buildings, walls and gates may go. Shared by the preview, the commands and the AI.
import { footprint, T, WATER } from './config'
import type { Axis, Team } from './config'
import { idx, valid, X, Y } from './grid'
import { game, objs, occ } from './state'
import type { WorldObj } from './state'

const at = (x: number, y: number) => valid(x, y) ? objs.get(occ[idx(x, y)]) : undefined

/** Neutral Settlement near `center` (snaps within 2 cells so placing a Town Center is effortless). */
export function settlementAt(center: number): WorldObj | null {
 if (center < 0) return null
 const cx = X(center), cy = Y(center)
 const direct = at(cx, cy)
 if (direct?.type === T.SETTLEMENT) return direct
 for (let r = 1; r <= 2; r++) {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
   const o = at(cx + dx, cy + dy)
   if (o?.type === T.SETTLEMENT) return o
  }
 }
 return null
}

/** Top-left cell of a building whose middle is at `center`. */
export function anchorFor(center: number, t: number, axis: Axis): [number, number] {
 if (t === T.TOWN_CENTER) {
  const s = settlementAt(center)
  if (s) return [s.x, s.y]
 }
 const [w, h] = footprint(t, axis)
 return [X(center) - Math.floor(w / 2), Y(center) - Math.floor(h / 2)]
}

export function footprintOpen(ax: number, ay: number, w: number, h: number) {
 for (let y = ay; y < ay + h; y++) for (let x = ax; x < ax + w; x++) {
  if (!valid(x, y) || game.terrain[idx(x, y)] >= WATER || occ[idx(x, y)] >= 0) return false
 }
 return true
}

const isFriendlyWall = (x: number, y: number, team: Team) => {
 const o = at(x, y)
 return !!o && o.type === T.WALL && o.team === team
}

/** The five walls a gate centered here would replace, or null if it doesn't line up. */
export function wallsUnderGate(center: number, axis: Axis, team: Team): WorldObj[] | null {
 const [ax, ay] = anchorFor(center, T.GATE, axis), [w, h] = footprint(T.GATE, axis)
 const walls: WorldObj[] = []
 for (let y = ay; y < ay + h; y++) for (let x = ax; x < ax + w; x++) {
  if (!isFriendlyWall(x, y, team)) return null
  walls.push(at(x, y)!)
 }
 return walls
}

export function canPlace(type: number, center: number, axis: Axis, team: Team) {
 if (type === T.GATE) return !!wallsUnderGate(center, axis, team)
 if (type === T.TOWN_CENTER) return !!settlementAt(center)
 return footprintOpen(...anchorFor(center, type, axis), ...footprint(type, axis))
}

/** Turns a gate to match the walls around it, or keeps `fallback` if they don't favor a direction. */
export function gateAxisAt(center: number, team: Team, fallback: Axis): Axis {
 if (center < 0) return fallback
 const x = X(center), y = Y(center)
 let alongX = 0, alongY = 0
 for (const d of [-2, -1, 1, 2]) {
  if (isFriendlyWall(x + d, y, team)) alongX++
  if (isFriendlyWall(x, y + d, team)) alongY++
 }
 return alongY > alongX ? 1 : alongX > alongY ? 0 : fallback
}

/** Cells of a dragged wall: straight if nearly so, otherwise an L that starts along `firstAxis`. */
export function wallLineCells(from: number, to: number, firstAxis: -1 | Axis): number[] {
 if (from < 0) return []
 if (to < 0 || from === to) return [from]
 const x0 = X(from), y0 = Y(from), x1 = X(to), y1 = Y(to)
 const adx = Math.abs(x1 - x0), ady = Math.abs(y1 - y0)
 const span = (a: number, b: number) => Array.from({ length: Math.abs(b - a) + 1 }, (_, k) => a + k * Math.sign(b - a))
 const row = (y: number) => span(x0, x1).map(x => idx(x, y)), col = (x: number) => span(y0, y1).map(y => idx(x, y))
 if (ady <= 1 && adx >= 3) return row(y0)
 if (adx <= 1 && ady >= 3) return col(x0)
 return firstAxis === 1 ? [...col(x0), ...row(y1).slice(1)] : [...row(y0), ...col(x1).slice(1)]
}

// ---------------------------------------------------------------- Wall shapes
// Bit mask of connected neighbors: 1 = -x, 2 = +x, 4 = -y, 8 = +y.
function wallConnects(x: number, y: number, dir: 1 | 2 | 4 | 8, team: Team, planned?: Set<number>) {
 if (!valid(x, y)) return false
 if (planned?.has(idx(x, y))) return true
 const o = at(x, y)
 if (!o || o.team !== team) return false
 if (o.type === T.WALL) return true
 if (o.type !== T.GATE) return false
 return o.axis === 0 ? dir <= 2 && (x === o.x || x === o.x + o.w - 1) : dir >= 4 && (y === o.y || y === o.y + o.h - 1)
}
export function wallMask(x: number, y: number, team: Team, planned?: Set<number>) {
 return (wallConnects(x - 1, y, 1, team, planned) ? 1 : 0) | (wallConnects(x + 1, y, 2, team, planned) ? 2 : 0) |
  (wallConnects(x, y - 1, 4, team, planned) ? 4 : 0) | (wallConnects(x, y + 1, 8, team, planned) ? 8 : 0)
}
