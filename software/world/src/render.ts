// Draws one frame.
import { building, cargoColors, colors, footprint, GOD_POWER_SPECS, HERD_SPECS, isSiegeKind, T, TEAM_CSS, TEAM_HUE, UNIT_SPECS } from './config'
import type { Resource } from './config'
import { AREA_SQUASH, areaDistance, powerBuildingRadius, powerRadius } from './combat'
import { beams, particles, pings, shockwaves } from './effects'
import { getFogCanvas } from './fog'
import { CELL, gxToPx, gyToPy, idx, N, px, py, toGridX, toGridY, valid, X, Y } from './grid'
import { anchorFor, canPlace, footprintOpen, wallMask } from './placement'
import { ARROWS, buildingArrowStats } from './production'
import { spriteFor, visibleItems } from './scene'
import type { Item } from './scene'
import { drawDelay } from './smooth'
import { carriedRelicSprite, drawFuelSprite, herdSprite, resourcePrism, structure, unitSprite } from './sprites'
import type { Sprite } from './sprites'
import { buildings, canPay, game, healSprings, isAlly, isEnemy, lightningBolts, lightningStorms, meteors, myStock, objs, occ, powerTraps, powerZones, projectiles, teamSiegeTowerSpec, tornadoes, unitById, units } from './state'
import type { Herd, Unit, WorldObj } from './state'
import { flatView, lift, relief } from './elevation'
import { drawHover, drawTerrain } from './terrain'
import { placementAxis, selected, selectedHerds, ui } from './ui'
import { ctx, view } from './view'

const TAU = Math.PI * 2
const BAD = '#f04141bb', GOOD = '#67ff9caa'

function disc(x: number, y: number, r: number, color: string) {
 ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.46, 0, 0, TAU); ctx.fillStyle = color; ctx.fill()
}
function ring(x: number, y: number, rx: number, ry: number) {
 ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.stroke()
}
function diamond(ax: number, ay: number, w: number, h: number, fill: string, stroke: string) {
 const x0 = ax - 0.5, y0 = ay - 0.5
 ctx.beginPath()
 ctx.moveTo(gxToPx(x0, y0), gyToPy(x0, y0))
 ctx.lineTo(gxToPx(x0 + w, y0), gyToPy(x0 + w, y0))
 ctx.lineTo(gxToPx(x0 + w, y0 + h), gyToPy(x0 + w, y0 + h))
 ctx.lineTo(gxToPx(x0, y0 + h), gyToPy(x0, y0 + h))
 ctx.closePath()
 ctx.fillStyle = fill; ctx.fill()
 ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke()
}
const drawSprite = (sp: Sprite, x: number, y: number) => ctx.drawImage(sp.image, x - sp.ox, y - sp.oy, sp.w, sp.h)

// ---------------------------------------------------------------- Buildings, resources and units
function drawBuilding(o: WorldObj, sp: Sprite, now: number) {
 const frac = o.site ? Math.max(0.05, o.site.progress) : o.hp / o.maxHp
 const pulse = !o.site && frac < 0.25 && Math.sin(now * 0.014) > 0
 drawFuelSprite(ctx, sp, o.cx, o.cy, frac, o.flash > 0, pulse)
 if (o.frozenLeft && o.frozenLeft > 0) diamond(o.x, o.y, o.w, o.h, '#7ee8ff3a', '#a8f4ff')
}

/** Training, Upgrade and Age progress bars, plus the auto-queue badge, above the player's own buildings. */
function drawProduction(o: WorldObj, sp: Sprite) {
 const x = o.cx, top = o.cy - sp.oy + 4
 if (o.ageUp) {
  ctx.fillStyle = '#132f39ee'; ctx.fillRect(x - 27, top - 8, 54, 6)
  ctx.fillStyle = '#ffdf6b'; ctx.fillRect(x - 26, top - 7, 52 * o.ageUp.prog, 4)
 }
 if (o.upgrade) {
  ctx.fillStyle = '#132f39ee'; ctx.fillRect(x - 24, top - 8, 48, 6)
  ctx.fillStyle = '#7de2ff'; ctx.fillRect(x - 23, top - 7, 46 * o.upgrade.prog, 4)
 }
 if (o.specProg) {
  ctx.fillStyle = '#132f39ee'; ctx.fillRect(x - 26, top - 15, 52, 6)
  ctx.fillStyle = o.specProg.target === 'sun' ? '#ffe159' : '#ff7b24'
  ctx.fillRect(x - 25, top - 14, 50 * o.specProg.prog, 4)
 }
 if (o.queue.length) {
  ctx.fillStyle = '#132f39dd'; ctx.fillRect(x - 22, top, 44, 5)
  ctx.fillStyle = o.autoQueue.length ? '#63f08d' : '#ffdb87'; ctx.fillRect(x - 21, top + 1, 42 * o.trainProg, 3)
 }
 if (o.autoQueue.length) {
  const bx = o.queue.length ? x + 29 : x, by = top + 2.5
  ctx.beginPath(); ctx.arc(bx, by, 6, 0, TAU)
  ctx.fillStyle = o.queue.length ? '#22a650' : '#d68f22'; ctx.fill()
  ctx.strokeStyle = '#ffffffdd'; ctx.lineWidth = 1.4
  ctx.beginPath(); ctx.arc(bx, by, 3.3, -Math.PI * 0.75, Math.PI * 0.65); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(bx + 1.5, by - 3.6); ctx.lineTo(bx + 3.8, by - 2.3); ctx.lineTo(bx + 1.8, by - 0.6); ctx.stroke()
 }
}

