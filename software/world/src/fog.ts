// Fog of War & Scouting: tracks unexplored (0), explored (1), and live visible (2) cells for the local player's alliance.
// Visual/UI layer only — never affects simulation determinism.
import { building, VISION_BUILDING, VISION_UNIT } from './config'
import { isUnitCloaked } from './combat'
import { cell, capacity, count, idx, N, toGridX, toGridY } from './grid'
import { buildings, game, healSprings, herds, isAlly, powerZones, relicVisionBonus, techVisionBonus, units } from './state'
import type { Herd, Unit, WorldObj } from './state'

export const FOG_UNEXPLORED = 0
export const FOG_EXPLORED = 1
export const FOG_VISIBLE = 2

export const fog = new Uint8Array(capacity)
const prevFog = new Uint8Array(capacity)
export let fogVersion = 0

// Shared N×N fog texture updated via Uint32Array ImageData in ~0.01 ms and drawn with an isometric GPU transform.
const fogCanvas = document.createElement('canvas')
fogCanvas.width = N; fogCanvas.height = N
const fogCtx = fogCanvas.getContext('2d')!
let fogImg = fogCtx.createImageData(N, N)
let fogU32 = new Uint32Array(fogImg.data.buffer)
let canvasVersion = -1
// Little-endian ABGR for rgb(9, 22, 30) with alpha 222 / 105 / 0
const FOG_RGBA = new Uint32Array([(222 << 24) | (30 << 16) | (22 << 8) | 9, (105 << 24) | (30 << 16) | (22 << 8) | 9, (30 << 16) | (22 << 8) | 9])

export function getFogCanvas() {
 if (canvasVersion !== fogVersion) {
  canvasVersion = fogVersion
  for (let i = 0; i < count; i++) fogU32[i] = FOG_RGBA[fog[i]]
  fogCtx.putImageData(fogImg, 0, 0)
 }
 return fogCanvas
}

export function resetFog() {
 if (fogCanvas.width !== N) {
  fogCanvas.width = fogCanvas.height = N
  fogImg = fogCtx.createImageData(N, N)
  fogU32 = new Uint32Array(fogImg.data.buffer)
  canvasVersion = -1
 }
 fog.fill(FOG_UNEXPLORED, 0, count)
 prevFog.fill(FOG_UNEXPLORED, 0, count)
 fogVersion++
}

function reveal(cx: number, cy: number, radius: number) {
 const r2 = radius * radius
 const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(N - 1, Math.ceil(cy + radius))
 for (let y = y0; y <= y1; y++) {
  const dy = y - cy, rem = r2 - dy * dy
  if (rem < 0) continue
  const span = Math.sqrt(rem)
  const x0 = Math.max(0, Math.ceil(cx - span)), x1 = Math.min(N - 1, Math.floor(cx + span))
  if (x0 <= x1) fog.fill(FOG_VISIBLE, y * N + x0, y * N + x1 + 1)
 }
}

/** Recomputes live vision for the local player's alliance. */
export function updateFog() {
 if (game.watching) {
  if (fog[0] !== FOG_VISIBLE) { fog.fill(FOG_VISIBLE); fogVersion++ }
  return
 }
 if (game.editing) return
 prevFog.set(fog.subarray(0, count))
 for (let i = 0; i < count; i++) if (fog[i] === FOG_VISIBLE) fog[i] = FOG_EXPLORED

 const my = game.myTeam
 for (const u of units) {
  if (!isAlly(my, u.team)) continue
  const r = VISION_UNIT[u.kind] + relicVisionBonus(u.team)
  reveal(toGridX(u.x, u.y), toGridY(u.x, u.y), r)
 }
 for (const o of buildings.values()) {
  if (!isAlly(my, o.team)) continue
  const base = o.site ? 4 : (VISION_BUILDING[o.type] ?? 6) + relicVisionBonus(o.team) + techVisionBonus(o.team, o.type)
  reveal(o.x + (o.w - 1) / 2, o.y + (o.h - 1) / 2, base + (o.w + o.h) / 4)
 }
 for (const hs of healSprings) {
  if (!isAlly(my, hs.team)) continue
  reveal(toGridX(hs.x, hs.y), toGridY(hs.x, hs.y), 6)
 }
 for (const z of powerZones) {
  if (z.kind !== 'skyeye' || !isAlly(my, z.team)) continue
  reveal(toGridX(z.x, z.y), toGridY(z.x, z.y), Math.max(12, z.radius / 11.5))
 }
 for (const h of herds) {
  if (h.owner === -1 || !isAlly(my, h.owner)) continue
  reveal(toGridX(h.x, h.y), toGridY(h.x, h.y), 3.5)
 }

 for (let i = 0; i < count; i++) {
  if (fog[i] !== prevFog[i]) { fogVersion++; break }
 }
}

export const isCellVisible = (i: number) => game.editing || (i >= 0 && i < count && fog[i] === FOG_VISIBLE)
export const isCellExplored = (i: number) => game.editing || (i >= 0 && i < count && fog[i] >= FOG_EXPLORED)

export function isUnitVisible(u: Unit) {
 if (game.editing || isAlly(game.myTeam, u.team)) return true
 if (isUnitCloaked(u)) return false
 const c = cell(u.x, u.y)
 return c >= 0 && fog[c] === FOG_VISIBLE
}

export function isHerdVisible(h: Herd) {
 if (game.editing || (h.owner !== -1 && isAlly(game.myTeam, h.owner))) return true
 const c = cell(h.x, h.y)
 return c >= 0 && fog[c] === FOG_VISIBLE
}

export function isObjExplored(o: WorldObj) {
 if (game.editing) return true
 if (building(o.type) && isAlly(game.myTeam, o.team)) return true
 for (let dy = 0; dy < o.h; dy++) for (let dx = 0; dx < o.w; dx++) {
  if (fog[idx(o.x + dx, o.y + dy)] >= FOG_EXPLORED) return true
 }
 return false
}

export function isObjVisible(o: WorldObj) {
 if (game.editing) return true
 if (building(o.type) && isAlly(game.myTeam, o.team)) return true
 for (let dy = 0; dy < o.h; dy++) for (let dx = 0; dx < o.w; dx++) {
  if (fog[idx(o.x + dx, o.y + dy)] === FOG_VISIBLE) return true
 }
 return false
}
