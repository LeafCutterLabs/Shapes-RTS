// Draws every building, unit and resource as cached isometric block art.
import { T } from './config'
import type { UnitKind } from './config'
import { CELL } from './grid'

type Point = [number, number, number]
type Draw = (c: CanvasRenderingContext2D, ghost: boolean) => void

const SCALE = 2 // sprites are drawn at 2x so they stay sharp when zoomed in

/**
 * Anchored at (ox, oy). Only the solid image is drawn up front. The wireframe shell (damage and construction)
 * and the pixel mask (clicking) are made on first use, because most sprites never need them and
 * reading pixels back from the graphics card stalls the game.
 */
export class Sprite {
 readonly image: HTMLCanvasElement
 private shellCanvas?: HTMLCanvasElement
 private alpha?: Uint8ClampedArray
 private bounds?: [number, number]

 constructor(readonly w: number, readonly h: number, readonly ox: number, readonly oy: number, private readonly draw: Draw) {
  this.image = this.render(false).canvas
 }

 private render(ghost: boolean, forReading = false) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(this.w * SCALE); canvas.height = Math.ceil(this.h * SCALE)
  const c = canvas.getContext('2d', { willReadFrequently: forReading })!
  c.scale(SCALE, SCALE); c.translate(this.ox, this.oy)
  c.lineJoin = 'round'; c.lineCap = 'round'
  this.draw(c, ghost)
  return c
 }

 /** Translucent wireframe of the full shape. */
 get shell() { return this.shellCanvas ??= this.render(true).canvas }

 private get mask() {
  return this.alpha ??= this.render(false, true).getImageData(0, 0, this.image.width, this.image.height).data
 }

 /** Is this point, measured from the sprite's top-left corner, on the artwork? */
 hit(x: number, y: number) {
  const u = Math.floor(x * SCALE), v = Math.floor(y * SCALE), { width, height } = this.image
  return u >= 0 && u < width && v >= 0 && v < height && this.mask[(v * width + u) * 4 + 3] > 32
 }

 /** First and last rows with any artwork: the range the health fill moves through. */
 get fillRange(): [number, number] {
  if (this.bounds) return this.bounds
  const { width, height } = this.image, mask = this.mask
  const filled = (row: number) => {
   for (let c = 0; c < width; c++) if (mask[(row * width + c) * 4 + 3] > 24) return true
   return false
  }
  let top = 0, bottom = height - 1
  while (top < height && !filled(top)) top++
  while (bottom > top && !filled(bottom)) bottom--
  return this.bounds = top < height ? [top / SCALE, (bottom + 1) / SCALE] : [0, height / SCALE]
 }
}

function isoHelpers(c: CanvasRenderingContext2D, hue: number, ghost: boolean, swap = false) {
 const paint = (light: number) =>
  ghost ? `hsla(${hue} 70% ${Math.min(82, light + 12)}% / 0.16)` : `hsl(${hue} 76% ${light}%)`
 const stroke = ghost ? `hsla(${hue} 76% 78% / 0.56)` : `hsl(${hue} 76% 24%)`
 const proj = (x: number, y: number, z: number): [number, number] => {
  const ax = swap ? y : x
  const ay = swap ? x : y
  return [ax - ay, (ax + ay) / 2 - z]
 }
 function face(light: number, ...points: Point[]) {
  c.beginPath()
  for (let i = 0; i < points.length; i++) {
   const [sx, sy] = proj(points[i][0], points[i][1], points[i][2])
   if (i === 0) c.moveTo(sx, sy)
   else c.lineTo(sx, sy)
  }
  c.closePath()
  c.fillStyle = paint(light)
  c.fill()
  c.lineWidth = ghost ? 1.0 : 1.15
  c.strokeStyle = stroke
  c.stroke()
 }
 function box(x: number, y: number, z: number, a: number, b: number, h: number) {
  const X = x + a, Y = y + b, Z = z + h
  if (!swap) {
   face(41, [x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z])
   face(53, [X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z])
   face(69, [x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z])
  } else {
   face(53, [x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z])
   face(41, [X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z])
   face(69, [x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z])
  }
 }
 function slab(size: number, z: number, h: number) { box(-size / 2, -size / 2, z, size, size, h) }
 return { face, box, slab }
}

// Numeric cache keys: these lookups run per object per frame, so avoid template-string allocation.
const cache = new Map<number, Sprite>()

