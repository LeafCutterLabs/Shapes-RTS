const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const PORT = Number(process.env.PORT || 8788)
const TURN_MS = 80

const staticFiles = {
 '/': ['index.html', 'text/html; charset=utf-8'],
 '/index.html': ['index.html', 'text/html; charset=utf-8'],
 '/world.js': ['world.js', 'text/javascript; charset=utf-8'],
 '/walk.webp': ['../../media/sprites/walk.webp', 'image/webp'],
 '/atlas.png': ['../../media/world/atlas.png', 'image/png']
}

const TEAM_NAMES = ['Blue', 'Red', 'Gold', 'Purple', 'Teal', 'Orange', 'Pink', 'Green']

function getLanIps() {
 const out = []
 for (const infos of Object.values(os.networkInterfaces())) {
  for (const info of infos || []) {
   if (info.family === 'IPv4' && !info.internal) out.push(info.address)
  }
 }
 return out
}

const rooms = new Map()
let nextPid = 1

function getRoom(roomId) {
 const key = String(roomId || 'main').slice(0, 32)
 let r = rooms.get(key)
 if (!r) {
  r = {
   id: key,
   state: 'lobby', // 'lobby' | 'playing'
   mode: 'ffa',    // 'ffa' | 'coop'
   mapName: 'twin_shores', // 'twin_shores' | 'olive_bay' | 'custom'
   aiLevel: 'normal', // 'easy' | 'normal'
   hostPid: null,
   seats: [
    { team: 0, kind: 'empty', pid: null, name: '' },
    { team: 1, kind: 'empty', pid: null, name: '' },
    { team: 2, kind: 'empty', pid: null, name: '' },
    { team: 3, kind: 'empty', pid: null, name: '' }
   ],
   clients: new Map(), // pid -> { res, name }
   tick: 0,
   pendingCmds: [],
   match: null,
   timer: null
  }
  rooms.set(key, r)
 }
 return r
}

function lobbySnapshot(r) {
 return {
  room: r.id,
  state: r.state,
  mode: r.mode,
  mapName: r.mapName,
  aiLevel: r.aiLevel,
  hostPid: r.hostPid,
  seats: r.seats.map(s => ({ ...s })),
  lanUrls: getLanIps().map(ip => `http://${ip}:${PORT}`)
 }
}

function broadcast(r, payload) {
 const msg = `data: ${JSON.stringify(payload)}\n\n`
 for (const [pid, client] of r.clients.entries()) {
  try { client.res.write(msg) }
  catch { disconnectClient(r, pid) }
 }
}

function ensureHost(r) {
 if (r.hostPid && r.seats.some(s => s.kind === 'human' && s.pid === r.hostPid)) return
 const first = r.seats.find(s => s.kind === 'human')
 r.hostPid = first ? first.pid : null
}

function stopMatchLoop(r) {
 if (r.timer) { clearInterval(r.timer); r.timer = null }
 r.state = 'lobby'
 r.tick = 0
 r.pendingCmds = []
 r.match = null
}

function disconnectClient(r, pid) {
 const client = r.clients.get(pid)
 if (!client) return
 r.clients.delete(pid)
 try { client.res.end() } catch { }
 for (const s of r.seats) {
  if (s.pid === pid) {
   s.kind = 'empty'; s.pid = null; s.name = ''
  }
 }
 ensureHost(r)
 const anyHumans = r.seats.some(s => s.kind === 'human')
 if (!anyHumans && r.state === 'playing') stopMatchLoop(r)
 broadcast(r, { type: 'lobby', lobby: lobbySnapshot(r) })
}

function readJson(req) {
 return new Promise((resolve, reject) => {
  let body = ''
  req.on('data', chunk => {
   body += chunk
   if (body.length > 500000) { reject(new Error('Too large')); req.destroy() }
  })
  req.on('end', () => {
   try { resolve(body ? JSON.parse(body) : {}) }
   catch (e) { reject(e) }
  })
  req.on('error', reject)
 })
}

function sendJson(res, status, data) {
 res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
 res.end(JSON.stringify(data))
}