/** Golden level pips above upgraded buildings (Lv 2 = 1 pip, Lv 3 = 2 pips). */
function drawLevelPips(o: WorldObj, sp: Sprite) {
 const pips = o.level - 1
 if (pips <= 0) return
 const y = o.cy - sp.oy + sp.fillRange[0] - 5, gap = 9, startX = o.cx - (pips - 1) * gap / 2
 for (let k = 0; k < pips; k++) {
  const px = startX + k * gap
  ctx.beginPath()
  ctx.moveTo(px, y - 4); ctx.lineTo(px + 3.5, y); ctx.lineTo(px, y + 4); ctx.lineTo(px - 3.5, y)
  ctx.closePath()
  ctx.fillStyle = '#ffdf5c'; ctx.fill()
  ctx.strokeStyle = '#5c3c05'; ctx.lineWidth = 1.1; ctx.stroke()
 }
}

const cargoCache: Partial<Record<Resource, Sprite>> = {}
const cargoCube = (r: Resource) => cargoCache[r] ??= resourcePrism(6.5, 6.5, 6.5, cargoColors[r])
function drawUnit(u: Unit, now: number) {
 const { x, y, bob } = u.shown, big = u.kind === 'myth' || isSiegeKind(u.kind)
 if (selected.has(u)) { disc(x, y, big ? 15 : 10.5, '#fffac6'); disc(x, y, big ? 12.5 : 8.5, '#2582a2') }
 if (u.roaming && u.team === game.myTeam) {
  ctx.save()
  ctx.strokeStyle = '#6cf0ffbb'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 3])
  ring(x, y, big ? 17 : 12.5, (big ? 17 : 12.5) * 0.46)
  ctx.restore()
 }
 disc(x, y, big ? 12.5 : u.kind === 'cavalry' ? 9 : 7, '#382d2377')
 const frac = u.hp / u.maxHp
 let anim = 0
 if (isSiegeKind(u.kind) && u.atkCd > 0) {
  const elapsed = 1 - u.atkCd / UNIT_SPECS[u.kind].reload
  if (elapsed < 0.18) anim = 1
  else if (elapsed < 0.45) anim = 2
  else if (elapsed < 0.82) anim = 3
 }
 const stVar = u.kind === 'siege_tower' ? (teamSiegeTowerSpec[u.team] === 'oil' ? 1 : teamSiegeTowerSpec[u.team] === 'sun' ? 2 : 0) : 0
 const allyMirage = !!(u.illusionLeft && u.illusionLeft > 0 && isAlly(game.myTeam, u.team))
 if (allyMirage) ctx.globalAlpha = 0.62
 drawFuelSprite(ctx, unitSprite(u.kind, TEAM_HUE[u.team], u.facing, anim, stVar), x, y + bob, frac, u.flash > 0, frac < 0.25 && Math.sin(now * 0.016) > 0)
 if (allyMirage) ctx.globalAlpha = 1
 if (u.stunLeft && u.stunLeft > 0) {
  ctx.fillStyle = '#7ee8ff55'; ctx.strokeStyle = '#c4f8ff'; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.ellipse(x, y - 8 + bob, 9, 13, 0, 0, TAU); ctx.fill(); ctx.stroke()
 }
 if (u.slowLeft && u.slowLeft > 0) {
  ctx.strokeStyle = '#e6b85ccc'; ctx.lineWidth = 2
  ring(x, y, 10, 4.6)
 }
 if (u.cargo) drawSprite(cargoCube(u.cargo), x, y - 22 + bob)
 if (u.relic >= 0) {
  ctx.strokeStyle = '#f5c2ffaa'; ctx.lineWidth = 1.6
  ring(x, y - 25 + bob, 9, 4.5)
  drawSprite(carriedRelicSprite(), x, y - 24 + bob)
 }
}

function drawHerd(h: Herd, now: number) {
 const { x, y, bob } = h.shown, spec = HERD_SPECS[h.kind] ?? HERD_SPECS[0]
 const r = spec.radius
 if (selectedHerds.has(h)) { disc(x, y, r + 4.5, '#fffac6'); disc(x, y, r + 2.8, '#2582a2') }
 disc(x, y, r + 1.5, '#382d2366')
 if (h.owner >= 0) {
  ctx.strokeStyle = TEAM_CSS[h.owner]; ctx.lineWidth = 1.6
  ring(x, y, r + 2.2, (r + 2.2) * 0.48)
 }
 if (h.fattening && h.food < h.maxFood) {
  const p = 0.5 + 0.5 * Math.sin(now * 0.007 + h.id)
  ctx.strokeStyle = `rgba(255, 224, 112, ${0.35 + 0.45 * p})`; ctx.lineWidth = 1.4
  ring(x, y, r + 4.5 + p * 2, (r + 4.5 + p * 2) * 0.46)
 }
 drawFuelSprite(ctx, herdSprite(h.kind), x, y + bob, h.food / h.maxFood)
}

