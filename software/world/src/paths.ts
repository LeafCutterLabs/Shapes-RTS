// Where units can walk, and how they get there.
// Passable cells and connected regions are cached per team until the map changes, so asking for an
// unreachable target is instant instead of flooding the whole map.
import { item, T, TEAMS, WATER } from './config'
import type { Team } from './config'
import { cell, capacity, count, idx, N, px, py, toGridX, toGridY, valid, X, Y } from './grid'
import { MAX_STEP } from './maps'
import { game, isAlly, isTree, objs, occ, townCenter, units } from './state'
import type { Herd, Unit, WorldObj } from './state'

// ---------------------------------------------------------------- Passability
// Gatehouse archway: the center 3 cells are passable for the owner and allies.
function isGateArch(o: WorldObj, i: number, team: Team) {
 if (o.type !== T.GATE || o.site || !isAlly(o.team, team)) return false
 if (o.axis === 0) return X(i) > o.x && X(i) < o.x + o.w - 1
 return Y(i) > o.y && Y(i) < o.y + o.h - 1
}

interface Nav { passVersion: number; regionVersion: number; pass: Uint8Array; region: Int32Array }
const navs: Nav[] = TEAMS.map(() => ({ passVersion: -1, regionVersion: -1, pass: new Uint8Array(capacity), region: new Int32Array(capacity) }))

function passable(team: Team) {
 const nav = navs[team]
 if (nav.passVersion !== game.mapVersion) {
  nav.passVersion = game.mapVersion
  for (let i = 0; i < count; i++) {
   const oid = occ[i]
   nav.pass[i] = game.terrain[i] < WATER && (oid < 0 || isGateArch(objs.get(oid)!, i, team)) ? 1 : 0
  }
 }
 return nav.pass
}

const canStep = (i: number, j: number) => !game.heights || Math.abs(game.heights[i] - game.heights[j]) <= MAX_STEP

/** Labels each passable cell with the id of its connected region; 0 = blocked. */
function regions(team: Team) {
 const nav = navs[team]
 if (nav.regionVersion !== game.mapVersion) {
  nav.regionVersion = game.mapVersion
  const pass = passable(team), region = nav.region.fill(0)
  let label = 0
  for (let s = 0; s < count; s++) {
   if (!pass[s] || region[s]) continue
   region[s] = ++label
   let tail = 0
   queue[tail++] = s
   for (let n = 0; n < tail; n++) {
    const i = queue[n], x = i % N
    if (x > 0 && pass[i - 1] && !region[i - 1] && canStep(i, i - 1)) { region[i - 1] = label; queue[tail++] = i - 1 }
    if (x + 1 < N && pass[i + 1] && !region[i + 1] && canStep(i, i + 1)) { region[i + 1] = label; queue[tail++] = i + 1 }
    if (i >= N && pass[i - N] && !region[i - N] && canStep(i, i - N)) { region[i - N] = label; queue[tail++] = i - N }
    if (i + N < count && pass[i + N] && !region[i + N] && canStep(i, i + N)) { region[i + N] = label; queue[tail++] = i + N }
   }
  }
 }
 return nav.region
}

export const walkable = (i: number, team: Team) => i >= 0 && i < count && passable(team)[i] === 1
export const canWalkBetween = (from: number, to: number, team: Team) => from >= 0 && to >= 0 && connected(from, to, team)

/** A unit standing on a blocked cell (say, a new building) can still step off it. */
function connected(from: number, to: number, team: Team) {
 const r = regions(team), want = r[to]
 if (!want) return false
 if (r[from]) return r[from] === want
 const x = from % N
 return (x > 0 && r[from - 1] === want) || (x + 1 < N && r[from + 1] === want) || (from >= N && r[from - N] === want) || (from + N < count && r[from + N] === want)
}

