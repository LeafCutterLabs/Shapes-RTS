// Draws one frame.
import { building, cargoColors, colors, footprint, isSiegeKind, T, TEAM_HUE, UNIT_SPECS } from './config'
import type { Resource } from './config'
import { AREA_SQUASH, areaDistance, powerBuildingRadius, powerRadius } from './combat'
import { beams, particles, pings, shockwaves } from './effects'
import { getFogCanvas } from './fog'
import { CELL, gxToPx, gyToPy, idx, N, px, py, valid, X, Y } from './grid'
import { anchorFor, canPlace, footprintOpen, wallMask } from './placement'
import { ARROWS, buildingArrowStats } from './production'
import { spriteFor, visibleItems } from './scene'
import type { Item } from './scene'
import { drawDelay } from './smooth'
import { carriedRelicSprite, drawFuelSprite, resourcePrism, structure, unitSprite } from './sprites'
import type { Sprite } from './sprites'
import { buildings, canPay, game, healSprings, isAlly, isEnemy, meteors, myStock, objs, projectiles, teamSiegeTowerSpec, unitById, units } from './state'
import type { Unit, WorldObj } from './state'
import { flatView, lift, relief } from './elevation'
import { drawHover, drawTerrain } from './terrain'
import { placementAxis, selected, ui } from './ui'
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
 for (const [gx, gy] of [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]]) ctx.lineTo(gxToPx(gx, gy), gyToPy(gx, gy))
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

const cargoCube = (r: Resource) => resourcePrism(6.5, 6.5, 6.5, cargoColors[r])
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
 drawFuelSprite(ctx, unitSprite(u.kind, TEAM_HUE[u.team], u.facing, anim, stVar), x, y + bob, frac, u.flash > 0, frac < 0.25 && Math.sin(now * 0.016) > 0)
 if (u.cargo) drawSprite(cargoCube(u.cargo), x, y - 22 + bob)
 if (u.relic >= 0) {
  ctx.strokeStyle = '#f5c2ffaa'; ctx.lineWidth = 1.6
  ring(x, y - 25 + bob, 9, 4.5)
  drawSprite(carriedRelicSprite(), x, y - 24 + bob)
 }
}

