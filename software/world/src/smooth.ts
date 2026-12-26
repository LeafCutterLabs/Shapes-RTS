// Where units appear on screen. Solo play draws them exactly where they are. A LAN match only moves them
// when a server turn arrives (12.5 times a second), so there they glide from one turn to the next.
// This is purely visual: the simulation never reads `shown`.
import { herds, units } from './state'
import type { Herd, Unit } from './state'

/** Slightly longer than a turn (0.08 s), so a turn arriving a little late doesn't cause a stutter. */
const GLIDE = 0.1
let left = 0

const bobOf = (u: Unit) => u.route.length ? -Math.abs(Math.sin(u.frame * Math.PI / 4)) * 2.2 : u.time ? Math.sin(u.time * 9) * 1.4 : 0
const herdBobOf = (h: Herd) => h.route.length ? -Math.abs(Math.sin(h.frame * Math.PI / 4)) * 1.6 : 0

/** Call after each LAN turn. */
export function startGlide() { left = GLIDE }
/** How far the picture is behind the simulation, in seconds. Arrows and meteors use it to fly smoothly. */
export const drawDelay = () => left

/** Call once per frame, before drawing. */
export function tickSmooth(dt: number, lan: boolean) {
 const f = lan && left > dt ? dt / left : 1
 left = f < 1 ? left - dt : 0
 for (const u of units) {
  const s = u.shown, bob = bobOf(u)
  if (f === 1) { s.x = u.x; s.y = u.y; s.bob = bob; continue }
  s.x += (u.x - s.x) * f; s.y += (u.y - s.y) * f; s.bob += (bob - s.bob) * f
 }
 for (const h of herds) {
  const s = h.shown, bob = herdBobOf(h)
  if (f === 1) { s.x = h.x; s.y = h.y; s.bob = bob; continue }
  s.x += (h.x - s.x) * f; s.y += (h.y - s.y) * f; s.bob += (bob - s.bob) * f
 }
}