// ---------------------------------------------------------------- Breadth-first search
// Shared scratch buffers. `seen[i] === stamp` means visited by the current search.
const queue = new Int32Array(capacity), prev = new Int32Array(capacity)
const seen = new Int32Array(capacity), goal = new Int32Array(capacity)
let stamp = 0

/** Shortest route to the nearest cell marked in `goal` with the current stamp. Assumes one is reachable. */
function search(from: number, team: Team): number[] | null {
 if (goal[from] === stamp) return []
 const pass = passable(team)
 let tail = 0, found = -1
 const visit = (j: number, i: number) => {
  if (seen[j] === stamp || !pass[j] || !canStep(i, j)) return false
  seen[j] = stamp; prev[j] = i; queue[tail++] = j
  if (goal[j] !== stamp) return false
  found = j
  return true
 }
 queue[tail++] = from; seen[from] = stamp
 for (let n = 0; n < tail; n++) {
  const i = queue[n], x = i % N
  if ((x > 0 && visit(i - 1, i)) || (x + 1 < N && visit(i + 1, i)) || (i >= N && visit(i - N, i)) || (i + N < count && visit(i + N, i))) break
 }
 if (found < 0) return null
 const route: number[] = []
 for (let i = found; i !== from; i = prev[i]) route.push(i)
 return route.reverse()
}

export function pathToCell(from: number, to: number, team: Team): number[] | null {
 if (from < 0 || !walkable(to, team)) return null
 if (from === to) return []
 if (!connected(from, to, team)) return null
 goal[to] = ++stamp
 return search(from, team)
}

/** Walkable cells touching an object's sides (walks only the 4 perimeter edges, zero duplicates). */
export function borderCells(o: WorldObj, team: Team): number[] {
 const pass = passable(team), out: number[] = []
 const x0 = o.x, x1 = o.x + o.w - 1, y0 = o.y, y1 = o.y + o.h - 1
 if (y0 > 0) {
  const row = (y0 - 1) * N
  for (let x = x0; x <= x1; x++) if (pass[row + x]) out.push(row + x)
 }
 if (y1 + 1 < N) {
  const row = (y1 + 1) * N
  for (let x = x0; x <= x1; x++) if (pass[row + x]) out.push(row + x)
 }
 if (x0 > 0) {
  for (let y = y0; y <= y1; y++) { const i = y * N + x0 - 1; if (pass[i]) out.push(i) }
 }
 if (x1 + 1 < N) {
  for (let y = y0; y <= y1; y++) { const i = y * N + x1 + 1; if (pass[i]) out.push(i) }
 }
 return out
}

export function canReach(from: number, o: WorldObj, team: Team) {
 return from >= 0 && borderCells(o, team).some(b => b === from || connected(from, b, team))
}

export function pathToObj(from: number, o: WorldObj, team: Team): number[] | null {
 if (from < 0) return null
 const targets = borderCells(o, team)
 if (!targets.some(b => b === from || connected(from, b, team))) return null
 stamp++
 for (const b of targets) goal[b] = stamp
 return search(from, team)
}

// ---------------------------------------------------------------- Sending units
export const cellOf = (u: Unit) => cell(u.x, u.y)

function assignRoute(u: Unit, p: number[]) {
 if (!p.length) p.push(cellOf(u))
 // Each unit stops at its own small offset so groups don't stack on one pixel.
 const end = p[p.length - 1], angle = u.id * 2.4, r = 3 + 1.5 * (u.id % 3)
 u.dx = Math.cos(angle) * r; u.dy = Math.sin(angle) * r * 0.55
 if (cell(px(end) + u.dx, py(end) + u.dy) !== end) { u.dx *= 0.5; u.dy *= 0.5 }
 u.route = p; u.time = 0
}

export function goCell(u: Unit, to: number) {
 const p = pathToCell(cellOf(u), to, u.team)
 if (p) assignRoute(u, p)
 return !!p
}