export function structure(t: number, hue: number, variant = 0): Sprite {
 const key = (t * 1024 + hue) * 64 + variant
 const saved = cache.get(key)
 if (saved) return saved

 let sp: Sprite
 if (t === T.TOWN_CENTER) {
  // Town Center: 5x5 cells = 85x85 world units; grows taller each Age (variant 0=Age I, 1=Age II, 2=Age III)
  const ageTier = Math.max(0, Math.min(2, variant))
  const lift = ageTier * 15
  sp = new Sprite(190, 206, 95, 154, (c, ghost) => {
   const { face, box, slab } = isoHelpers(c, hue, ghost)
   slab(78, 0, 7)
   slab(50, 7, 8)
   for (let j = 0; j < 3; j++) {
    box(-13, 25 + j * 4, 7, 26, 4, 6.5 - j * 2.1)
    box(25 + j * 4, -13, 7, 4, 26, 6.5 - j * 2.1)
   }
   // Age II+: Corner terrace columns
   if (ageTier >= 1) {
    const colH = ageTier >= 2 ? 22 : 14
    for (const [px, py] of [[-33, -33], [25, -33], [-33, 25], [25, 25]]) {
     box(px, py, 7, 8, 8, colH)
     box(px - 1, py - 1, 7 + colH, 10, 10, 2.5)
    }
   }
   slab(32, 15, 8)
   // Age II & III add monumental stepped upper sanctuary drums before the obelisk spire
   if (ageTier >= 1) slab(26, 23, 10)
   if (ageTier >= 2) slab(22, 33, 10)
   const baseZ = 23 + (ageTier >= 1 ? 10 : 0) + (ageTier >= 2 ? 10 : 0)
   const spireTop = baseZ + 45 + (ageTier >= 2 ? 6 : 0)
   face(42, [-11, 11, baseZ], [11, 11, baseZ], [6.5, 6.5, spireTop], [-6.5, 6.5, spireTop])
   face(55, [11, 11, baseZ], [11, -11, baseZ], [6.5, -6.5, spireTop], [6.5, 6.5, spireTop])
   slab(13, spireTop, 1.5)
   // Golden cap crown in Heroic Age III
   if (ageTier >= 2 && !ghost) {
    const gold = isoHelpers(c, 45, false)
    gold.slab(11, spireTop + 1.5, 4)
   }
   const poleZ = spireTop + (ageTier >= 2 ? 5.5 : 1.5)
   box(-1, -1, poleZ, 2, 2, 28 + lift * 0.15)
   const fTop = poleZ + 27.5 + lift * 0.15
   face(66, [1, 0, fTop], [13, 0, fTop + 4], [27, 0, fTop + 5], [27, 0, fTop - 8], [13, 0, fTop - 9], [1, 0, fTop - 13])
  })
 } else if (t === T.TOWER) {
  // Watch Tower: 2x2 cells = 34x34 world units; grows taller and more fortified at Lv 2 (variant=1) & Lv 3 (variant=2)
  const tier = Math.max(0, Math.min(2, variant))
  sp = new Sprite(86, 146, 43, 118, (c, ghost) => {
   const { box, slab } = isoHelpers(c, hue, ghost)
   const gold = isoHelpers(c, 45, ghost)
   const baseW = 28 + tier * 2, baseH = 6 + tier * 2
   const shaftW = 19 + tier * 1.5, shaftH = 30 + tier * 14
   const topZ = baseH + shaftH
   const rimW = 23 + tier * 2, rimH = 5 + tier * 0.8
   const merlZ = topZ + rimH, merlH = 4.5 + tier
   const mOff = rimW / 2 - 5
   slab(baseW, 0, baseH)
   if (tier >= 1) slab(shaftW + 4, baseH, 3.5)
   slab(shaftW, baseH, shaftH)
   if (tier >= 1) gold.slab(rimW - 1, topZ - 1.5, 2)
   slab(rimW, topZ, rimH)
   for (const [mx, my] of [[-rimW / 2, -rimW / 2], [mOff, -rimW / 2], [-rimW / 2, mOff], [mOff, mOff]]) {
    box(mx, my, merlZ, 5, 5, merlH)
   }
   if (tier >= 2) gold.slab(12, merlZ, 4)
  })
 } else if (t === T.HOUSE) {
  // House: 2x2 cell footprint, sized to match the Resource Depot's main block (22x24x19)
  sp = new Sprite(84, 72, 42, 46, (c, ghost) => {
   const { face } = isoHelpers(c, hue, ghost)
   const sx = 11, sy = 12, eave = 12, ridge = 19
   face(59, [-sx, -sy, eave], [0, -sy, ridge], [0, sy, ridge], [-sx, sy, eave])
   face(41, [-sx, sy, 0], [sx, sy, 0], [sx, sy, eave], [0, sy, ridge], [-sx, sy, eave])
   face(53, [sx, -sy, 0], [sx, sy, 0], [sx, sy, eave], [sx, -sy, eave])
   face(69, [0, -sy, ridge], [0, sy, ridge], [sx, sy, eave], [sx, -sy, eave])
  })
 } else if (t === T.FARM) {
  // Farm: 3x3 cells = 51x51 world units
  sp = new Sprite(118, 86, 59, 52, (c, ghost) => {
   const { box, slab } = isoHelpers(c, hue, ghost)
   slab(46, 0, 4)
   for (let j = 0; j < 5; j++) box(-19, -19 + j * 8, 4, 38, 3.6, 1.8)
   box(-19, -19, 5.8, 16, 16, 15)
  })
 } else if (t === T.LUMBER_CAMP) {
  // Lumber Camp: 2x2 cells = 34x34 world units
  sp = new Sprite(86, 74, 43, 47, (c, ghost) => {
   const { box } = isoHelpers(c, hue, ghost)
   box(-15, -12, 0, 22, 24, 19)
   box(7, -4, 0, 9, 13, 9)
  })
 } else if (t === T.BARRACKS) {
  // Barracks: 4x4 cells = 68x68 world units (Retold 8x8 military academy courtyard + battlements)
  sp = new Sprite(156, 124, 78, 82, (c, ghost) => {
   const { face, box, slab } = isoHelpers(c, hue, ghost)
   slab(62, 0, 5)
   // L-shaped fortified garrison wings along back (-X and -Y) leaving an open front training yard
   box(-28, -28, 5, 56, 16, 20)
   box(-28, -12, 5, 16, 40, 20)
   // Battlement parapet rims
   box(-29, -29, 25, 58, 18, 3.5)
   box(-29, -12, 25, 18, 41, 3.5)
   // Corner keep turret + military banner
   box(-29, -29, 28.5, 19, 19, 11)
   box(-20.5, -20.5, 39.5, 2, 2, 20)
   face(66, [-18.5, -19.5, 59], [-4, -19.5, 56], [-4, -19.5, 47], [-18.5, -19.5, 50])
   // Low training rack block in front courtyard
   box(6, 6, 5, 14, 14, 7)
  })
 } else if (t === T.TEMPLE) {
  // Temple: 3x3 clean geometric sanctuary (stepped plinth, inner block, 4 corner pillars, flat roof)
  sp = new Sprite(116, 112, 58, 80, (c, ghost) => {
   const team = isoHelpers(c, hue, ghost)
   const gold = isoHelpers(c, 45, ghost)
   team.slab(46, 0, 4.5)
   team.box(-11, -11, 4.5, 22, 22, 22)
   for (const [x, y] of [[-18, -18], [13, -18], [-18, 13], [13, 13]]) {
    team.box(x, y, 4.5, 5, 5, 22)
   }
   team.slab(42, 26.5, 4)
   gold.slab(26, 30.5, 3.5)
  })
 } else if (t === T.GATE) {
  // Gatehouse: 5x1 along X (axis=0) or 1x5 along Y (axis=1); variant = axis | (tier << 1)
  const swap = (variant & 1) === 1
  const tier = Math.max(0, Math.min(2, variant >> 1))
  sp = new Sprite(124, 136, 62, 96, (c, ghost) => {
   const { face, box } = isoHelpers(c, hue, ghost, swap)
   const gold = isoHelpers(c, 45, ghost, swap)
   const hSpan = 42.5, tw = 15 + tier, td = 12 + tier, th = 31 + tier * 11
   const archZ = 16 + tier * 5, archH = 8 + tier * 2
   box(-hSpan, -td / 2, 0, tw, td, th)
   box(-hSpan - 1, -td / 2 - 1, th, tw + 2, td + 2, 3.5)
   if (tier >= 1) gold.box(-hSpan + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.6 + tier * 0.8)
   else box(-hSpan + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.2)
   box(-27.5, -4.2, archZ, 55, 8.4, archH)
   box(-27.5, -5.2, archZ + archH, 55, 10.4, 3 + tier * 0.5)
   face(24, [-26, 4.2, archZ], [26, 4.2, archZ], [26, 4.2, archZ + 2.5], [-26, 4.2, archZ + 2.5])
   box(hSpan - tw, -td / 2, 0, tw, td, th)
   box(hSpan - tw - 1, -td / 2 - 1, th, tw + 2, td + 2, 3.5)
   if (tier >= 1) gold.box(hSpan - tw + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.6 + tier * 0.8)
   else box(hSpan - tw + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.2)
  })
 } else {
  // Auto-snapping Wall (t=13): 1x1 cell = 17x17 world units; variant = mask | (tier << 4)
  const m = variant & 15, tier = Math.max(0, Math.min(2, variant >> 4))
  const nx = (m & 1) !== 0, px = (m & 2) !== 0, ny = (m & 4) !== 0, py = (m & 8) !== 0
  sp = new Sprite(50, 76, 25, 58, (c, ghost) => {
   const { box } = isoHelpers(c, hue, ghost)
   const gold = isoHelpers(c, 45, ghost)
   const half = CELL / 2
   const wt = 6.2 + tier * 0.8, wh = 18 + tier * 8, capH = 2.6 + tier * 0.5
   const straightX = nx && px && !ny && !py
   const straightY = ny && py && !nx && !px
   const cap = (x: number, y: number, w: number, d: number, z: number, h: number) =>
    (tier >= 2 ? gold.box : box)(x, y, z, w, d, h)
   if (straightX) {
    box(-half, -wt / 2, 0, CELL, wt, wh)
    cap(-half, -wt / 2 - 0.9, CELL, wt + 1.8, wh, capH)
   } else if (straightY) {
    box(-wt / 2, -half, 0, wt, CELL, wh)
    cap(-wt / 2 - 0.9, -half, wt + 1.8, CELL, wh, capH)
   } else {
    if (nx) {
     box(-half, -wt / 2, 0, half, wt, wh)
     cap(-half, -wt / 2 - 0.9, half, wt + 1.8, wh, capH)
    }
    if (ny) {
     box(-wt / 2, -half, 0, wt, half, wh)
     cap(-wt / 2 - 0.9, -half, wt + 1.8, half, wh, capH)
    }
    const ps = 8.4 + tier * 1.0, ph = 21.5 + tier * 9
    box(-ps / 2, -ps / 2, 0, ps, ps, ph)
    cap(-ps / 2 - 1, -ps / 2 - 1, ps + 2, ps + 2, ph, 2.8 + tier * 0.5)
    if (px) {
     box(0, -wt / 2, 0, half, wt, wh)
     cap(0, -wt / 2 - 0.9, half, wt + 1.8, wh, capH)
    }
    if (py) {
     box(-wt / 2, 0, 0, wt, half, wh)
     cap(-wt / 2 - 0.9, 0, wt + 1.8, half, wh, capH)
    }
   }
  })
 }

 cache.set(key, sp)
 return sp
}

