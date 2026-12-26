// The camera, the canvas and conversions between screen and world pixels.
import { CELL, N, gxToPx, gyToPy } from './grid'
import { game, townCenter } from './state'

export const $ = (id: string) => document.getElementById(id)!
export const canvas = document.querySelector('canvas')!
export const ctx = canvas.getContext('2d')!

/** World point at the middle of the screen, zoom, and screen size. */
export const view = { x: 0, y: 20, zoom: 1, w: 0, h: 0 }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function resize() {
 view.w = innerWidth; view.h = innerHeight
 const ratio = Math.min(devicePixelRatio, 1.5)
 canvas.width = view.w * ratio; canvas.height = view.h * ratio
 ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
}

export const toWorld = (x: number, y: number) => ({ x: view.x + (x - view.w / 2) / view.zoom, y: view.y + (y - view.h / 2) / view.zoom })
export const toScreen = (x: number, y: number) => ({ x: (x - view.x) * view.zoom + view.w / 2, y: (y - view.y) * view.zoom + view.h / 2 })

/** Zooms while keeping the world point under (x, y) still. */
export function zoomTo(zoom: number, x = view.w / 2, y = view.h / 2) {
 const p = toWorld(x, y)
 view.zoom = clamp(zoom, game.watching ? 0.12 : 0.38, 2.7)
 view.x = p.x - (x - view.w / 2) / view.zoom; view.y = p.y - (y - view.h / 2) / view.zoom
}
export function pan(dx: number, dy: number) {
 if (dx) view.x = clamp(view.x + dx, -N * CELL, N * CELL)
 if (dy) view.y = clamp(view.y + dy, -N * CELL / 2, N * CELL / 2)
}
export function lookAt(x: number, y: number) { view.x = x; view.y = y }
export const lookAtCell = (gx: number, gy: number) => lookAt(gxToPx(gx, gy), gyToPy(gx, gy))

export function home() {
 if (game.watching) {
  lookAt(0, 0)
  view.zoom = Math.max(0.12, Math.min(view.w / (2 * N * CELL + 80), (view.h - 150) / (N * CELL)))
  return
 }
 const tc = townCenter(game.myTeam)
 lookAt(tc ? tc.cx : 0, tc ? tc.cy + 20 : 20)
 view.zoom = Math.max(0.56, Math.min(view.w / 1060, view.h / 660, 1.35))
}