function drawItem({ o, u, h, part }: Item, now: number) {
 if (u) { drawUnit(u, now); return }
 if (h) { drawHerd(h, now); return }
 if (!o) return
 const sp = spriteFor(o, part)
 if (part) { drawBuilding(o, sp, now); return }
 if (o === ui.building) diamond(o.x, o.y, o.w, o.h, '#fffac628', '#fffac6')
 if (o.type === T.RELIC) {
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.006)
  ctx.strokeStyle = `rgba(232, 166, 255, ${0.45 + 0.4 * pulse})`; ctx.lineWidth = 1.8
  ring(o.cx, o.cy, 13 + pulse * 3, 6.5 + pulse * 1.5)
  drawSprite(sp, o.cx, o.cy)
  return
 }
 if (!building(o.type)) {
  if (o.site) {
   diamond(o.x, o.y, o.w, o.h, '#67ff9c28', '#7ef58a99')
   ctx.globalAlpha = 0.45 + 0.55 * o.site.progress
   drawSprite(sp, o.cx, o.cy)
   ctx.globalAlpha = 1
   return
  }
  if (o.growing) {
   ctx.strokeStyle = '#7ef58a88'; ctx.lineWidth = 1.4
   ring(o.cx, o.cy, 11, 5.5)
  }
  drawSprite(sp, o.cx, o.cy)
  return
 }
 drawBuilding(o, sp, now)
 if (!o.site && o.level > 1) drawLevelPips(o, sp)
 if (!o.site && o.team === game.myTeam) drawProduction(o, sp)
}

// ---------------------------------------------------------------- Effects
function drawPings() {
 ctx.lineWidth = 2.2
 for (const p of pings) {
  const t = p.age / 0.4, r = 6 + t * 18
  ctx.globalAlpha = 1 - t; ctx.strokeStyle = p.color
  ring(p.x, p.y, r, r * 0.5); ring(p.x, p.y, r * 0.45, r * 0.225)
 }
 ctx.globalAlpha = 1
}

function drawHealSprings() {
 for (const hs of healSprings) {
  const alpha = Math.min(1, hs.left / 3), wave = (hs.pulse * 0.9) % 1
  const rx = hs.radius, ry = rx / AREA_SQUASH, wr = 16 + wave * (rx - 16)
  ctx.globalAlpha = 0.24 * alpha; ctx.fillStyle = '#5cf5e6'
  ctx.beginPath(); ctx.ellipse(hs.x, hs.y, rx, ry, 0, 0, TAU); ctx.fill()
  ctx.globalAlpha = 0.85 * alpha; ctx.strokeStyle = '#9efff5'; ctx.lineWidth = 2.2
  ring(hs.x, hs.y, rx, ry)
  ctx.globalAlpha = (1 - wave) * 0.8 * alpha; ctx.strokeStyle = '#ffef99'; ctx.lineWidth = 2
  ring(hs.x, hs.y, wr, wr / AREA_SQUASH)
 }
 ctx.globalAlpha = 1
}