// Split Gatehouse into back tower, overhead arch, and front tower so units walk visibly through.
const gatePartsCache = new Map<number, { back: Sprite; arch: Sprite; front: Sprite }>()
export function gateParts(hue: number, axis: 0 | 1, tier = 0) {
 const lv = Math.max(0, Math.min(2, tier))
 const key = (hue * 2 + axis) * 4 + lv
 const saved = gatePartsCache.get(key)
 if (saved) return saved
 const swap = axis === 1
 const hSpan = 42.5, tw = 15 + lv, td = 12 + lv, th = 31 + lv * 11
 const archZ = 16 + lv * 5, archH = 8 + lv * 2
 const back = new Sprite(124, 136, 62, 96, (c, ghost) => {
  const { box } = isoHelpers(c, hue, ghost, swap)
  const gold = isoHelpers(c, 45, ghost, swap)
  box(-hSpan, -td / 2, 0, tw, td, th)
  box(-hSpan - 1, -td / 2 - 1, th, tw + 2, td + 2, 3.5)
  if (lv >= 1) gold.box(-hSpan + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.6 + lv * 0.8)
  else box(-hSpan + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.2)
 })
 const arch = new Sprite(124, 136, 62, 96, (c, ghost) => {
  const { face, box } = isoHelpers(c, hue, ghost, swap)
  box(-27.5, -4.2, archZ, 55, 8.4, archH)
  box(-27.5, -5.2, archZ + archH, 55, 10.4, 3 + lv * 0.5)
  face(24, [-26, 4.2, archZ], [26, 4.2, archZ], [26, 4.2, archZ + 2.5], [-26, 4.2, archZ + 2.5])
 })
 const front = new Sprite(124, 136, 62, 96, (c, ghost) => {
  const { box } = isoHelpers(c, hue, ghost, swap)
  const gold = isoHelpers(c, 45, ghost, swap)
  box(hSpan - tw, -td / 2, 0, tw, td, th)
  box(hSpan - tw - 1, -td / 2 - 1, th, tw + 2, td + 2, 3.5)
  if (lv >= 1) gold.box(hSpan - tw + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.6 + lv * 0.8)
  else box(hSpan - tw + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.2)
 })
 const res = { back, arch, front }
 gatePartsCache.set(key, res)
 return res
}

