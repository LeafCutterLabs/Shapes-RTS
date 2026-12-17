// The 72x72 construction grid and its conversion to and from 2:1 isometric world pixels.
// A cell index is y * N + x. One cell is 17 world units a side, drawn as a 34x17 px diamond.

export const CELL = 17
export const N = 72
export const count = N * N

export const X = (i: number) => i % N
export const Y = (i: number) => Math.floor(i / N)
export const idx = (x: number, y: number) => y * N + x
export const valid = (x: number, y: number) => x >= 0 && x < N && y >= 0 && y < N

export const gxToPx = (gx: number, gy: number) => (gx - gy) * CELL
export const gyToPy = (gx: number, gy: number) => (gx + gy - N) * (CELL / 2)
export const px = (i: number) => gxToPx(X(i), Y(i))
export const py = (i: number) => gyToPy(X(i), Y(i))

// Fractional grid coordinates of a world pixel.
export const toGridX = (wx: number, wy: number) => N / 2 + wx / (CELL * 2) + wy / CELL
export const toGridY = (wx: number, wy: number) => N / 2 - wx / (CELL * 2) + wy / CELL

/** Cell under a world pixel, or -1 outside the map. */
export function cell(wx: number, wy: number) {
 const a = Math.round(toGridX(wx, wy)), b = Math.round(toGridY(wx, wy))
 return valid(a, b) ? idx(a, b) : -1
}