function drawPowerZonesAndTraps() {
 ctx.save()
 for (const z of powerZones) {
  const alpha = Math.min(1, z.left / 2.5), rx = z.radius, ry = rx / AREA_SQUASH
  const wave = (z.pulse * 0.65) % 1
  if (z.kind === 'harvest') {
   ctx.globalAlpha = 0.16 * alpha; ctx.fillStyle = '#ffe066'
   ctx.beginPath(); ctx.ellipse(z.x, z.y, rx, ry, 0, 0, TAU); ctx.fill()
   ctx.globalAlpha = 0.72 * alpha; ctx.strokeStyle = '#fff0a6'; ctx.lineWidth = 2; ctx.setLineDash([7, 5])
   ring(z.x, z.y, rx, ry); ctx.setLineDash([])
  } else if (z.kind === 'skyeye') {
   if (!isAlly(game.myTeam, z.team)) continue
   ctx.globalAlpha = 0.1 * alpha; ctx.fillStyle = '#8ce3ff'
   ctx.beginPath(); ctx.ellipse(z.x, z.y, rx, ry, 0, 0, TAU); ctx.fill()
   ctx.globalAlpha = 0.7 * alpha; ctx.strokeStyle = '#b5f0ff'; ctx.lineWidth = 1.8; ctx.setLineDash([10, 6])
   ring(z.x, z.y, rx, ry); ctx.setLineDash([])
  } else if (z.kind === 'mist') {
   ctx.globalAlpha = 0.28 * alpha; ctx.fillStyle = '#cce6f2'
   ctx.beginPath(); ctx.ellipse(z.x, z.y, rx, ry, 0, 0, TAU); ctx.fill()
   ctx.globalAlpha = 0.22 * alpha; ctx.fillStyle = '#eef8fc'
   ctx.beginPath(); ctx.ellipse(z.x + Math.sin(z.pulse) * 14, z.y - 4, rx * 0.68, ry * 0.68, 0, 0, TAU); ctx.fill()
   ctx.globalAlpha = 0.55 * alpha; ctx.strokeStyle = '#e2f4ff'; ctx.lineWidth = 2
   ring(z.x, z.y, rx, ry)
  } else if (z.kind === 'aegis') {
   ctx.globalAlpha = 0.22 * alpha; ctx.fillStyle = '#ffd970'
   ctx.beginPath(); ctx.ellipse(z.x, z.y, rx, ry, 0, 0, TAU); ctx.fill()
   ctx.globalAlpha = 0.85 * alpha; ctx.strokeStyle = '#ffefad'; ctx.lineWidth = 2.6
   ring(z.x, z.y, rx, ry)
   ctx.globalAlpha = (1 - wave) * 0.65 * alpha; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6
   ring(z.x, z.y, rx * (0.4 + 0.6 * wave), ry * (0.4 + 0.6 * wave))
  } else if (z.kind === 'warcry') {
   ctx.globalAlpha = 0.17 * alpha; ctx.fillStyle = '#ff7043'
   ctx.beginPath(); ctx.ellipse(z.x, z.y, rx, ry, 0, 0, TAU); ctx.fill()
   ctx.globalAlpha = 0.82 * alpha; ctx.strokeStyle = '#ffab70'; ctx.lineWidth = 2.2
   ring(z.x, z.y, rx, ry)
   ctx.globalAlpha = (1 - wave) * 0.7 * alpha; ctx.strokeStyle = '#ffe082'; ctx.lineWidth = 2
   ring(z.x, z.y, 14 + wave * (rx - 14), (14 + wave * (rx - 14)) / AREA_SQUASH)
  }
 }
 for (const tr of powerTraps) {
  // Hidden traps are visible ONLY to caster/allies until triggered!
  const own = isAlly(game.myTeam, tr.team)
  if (!own && !tr.triggered) continue
  const rx = tr.radius, ry = rx / AREA_SQUASH
  const alpha = tr.triggered ? Math.min(1, tr.left / 1.5) : 0.45 + 0.15 * Math.sin(tr.pulse * 3)
  if (tr.kind === 'quicksand') {
   ctx.globalAlpha = (tr.triggered ? 0.42 : 0.2) * alpha; ctx.fillStyle = '#d4a24c'
   ctx.beginPath(); ctx.ellipse(tr.x, tr.y, rx, ry, 0, 0, TAU); ctx.fill()
   ctx.globalAlpha = (tr.triggered ? 0.9 : 0.65) * alpha; ctx.strokeStyle = '#f2cc7e'; ctx.lineWidth = tr.triggered ? 2.4 : 1.6
   if (!tr.triggered) ctx.setLineDash([6, 5])
   ring(tr.x, tr.y, rx, ry)
   ctx.setLineDash([])
   // Swirling vortex rings inside the sand pit.
   const spin = (tr.pulse * (tr.triggered ? 1.4 : 0.4)) % 1
   ctx.globalAlpha = 0.6 * alpha; ctx.strokeStyle = '#a87528'; ctx.lineWidth = 1.8
   ring(tr.x, tr.y, rx * (1 - spin * 0.75), ry * (1 - spin * 0.75))
  } else {
   ctx.globalAlpha = (tr.triggered ? 0.35 : 0.16) * alpha; ctx.fillStyle = '#5ce1ff'
   ctx.beginPath(); ctx.ellipse(tr.x, tr.y, rx, ry, 0, 0, TAU); ctx.fill()
   ctx.globalAlpha = (tr.triggered ? 0.95 : 0.7) * alpha; ctx.strokeStyle = '#9cf0ff'; ctx.lineWidth = 2
   if (!tr.triggered) ctx.setLineDash([5, 5])
   ring(tr.x, tr.y, rx, ry); ctx.setLineDash([])
   ctx.globalAlpha = 0.8 * alpha; ctx.strokeStyle = '#e0fbff'; ctx.lineWidth = 2
   ctx.beginPath()
   ctx.moveTo(tr.x - 4, tr.y - 10); ctx.lineTo(tr.x + 5, tr.y - 2); ctx.lineTo(tr.x - 2, tr.y + 1); ctx.lineTo(tr.x + 4, tr.y + 10)
   ctx.stroke()
  }
 }
 ctx.restore()
}