// Isometric rectangular resource prism (steady footprint, vertical depletion).
const prismCache = new Map<string, Sprite>()
export function resourcePrism(a: number, b: number, h: number, color: string): Sprite {
 const rq = Math.max(2, Math.round(h))
 const key = `${a.toFixed(1)}:${b.toFixed(1)}:${rq}:${color}`
 const saved = prismCache.get(key)
 if (saved) return saved

 const pad = 8
 const halfW = (a + b) / 2
 const halfD = (a + b) / 4
 const w = Math.ceil(halfW * 2 + pad * 2)
 const ch = Math.ceil(halfD * 2 + rq + pad * 2)
 const ox = halfW + pad
 const oy = halfD + rq + pad

 const sp = new Sprite(w, ch, ox, oy, (c, ghost) => {
  if (ghost) return
  const ha = a / 2, hb = b / 2
  const proj = (x: number, y: number, z: number): [number, number] => [x - y, (x + y) / 2 - z]
  function face(pts: Point[], shade: string) {
   c.beginPath()
   for (let i = 0; i < pts.length; i++) {
    const [sx, sy] = proj(pts[i][0], pts[i][1], pts[i][2])
    if (i === 0) c.moveTo(sx, sy)
    else c.lineTo(sx, sy)
   }
   c.closePath()
   c.fillStyle = color
   c.fill()
   c.fillStyle = shade
   c.fill()
   c.strokeStyle = '#17261452'
   c.lineWidth = 1.15
   c.stroke()
  }
  face([[-ha, hb, 0], [ha, hb, 0], [ha, hb, rq], [-ha, hb, rq]], '#00000036')
  face([[ha, -hb, 0], [ha, hb, 0], [ha, hb, rq], [ha, -hb, rq]], '#ffffff08')
  face([[-ha, -hb, rq], [ha, -hb, rq], [ha, hb, rq], [-ha, hb, rq]], '#ffffff3a')
  const [x0, y0] = proj(-ha, hb, rq)
  const [x1, y1] = proj(ha, hb, rq)
  const [x2, y2] = proj(ha, -hb, rq)
  c.beginPath()
  c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2)
  c.strokeStyle = '#ffffff58'
  c.lineWidth = 1.1
  c.stroke()
 })
 prismCache.set(key, sp)
 return sp
}

