// The small map in the corner. Tap or drag on it to move the camera.
import { building, colors, isTreeType, T, TEAM_CSS } from './config'
import { fogVersion, getFogCanvas, isHerdVisible, isObjExplored, isUnitVisible } from './fog'
import { count, N, CELL } from './grid'
import { buildings, game, herds, objs, units } from './state'
import { PALETTE } from './terrain'
import { $, pan, view } from './view'

const map = $('minimap') as HTMLCanvasElement, g = map.getContext('2d')!
const W = 440, H = 220              // canvas pixels: twice the CSS size, for sharp high-density screens
let S = W / (N * CELL * 2)        // world pixels to minimap pixels
map.width = W; map.height = H
const mx = (x: number) => W / 2 + x * S, my = (y: number) => H / 2 + y * S

function diamond(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
 c.beginPath(); c.moveTo(x - rx, y); c.lineTo(x, y - ry); c.lineTo(x + rx, y); c.lineTo(x, y + ry); c.closePath()
}

// ---------------------------------------------------------------- Ground, resources and buildings
// Painted to their own canvas, and only again when something on the map appears or disappears.
const ground = document.createElement('canvas'), bg = ground.getContext('2d')!
ground.width = W; ground.height = H
const terrainTex = document.createElement('canvas'), tctx = terrainTex.getContext('2d')!
let terrainImg: ImageData | null = null, terrainU32: Uint32Array | null = null
// Precomputed little-endian ABGR colors matching PALETTE = ['#9eb65d', '#e5bd80', '#f4d391', '#389fae']
const PALETTE_U32 = new Uint32Array(PALETTE.map(hex => {
 const r = parseInt(hex.slice(1, 3), 16), gr = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16)
 return (255 << 24) | (b << 16) | (gr << 8) | r
}))
let groundVersion = -1, groundAt = 0
function paintGround() {
 S = W / (N * CELL * 2)
 bg.clearRect(0, 0, W, H)
 if (terrainTex.width !== N) {
  terrainTex.width = terrainTex.height = N
  terrainImg = tctx.createImageData(N, N)
  terrainU32 = new Uint32Array(terrainImg.data.buffer)
 }
 const land = game.terrain, u32 = terrainU32!
 for (let i = 0; i < count; i++) u32[i] = PALETTE_U32[land[i]]
 tctx.putImageData(terrainImg!, 0, 0)
 bg.save()
 bg.transform(CELL * S, CELL * S / 2, -CELL * S, CELL * S / 2, W / 2, H / 2 - N * (CELL * S / 2))
 bg.imageSmoothingEnabled = false
 bg.drawImage(terrainTex, -0.5, -0.5)
 bg.restore()
 for (const o of objs.values()) {
  if (!isObjExplored(o)) continue
  const built = building(o.type), half = (o.w + o.h) / 2 * CELL * S
  bg.fillStyle = built ? TEAM_CSS[o.team] : isTreeType(o.type) ? '#3f8a45' : colors[o.type]
  const grow = built && o.type !== T.WALL ? 1.5 : o.type === T.RELIC ? 2.6 : 0.4
  diamond(bg, mx(o.cx), my(o.cy), half + grow, half / 2 + grow)
  bg.fill()
  if (o.type === T.TOWN_CENTER) { bg.strokeStyle = '#fff6db'; bg.lineWidth = 2; bg.stroke() }
  else if (o.type === T.SETTLEMENT) { bg.strokeStyle = '#ffe59e'; bg.lineWidth = 1.6; bg.stroke() }
  else if (o.type === T.RELIC) { bg.strokeStyle = '#ffffff'; bg.lineWidth = 1.4; bg.stroke() }
 }
}
let paintedFog = -1

// ---------------------------------------------------------------- Attack alerts
const ALERT = 2500
const alerts: { x: number; y: number; at: number }[] = []
export function clearAlerts() { alerts.length = 0 }
/** Marks places where the player's units or buildings are being hit. */
function findAlerts(now: number) {
 while (alerts.length && now - alerts[0].at > ALERT) alerts.shift()
 const add = (x: number, y: number) => { if (!alerts.some(a => Math.hypot(a.x - x, a.y - y) < 160)) alerts.push({ x, y, at: now }) }
 for (const u of units) if (u.team === game.myTeam && u.flash > 0) add(u.x, u.y)
 for (const o of buildings.values()) if (o.team === game.myTeam && o.flash > 0) add(o.cx, o.cy)
}