function drawTornadoesAndStorms() {
 ctx.save()
 for (const tw of tornadoes) {
  const alpha = Math.min(1, tw.left / 2), rx = tw.radius, ry = rx / AREA_SQUASH
  ctx.globalAlpha = 0.2 * alpha; ctx.fillStyle = '#b0d8eb'
  ctx.beginPath(); ctx.ellipse(tw.x, tw.y, rx, ry, 0, 0, TAU); ctx.fill()
  for (let layer = 0; layer < 7; layer++) {
   const t = layer / 6, h = layer * 13
   const sway = Math.sin(tw.pulse * 6 + layer * 0.9) * (4 + layer * 1.6)
   const r = 10 + t * 28
   ctx.globalAlpha = (0.55 - t * 0.22) * alpha
   ctx.strokeStyle = layer % 2 ? '#e6f7ff' : '#9cc8de'; ctx.lineWidth = 3.2 - t * 1.2
   ring(tw.x + sway, tw.y - h, r, r * 0.42)
  }
 }
 for (const st of lightningStorms) {
  const alpha = Math.min(1, st.left / 2), rx = st.radius, ry = rx / AREA_SQUASH
  ctx.globalAlpha = 0.24 * alpha; ctx.fillStyle = '#182b44'
  ctx.beginPath(); ctx.ellipse(st.x, st.y, rx, ry, 0, 0, TAU); ctx.fill()
  ctx.globalAlpha = 0.72 * alpha; ctx.strokeStyle = '#80d8ff'; ctx.lineWidth = 2.2; ctx.setLineDash([8, 6])
  ring(st.x, st.y, rx, ry); ctx.setLineDash([])
 }
 for (const b of lightningBolts) {
  const f = 1 - b.age / b.dur
  ctx.globalAlpha = f
  let s = b.seed || 1
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s & 0xffff) / 0xffff }
  const pts: [number, number][] = [[b.x + (rnd() - 0.5) * 32, b.y - 260]]
  for (let k = 1; k <= 6; k++) {
   const frac = k / 6
   pts.push([b.x + (rnd() - 0.5) * 28 * (1 - frac), b.y - 260 * (1 - frac)])
  }
  pts.push([b.x, b.y])
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  ctx.strokeStyle = '#66d9ff'; ctx.lineWidth = 7 * f + 2
  ctx.beginPath(); pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.stroke()
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6 * f + 1
  ctx.beginPath(); pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.stroke()
 }
 ctx.restore()
}

/** How far along its path something flying is, 0 to 1. */
const flight = (p: { t: number; dur: number }) => Math.max(0, Math.min(1, (p.t - drawDelay()) / p.dur))

function drawProjectiles() {
 for (let i = 0; i < projectiles.length; i++) {
  const p = projectiles[i]
  const arc = p.kind === 'fireboulder' ? 84 : p.kind === 'boulder' ? 56 : p.kind === 'bolt' ? 14 : 26
  const f = flight(p), dx = p.tx - p.sx, dy = p.ty - p.sy
  const x = p.sx + dx * f, y = p.sy + dy * f - Math.sin(f * Math.PI) * arc
  if (p.kind === 'boulder' || p.kind === 'fireboulder') {
   const fire = p.kind === 'fireboulder', tf = Math.max(0, f - 0.16)
   ctx.strokeStyle = fire ? '#ff9c38aa' : '#9aa4b266'
   ctx.lineWidth = fire ? 6.5 : 3.5
   ctx.beginPath(); ctx.moveTo(p.sx + dx * tf, p.sy + dy * tf - Math.sin(tf * Math.PI) * arc); ctx.lineTo(x, y); ctx.stroke()
   ctx.fillStyle = fire ? '#ff5722' : '#6c7585'
   ctx.beginPath(); ctx.arc(x, y, fire ? 6.2 : 4.6, 0, TAU); ctx.fill()
   ctx.strokeStyle = fire ? '#fff199' : '#323842'; ctx.lineWidth = 1.2; ctx.stroke()
  } else {
   const tf = Math.max(0, f - (p.kind === 'bolt' ? 0.16 : 0.12))
   ctx.lineWidth = p.kind === 'bolt' ? 3.2 : 2.4
   ctx.strokeStyle = p.color
   ctx.beginPath(); ctx.moveTo(p.sx + dx * tf, p.sy + dy * tf - Math.sin(tf * Math.PI) * arc); ctx.lineTo(x, y); ctx.stroke()
  }
 }
}

function drawParticles() {
 for (const p of particles) {
  ctx.globalAlpha = 1 - p.age / p.life
  ctx.fillStyle = p.color; ctx.fillRect(p.x - 2.5, p.y - p.z - 2.5, 5, 5)
 }
 ctx.globalAlpha = 1
}

function drawMeteors() {
 for (let i = 0; i < meteors.length; i++) {
  const m = meteors[i], f = flight(m), tail = Math.max(0, f - 0.35), grow = 1 - 0.15 * f
  const dx = m.tx - m.sx, dy = m.ty - m.sy
  const fx = m.sx + dx * f, fy = m.sy + dy * f
  ctx.save()
  ctx.strokeStyle = '#ff6238cc'; ctx.lineWidth = 2.4; ctx.setLineDash([6, 4])
  ring(m.tx, m.ty, m.radius * grow, (m.radius / AREA_SQUASH) * grow)
  ctx.setLineDash([])
  ctx.strokeStyle = '#ff9c38aa'; ctx.lineWidth = 11; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(m.sx + dx * tail, m.sy + dy * tail); ctx.lineTo(fx, fy); ctx.stroke()
  ctx.fillStyle = '#ff5722'; ctx.beginPath(); ctx.arc(fx, fy, 12, 0, TAU); ctx.fill()
  ctx.fillStyle = '#fff199'; ctx.beginPath(); ctx.arc(fx, fy, 6.5, 0, TAU); ctx.fill()
  ctx.restore()
 }
 for (let i = 0; i < shockwaves.length; i++) {
  const s = shockwaves[i], f = s.age / s.dur
  ctx.globalAlpha = 1 - f; ctx.strokeStyle = s.color; ctx.lineWidth = 5 * (1 - f) + 1.5
  ring(s.x, s.y, s.maxR * f, s.maxR * 0.5 * f)
 }
 ctx.globalAlpha = 1
}