function drawCylinder(c: CanvasRenderingContext2D, hue: number, ghost: boolean, baseY: number, r: number, h: number) {
 const ry = r * 0.5
 const stroke = ghost ? `hsla(${hue} 76% 78% / 0.65)` : `hsl(${hue} 76% 24%)`
 c.beginPath()
 c.moveTo(-r, baseY - h); c.lineTo(-r, baseY)
 c.ellipse(0, baseY, r, ry, 0, Math.PI, 0, true)
 c.lineTo(r, baseY - h); c.closePath()
 if (ghost) {
  c.fillStyle = `hsla(${hue} 70% 62% / 0.14)`
 } else {
  const grad = c.createLinearGradient(-r, 0, r, 0)
  grad.addColorStop(0, `hsl(${hue} 76% 36%)`)
  grad.addColorStop(0.58, `hsl(${hue} 76% 56%)`)
  grad.addColorStop(1, `hsl(${hue} 76% 45%)`)
  c.fillStyle = grad
 }
 c.fill()
 c.lineWidth = ghost ? 1.0 : 1.15; c.strokeStyle = stroke; c.stroke()
 c.beginPath(); c.ellipse(0, baseY - h, r, ry, 0, 0, Math.PI * 2)
 c.fillStyle = ghost ? `hsla(${hue} 70% 74% / 0.16)` : `hsl(${hue} 76% 70%)`
 c.fill(); c.strokeStyle = stroke; c.stroke()
 if (!ghost) {
  c.beginPath(); c.ellipse(0, baseY - h, r - 0.8, ry - 0.4, 0, 0.15 * Math.PI, 0.85 * Math.PI)
  c.strokeStyle = '#ffffff55'; c.lineWidth = 0.9; c.stroke()
 }
}

// Local (forward, right, up) -> world isometric (x, y, z) for 4-way facing:
// dir 0=SE (+X), 1=SW (+Y), 2=NW (-X), 3=NE (-Y)
function rotIso(f: number, r: number, z: number, dir: number): Point {
 if (dir === 0) return [f, r, z]
 if (dir === 1) return [-r, f, z]
 if (dir === 2) return [-f, -r, z]
 return [r, -f, z]
}
function projLocal(f: number, r: number, z: number, dir: number): [number, number] {
 const [wx, wy, wz] = rotIso(f, r, z, dir)
 return [wx - wy, (wx + wy) / 2 - wz]
}
function depthLocal(f: number, r: number, dir: number) {
 const [wx, wy] = rotIso(f, r, 0, dir)
 return wx + wy
}
function rotBox(
 helpers: ReturnType<typeof isoHelpers>,
 f0: number, r0: number, z0: number, df: number, dr: number, dz: number, dir: number
) {
 const [x0, y0] = rotIso(f0, r0, z0, dir)
 const [x1, y1] = rotIso(f0 + df, r0 + dr, z0, dir)
 const minX = Math.min(x0, x1), minY = Math.min(y0, y1)
 helpers.box(minX, minY, z0, Math.abs(x1 - x0), Math.abs(y1 - y0), dz)
}