export function goHerdCell(h: Herd, to: number) {
 const team: Team = h.owner !== -1 ? h.owner : 0
 const p = pathToCell(cell(h.x, h.y), to, team)
 if (!p) return false
 if (!p.length) p.push(cell(h.x, h.y))
 const end = p[p.length - 1], angle = h.id * 2.1, r = 2.6 + (h.id % 3)
 h.dx = Math.cos(angle) * r; h.dy = Math.sin(angle) * r * 0.55
 if (cell(px(end) + h.dx, py(end) + h.dy) !== end) { h.dx *= 0.5; h.dy *= 0.5 }
 h.route = p
 return true
}

// Stamped crowd buffer: O(1) clear instead of filling all `capacity` entries on every path call.
const crowd = new Uint16Array(capacity), crowdMark = new Int32Array(capacity)
let crowdStamp = 0
function fillCrowd(skip: Unit) {
 const st = ++crowdStamp
 for (let k = 0; k < units.length; k++) {
  const v = units[k]
  if (v === skip) continue
  const c = v.route.length ? v.route[v.route.length - 1] : cellOf(v)
  if (c < 0) continue
  if (crowdMark[c] !== st) { crowdMark[c] = st; crowd[c] = 1 } else crowd[c]++
 }
 return st
}
const crowdAt = (c: number, st: number) => crowdMark[c] === st ? crowd[c] : 0

/** Picks the nearest uncrowded walkable cell around `ci` so units rallying to a spot spread out cleanly. */
export function rallySpot(u: Unit, ci: number): number {
 if (ci < 0) return ci
 const from = cellOf(u)
 if (from < 0) return ci
 const st = fillCrowd(u)
 const gx = X(ci), gy = Y(ci)
 let best = ci, bestScore = Infinity
 for (let r = 0; r <= 6; r++) {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
   if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !valid(gx + dx, gy + dy)) continue
   const i = idx(gx + dx, gy + dy)
   if (!walkable(i, u.team) || (i !== from && !connected(from, i, u.team))) continue
   const score = crowdAt(i, st) * 100 + Math.sqrt(dx * dx + dy * dy)
   if (score < bestScore) { bestScore = score; best = i }
  }
  if (bestScore < 100) break // found an empty cell in this ring
 }
 return best
}

/** Walks to the side of an object, preferring near and uncrowded spots. */
export function goObj(u: Unit, o: WorldObj) {
 const from = cellOf(u), borders = borderCells(o, u.team)
 if (!borders.length || from < 0) return false
 const st = fillCrowd(u)
 const fx = X(from), fy = Y(from)
 const ranked = borders.map(i => {
  const dx = X(i) - fx, dy = Y(i) - fy
  return { i, score: Math.sqrt(dx * dx + dy * dy) + crowdAt(i, st) * 2.8 }
 }).sort((a, b) => a.score - b.score)
 for (const { i } of ranked.slice(0, 6)) {
  const p = pathToCell(from, i, u.team)
  if (p) { assignRoute(u, p); return true }
 }
 const p = pathToObj(from, o, u.team)
 if (p) assignRoute(u, p)
 return !!p
}

/** Finds a new way if something newly built cuts the unit's route. */
export function repairRoute(u: Unit) {
 if (!u.route.length || u.route.every(c => walkable(c, u.team))) return
 const end = u.route[u.route.length - 1], r = pathToCell(cellOf(u), end, u.team)
 u.route = r ? (r.length ? r : [end]) : []
}

/** Moves units out from under a newly placed building. */
export function stepUnitsOff(o: WorldObj) {
 const exits = borderCells(o, o.team)
 if (!exits.length) return
 for (const u of units) {
  const c = cellOf(u)
  if (c < 0 || occ[c] !== o.id) continue
  let best = exits[0], bestD = Infinity
  for (const e of exits) {
   const d = Math.hypot(px(e) - u.x, py(e) - u.y)
   if (d < bestD) { bestD = d; best = e }
  }
  u.x = px(best); u.y = py(best); u.i = best
 }
}

