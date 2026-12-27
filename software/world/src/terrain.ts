// The ground is painted once into an offscreen canvas and copied to the screen each frame.
import { collab } from './collab'
import { WATER } from './config'
import { CELL, count, idx, N, px, py, toGridX, toGridY, valid, X, Y } from './grid'
import { brushCells, editable, flatView, LEVEL, relief } from './elevation'
import { game } from './state'
import { ctx, view } from './view'

const OX = 2100, OY = 1080 // world origin inside the terrain canvas
export const PALETTE = ['#9eb65d', '#e5bd80', '#f4d391', '#389fae']
const sheet = document.createElement('canvas'), g = sheet.getContext('2d')!
sheet.width = OX * 2; sheet.height = OY * 2
let terrainRev = 0
let reliefSheet: HTMLCanvasElement | null = null, reliefCtx: CanvasRenderingContext2D | null = null
let reliefSig = ''

export function paintTerrain() {
 terrainRev++
 const land = game.terrain
 g.setTransform(1, 0, 0, 1, OX, OY); g.clearRect(-OX, -OY, sheet.width, sheet.height)
 // Blit the base terrain grid via an N×N ImageData instead of count individual diamond paths.
 const baseTex = document.createElement('canvas')
 baseTex.width = baseTex.height = N
 const bctx = baseTex.getContext('2d')!
 const img = bctx.createImageData(N, N), u32 = new Uint32Array(img.data.buffer)
 const pal = PALETTE.map(hex => (255 << 24) | (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16))
 for (let i = 0; i < count; i++) u32[i] = pal[land[i]]
 bctx.putImageData(img, 0, 0)
 g.save()
 g.transform(CELL, CELL / 2, -CELL, CELL / 2, 0, -N * (CELL / 2))
 g.imageSmoothingEnabled = false
 g.drawImage(baseTex, -0.5, -0.5)
 g.restore()
 baseTex.width = baseTex.height = 0
 // Blend the edges between terrain types.
 const soft = document.createElement('canvas')
 soft.width = sheet.width; soft.height = sheet.height
 const blur = soft.getContext('2d')!
 blur.filter = 'blur(5px)'; blur.drawImage(sheet, 0, 0)
 g.drawImage(soft, -OX, -OY)
 soft.width = soft.height = 0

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
 if (game.editing) {
  g.beginPath()
  for (let i = 0; i < count; i++) {
   const x = px(i), y = py(i)
   g.moveTo(x - 17, y); g.lineTo(x, y + 8.5); g.lineTo(x + 17, y)
  }
  g.lineWidth = 1; g.strokeStyle = '#122f3b70'; g.stroke()
 } else {
  // A match never sculpts the ground. Bake its hills once along with the base texture.
  g.save(); drawRelief(g); g.restore()
 }
}

function tile(x: number, y: number, ctxOverride = ctx) {
 ctxOverride.beginPath()
 ctxOverride.moveTo(x - 17, y); ctxOverride.lineTo(x, y - 8.5); ctxOverride.lineTo(x + 17, y); ctxOverride.lineTo(x, y + 8.5)
 ctxOverride.closePath()
}

function drawRelief(ctx: CanvasRenderingContext2D, cull = false) {
 const h = game.heights, flat = flatView()
 if (!h) return
 const side = (x: number, y: number, dx: number, drop: number) => {
  if (drop <= 0 || flat) return
  ctx.fillStyle = dx > 0 ? '#775338' : '#ad8153'
  ctx.beginPath(); ctx.moveTo(x, y + 8.5); ctx.lineTo(x + dx, y)
  ctx.lineTo(x + dx, y + drop); ctx.lineTo(x, y + 8.5 + drop); ctx.fill()
 }
 const right = view.w / (2 * view.zoom) + 18, bottom = view.h / (2 * view.zoom) + 32
 let gx0 = 0, gx1 = N - 1, gy0 = 0, gy1 = N - 1
 if (cull) {
  const vx0 = view.x - right, vx1 = view.x + right, vy0 = view.y - bottom, vy1 = view.y + bottom
  gx0 = Math.max(0, Math.floor(toGridX(vx0, vy0)) - 2)
  gx1 = Math.min(N - 1, Math.ceil(toGridX(vx1, vy1)) + 2)
  gy0 = Math.max(0, Math.floor(toGridY(vx1, vy0)) - 2)
  gy1 = Math.min(N - 1, Math.ceil(toGridY(vx0, vy1)) + 2)
 }
 // A flat cell in front of a depression also has an exposed wall.
 for (let gy = gy0; gy <= gy1; gy++) {
  const row = gy * N
  for (let gx = gx0; gx <= gx1; gx++) {
   const i = row + gx
   const z = h[i], east = gx + 1 < N ? h[i + 1] : 0, south = gy + 1 < N ? h[i + N] : 0
   if (!z && (flat || (east >= 0 && south >= 0 && !(gx && h[i - 1] < 0) && !(gy && h[i - N] < 0)))) continue
   const x = (gx - gy) * CELL, y = (gx + gy - N) * (CELL / 2) - (flat ? 0 : LEVEL * z)
   if (cull && (Math.abs(x - view.x) > right || Math.abs(y - view.y) > bottom)) continue
   side(x, y, 17, (z - east) * LEVEL); side(x, y, -17, (z - south) * LEVEL)
   tile(x, y, ctx)
   ctx.fillStyle = PALETTE[game.terrain[i]]; ctx.fill()
   ctx.fillStyle = z > 0 ? '#fff1a4' : '#173e56'
   ctx.globalAlpha = Math.min(.65, Math.abs(z) * .09); ctx.fill(); ctx.globalAlpha = 1
   ctx.strokeStyle = game.editing ? '#16363b99' : '#29432340'; ctx.lineWidth = 1; ctx.stroke()
   if (flat && view.zoom >= .7) {
    ctx.fillStyle = z < 0 ? '#fff' : '#18312c'; ctx.textAlign = 'center'; ctx.font = 'bold 10px sans-serif'
    ctx.fillText(String(z), x, y + 3)
   }
  }
 }
}