// ---------------------------------------------------------------- Placement and rally previews
function drawBuildingTarget() {
 const o = ui.building
 if (!o || o.site) return
 const arrows = buildingArrowStats(o)
 if (!arrows) return
 const r = (arrows.range + (o.w + o.h) / 4) * CELL * Math.SQRT2
 ctx.strokeStyle = '#fffac648'; ctx.lineWidth = 1.4; ctx.setLineDash([6, 5])
 ring(o.cx, o.cy, r, r * 0.5)
 ctx.setLineDash([])
 const tObj = o.targetObj !== undefined ? objs.get(o.targetObj) : undefined
 const tUnit = o.targetUnit !== undefined ? unitById.get(o.targetUnit) : undefined
 if (tObj) {
  diamond(tObj.x, tObj.y, tObj.w, tObj.h, '#ff4d4d24', '#ff6b6b')
  ctx.strokeStyle = '#ff6b6baa'; ctx.lineWidth = 1.8; ctx.setLineDash([5, 4])
  ctx.beginPath(); ctx.moveTo(o.cx, o.cy - 26); ctx.lineTo(tObj.cx, tObj.cy - 18); ctx.stroke()
  ctx.setLineDash([])
 } else if (tUnit) {
  ctx.strokeStyle = '#ff6b6baa'; ctx.lineWidth = 1.8; ctx.setLineDash([5, 4])
  ctx.beginPath(); ctx.moveTo(o.cx, o.cy - 26); ctx.lineTo(tUnit.shown.x, tUnit.shown.y - 12); ctx.stroke()
  ctx.setLineDash([])
 }
}

function drawRallyFlag() {
 const o = ui.building
 if (!o?.rally) return
 const x = o.rally.x, y = o.rally.y - lift(x, o.rally.y)
 ctx.strokeStyle = '#fffac6aa'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4])
 ctx.beginPath(); ctx.moveTo(o.cx, o.cy - lift(o.cx, o.cy)); ctx.lineTo(x, y); ctx.stroke()
 ctx.setLineDash([])
 ctx.strokeStyle = '#fff6db'; ctx.lineWidth = 2
 ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 22); ctx.stroke()
 ctx.fillStyle = `hsl(${TEAM_HUE[game.myTeam]} 80% 60%)`
 ctx.beginPath(); ctx.moveTo(x, y - 22); ctx.lineTo(x + 13, y - 17); ctx.lineTo(x, y - 12); ctx.closePath(); ctx.fill()
}

function drawBuildGrid(center: number) {
 ctx.strokeStyle = '#ffffff26'; ctx.lineWidth = 0.8
 for (let y = Y(center) - 6; y <= Y(center) + 6; y++) for (let x = X(center) - 6; x <= X(center) + 6; x++) {
  if (!valid(x, y) || game.terrain[idx(x, y)] >= 3) continue
  const sx = gxToPx(x, y), sy = gyToPy(x, y) - lift(sx, gyToPy(x, y))
  ctx.beginPath()
  ctx.moveTo(sx, sy - CELL / 2); ctx.lineTo(sx + CELL, sy); ctx.lineTo(sx, sy + CELL / 2); ctx.lineTo(sx - CELL, sy); ctx.closePath()
  ctx.stroke()
 }
}