// ----------------------------------------------------------------
let drawnAt = 0, camera = ''
/** Call every frame. Redraws about ten times a second, or at once when the camera moves. */
export function drawMinimap(now: number) {
 const cam = `${view.x} ${view.y} ${view.zoom} ${view.w} ${view.h}`
 if (cam === camera && now - drawnAt < 100) return
 camera = cam; drawnAt = now
 if ((groundVersion !== game.mapVersion && now - groundAt > 250) || (paintedFog !== fogVersion && now - groundAt > 1200)) {
  groundVersion = game.mapVersion; paintedFog = fogVersion; groundAt = now
  paintGround()
 }

 g.clearRect(0, 0, W, H)
 g.save()
 diamond(g, W / 2, H / 2, W / 2 - 2, H / 2 - 1)
 g.fillStyle = '#298e9e'; g.fill()
 g.clip()
 g.drawImage(ground, 0, 0)
 if (!game.editing) {
  g.save()
  g.transform(CELL * S, CELL * S / 2, -CELL * S, CELL * S / 2, W / 2, H / 2 - N * (CELL * S / 2))
  g.imageSmoothingEnabled = true
  g.drawImage(getFogCanvas(), -0.5, -0.5)
  g.restore()
  for (const h of herds) {
   if (!isHerdVisible(h)) continue
   const owned = h.owner !== -1
   g.beginPath(); g.arc(mx(h.shown.x), my(h.shown.y), owned ? 2.6 : 2.2, 0, Math.PI * 2)
   g.fillStyle = owned ? TEAM_CSS[h.owner] : '#ede2c6'; g.fill()
   g.strokeStyle = owned ? '#fff3d1' : '#5c4b3a'; g.lineWidth = owned ? 1.2 : 1; g.stroke()
  }
  for (const u of units) {
   if (!isUnitVisible(u)) continue
   const r = u.kind === 'villager' ? 2.6 : u.kind === 'myth' ? 5 : 3.6
   g.beginPath(); g.arc(mx(u.shown.x), my(u.shown.y), r, 0, Math.PI * 2)
   g.fillStyle = TEAM_CSS[u.team]; g.fill()
   g.strokeStyle = u.team === game.myTeam ? '#ffffff' : '#10242b'; g.lineWidth = 1.2; g.stroke()
  }
  findAlerts(now)
  for (const a of alerts) {
   const t = ((now - a.at) / 600) % 1
   g.globalAlpha = 1 - t * 0.8; g.strokeStyle = '#ff2f2f'; g.lineWidth = 4
   g.beginPath(); g.arc(mx(a.x), my(a.y), 5 + t * 20, 0, Math.PI * 2); g.stroke()
  }
  g.globalAlpha = 1
 }
 const w = view.w / view.zoom * S, h = view.h / view.zoom * S
 g.strokeStyle = '#ffffff'; g.lineWidth = 2.5
 g.strokeRect(mx(view.x) - w / 2, my(view.y) - h / 2, w, h)
 g.restore()
 g.strokeStyle = '#e9cb8c'; g.lineWidth = 3
 diamond(g, W / 2, H / 2, W / 2 - 3, H / 2 - 1.5); g.stroke()
}

function go(e: PointerEvent) {
 const r = map.getBoundingClientRect()
 const x = ((e.clientX - r.left) / r.width - 0.5) * W / S, y = ((e.clientY - r.top) / r.height - 0.5) * H / S
 pan(x - view.x, y - view.y)
}
map.onpointerdown = e => { if (e.button) return; map.setPointerCapture(e.pointerId); go(e) }
map.onpointermove = e => { if (map.hasPointerCapture(e.pointerId)) go(e) }
map.oncontextmenu = e => e.preventDefault()