function drawUnitWeapon(c: CanvasRenderingContext2D, kind: UnitKind, hue: number, ghost: boolean, dir: number) {
 if (kind === 'villager') return
 const monoDark = ghost ? `hsla(${hue} 76% 78% / 0.6)` : `hsl(${hue} 76% 24%)`
 const monoMid = ghost ? `hsla(${hue} 70% 62% / 0.14)` : `hsl(${hue} 74% 56%)`
 const monoHi = ghost ? `hsla(${hue} 70% 74% / 0.16)` : `hsl(${hue} 78% 76%)`
 const outline = ghost ? monoDark : '#231c15'
 const wood = ghost ? monoMid : '#8b5a2b'
 const metal = ghost ? monoHi : '#d5dde8'
 const pt = (f: number, r: number, z: number) => projLocal(f, r, z, dir)

 c.save()
 c.lineJoin = 'round'; c.lineCap = 'round'
 if (kind === 'infantry') {
  // Directional wood/steel spear angled forward along facing direction (no shield)
  const [x0, y0] = pt(-4.0, 7.5, 4)
  const [x1, y1] = pt(11.5, 7.5, 22.0)
  const [tipX, tipY] = pt(16.8, 7.5, 26.8)
  const [lX, lY] = pt(10.8, 6.0, 22.6)
  const [rX, rY] = pt(12.2, 9.0, 21.2)
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.1 : 2.8
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke()
  if (!ghost) {
   c.strokeStyle = wood; c.lineWidth = 1.6
   c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke()
  }
  c.fillStyle = metal; c.strokeStyle = outline; c.lineWidth = 0.9
  c.beginPath(); c.moveTo(tipX, tipY); c.lineTo(lX, lY); c.lineTo(x1, y1); c.lineTo(rX, rY); c.closePath()
  c.fill(); c.stroke()
 } else if (kind === 'ranged') {
  // Directional wooden bow + bowstring + forward-aimed nocked arrow
  const [topX, topY] = pt(5.5, 1.8, 20.5)
  const [midX, midY] = pt(11.2, 1.8, 12.8)
  const [botX, botY] = pt(5.5, 1.8, 5.0)
  const [strX, strY] = pt(5.5, 1.8, 12.8)
  const [arr0X, arr0Y] = pt(4.8, 1.8, 12.8)
  const [arr1X, arr1Y] = pt(16.0, 1.8, 12.8)
  c.strokeStyle = ghost ? monoDark : '#f4ecd8'; c.lineWidth = 0.9
  c.beginPath(); c.moveTo(topX, topY); c.lineTo(strX, strY); c.lineTo(botX, botY); c.stroke()
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.2 : 3.0
  c.beginPath(); c.moveTo(topX, topY); c.quadraticCurveTo(midX, midY, botX, botY); c.stroke()
  if (!ghost) {
   c.strokeStyle = wood; c.lineWidth = 1.75
   c.beginPath(); c.moveTo(topX, topY); c.quadraticCurveTo(midX, midY, botX, botY); c.stroke()
  }
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.0 : 1.5
  c.beginPath(); c.moveTo(arr0X, arr0Y); c.lineTo(arr1X, arr1Y); c.stroke()
 } else if (kind === 'cavalry') {
  // Forward-couched wooden lance + steel tip aligned with mount heading
  const [x0, y0] = pt(-5.5, 5.4, 12)
  const [x1, y1] = pt(17.5, 4.6, 18.8)
  const [tipX, tipY] = pt(23.5, 4.4, 20.8)
  const [lX, lY] = pt(16.8, 3.0, 19.6)
  const [rX, rY] = pt(17.8, 6.0, 17.6)
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.1 : 3.0
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke()
  if (!ghost) {
   c.strokeStyle = wood; c.lineWidth = 1.7
   c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke()
  }
  c.fillStyle = metal; c.strokeStyle = outline; c.lineWidth = 0.9
  c.beginPath(); c.moveTo(tipX, tipY); c.lineTo(lX, lY); c.lineTo(rX, rY); c.closePath()
  c.fill(); c.stroke()
 } else if (kind === 'hero') {
  // Directional radiant golden greatsword with crossguard (no shield)
  const [pomX, pomY] = pt(1.5, 7.8, 8.5)
  const [grdX, grdY] = pt(4.8, 7.8, 12.8)
  const [glX, glY] = pt(3.0, 5.8, 14.3)
  const [grX, grY] = pt(6.6, 9.8, 11.3)
  const [tipX, tipY] = pt(17.2, 7.8, 27.5)
  const [blX, blY] = pt(13.5, 6.4, 24.6)
  const [brX, brY] = pt(14.8, 9.2, 23.0)
  // Hilt & crossguard
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.1 : 2.8
  c.beginPath(); c.moveTo(pomX, pomY); c.lineTo(grdX, grdY); c.stroke()
  c.beginPath(); c.moveTo(glX, glY); c.lineTo(grX, grY); c.stroke()
  if (!ghost) {
   c.strokeStyle = '#d4a017'; c.lineWidth = 1.6
   c.beginPath(); c.moveTo(glX, glY); c.lineTo(grX, grY); c.stroke()
  }
  // Broad golden blade
  c.fillStyle = ghost ? `hsla(45 85% 75% / 0.18)` : '#ffea7a'
  c.strokeStyle = outline; c.lineWidth = 1.05
  c.beginPath()
  c.moveTo(grdX, grdY); c.lineTo(blX, blY); c.lineTo(tipX, tipY); c.lineTo(brX, brY)
  c.closePath()
  c.fill(); c.stroke()
 } else if (kind === 'myth') {
  // Massive 3D isometric war-hammer with chunky golden head & bright metallic striking face
  const [h0X, h0Y] = pt(-2.5, 11.8, 4)
  const [h1X, h1Y] = pt(2.2, 12.2, 32)
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.2 : 3.8
  c.beginPath(); c.moveTo(h0X, h0Y); c.lineTo(h1X, h1Y); c.stroke()
  if (!ghost) {
   c.strokeStyle = '#7a4b21'; c.lineWidth = 2.2
   c.beginPath(); c.moveTo(h0X, h0Y); c.lineTo(h1X, h1Y); c.stroke()
  }
  const gold = isoHelpers(c, 44, ghost)
  // Single clean 3D golden hammer head block
  rotBox(gold, -3.2, 8.8, 29.6, 12.2, 6.8, 7.6, dir)
  // Clean bright metallic striking face directly on the front (+f) plane when facing the camera (SE/SW)
  if (dir === 0 || dir === 1) {
   const pts: [number, number][] = [
    pt(9.0, 8.8, 29.6), pt(9.0, 15.6, 29.6), pt(9.0, 15.6, 37.2), pt(9.0, 8.8, 37.2)
   ]
   c.beginPath()
   c.moveTo(pts[0][0], pts[0][1])
   for (let i = 1; i < 4; i++) c.lineTo(pts[i][0], pts[i][1])
   c.closePath()
   c.fillStyle = ghost ? 'hsla(45 70% 82% / 0.18)' : (dir === 0 ? '#e6dec8' : '#cfc5ab')
   c.fill()
   c.lineWidth = ghost ? 1.0 : 1.15
   c.strokeStyle = ghost ? 'hsla(45 76% 78% / 0.56)' : 'hsl(44 76% 24%)'
   c.stroke()
  }
 }
 c.restore()
}

