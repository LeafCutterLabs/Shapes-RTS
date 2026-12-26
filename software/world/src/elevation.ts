// The simulation uses ground coordinates. Only drawing and picking need the vertical offset.
import { CELL, cell, idx, N, X, Y, px, py, toGridX, toGridY, valid } from './grid'
import { sourceIndex } from './mirror'
import type { Copies } from './mirror'
import { MAX_HEIGHT } from './maps'
import { game } from './state'

export const LEVEL = 6 // three steps match the 18px body of a villager
export const relief = { live: undefined as Copies | undefined, flat: false, hover: -1, radius: 0, sculpt: true, sized: true }
export const editable = (i: number) => !relief.live || sourceIndex(X(i), Y(i), N, relief.live) === i
export function brushCells(i: number) {
 const cells: number[] = [], r = relief.sized ? relief.radius : 0
 for (let y = Y(i) - r; y <= Y(i) + r; y++) {
  for (let x = X(i) - r; x <= X(i) + r; x++) if (valid(x, y) && editable(idx(x, y))) cells.push(idx(x, y))
 }
 return cells
}
export const flatView = () => game.editing && relief.flat
export function lift(x: number, y: number) {
 if (!game.heights || flatView()) return 0
 const gx = toGridX(x, y), gy = toGridY(x, y)
 const a = Math.floor(gx), b = Math.floor(gy), u = gx - a, v = gy - b
 const z = (i: number, j: number) => valid(i, j) ? game.heights![idx(i, j)] : 0
 return LEVEL * ((1-u) * ((1-v)*z(a,b) + v*z(a,b+1)) + u * ((1-v)*z(a+1,b) + v*z(a+1,b+1)))
}

// Scan from front to back along the two diagonals under the pointer, including cliff faces.
export function groundCell(x: number, y: number, heights = game.heights) {
 if (!heights || flatView()) return cell(x, y)
 const base = Math.floor(x / CELL)
 const top = Math.floor(toGridX(x, y + MAX_HEIGHT * LEVEL)) + 1
 for (let a = top; a >= top - 2 * MAX_HEIGHT * LEVEL / CELL - 4; a--) {
  for (let b = a - base; b >= a - base - 1; b--) {
   if (!valid(a, b)) continue
   const i = idx(a, b), dx = x - px(i), half = (CELL - Math.abs(dx)) / 2
   const dy = y - py(i) + heights[i] * LEVEL
   if (half < 0 || dy < -half) continue
   const neighbor = dx > 0 ? (a + 1 < N ? heights[i+1] : 0) : (b + 1 < N ? heights[i+N] : 0)
   if (dy <= half + Math.max(0, heights[i] - neighbor) * LEVEL) return i
  }
 }
 return -1
}