/** True if a unit can walk the straight line without clipping a corner. */
export function clearLine(x: number, y: number, tx: number, ty: number, team: Team) {
 const pass = passable(team), heights = game.heights
 const ddx = tx - x, ddy = ty - y
 const steps = Math.ceil(Math.sqrt(ddx * ddx + ddy * ddy) / 3)
 if (steps <= 0) return true
 let last = heights ? cell(x, y) : 0
 const invSteps = 1 / steps
 for (let k = 1; k <= steps; k++) {
  const f = k * invSteps, a = x + ddx * f, b = y + ddy * f
  if (heights) {
   const next = cell(a, b)
   if (next < 0 || last < 0 || Math.abs(heights[last] - heights[next]) > MAX_STEP) return false
   last = next
  }
  let gx = Math.round(toGridX(a - 2, b)), gy = Math.round(toGridY(a - 2, b))
  if (gx < 0 || gx >= N || gy < 0 || gy >= N || pass[gy * N + gx] !== 1) return false
  gx = Math.round(toGridX(a + 2, b)); gy = Math.round(toGridY(a + 2, b))
  if (gx < 0 || gx >= N || gy < 0 || gy >= N || pass[gy * N + gx] !== 1) return false
  gx = Math.round(toGridX(a, b - 1.2)); gy = Math.round(toGridY(a, b - 1.2))
  if (gx < 0 || gx >= N || gy < 0 || gy >= N || pass[gy * N + gx] !== 1) return false
  gx = Math.round(toGridX(a, b + 1.2)); gy = Math.round(toGridY(a, b + 1.2))
  if (gx < 0 || gx >= N || gy < 0 || gy >= N || pass[gy * N + gx] !== 1) return false
 }
 return true
}

// ---------------------------------------------------------------- Gathering
/** Best reachable tree near `anchor`: close, not crowded, and not a long walk. */
export function forestEdge(w: Unit, anchor: number): WorldObj | null {
 const start = cellOf(w)
 if (start < 0 || anchor < 0) return null
 const pass = passable(w.team)
 const ax = X(anchor), ay = Y(anchor), sx = X(start), sy = Y(start)
 let best: WorldObj | null = null, bestScore = Infinity
 let tail = 0
 stamp++
 queue[tail++] = start; seen[start] = stamp
 const visit = (k: number, from: number) => {
  if (seen[k] === stamp || !canStep(from, k)) return
  seen[k] = stamp
  if (pass[k]) { queue[tail++] = k; return }
  const o = objs.get(occ[k])
  if (!isTree(o) || o.site || o.growing) return
  const dist = Math.hypot(o.x - ax, o.y - ay)
  if (dist > 12) return
  let load = 0
  for (const v of units) if (v !== w && v.goalObj === o.id) load++
  const score = dist + load * 0.65 + Math.hypot(o.x - sx, o.y - sy) * 0.14
  if (score < bestScore) { bestScore = score; best = o }
 }
 for (let n = 0; n < tail; n++) {
  const i = queue[n], x = i % N
  if (x > 0) visit(i - 1, i)
  if (x + 1 < N) visit(i + 1, i)
  if (i >= N) visit(i - N, i)
  if (i + N < count) visit(i + N, i)
 }
 return best
}

/** Sends a villager to a resource. Wood picks the best tree near the one that was asked for. */
export function sendToGather(u: Unit, o: WorldObj) {
 const wood = item[o.type] === 'Wood', anchor = idx(o.x, o.y)
 const target = wood ? forestEdge(u, anchor) : o
 if (!target || !goObj(u, target)) return false
 u.goalObj = target.id; u.goalAnchor = wood ? anchor : -1
 return true
}

/** Where villagers must be able to walk home to. */
export function homeCell(team: Team, fallback: Unit) {
 const tc = townCenter(team)
 return (tc && borderCells(tc, team)[0]) ?? cellOf(fallback)
}