function drawPlacement() {
 const { plan, previewCell } = ui, team = game.myTeam, hue = TEAM_HUE[team]
 if (!plan) return
 if (plan.type === T.WALL || plan.type === T.OLIVE) {
  const cells = ui.wall?.cells ?? (previewCell >= 0 ? [previewCell] : [])
  if (!cells.length) return
  drawBuildGrid(cells[cells.length - 1])
  const plant = plan.type === T.OLIVE
  const maxN = plant ? Math.floor(myStock().Wood / plan.wood) : Math.floor(myStock().Stone / plan.stone)
  const planned = new Set(cells.filter(i => footprintOpen(X(i), Y(i), 1, 1)).slice(0, maxN))
  const saplingSpr = plant ? resourcePrism(15, 15, 20, colors[T.OLIVE]) : null
  for (const i of cells) {
   const ok = planned.has(i)
   const dy = lift(px(i), py(i))
   ctx.translate(0, -dy)
   diamond(X(i), Y(i), 1, 1, ok ? GOOD : BAD, '#ffffff')
   ctx.translate(0, dy)
   ctx.globalAlpha = ok ? 0.72 : 0.35
   drawSprite(saplingSpr ?? structure(T.WALL, hue, wallMask(X(i), Y(i), team, planned)), px(i), py(i) - lift(px(i), py(i)))
   ctx.globalAlpha = 1
  }
  return
 }
 if (previewCell < 0) return
 const axis = placementAxis(plan.type, previewCell)
 const [w, h] = footprint(plan.type, axis), [ax, ay] = anchorFor(previewCell, plan.type, axis)
 const ok = canPlace(plan.type, previewCell, axis, team) && canPay(team, { wood: plan.wood, stone: plan.stone })
 drawBuildGrid(previewCell)
 const gx = ax + (w - 1) / 2, gy = ay + (h - 1) / 2
 const cx = gxToPx(gx, gy), cy = gyToPy(gx, gy) - lift(cx, gyToPy(gx, gy))
 const dy = gyToPy(gx, gy) - cy
 ctx.translate(0, -dy)
 diamond(ax, ay, w, h, ok ? GOOD : BAD, '#ffffff')
 ctx.translate(0, dy)
 const arrows = ARROWS[plan.type]
 if (arrows) {
  const r = (arrows.range + (w + h) / 4) * CELL * Math.SQRT2
  ctx.strokeStyle = ok ? '#fffac678' : '#ff6b6b55'; ctx.lineWidth = 1.6; ctx.setLineDash([6, 5])
  ring(cx, cy, r, r * 0.5)
  ctx.setLineDash([])
 }
 ctx.globalAlpha = 0.68
 drawSprite(structure(plan.type, hue, axis), cx, cy)
 ctx.globalAlpha = 1
}

function drawPowerPreview(now: number) {
 const power = ui.power, pos = ui.powerPos
 if (!power || !pos) return
 const team = game.myTeam, spec = GOD_POWER_SPECS[power]
 const rx = powerRadius(team, power), ry = rx / AREA_SQUASH, bldgR = powerBuildingRadius(team, power)
 const pulse = 0.5 + 0.5 * Math.sin(now * 0.008)
 const offensive = power === 'meteor' || power === 'frost' || power === 'tornado' || power === 'storm' || power === 'quicksand' || power === 'shock'
 const allyBuff = power === 'heal' || power === 'harvest' || power === 'mist' || power === 'aegis' || power === 'warcry'
 ctx.save()
 if (power === 'goldvein') {
  const gx = Math.round(toGridX(pos.x, pos.y)) - 1, gy = Math.round(toGridY(pos.x, pos.y)) - 1
  const ok = footprintOpen(gx, gy, 2, 3)
  diamond(gx, gy, 2, 3, ok ? '#ffd43b44' : BAD, '#fff2a6')
 } else if (power === 'forest') {
  const gx = Math.round(toGridX(pos.x, pos.y)), gy = Math.round(toGridY(pos.x, pos.y)), span = Math.ceil(rx / 18) + 1
  for (let dy = -span; dy <= span; dy++) for (let dx = -span; dx <= span; dx++) {
   const nx = gx + dx, ny = gy + dy
   if (!valid(nx, ny)) continue
   const ci = idx(nx, ny)
   if (game.terrain[ci] >= 3 || occ[ci] >= 0 || areaDistance(px(ci), py(ci), pos.x, pos.y) > rx) continue
   diamond(nx, ny, 1, 1, '#46c96b38', '#8effad88')
  }
 } else if (power === 'stonering') {
  const gx = Math.round(toGridX(pos.x, pos.y)), gy = Math.round(toGridY(pos.x, pos.y)), span = 5
  for (let dy = -span; dy <= span; dy++) for (let dx = -span; dx <= span; dx++) {
   const d = Math.hypot(dx, dy)
   if (d < 2.6 || d > 3.7) continue
   const nx = gx + dx, ny = gy + dy
   if (!valid(nx, ny) || game.terrain[idx(nx, ny)] >= 3 || occ[idx(nx, ny)] >= 0) continue
   diamond(nx, ny, 1, 1, '#b8c4d448', '#ffffffaa')
  }
 }
 if (offensive && bldgR > 0) {
  for (const o of buildings.values()) {
   if (isEnemy(team, o.team) && areaDistance(o.cx, o.cy, pos.x, pos.y) <= bldgR) {
    diamond(o.x, o.y, o.w, o.h, '#ff4d2e30', spec.color)
   }
  }
 }
 ctx.globalAlpha = 0.16 + 0.05 * pulse; ctx.fillStyle = spec.color
 ctx.beginPath(); ctx.ellipse(pos.x, pos.y, rx, ry, 0, 0, TAU); ctx.fill()
 ctx.globalAlpha = 0.92; ctx.strokeStyle = spec.color; ctx.lineWidth = 2.3; ctx.setLineDash([8, 5])
 ring(pos.x, pos.y, rx, ry)
 ctx.setLineDash([])
 const wave = (now * 0.0009) % 1, wr = 12 + wave * (rx - 12)
 ctx.globalAlpha = (1 - wave) * 0.65; ctx.strokeStyle = '#fff5b8'; ctx.lineWidth = 1.6
 ring(pos.x, pos.y, wr, wr / AREA_SQUASH)
 ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ffffffdd'; ctx.lineWidth = 1.8
 ring(pos.x, pos.y, 10, 10 / AREA_SQUASH)
 ctx.beginPath()
 ctx.moveTo(pos.x - 8, pos.y); ctx.lineTo(pos.x + 8, pos.y)
 ctx.moveTo(pos.x, pos.y - 5.5); ctx.lineTo(pos.x, pos.y + 5.5)
 ctx.stroke()
 if (allyBuff) {
  for (const u of units) {
   if (!isAlly(team, u.team) || areaDistance(u.x, u.y, pos.x, pos.y) > rx) continue
   const r = u.kind === 'myth' ? 15 : 11
   ctx.strokeStyle = spec.color; ctx.lineWidth = 2
   ring(u.shown.x, u.shown.y, r, r * 0.46)
  }
 } else if (offensive) {
  for (const u of units) {
   if (!isEnemy(team, u.team) || areaDistance(u.x, u.y, pos.x, pos.y) > rx) continue
   const r = u.kind === 'myth' ? 15 : 11
   ctx.strokeStyle = spec.color; ctx.lineWidth = 2.2
   ring(u.shown.x, u.shown.y, r, r * 0.46)
  }
 }
 ctx.restore()
}

