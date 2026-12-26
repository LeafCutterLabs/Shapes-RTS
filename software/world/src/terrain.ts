// The ground is painted once into an offscreen canvas and copied to the screen each frame.
import { WATER } from './config'
import { CELL, count, N, px, py } from './grid'
import { game } from './state'
import { ctx, view } from './view'

const OX = 2100, OY = 1080 // world origin inside the terrain canvas
export const PALETTE = ['#9eb65d', '#e5bd80', '#f4d391', '#389fae']
const sheet = document.createElement('canvas'), g = sheet.getContext('2d')!
sheet.width = OX * 2; sheet.height = OY * 2

export function paintTerrain() {
 const land = game.terrain
 g.setTransform(1, 0, 0, 1, OX, OY); g.clearRect(-OX, -OY, sheet.width, sheet.height)
 for (let i = 0; i < count; i++) {
  const x = px(i), y = py(i)
  g.fillStyle = PALETTE[land[i]]
  g.beginPath(); g.moveTo(x - 18, y); g.lineTo(x, y - 9.2); g.lineTo(x + 18, y); g.lineTo(x, y + 9.2); g.fill()
 }
 // Blend the edges between terrain types.
 const soft = document.createElement('canvas')
 soft.width = sheet.width; soft.height = sheet.height
 const blur = soft.getContext('2d')!
 blur.filter = 'blur(5px)'; blur.drawImage(sheet, 0, 0)
 g.drawImage(soft, -OX, -OY)

 // Surf, speckles and flowers. Seeded, so a map always looks the same.
 let seed = 23
 const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
 for (let i = 0; i < count; i++) {
  const x = px(i), y = py(i), t = land[i], col = i % N
  if (t === WATER) {
   for (const k of [col > 0 ? i - 1 : -1, col + 1 < N ? i + 1 : -1, i - N, i + N]) {
    if (k < 0 || k >= count || land[k] === WATER) continue
    const dx = (px(k) - x) / 2, dy = (py(k) - y) / 2
    for (let j = 0; j < 10; j++) {
     const f = rnd() * 2 - 1
     g.fillStyle = '#faffeb96'
     g.fillRect(x + dx - f * dx + rnd() * 4 - 2, y + dy + f * dy + rnd() * 3 - 1.5, rnd() * 5, 1.4)
    }
   }
  }
  for (let j = 0; j < 7; j++) {
   const a = rnd() - 0.5, b = rnd() - 0.5
   g.fillStyle = j % 2 ? '#fff8be38' : '#45513421'
   g.fillRect(x + (a - b) * CELL, y + (a + b) * (CELL / 2), rnd() * 3.5 + 1, 1.4)
  }
  if (t === WATER && rnd() < 0.35) { g.fillStyle = '#dcffff77'; g.fillRect(x - 8, y + rnd() * 5, 12, 1.3) }
  if (!t && rnd() < 0.08) {
   for (let j = 0; j < 3; j++) { g.fillStyle = j % 2 ? '#fffade' : '#fddd67'; g.fillRect(x + rnd() * 10 - 5, y + rnd() * 5 - 2.5, 2.4, 2.4) }
  }
 }
}

/** Copies the visible part of the ground. Expects the camera transform to be set. */
export function drawTerrain() {
 const vw = view.w / view.zoom, vh = view.h / view.zoom
 const sx = Math.max(0, OX + view.x - vw / 2), sy = Math.max(0, OY + view.y - vh / 2)
 const sw = Math.min(sheet.width - sx, vw), sh = Math.min(sheet.height - sy, vh)
 ctx.drawImage(sheet, sx, sy, sw, sh, sx - OX, sy - OY, sw, sh)
}