function drawItem({ o, u, part }: Item, now: number) {
 if (u) { drawUnit(u, now); return }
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

/** How far along its path something flying is, 0 to 1. */
const flight = (p: { t: number; dur: number }) => Math.max(0, Math.min(1, (p.t - drawDelay()) / p.dur))

function drawProjectiles() {
 for (const p of projectiles) {
  const arc = p.kind === 'fireboulder' ? 84 : p.kind === 'boulder' ? 56 : p.kind === 'bolt' ? 14 : 26
  const at = (f: number): [number, number] => [p.sx + (p.tx - p.sx) * f, p.sy + (p.ty - p.sy) * f - Math.sin(f * Math.PI) * arc]
  const f = flight(p), [x, y] = at(f)
  if (p.kind === 'boulder' || p.kind === 'fireboulder') {
   const fire = p.kind === 'fireboulder'
   ctx.strokeStyle = fire ? '#ff9c38aa' : '#9aa4b266'
   ctx.lineWidth = fire ? 6.5 : 3.5
   ctx.beginPath(); ctx.moveTo(...at(Math.max(0, f - 0.16))); ctx.lineTo(x, y); ctx.stroke()
   ctx.fillStyle = fire ? '#ff5722' : '#6c7585'
   ctx.beginPath(); ctx.arc(x, y, fire ? 6.2 : 4.6, 0, TAU); ctx.fill()
   ctx.strokeStyle = fire ? '#fff199' : '#323842'; ctx.lineWidth = 1.2; ctx.stroke()
  } else {
   ctx.lineWidth = p.kind === 'bolt' ? 3.2 : 2.4
   ctx.strokeStyle = p.color
   ctx.beginPath(); ctx.moveTo(...at(Math.max(0, f - (p.kind === 'bolt' ? 0.16 : 0.12)))); ctx.lineTo(x, y); ctx.stroke()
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
 for (const m of meteors) {
  const f = flight(m), tail = Math.max(0, f - 0.35), grow = 1 - 0.15 * f
  const at = (t: number): [number, number] => [m.sx + (m.tx - m.sx) * t, m.sy + (m.ty - m.sy) * t]
  ctx.save()
  ctx.strokeStyle = '#ff6238cc'; ctx.lineWidth = 2.4; ctx.setLineDash([6, 4])
  ring(m.tx, m.ty, m.radius * grow, (m.radius / AREA_SQUASH) * grow)
  ctx.setLineDash([])
  ctx.strokeStyle = '#ff9c38aa'; ctx.lineWidth = 11; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(...at(tail)); ctx.lineTo(...at(f)); ctx.stroke()
  for (const [r, color] of [[12, '#ff5722'], [6.5, '#fff199']] as const) {
   ctx.fillStyle = color; ctx.beginPath(); ctx.arc(...at(f), r, 0, TAU); ctx.fill()
  }
  ctx.restore()
 }
 for (const s of shockwaves) {
  const f = s.age / s.dur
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
 const team = game.myTeam, rx = powerRadius(team, power), ry = rx / AREA_SQUASH, bldgR = powerBuildingRadius(team, power)
 const pulse = 0.5 + 0.5 * Math.sin(now * 0.008)
 ctx.save()
 if (power === 'heal') {
  ctx.fillStyle = `rgba(92, 245, 230, ${0.15 + 0.05 * pulse})`
  ctx.beginPath(); ctx.ellipse(pos.x, pos.y, rx, ry, 0, 0, TAU); ctx.fill()
  ctx.strokeStyle = '#9efff5ee'; ctx.lineWidth = 2.2; ctx.setLineDash([8, 5])
  ring(pos.x, pos.y, rx, ry)
  ctx.setLineDash([])
  const wave = (now * 0.0009) % 1, wr = 12 + wave * (rx - 12)
  ctx.strokeStyle = `rgba(255, 239, 153, ${(1 - wave) * 0.7})`; ctx.lineWidth = 1.8
  ring(pos.x, pos.y, wr, wr / AREA_SQUASH)
  ctx.strokeStyle = '#d6fffbee'; ctx.lineWidth = 1.8
  ring(pos.x, pos.y, 10, 10 / AREA_SQUASH)
  ctx.beginPath()
  ctx.moveTo(pos.x - 7, pos.y); ctx.lineTo(pos.x + 7, pos.y)
  ctx.moveTo(pos.x, pos.y - 5); ctx.lineTo(pos.x, pos.y + 5)
  ctx.stroke()
  for (const u of units) {
   if (!isAlly(team, u.team) || areaDistance(u.x, u.y, pos.x, pos.y) > rx) continue
   const r = u.kind === 'myth' ? 15 : 11
   ctx.strokeStyle = u.hp < u.maxHp ? '#73fff0' : '#73fff088'; ctx.lineWidth = u.hp < u.maxHp ? 2.2 : 1.4
   ring(u.shown.x, u.shown.y, r, r * 0.46)
  }
 } else {
  for (const o of buildings.values()) {
   if (isEnemy(team, o.team) && areaDistance(o.cx, o.cy, pos.x, pos.y) <= bldgR) {
    diamond(o.x, o.y, o.w, o.h, '#ff4d2e30', '#ff7b47')
   }
  }
  ctx.fillStyle = `rgba(255, 87, 34, ${0.14 + 0.06 * pulse})`
  ctx.beginPath(); ctx.ellipse(pos.x, pos.y, rx, ry, 0, 0, TAU); ctx.fill()
  ctx.strokeStyle = '#ff7043ee'; ctx.lineWidth = 2.4; ctx.setLineDash([8, 5])
  ring(pos.x, pos.y, rx, ry)
  ctx.setLineDash([])
  ctx.strokeStyle = '#fff199dd'; ctx.lineWidth = 1.8
  ring(pos.x, pos.y, rx * 0.34, ry * 0.34)
  ctx.beginPath()
  ctx.moveTo(pos.x - 9, pos.y); ctx.lineTo(pos.x + 9, pos.y)
  ctx.moveTo(pos.x, pos.y - 6); ctx.lineTo(pos.x, pos.y + 6)
  ctx.stroke()
  for (const u of units) {
   if (!isEnemy(team, u.team) || areaDistance(u.x, u.y, pos.x, pos.y) > rx) continue
   const r = u.kind === 'myth' ? 15 : 11
   ctx.strokeStyle = '#ff5c38'; ctx.lineWidth = 2.2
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
 if (!(flatView() && relief.sculpt)) for (const it of visibleItems()) {
  const dy = it.o ? lift(it.o.cx, it.o.cy) : lift(it.u!.shown.x, it.u!.shown.y)
  if (dy) ctx.translate(0, -dy)
  drawItem(it, now)
  if (dy) ctx.translate(0, dy)
 }
 drawHover()
 drawFogOfWar()
 drawProjectiles()
 drawBeams()
 drawParticles()
 drawMeteors()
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