// Distinct, directional geometric team-colored unit sprites with signature weapons (and matching wireframe shells for fuel-gauge health).
const unitCache = new Map<number, Sprite>()
const UNIT_KIND_INDEX: Record<UnitKind, number> = { villager: 0, infantry: 1, ranged: 2, cavalry: 3, hero: 4, myth: 5 }
export function unitSprite(kind: UnitKind, hue: number, dir = 0): Sprite {
 const d = kind === 'villager' ? 0 : (dir & 3)
 const key = (hue * 8 + UNIT_KIND_INDEX[kind]) * 4 + d
 const saved = unitCache.get(key)
 if (saved) return saved

 let sp: Sprite
 if (kind === 'villager') {
  // Villager: smooth team-colored cylinder
  const r = 5.4, h = 18, ry = r * 0.5, pad = 4
  sp = new Sprite(Math.ceil((r + pad) * 2), Math.ceil(h + ry * 2 + pad * 2), r + pad, h + ry + pad, (c, ghost) => {
   drawCylinder(c, hue, ghost, 0, r, h)
  })
 } else if (kind === 'infantry') {
  // Hoplite: sturdy square pillar + cap + directional forward spear (no shield, no helmet fin)
  sp = new Sprite(52, 54, 26, 42, (c, ghost) => {
   const team = isoHelpers(c, hue, ghost)
   const weaponInFront = depthLocal(5, 5.5, d) >= 0
   if (!weaponInFront) drawUnitWeapon(c, 'infantry', hue, ghost, d)
   team.box(-5.4, -5.4, 0, 10.8, 10.8, 19)
   team.box(-3.6, -3.6, 19, 7.2, 7.2, 3.4)
   if (weaponInFront) drawUnitWeapon(c, 'infantry', hue, ghost, d)
  })
 } else if (kind === 'ranged') {
  // Toxotes: tapered obelisk + back quiver + directional bow & nocked arrow
  sp = new Sprite(48, 46, 24, 34, (c, ghost) => {
   const team = isoHelpers(c, hue, ghost)
   const wood = isoHelpers(c, 28, ghost)
   const bowInFront = depthLocal(7, 1.5, d) >= 0
   const quiverInFront = depthLocal(-4.5, 0, d) >= 0
   if (!bowInFront) drawUnitWeapon(c, 'ranged', hue, ghost, d)
   if (!quiverInFront) rotBox(wood, -6.2, -2.1, 6, 3.0, 4.2, 12.5, d)
   const b = 5.6, t = 1.6, h = 23
   team.face(41, [-b, b, 0], [b, b, 0], [t, t, h], [-t, t, h])
   team.face(53, [b, -b, 0], [b, b, 0], [t, t, h], [t, -t, h])
   team.face(69, [-t, -t, h], [t, -t, h], [t, t, h], [-t, t, h])
   if (quiverInFront) rotBox(wood, -6.2, -2.1, 6, 3.0, 4.2, 12.5, d)
   if (bowInFront) drawUnitWeapon(c, 'ranged', hue, ghost, d)
  })
 } else if (kind === 'cavalry') {
  // Hippeus (Cavalry): directional elongated mount + horse head + rider block + forward lance
  sp = new Sprite(58, 48, 29, 34, (c, ghost) => {
   const team = isoHelpers(c, hue, ghost)
   const weaponInFront = depthLocal(6, 5, d) >= 0
   const headInFront = depthLocal(7, 0, d) >= 0
   if (!weaponInFront) drawUnitWeapon(c, 'cavalry', hue, ghost, d)
   if (!headInFront) rotBox(team, 5.2, -2.3, 11, 4.6, 4.6, 7.5, d)
   rotBox(team, -8.4, -4.2, 0, 16.2, 8.4, 12.2, d)
   rotBox(team, -4.2, -3.5, 12.2, 7.6, 7.0, 7.8, d)
   if (headInFront) rotBox(team, 5.2, -2.3, 11, 4.6, 4.6, 7.5, d)
   if (weaponInFront) drawUnitWeapon(c, 'cavalry', hue, ghost, d)
  })
 } else if (kind === 'hero') {
  // Hero: tall team pillar + golden cap + back cape + radiant golden greatsword (no shield, no helmet fin)
  sp = new Sprite(54, 58, 27, 45, (c, ghost) => {
   const team = isoHelpers(c, hue, ghost)
   const gold = isoHelpers(c, 45, ghost)
   const weaponInFront = depthLocal(6, 6.2, d) >= 0
   const capeInFront = depthLocal(-6, 0, d) >= 0
   if (!weaponInFront) drawUnitWeapon(c, 'hero', hue, ghost, d)
   if (!capeInFront) rotBox(gold, -7.2, -4.2, 3, 2.2, 8.4, 17, d)
   team.box(-5.6, -5.6, 0, 11.2, 11.2, 22)
   gold.box(-4.2, -4.2, 22, 8.4, 8.4, 5.2)
   if (capeInFront) rotBox(gold, -7.2, -4.2, 3, 2.2, 8.4, 17, d)
   if (weaponInFront) drawUnitWeapon(c, 'hero', hue, ghost, d)
  })
 } else {
  // Colossus (Myth): broad monolith + golden crown + directional visor brow + 3D war-hammer with hammer face
  sp = new Sprite(68, 70, 34, 55, (c, ghost) => {
   const team = isoHelpers(c, hue, ghost)
   const gold = isoHelpers(c, 44, ghost)
   const weaponInFront = depthLocal(5, 10.5, d) >= 0
   const browInFront = depthLocal(8.5, 0, d) >= 0
   if (!weaponInFront) drawUnitWeapon(c, 'myth', hue, ghost, d)
   team.box(-8.5, -8.5, 0, 17, 17, 27)
   if (browInFront) rotBox(gold, 6.5, -5.4, 20.5, 3.0, 10.8, 4.5, d)
   gold.box(-6.2, -6.2, 27, 12.4, 12.4, 6.5)
   if (weaponInFront) drawUnitWeapon(c, 'myth', hue, ghost, d)
  })
 }

 unitCache.set(key, sp)
 return sp
}

