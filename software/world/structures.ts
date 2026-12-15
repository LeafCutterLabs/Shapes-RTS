// World axes project onto the exact 2:1 diamond of the 72x72 half-house grid.
// 1 grid cell = 17 world units along X and Y -> 34px wide x 17px tall diamond.
export const CELL = 17
type Point = [number, number, number]
export type UnitKind = 'villager' | 'infantry' | 'ranged' | 'cavalry' | 'myth'

export interface Sprite {
 image: HTMLCanvasElement
 shell: HTMLCanvasElement
 mask: Uint8ClampedArray
 w: number
 h: number
 ox: number
 oy: number
 topY: number
 botY: number
}

// Building tile IDs: 4=TC, 5=House, 6=Farm, 11=LumberCamp, 12=Gatehouse, 13=Wall, 14=Barracks, 15=WatchTower
export const building = (t: number) => [4, 5, 6, 11, 12, 13, 14, 15].includes(t)

export function footprint(t: number, axis: 0 | 1 = 0): [number, number] {
 if (t === 4) return [5, 5]                  // Town Center (2.5x House)
 if (t === 5) return [2, 2]                  // House (1x reference)
 if (t === 6) return [3, 3]                  // Farm (1.5x House)
 if (t === 11) return [2, 2]                 // Lumber Camp (1x House)
 if (t === 12) return axis ? [1, 5] : [5, 1] // Gatehouse (2.5x0.5 House, Wall conversion)
 if (t === 13) return [1, 1]                 // Snapping Wall segment
 if (t === 14) return [4, 4]                 // Barracks (2x House, Retold 8x8)
 if (t === 15) return [2, 2]                 // Watch Tower (defensive turret)
 if (t === 9) return [2, 2]                  // Stone deposit
 if (t === 10) return [2, 3]                 // Gold deposit (Retold 4x6)
 return [1, 1]                               // Trees & terrain
}

function measureVerticalBounds(mask: Uint8ClampedArray, pxW: number, pxH: number, scale: number): [number, number] {
 let minRow = pxH, maxRow = 0
 for (let r = 0; r < pxH; r++) {
  const rowOff = r * pxW * 4
  for (let c = 0; c < pxW; c++) {
   if (mask[rowOff + c * 4 + 3] > 24) {
    if (r < minRow) minRow = r
    if (r > maxRow) maxRow = r
    break
   }
  }
 }
 if (minRow > maxRow) return [0, pxH / scale]
 return [minRow / scale, (maxRow + 1) / scale]
}