// ---------------------------------------------------------------- Fog of War overlay
function drawFogOfWar() {
 if (game.editing) return
 ctx.save()
 ctx.transform(CELL, CELL / 2, -CELL, CELL / 2, 0, -N * (CELL / 2))
 ctx.imageSmoothingEnabled = true
 ctx.drawImage(getFogCanvas(), -0.5, -0.5)
 ctx.restore()
}

function drawBeams() {
 if (!beams.length) return
 ctx.save()
 ctx.lineCap = 'round'
 for (const b of beams) {
  const fade = Math.max(0, 1 - b.age / b.dur)
  ctx.globalAlpha = 0.36 * fade; ctx.strokeStyle = '#ff9d1c'; ctx.lineWidth = 9.5 * fade + 2
  ctx.beginPath(); ctx.moveTo(b.sx, b.sy); ctx.lineTo(b.tx, b.ty); ctx.stroke()
  ctx.globalAlpha = 0.85 * fade; ctx.strokeStyle = '#ffe866'; ctx.lineWidth = 4.2 * fade + 1
  ctx.beginPath(); ctx.moveTo(b.sx, b.sy); ctx.lineTo(b.tx, b.ty); ctx.stroke()
  ctx.globalAlpha = fade; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8 * fade + 0.6
  ctx.beginPath(); ctx.moveTo(b.sx, b.sy); ctx.lineTo(b.tx, b.ty); ctx.stroke()
  // Solar flare at mirror emitter and impact point
  ctx.fillStyle = '#fff5b8'; ctx.globalAlpha = 0.75 * fade
  ctx.beginPath(); ctx.arc(b.sx, b.sy, 6.5 * fade + 2, 0, TAU); ctx.fill()
  ctx.beginPath(); ctx.arc(b.tx, b.ty, 8 * fade + 2, 0, TAU); ctx.fill()
  ctx.fillStyle = '#ffffff'; ctx.globalAlpha = fade
  ctx.beginPath(); ctx.arc(b.tx, b.ty, 3.8 * fade + 1, 0, TAU); ctx.fill()
 }
 ctx.restore()
}

// ----------------------------------------------------------------
export function drawFrame(now: number, marquee: { x: number; y: number; w: number; h: number } | null) {
 ctx.fillStyle = '#298e9e'; ctx.fillRect(0, 0, view.w, view.h)
 ctx.save()
 ctx.translate(view.w / 2, view.h / 2); ctx.scale(view.zoom, view.zoom); ctx.translate(-view.x, -view.y)
 drawTerrain()
 drawPings()
 drawHealSprings()
 drawPowerZonesAndTraps()
 if (!(flatView() && relief.sculpt)) {
  const items = visibleItems(), useLift = !!game.heights && !flatView()
  for (let i = 0; i < items.length; i++) {
   const it = items[i]
   const dy = useLift ? (it.o ? lift(it.o.cx, it.o.cy) : it.u ? lift(it.u.shown.x, it.u.shown.y) : lift(it.h!.shown.x, it.h!.shown.y)) : 0
   if (dy) ctx.translate(0, -dy)
   drawItem(it, now)
   if (dy) ctx.translate(0, dy)
  }
 }
 drawHover()
 drawFogOfWar()
 drawProjectiles()
 drawBeams()
 drawParticles()
 drawMeteors()
 drawTornadoesAndStorms()
 drawRallyFlag()
 drawBuildingTarget()
 drawPlacement()
 drawPowerPreview(now)
 ctx.restore()
 if (marquee) {
  ctx.fillStyle = '#c2f4ff35'; ctx.fillRect(marquee.x, marquee.y, marquee.w, marquee.h)
  ctx.strokeStyle = 'white'; ctx.lineWidth = 1.5; ctx.strokeRect(marquee.x, marquee.y, marquee.w, marquee.h)
 }
}