const server = http.createServer(async (req, res) => {
 const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
 const pathname = u.pathname

 // Static files
 const file = staticFiles[pathname]
 if (req.method === 'GET' && Array.isArray(file)) {
  fs.readFile(path.join(__dirname, file[0]), (e, data) => {
   res.writeHead(e ? 500 : 200, { 'Content-Type': file[1], 'Cache-Control': 'no-store' })
   res.end(e ? 'Run npm.cmd run build' : data)
  })
  return
 }

 // Server-Sent Events stream for real-time lobby & turn sync
 if (req.method === 'GET' && pathname === '/events') {
  const roomId = u.searchParams.get('room') || 'main'
  const pid = u.searchParams.get('pid') || ''
  const r = getRoom(roomId)
  if (!pid) { res.writeHead(400); return res.end('Missing pid') }

  res.writeHead(200, {
   'Content-Type': 'text/event-stream; charset=utf-8',
   'Cache-Control': 'no-cache, no-transform',
   'Connection': 'keep-alive',
   'X-Accel-Buffering': 'no'
  })
  res.write(': connected\n\n')
  r.clients.set(pid, { res })
  res.write(`data: ${JSON.stringify({ type: 'lobby', lobby: lobbySnapshot(r) })}\n\n`)
  if (r.state === 'playing' && r.match) {
   res.write(`data: ${JSON.stringify({ type: 'start', match: r.match })}\n\n`)
  }
  req.on('close', () => disconnectClient(r, pid))
  return
 }

 // API routes
 if (req.method === 'GET' && pathname === '/api/info') {
  return sendJson(res, 200, { lanUrls: getLanIps().map(ip => `http://${ip}:${PORT}`) })
 }

 if (req.method === 'POST' && pathname === '/api/join') {
  try {
   const body = await readJson(req)
   const r = getRoom(body.room)
   const pid = 'p' + (nextPid++)
   const cleanName = String(body.name || '').trim().slice(0, 18) || `Player ${pid.slice(1)}`
   // Assign first open seat (prefer empty, then replace AI if lobby is open)
   let seat = r.seats.find(s => s.kind === 'empty')
   if (!seat && r.state === 'lobby') seat = r.seats.find(s => s.kind === 'ai')
   if (!seat) return sendJson(res, 409, { error: 'Lobby is full.' })
   seat.kind = 'human'; seat.pid = pid; seat.name = cleanName
   ensureHost(r)
   broadcast(r, { type: 'lobby', lobby: lobbySnapshot(r) })
   return sendJson(res, 200, { pid, team: seat.team, lobby: lobbySnapshot(r) })
  } catch (e) { return sendJson(res, 400, { error: e.message }) }
 }

 if (req.method === 'POST' && pathname === '/api/leave') {
  try {
   const body = await readJson(req)
   const r = getRoom(body.room)
   if (body.pid) disconnectClient(r, String(body.pid))
   return sendJson(res, 200, { ok: true })
  } catch (e) { return sendJson(res, 400, { error: e.message }) }
 }

 if (req.method === 'POST' && pathname === '/api/lobby') {
  try {
   const body = await readJson(req)
   const r = getRoom(body.room)
   const pid = String(body.pid || '')
   const mySeat = r.seats.find(s => s.pid === pid)
   if (!mySeat) return sendJson(res, 403, { error: 'Not in lobby' })

   if (body.action === 'name' && typeof body.name === 'string') {
    mySeat.name = body.name.trim().slice(0, 18) || TEAM_NAMES[mySeat.team]
   } else if (body.action === 'pickSeat' && Number.isInteger(body.team)) {
    const target = r.seats[body.team]
    if (target && target.kind !== 'human' && r.state === 'lobby') {
     mySeat.kind = 'empty'; mySeat.pid = null
     const nm = mySeat.name; mySeat.name = ''
     target.kind = 'human'; target.pid = pid; target.name = nm
    }
   } else if (r.hostPid === pid) {
    if (body.action === 'toggleAI' && Number.isInteger(body.team) && r.state === 'lobby') {
     const target = r.seats[body.team]
     if (target && target.kind !== 'human') {
      target.kind = target.kind === 'ai' ? 'empty' : 'ai'
      target.name = target.kind === 'ai' ? `${TEAM_NAMES[target.team]} AI` : ''
     }
    } else if (body.action === 'mode' && (body.mode === 'ffa' || body.mode === 'coop')) {
     r.mode = body.mode
    } else if (body.action === 'map' && ['twin_shores', 'olive_bay', 'custom', 'oasis', 'watering_hole', 'mediterranean', 'highland', 'alfheim', 'acropolis', 'savannah', 'marsh', 'jotunheim', 'valley_of_kings'].includes(body.mapName)) {
     const capacity = body.mapName === 'custom' && body.players === 8 ? 8 : 4
     if (r.seats.slice(capacity).some(s => s.kind === 'human')) {
      return sendJson(res, 409, { error: 'Move players into the first four seats before switching maps.' })
     }
     r.seats.length = Math.min(r.seats.length, capacity)
     while (r.seats.length < capacity) r.seats.push({ team: r.seats.length, kind: 'empty', pid: null, name: '' })
     r.mapName = body.mapName
    } else if (body.action === 'level' && ['easy', 'normal'].includes(body.aiLevel)) {
     r.aiLevel = body.aiLevel
    } else if (body.action === 'resetLobby') {
     stopMatchLoop(r)
     broadcast(r, { type: 'lobby', lobby: lobbySnapshot(r) })
     return sendJson(res, 200, { ok: true })
    }
   }
   broadcast(r, { type: 'lobby', lobby: lobbySnapshot(r) })
   return sendJson(res, 200, { ok: true, lobby: lobbySnapshot(r) })
  } catch (e) { return sendJson(res, 400, { error: e.message }) }
 }

 if (req.method === 'POST' && pathname === '/api/start') {
  try {
   const body = await readJson(req)
   const r = getRoom(body.room)
   const pid = String(body.pid || '')
   if (r.hostPid !== pid) return sendJson(res, 403, { error: 'Only the host can start the match.' })
   const activeSeats = r.seats.filter(s => s.kind !== 'empty')
   if (activeSeats.length < 2) {
    // Auto-add an AI opponent in the first empty seat so even 1 human testing multiplayer can start cleanly!
    const open = r.seats.find(s => s.kind === 'empty')
    if (open) { open.kind = 'ai'; open.name = `${TEAM_NAMES[open.team]} AI` }
   }
   stopMatchLoop(r)
   r.state = 'playing'
   r.tick = 0
   r.pendingCmds = []
   const seatsCopy = r.seats.map(s => ({
    team: s.team,
    kind: s.kind,
    pid: s.pid,
    name: s.name || TEAM_NAMES[s.team],
    allyGroup: r.mode === 'coop' ? (s.kind === 'human' ? 0 : 1) : s.team
   }))
   r.match = {
    seed: Math.floor(Math.random() * 2147483646) + 1,
    mode: r.mode,
    mapName: r.mapName,
    aiLevel: r.aiLevel,
    customLayout: r.mapName === 'custom' ? body.customLayout || null : null,
    turnMs: TURN_MS,
    seats: seatsCopy
   }
   broadcast(r, { type: 'start', match: r.match })
   r.timer = setInterval(() => {
    r.tick++
    const cmds = r.pendingCmds
    r.pendingCmds = []
    broadcast(r, { type: 'turn', tick: r.tick, cmds })
   }, TURN_MS)
   return sendJson(res, 200, { ok: true, match: r.match })
  } catch (e) { return sendJson(res, 400, { error: e.message }) }
 }

 if (req.method === 'POST' && pathname === '/api/cmd') {
  try {
   const body = await readJson(req)
   const r = getRoom(body.room)
   const pid = String(body.pid || '')
   const seat = r.seats.find(s => s.pid === pid)
   if (!seat || r.state !== 'playing' || !body.cmd) return sendJson(res, 400, { error: 'Not in active match' })
   // Stamp authoritative team from player's seat so nobody can command another player's units!
   const cmd = { ...body.cmd, team: seat.team }
   r.pendingCmds.push(cmd)
   return sendJson(res, 200, { ok: true })
  } catch (e) { return sendJson(res, 400, { error: e.message }) }
 }

 res.writeHead(404)
 res.end('Not found')
})

// Keepalive comment every 15s for Safari / mobile SSE stability
setInterval(() => {
 for (const r of rooms.values()) {
  for (const [pid, client] of r.clients.entries()) {
   try { client.res.write(': ping\n\n') }
   catch { disconnectClient(r, pid) }
  }
 }
}, 15000)

server.listen(PORT, '0.0.0.0', () => {
 console.log(`Olive Bay LAN server listening on http://localhost:${PORT}`)
 for (const ip of getLanIps()) console.log(`  LAN / iPad: http://${ip}:${PORT}`)
})