function makeSprite(
 w: number, h: number, ox: number, oy: number,
 draw: (c: CanvasRenderingContext2D, ghost: boolean) => void
): Sprite {
 const scale = 2
 const renderPass = (ghost: boolean) => {
  const cvs = document.createElement('canvas')
  cvs.width = Math.ceil(w * scale)
  cvs.height = Math.ceil(h * scale)
  const c = cvs.getContext('2d')!
  c.scale(scale, scale)
  c.translate(ox, oy)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  draw(c, ghost)
  return { cvs, c }
 }
 const solid = renderPass(false)
 const ghost = renderPass(true)
 const mask = solid.c.getImageData(0, 0, solid.cvs.width, solid.cvs.height).data
 const [topY, botY] = measureVerticalBounds(mask, solid.cvs.width, solid.cvs.height, scale)
 return { image: solid.cvs, shell: ghost.cvs, mask, w, h, ox, oy, topY, botY }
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
 const key = (t * 1024 + hue) * 16 + variant
 const saved = cache.get(key)
 if (saved) return saved

 let sp: Sprite
 if (t === 4) {
  // Town Center: 5x5 cells = 85x85 world units; grows taller each Age (variant 0=Age I, 1=Age II, 2=Age III)
  const ageTier = Math.max(0, Math.min(2, variant))
  const lift = ageTier * 15
  sp = makeSprite(190, 206, 95, 154, (c, ghost) => {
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
 } else if (t === 15) {
  // Watch Tower: 2x2 cells = 34x34 world units, tall fortified turret with corner merlons
  sp = makeSprite(86, 110, 43, 82, (c, ghost) => {
   const { box, slab } = isoHelpers(c, hue, ghost)
   slab(28, 0, 6)
   slab(19, 6, 30)
   slab(23, 36, 5)
   for (const [mx, my] of [[-11.5, -11.5], [6.5, -11.5], [-11.5, 6.5], [6.5, 6.5]]) {
    box(mx, my, 41, 5, 5, 4.5)
   }
  })
 } else if (t === 5) {
  // House: 2x2 cells = 34x34 world units
  sp = makeSprite(84, 72, 42, 46, (c, ghost) => {
   const { face } = isoHelpers(c, hue, ghost)
   const s = 14.5, eave = 14, ridge = 23
   face(59, [-s, -s, eave], [0, -s, ridge], [0, s, ridge], [-s, s, eave])
   face(41, [-s, s, 0], [s, s, 0], [s, s, eave], [0, s, ridge], [-s, s, eave])
   face(53, [s, -s, 0], [s, s, 0], [s, s, eave], [s, -s, eave])
   face(69, [0, -s, ridge], [0, s, ridge], [s, s, eave], [s, -s, eave])
  })
 } else if (t === 6) {
  // Farm: 3x3 cells = 51x51 world units
  sp = makeSprite(118, 86, 59, 52, (c, ghost) => {
   const { box, slab } = isoHelpers(c, hue, ghost)
   slab(46, 0, 4)
   for (let j = 0; j < 5; j++) box(-19, -19 + j * 8, 4, 38, 3.6, 1.8)
   box(-19, -19, 5.8, 16, 16, 15)
  })
 } else if (t === 11) {
  // Lumber Camp: 2x2 cells = 34x34 world units
  sp = makeSprite(86, 74, 43, 47, (c, ghost) => {
   const { box } = isoHelpers(c, hue, ghost)
   box(-15, -12, 0, 22, 24, 19)
   box(7, -4, 0, 9, 13, 9)
  })
 } else if (t === 14) {
  // Barracks: 4x4 cells = 68x68 world units (Retold 8x8 military academy courtyard + battlements)
  sp = makeSprite(156, 124, 78, 82, (c, ghost) => {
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
 } else if (t === 12) {
  // Gatehouse: 5x1 along X (variant=0) or 1x5 along Y (variant=1)
  const swap = variant === 1
  sp = makeSprite(124, 108, 62, 68, (c, ghost) => {
   const { face, box } = isoHelpers(c, hue, ghost, swap)
   const hSpan = 42.5, tw = 15, td = 12, th = 31
   box(-hSpan, -td / 2, 0, tw, td, th)
   box(-hSpan - 1, -td / 2 - 1, th, tw + 2, td + 2, 3.5)
   box(-hSpan + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.2)
   box(-27.5, -4.2, 16, 55, 8.4, 8)
   box(-27.5, -5.2, 24, 55, 10.4, 3)
   face(24, [-26, 4.2, 16], [26, 4.2, 16], [26, 4.2, 18.5], [-26, 4.2, 18.5])
   box(hSpan - tw, -td / 2, 0, tw, td, th)
   box(hSpan - tw - 1, -td / 2 - 1, th, tw + 2, td + 2, 3.5)
   box(hSpan - tw + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.2)
  })
 } else {
  // Auto-snapping Wall (t=13): 1x1 cell = 17x17 world units
  const m = variant & 15
  const nx = (m & 1) !== 0, px = (m & 2) !== 0, ny = (m & 4) !== 0, py = (m & 8) !== 0
  sp = makeSprite(50, 56, 25, 38, (c, ghost) => {
   const { box } = isoHelpers(c, hue, ghost)
   const half = CELL / 2
   const wt = 6.2, wh = 18, capH = 2.6
   const straightX = nx && px && !ny && !py
   const straightY = ny && py && !nx && !px
   if (straightX) {
    box(-half, -wt / 2, 0, CELL, wt, wh)
    box(-half, -wt / 2 - 0.9, wh, CELL, wt + 1.8, capH)
   } else if (straightY) {
    box(-wt / 2, -half, 0, wt, CELL, wh)
    box(-wt / 2 - 0.9, -half, wh, wt + 1.8, CELL, capH)
   } else {
    if (nx) {
     box(-half, -wt / 2, 0, half, wt, wh)
     box(-half, -wt / 2 - 0.9, wh, half, wt + 1.8, capH)
    }
    if (ny) {
     box(-wt / 2, -half, 0, wt, half, wh)
     box(-wt / 2 - 0.9, -half, wh, wt + 1.8, half, capH)
    }
    const ps = 8.4, ph = 21.5
    box(-ps / 2, -ps / 2, 0, ps, ps, ph)
    box(-ps / 2 - 1, -ps / 2 - 1, ph, ps + 2, ps + 2, 2.8)
    if (px) {
     box(0, -wt / 2, 0, half, wt, wh)
     box(0, -wt / 2 - 0.9, wh, half, wt + 1.8, capH)
    }
    if (py) {
     box(-wt / 2, 0, 0, wt, half, wh)
     box(-wt / 2 - 0.9, 0, wh, wt + 1.8, half, capH)
    }
   }
  })
 }

 cache.set(key, sp)
 return sp
}

// Split Gatehouse into back tower, overhead arch, and front tower so units walk visibly through.
const gatePartsCache = new Map<number, { back: Sprite; arch: Sprite; front: Sprite }>()
export function gateParts(hue: number, axis: 0 | 1) {
 const key = hue * 2 + axis
 const saved = gatePartsCache.get(key)
 if (saved) return saved
 const swap = axis === 1
 const hSpan = 42.5, tw = 15, td = 12, th = 31
 const back = makeSprite(124, 108, 62, 68, (c, ghost) => {
  const { box } = isoHelpers(c, hue, ghost, swap)
  box(-hSpan, -td / 2, 0, tw, td, th)
  box(-hSpan - 1, -td / 2 - 1, th, tw + 2, td + 2, 3.5)
  box(-hSpan + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.2)
 })
 const arch = makeSprite(124, 108, 62, 68, (c, ghost) => {
  const { face, box } = isoHelpers(c, hue, ghost, swap)
  box(-27.5, -4.2, 16, 55, 8.4, 8)
  box(-27.5, -5.2, 24, 55, 10.4, 3)
  face(24, [-26, 4.2, 16], [26, 4.2, 16], [26, 4.2, 18.5], [-26, 4.2, 18.5])
 })
 const front = makeSprite(124, 108, 62, 68, (c, ghost) => {
  const { box } = isoHelpers(c, hue, ghost, swap)
  box(hSpan - tw, -td / 2, 0, tw, td, th)
  box(hSpan - tw - 1, -td / 2 - 1, th, tw + 2, td + 2, 3.5)
  box(hSpan - tw + 1, -td / 2 + 1, th + 3.5, tw - 2, td - 2, 2.2)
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

 const sp = makeSprite(w, ch, ox, oy, (c, ghost) => {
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

function drawUnitWeapon(c: CanvasRenderingContext2D, kind: UnitKind, hue: number, ghost: boolean) {
 if (kind === 'villager') return
 const monoDark = ghost ? `hsla(${hue} 76% 78% / 0.6)` : `hsl(${hue} 76% 24%)`
 const monoMid = ghost ? `hsla(${hue} 70% 62% / 0.14)` : `hsl(${hue} 74% 56%)`
 const monoHi = ghost ? `hsla(${hue} 70% 74% / 0.16)` : `hsl(${hue} 78% 76%)`
 const outline = ghost ? monoDark : '#231c15'
 const wood = ghost ? monoMid : '#8b5a2b'
 const metal = ghost ? monoHi : '#d5dde8'

 c.save()
 c.lineJoin = 'round'; c.lineCap = 'round'
 if (kind === 'infantry') {
  // Option A spear (wood shaft + silver diamond tip) + Option C monochrome team-colored shield
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.1 : 2.8
  c.beginPath(); c.moveTo(6.5, -2); c.lineTo(12.5, -26); c.stroke()
  if (!ghost) {
   c.strokeStyle = wood; c.lineWidth = 1.6
   c.beginPath(); c.moveTo(6.5, -2); c.lineTo(12.5, -26); c.stroke()
  }
  c.fillStyle = metal; c.strokeStyle = outline; c.lineWidth = 0.9
  c.beginPath(); c.moveTo(13.8, -31.5); c.lineTo(10.5, -25.5); c.lineTo(12.5, -24.2); c.lineTo(14.5, -25.0); c.closePath()
  c.fill(); c.stroke()
  // Monochrome team-colored oval shield on front-left
  c.save(); c.translate(-6.2, -9.5); c.rotate(-0.22)
  c.beginPath(); c.ellipse(0, 0, 4.4, 5.8, 0, 0, Math.PI * 2)
  c.fillStyle = monoHi; c.fill(); c.lineWidth = 1.1; c.strokeStyle = monoDark; c.stroke()
  if (!ghost) {
   c.beginPath(); c.ellipse(0, 0, 1.5, 2.0, 0, 0, Math.PI * 2)
   c.fillStyle = monoMid; c.fill()
  }
  c.restore()
 } else if (kind === 'ranged') {
  // Option A wooden bow + bowstring + Option B nocked arrow line
  c.save(); c.translate(6.2, -11.5); c.rotate(0.18)
  c.strokeStyle = ghost ? monoDark : '#f4ecd8'; c.lineWidth = 0.85
  c.beginPath(); c.moveTo(0, -8); c.lineTo(0, 8); c.stroke()
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.2 : 3.1
  c.beginPath(); c.arc(-1.5, 0, 8.2, -Math.PI * 0.44, Math.PI * 0.44); c.stroke()
  if (!ghost) {
   c.strokeStyle = wood; c.lineWidth = 1.8
   c.beginPath(); c.arc(-1.5, 0, 8.2, -Math.PI * 0.44, Math.PI * 0.44); c.stroke()
  }
  // Nocked arrow line across the bow (from Option B)
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.0 : 1.45
  c.beginPath(); c.moveTo(-1.5, 0); c.lineTo(9.5, 0); c.stroke()
  c.restore()
 } else if (kind === 'cavalry') {
  // Option A forward-angled wooden lance + silver tip
  c.strokeStyle = outline; c.lineWidth = ghost ? 1.1 : 3.0
  c.beginPath(); c.moveTo(-5, -13); c.lineTo(16, -21); c.stroke()
  if (!ghost) {
   c.strokeStyle = wood; c.lineWidth = 1.7
   c.beginPath(); c.moveTo(-5, -13); c.lineTo(16, -21); c.stroke()
  }
  c.fillStyle = metal; c.strokeStyle = outline; c.lineWidth = 0.9
  c.beginPath(); c.moveTo(21.5, -23.1); c.lineTo(15, -22.5); c.lineTo(16.2, -19.2); c.closePath()
  c.fill(); c.stroke()
 }
 c.restore()
}

// Distinct geometric team-colored unit sprites (with matching wireframe shells for fuel-gauge health!).
const unitCache = new Map<number, Sprite>()
const UNIT_KIND_INDEX: Record<UnitKind, number> = { villager: 0, infantry: 1, ranged: 2, cavalry: 3, myth: 4 }
export function unitSprite(kind: UnitKind, hue: number): Sprite {
 const key = hue * 8 + UNIT_KIND_INDEX[kind]
 const saved = unitCache.get(key)
 if (saved) return saved

 let sp: Sprite
 if (kind === 'villager') {
  // Smooth team-colored cylinder
  const r = 5.4, h = 18, ry = r * 0.5, pad = 4
  sp = makeSprite(Math.ceil((r + pad) * 2), Math.ceil(h + ry * 2 + pad * 2), r + pad, h + ry + pad, (c, ghost) => {
   drawCylinder(c, hue, ghost, 0, r, h)
  })
 } else if (kind === 'infantry') {
  // Hoplite: sturdy square pillar + raised crest cap + diagonal spear + monochrome team shield
  sp = makeSprite(38, 46, 17, 37, (c, ghost) => {
   const { box } = isoHelpers(c, hue, ghost)
   box(-5.2, -5.2, 0, 10.4, 10.4, 19)
   box(-3.6, -3.6, 19, 7.2, 7.2, 3.6)
   drawUnitWeapon(c, 'infantry', hue, ghost)
  })
 } else if (kind === 'ranged') {
  // Toxotes: smooth cylinder body + smaller centered cylinder head + wooden bow & nocked arrow
  const r = 5.2, h = 18, rHead = 3.5, hHead = 4.4
  sp = makeSprite(38, 36, 14, 29, (c, ghost) => {
   drawCylinder(c, hue, ghost, 0, r, h)
   drawCylinder(c, hue, ghost, -h, rHead, hHead)
   drawUnitWeapon(c, 'ranged', hue, ghost)
  })
 } else if (kind === 'cavalry') {
  // Hippeus (Cavalry): elongated block body + centered upper rider block + angled lance
  sp = makeSprite(46, 40, 19, 30, (c, ghost) => {
   const { box } = isoHelpers(c, hue, ghost)
   box(-8, -4.5, 0, 16, 9, 12.5)
   box(-4.3, -3.8, 12.5, 8.6, 7.6, 7.5)
   drawUnitWeapon(c, 'cavalry', hue, ghost)
  })
 } else {
  // Colossus (Heroic Age Myth Unit): towering golden-trimmed geometric titan with war-hammer!
  sp = makeSprite(54, 64, 26, 52, (c, ghost) => {
   const team = isoHelpers(c, hue, ghost)
   const gold = isoHelpers(c, 44, ghost)
   // Heavy base torso & legs
   team.box(-7.5, -7.5, 0, 15, 15, 14)
   // Broad armored shoulders (wider upper chest)
   team.box(-9.5, -7.5, 14, 19, 15, 12)
   // Golden chest plate / shoulder pauldrons & helm crown
   gold.box(-10.5, -6, 20, 4, 12, 6.5)
   gold.box(6.5, -6, 20, 4, 12, 6.5)
   team.box(-5.2, -5.2, 26, 10.4, 10.4, 7.5)
   gold.box(-3.6, -3.6, 33.5, 7.2, 7.2, 3.2)
   // Massive golden war-hammer on right flank
   const outline = ghost ? `hsla(${hue} 76% 78% / 0.6)` : '#231c15'
   c.save(); c.lineJoin = 'round'; c.lineCap = 'round'
   c.strokeStyle = outline; c.lineWidth = ghost ? 1.2 : 3.6
   c.beginPath(); c.moveTo(11, -5); c.lineTo(15.5, -34); c.stroke()
   if (!ghost) {
    c.strokeStyle = '#7a4b21'; c.lineWidth = 2.1
    c.beginPath(); c.moveTo(11, -5); c.lineTo(15.5, -34); c.stroke()
   }
   c.fillStyle = ghost ? `hsla(44 70% 74% / 0.16)` : '#f0c451'
   c.strokeStyle = outline; c.lineWidth = 1.1
   c.save(); c.translate(15.5, -34.5); c.rotate(0.16)
   c.fillRect(-5.5, -3.5, 11, 6.5); c.strokeRect(-5.5, -3.5, 11, 6.5)
   c.restore(); c.restore()
  })
 }

 unitCache.set(key, sp)
 return sp
}

// Backwards-compatible alias for villager cylinder
export const villagerCylinder = (hue: number) => unitSprite('villager', hue)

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
 const cutY = sp.botY - (sp.botY - sp.topY) * clamped
 ctx.save()
 ctx.beginPath()
 ctx.rect(dx, dy + cutY, sp.w, sp.h - cutY)
 ctx.clip()
 if (pulse) ctx.filter = 'brightness(1.25)'
 else if (flash) ctx.filter = 'brightness(1.45)'
 ctx.drawImage(sp.image, dx, dy, sp.w, sp.h)
 ctx.restore()
}