function heightsHash(h: number[]) {
 let hash = 2166136261 >>> 0
 for (let i = 0; i < count; i++) hash = Math.imul(hash ^ (h[i] + 16), 16777619) >>> 0
 return hash
}

function getReliefSheet() {
 if (!game.heights) return null
 const flat = flatView(), labels = flat && view.zoom >= 0.7
 const sig = `${terrainRev}:${N}:${flat ? 1 : 0}:${labels ? 1 : 0}:${heightsHash(game.heights)}`
 if (!reliefSheet) {
  reliefSheet = document.createElement('canvas')
  reliefSheet.width = sheet.width; reliefSheet.height = sheet.height
  reliefCtx = reliefSheet.getContext('2d')!
 }
 if (sig !== reliefSig) {
  reliefSig = sig
  const rc = reliefCtx!
  rc.setTransform(1, 0, 0, 1, OX, OY)
  rc.clearRect(-OX, -OY, reliefSheet.width, reliefSheet.height)
  drawRelief(rc, false)
 }
 return reliefSheet
}

export function drawHover() {
 const i = relief.hover
 if (!game.editing) return
 if (relief.live) {
  const w = CELL * N / 2, top = -w - CELL/2, mid = top + w/2
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(0, top); ctx.lineTo(w, mid); ctx.lineTo(0, top+w)
  if (relief.live === 4) ctx.lineTo(-w, mid)
  ctx.closePath()
  ctx.strokeStyle = '#ffe697'; ctx.lineWidth = 2 / view.zoom; ctx.stroke()
  ctx.rect(-2*w, top, 4*w, 2*w)
  ctx.fillStyle = '#071f3390'; ctx.fill('evenodd')
  ctx.restore()
 }
 if (collab.active && collab.peers.size) {
  for (const peer of collab.peers.values()) {
   if (peer.cell < 0 || peer.cell >= count) continue
   const pcx = X(peer.cell), pcy = Y(peer.cell), pr = peer.radius
   ctx.save()
   for (let py0 = pcy - pr; py0 <= pcy + pr; py0++) {
    for (let px0 = pcx - pr; px0 <= pcx + pr; px0++) {
     if (!valid(px0, py0)) continue
     const j = idx(px0, py0)
     tile(px(j), py(j) - (flatView() ? 0 : LEVEL * (game.heights?.[j] ?? 0)))
     ctx.fillStyle = peer.color + '44'; ctx.fill()
     ctx.strokeStyle = peer.color; ctx.lineWidth = (j === peer.cell ? 2.2 : 1.1) / view.zoom; ctx.stroke()
    }
   }
   const pz = game.heights?.[peer.cell] ?? 0
   const lx = px(peer.cell), ly = py(peer.cell) - (flatView() ? 0 : LEVEL * pz)
   ctx.translate(lx, ly - 10); ctx.scale(1 / view.zoom, 1 / view.zoom)
   ctx.font = 'bold 12px system-ui, sans-serif'
   const tw = Math.max(36, ctx.measureText(peer.name).width + 14)
   ctx.fillStyle = peer.color; ctx.fillRect(-tw / 2, -23, tw, 19)
   ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = 1.2; ctx.strokeRect(-tw / 2, -23, tw, 19)
   ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'
   ctx.fillText(peer.name, 0, -9)
   ctx.restore()
  }
 }
 if (i < 0 || i >= count || !editable(i)) return
 const z = game.heights?.[i] ?? 0, x = px(i), y = py(i) - (flatView() ? 0 : LEVEL * z)
 ctx.save()
 for (const j of brushCells(i)) {
  tile(px(j), py(j) - (flatView() ? 0 : LEVEL * (game.heights?.[j] ?? 0)))
  ctx.fillStyle = '#fff6aa55'; ctx.fill()
  ctx.strokeStyle = '#fff5ad'; ctx.lineWidth = (j === i ? 2 : 1) / view.zoom; ctx.stroke()
 }
 ctx.translate(x, y - 9); ctx.scale(1 / view.zoom, 1 / view.zoom)
 ctx.fillStyle = '#102f39ef'; ctx.fillRect(-21, -26, 42, 21)
 ctx.fillStyle = '#fff4bc'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'
 ctx.fillText(z > 0 ? '+' + z : String(z), 0, -11)
 ctx.restore()
}

/** Copies the visible part of the ground. Expects the camera transform to be set. */
export function drawTerrain() {
 const vw = view.w / view.zoom, vh = view.h / view.zoom
 const sx = Math.max(0, OX + view.x - vw / 2), sy = Math.max(0, OY + view.y - vh / 2)
 const sw = Math.min(sheet.width - sx, vw), sh = Math.min(sheet.height - sy, vh)
 ctx.drawImage(sheet, sx, sy, sw, sh, sx - OX, sy - OY, sw, sh)
 if (game.editing) {
  const rs = getReliefSheet()
  if (rs) ctx.drawImage(rs, sx, sy, sw, sh, sx - OX, sy - OY, sw, sh)
 }
}