// Draw any unit or building using the Fuel-Gauge visual language:
// Full translucent wireframe shell + team-colored fill rising from bottom to `frac` (0..1).
export function drawFuelSprite(
 ctx: CanvasRenderingContext2D,
 sp: Sprite,
 x: number,
 y: number,
 frac: number,
 flash = false,
 pulse = false
) {
 const dx = x - sp.ox, dy = y - sp.oy
 if (frac >= 0.995 && !flash) {
  ctx.drawImage(sp.image, dx, dy, sp.w, sp.h)
  return
 }
 const clamped = Math.max(0.03, Math.min(1, frac))
 // 1. Always show the full ghost/wireframe shell so the 100% size and hitbox stay readable
 ctx.drawImage(sp.shell, dx, dy, sp.w, sp.h)
 // 2. Clip and draw the solid filled portion from bottom up to the fuel level
 const [top, bottom] = sp.fillRange, cutY = bottom - (bottom - top) * clamped
 ctx.save()
 ctx.beginPath()
 ctx.rect(dx, dy + cutY, sp.w, sp.h - cutY)
 ctx.clip()
 if (pulse) ctx.filter = 'brightness(1.25)'
 else if (flash) ctx.filter = 'brightness(1.45)'
 ctx.drawImage(sp.image, dx, dy, sp.w, sp.h)
 ctx.restore()
}

// Neutral Settlement foundation (5x5): simple flat isometric plot outline where Town Centers can be built.
let settlementCache: Sprite | null = null
export function settlementSprite(): Sprite {
 if (settlementCache) return settlementCache
 const half = 5 * CELL / 2 // 42.5 world units -> isometric diamond rx = 85, ry = 42.5
 return settlementCache = new Sprite(184, 98, 92, 49, (c, ghost) => {
  const rx = half * 2, ry = half
  const diamond = (s: number) => {
   c.beginPath()
   c.moveTo(0, -ry * s); c.lineTo(rx * s, 0); c.lineTo(0, ry * s); c.lineTo(-rx * s, 0)
   c.closePath()
  }
  diamond(0.96)
  c.fillStyle = ghost ? 'rgba(245, 232, 188, 0.08)' : 'rgba(245, 232, 188, 0.14)'
  c.fill()
  c.lineWidth = 3.2; c.strokeStyle = 'rgba(35, 30, 20, 0.55)'; c.stroke()
  c.lineWidth = 1.8; c.strokeStyle = '#f5e4b3'; c.stroke()
  // Inner dashed plot outline
  diamond(0.76)
  c.setLineDash([5, 4])
  c.lineWidth = 1.2; c.strokeStyle = 'rgba(245, 228, 179, 0.75)'; c.stroke()
  c.setLineDash([])
 })
}

// Collectible Relic (1x1): simple gold cylinder.
const relicCache = new Map<number, Sprite>()
export function relicSprite(_kind = 0): Sprite {
 const saved = relicCache.get(0)
 if (saved) return saved
 const r = 6.2, h = 15, ry = r * 0.5, pad = 4
 const sp = new Sprite(Math.ceil((r + pad) * 2), Math.ceil(h + ry * 2 + pad * 2), r + pad, h + ry + pad, (c, ghost) => {
  drawCylinder(c, 45, ghost, 0, r, h)
 })
 relicCache.set(0, sp)
 return sp
}

let carriedRelicCache: Sprite | null = null
export function carriedRelicSprite(): Sprite {
 if (carriedRelicCache) return carriedRelicCache
 const r = 3.4, h = 8, ry = r * 0.5, pad = 3
 return carriedRelicCache = new Sprite(Math.ceil((r + pad) * 2), Math.ceil(h + ry * 2 + pad * 2), r + pad, h + ry + pad, (c, ghost) => {
  drawCylinder(c, 45, ghost, 0, r, h)
 })
}
