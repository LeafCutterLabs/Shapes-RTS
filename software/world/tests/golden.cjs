// Golden-master regression check: proves a refactor did not change the game.
//
//   npm run golden             compare the working tree against HEAD
//   npm run golden -- <ref>    compare the working tree against another commit
//   ONLY=Solo npm run golden   play only the scenarios whose name contains the text
//
// Both builds play the same scripted matches with a fake clock, seeded Math.random and a fake LAN
// server. Every unit, building, stockpile and canvas pixel must match exactly. Intentional gameplay,
// balance or art changes WILL fail this check; it is for changes that should be invisible.
const { chromium } = require('playwright-core'), assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const esbuild = require('esbuild')

const root = path.join(__dirname, '..')
const ref = process.argv[2] || 'HEAD'
const bundle = entry => esbuild.buildSync({ entryPoints: [entry], bundle: true, write: false }).outputFiles[0].text

function bundleRef() {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rts-golden-'))
 try {
  const list = execFileSync('git', ['ls-tree', '-r', '--name-only', ref, '.'], { cwd: root, encoding: 'utf8' })
  for (const f of list.split('\n').filter(f => f.endsWith('.ts'))) {
   fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true })
   fs.writeFileSync(path.join(dir, f), execFileSync('git', ['show', `${ref}:./${f}`], { cwd: root }))
  }
  const entry = ['main.ts', 'src/main.ts'].map(f => path.join(dir, f)).find(f => fs.existsSync(f))
  return bundle(entry)
 } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

// Runs inside the page before the game loads.
function installFakes() {
 const seeded = s => () => {
  s = (s + 0x6d2b79f5) >>> 0
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
 }
 const realNow = performance.now.bind(performance)
 let clock = 0, frame = null, stream = null
 Math.random = seeded(99)
 performance.now = () => clock
 window.requestAnimationFrame = cb => { frame = cb; return 1 }
 window.confirm = () => true
 try { localStorage.clear(); localStorage.oliveBayMute = '1' } catch { }
 const lobby = { room: 'main', state: 'lobby', mode: 'ffa', mapName: 'twin_shores', hostPid: 'p1', seats: [], lanUrls: [] }
 window.fetch = async () => ({ ok: true, json: async () => ({ pid: 'p1', lobby }) })
 window.EventSource = class { constructor() { stream = this } close() { } }

 const state = () => {
  const b = window.__oliveBay
  return JSON.stringify({
   units: b.units.map(({ shown, ...u }) => u), objects: b.objects, stocks: b.allStocks, over: b.gameOver, waves: b.aiWaves, timers: b.aiTimers,
   pop: b.pop, counts: b.villagerCounts, age: b.age, gp: b.gpCooldown, hud: document.getElementById('stats').textContent
  })
 }
 const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }
 const pixels = () => {
  const c = document.querySelector('canvas'), d = new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer)
  let h = 2166136261
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619)
  return h >>> 0
 }
 const send = msg => stream.onmessage({ data: JSON.stringify(msg) })
 const median = a => a.slice().sort((x, y) => x - y)

 window.golden = {
  send,
  // Advance `n` frames and log a fingerprint every `every` frames.
  run({ n, dt = 1000 / 30, every, onFrame }) {
   const log = [], times = []
   for (let i = 1; i <= n; i++) {
    clock += dt
    const t0 = realNow()
    if (onFrame) onFrame(i)
    const t1 = realNow()
    const cb = frame; cb(clock)
    const t2 = realNow()
    times.push([t1 - t0, t2 - t1])
    if (i % every === 0) {
     // One zero-length frame lets HUD updates settle before reading them.
     clock += 200; frame(clock - 0)
     const s = state()
     log.push({ at: i, hash: hash(s), px: pixels(), units: window.__oliveBay.units.length, state: i === n || window.golden.verbose ? s : undefined })
    }
   }
   const sorted = k => median(times.map(t => t[k]))
   const stat = a => ({ mean: a.reduce((x, y) => x + y, 0) / a.length, p99: a[Math.floor(a.length * 0.99)], max: a.at(-1) })
   return { log, sim: stat(sorted(0)), frame: stat(sorted(1)) }
  },
  // Two scripted human teams that exercise every command in the protocol, derived only from game state.
  script() {
   const rnd = seeded(4242), pick = a => a[Math.floor(rnd() * a.length)]
   const CELL = 17, N = 72
   const at = (x, y) => ({ ci: y * N + x, wx: (x - y) * CELL, wy: (x + y - N) * CELL / 2 })
   return tick => {
    const cmds = []
    if (tick % 12 === 1) {
     const b = window.__oliveBay, units = b.units, objs = b.objects
     for (const team of [0, 1]) {
      const mine = units.filter(u => u.team === team), vils = mine.filter(u => u.kind === 'villager'), army = mine.filter(u => u.kind !== 'villager')
      const tc = objs.find(o => o.team === team && o.type === 4)
      if (!tc || !vils.length) continue
      const near = o => Math.hypot(o.x - tc.x, o.y - tc.y)
      const some = (list, k) => Array.from({ length: k }, () => pick(list)?.id).filter(Boolean)
      const res = objs.filter(o => [6, 7, 8, 9, 10].includes(o.type) && near(o) < 26 && (o.type !== 6 || o.team === team))
      const own = objs.filter(o => o.team === team && [4, 5, 6, 11, 12, 13, 14, 15].includes(o.type))
      const foes = objs.filter(o => o.team !== team && [4, 5, 6, 11, 12, 13, 14, 15].includes(o.type))
      const spot = at(tc.x + Math.floor(rnd() * 30) - 13, tc.y + Math.floor(rnd() * 30) - 13)
      const barracks = objs.find(o => o.team === team && o.type === 14 && !o.site)
      const step = Math.floor(tick / 12)
      if (step < 4 || step % 3 === 0) for (const t of [6, 10, 7, 9]) {
       const r = pick(res.filter(o => o.type === t)); if (r) cmds.push({ t: 'gather', team, ids: some(vils, 3), objId: r.id })
      }
      if (step % 4 === 1) cmds.push({ t: 'build', team, ids: some(vils, 3), planType: own.some(o => o.type === 6) ? pick(barracks ? [5, 5, 6, 11, 15] : [14, 5]) : 6, cell: spot.ci, axis: 0 })
      if (step % 9 === 2) {
       const x = tc.x - 4 + Math.floor(rnd() * 8), y = tc.y - 6
       cmds.push({ t: 'wallLine', team, ids: some(vils, 2), cells: [0, 1, 2, 3, 4, 5, 6].map(k => y * N + x + k) })
      }
      const wall = objs.find(o => o.team === team && o.type === 13 && [1, 2, 3, 4].every(k => objs.some(p => p.team === team && p.type === 13 && p.y === o.y && p.x === o.x + k)))
      if (wall && step % 5 === 0) cmds.push({ t: 'build', team, ids: some(vils, 2), planType: 12, cell: wall.y * N + wall.x + 2, axis: 0 })
      if (step % 2 === 0) cmds.push({ t: 'train', team, objId: tc.id, kind: step % 6 === 0 ? 'myth' : 'villager' })
      if (barracks && step % 2) cmds.push({ t: 'train', team, objId: barracks.id, kind: pick(['infantry', 'ranged', 'cavalry']) })
      if (step % 17 === 4) cmds.push({ t: 'toggleAuto', team, objId: tc.id, kind: 'villager' })
      if (barracks && step % 19 === 5) cmds.push({ t: 'toggleAuto', team, objId: barracks.id, kind: pick(['infantry', 'ranged', 'cavalry']) })
      if (step % 11 === 3) { const r = pick(res); if (r) cmds.push({ t: 'rally', team, objId: tc.id, x: (r.x - r.y) * CELL, y: (r.x + r.y - N) * CELL / 2, targetObjId: r.id }) }
      if (barracks && step % 13 === 3) cmds.push({ t: 'rally', team, objId: barracks.id, x: spot.wx, y: spot.wy })
      if (step % 6 === 5) cmds.push({ t: 'ageUp', team, objId: tc.id })
      const site = own.find(o => o.site), hurt = own.find(o => !o.site && o.hp < o.maxHp)
      if (site && step % 3 === 2) cmds.push({ t: 'resume', team, ids: some(vils, 2), objId: site.id })
      if (hurt && step % 3 === 1) cmds.push({ t: 'repair', team, ids: some(vils, 2), objId: hurt.id })
      if (step % 5 === 3) cmds.push({ t: 'dropOff', team, ids: some(vils, 4), objId: tc.id })
      if (step % 4 === 3) cmds.push({ t: 'move', team, ids: some(mine, 4), ...spot })
      if (army.length > 3 && step % 8 === 0) { const f = pick(foes); if (f) cmds.push({ t: 'attackObj', team, ids: army.map(u => u.id), objId: f.id }) }
      if (army.length > 3 && step % 8 === 4) { const f = pick(units.filter(u => u.team !== team)); if (f) cmds.push({ t: 'attackUnit', team, ids: army.slice(0, 5).map(u => u.id), targetId: f.id }) }
      if (step % 10 === 7) { const f = pick(foes); if (f) cmds.push({ t: 'godPower', team, power: step % 20 === 7 ? 'meteor' : 'heal', wx: (f.x - f.y) * CELL, wy: (f.x + f.y - N) * CELL / 2 }) }
     }
    }
    const t0 = realNow()
    send({ type: 'turn', tick, cmds })
    return realNow() - t0
   }
  }
 }
}

const solo = (count, map, dip, frames) => async p => {
 await p.evaluate(([count, map, dip]) => {
  const el = id => document.getElementById(id)
  el('soloBtn').click()
  el('soloCountBar').querySelector(`[data-n="${count}"]`).click()
  const set = (id, v) => { el(id).value = v; el(id).dispatchEvent(new Event('change')) }
  set('soloMap', map); set('soloDip', dip)
  el('startSoloBtn').click()
  for (let i = 0; i < 4; i++) el('minus').click()
 }, [count, map, dip])
 return p.evaluate(n => window.golden.run({ n, every: n / 20 }), frames)
}
const multiplayer = (seatKinds, mapName, turns) => async p => {
 await p.click('#mpBtn')
 await p.waitForTimeout(50)
 return p.evaluate(([seatKinds, mapName, turns]) => {
  const g = window.golden, script = g.script()
  const seats = seatKinds.map((kind, team) => ({ team, kind, pid: team ? null : 'p1', name: 'T' + team, allyGroup: team }))
  g.send({ type: 'start', match: { seed: 777, mode: 'ffa', mapName, customLayout: null, turnMs: 80, seats } })
  for (let i = 0; i < 4; i++) document.getElementById('minus').click()
  return g.run({ n: turns, dt: 80, every: turns / 20, onFrame: script })
 }, [seatKinds, mapName, turns])
}

const scenarios = {
 'Solo: 5 AI free-for-all, 10 min': solo(5, 'six_shores', 'ffa', 18000),
 'Solo: 3 AI vs you, 8 min': solo(3, 'six_shores', 'all_vs_me', 14400),
 'Solo: Olive Bay Classic, 6 min': solo(1, 'olive_bay', 'ffa', 10800),
 'LAN: 2 scripted players + 2 AI, 8 min': multiplayer(['human', 'human', 'ai', 'ai'], 'twin_shores', 6000),
 'LAN: 2 scripted players, Olive Bay, 6 min': multiplayer(['human', 'human', 'empty', 'empty'], 'olive_bay', 4500)
}

;(async () => {
 const builds = { [ref]: bundleRef(), now: bundle(path.join(root, 'src/main.ts')) }
 const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
 const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu', '--disable-accelerated-2d-canvas', '--disable-partial-raster'] })
 let failed = 0
 const play = async (js, run, verbose) => {
  const p = await browser.newPage({ viewport: { width: 1060, height: 660 } })
  const errors = []
  p.on('pageerror', e => errors.push(e.stack || e.message))
  await p.addInitScript(installFakes)
  await p.route('**/*', r => {
   const { pathname } = new URL(r.request().url())
   if (pathname === '/') return r.fulfill({ contentType: 'text/html', body: html })
   if (pathname === '/world.js') return r.fulfill({ contentType: 'text/javascript', body: js })
   return r.fulfill({ status: 404, body: '' })
  })
  await p.goto('http://golden.test/')
  if (verbose) await p.evaluate(() => { window.golden.verbose = true })
  const out = await run(p)
  await p.close()
  assert.deepEqual(errors, [])
  return out
 }
 try {
  const chosen = Object.entries(scenarios).filter(([name]) => name.includes(process.env.ONLY || ''))
  assert(chosen.length, `No scenario matches ONLY=${process.env.ONLY}`)
  for (const [name, run] of chosen) {
   const a = await play(builds[ref], run), b = await play(builds.now, run)
   const bad = a.log.findIndex((x, i) => x.hash !== b.log[i].hash || x.px !== b.log[i].px)
   const ms = s => `${s.mean.toFixed(3)} / ${s.p99.toFixed(2)} / ${s.max.toFixed(1)}`
   console.log(`${bad < 0 ? 'SAME' : 'DIFF'}  ${name}  (peak ${Math.max(...a.log.map(x => x.units))} units)`)
   console.log(`      frame ms mean/p99/max  ${ms(a.frame)}  ->  ${ms(b.frame)}`)
   if (a.sim.mean > 0.001) console.log(`      turn  ms mean/p99/max  ${ms(a.sim)}  ->  ${ms(b.sim)}`)
   if (bad >= 0) {
    failed++
    const x = a.log[bad], y = b.log[bad]
    console.log(`      first difference at frame ${x.at}: state ${x.hash === y.hash ? 'same' : 'differs'}, pixels ${x.px === y.px ? 'same' : 'differ'}`)
    const va = JSON.parse((await play(builds[ref], run, true)).log[bad].state), vb = JSON.parse((await play(builds.now, run, true)).log[bad].state)
    for (const k of Object.keys(va)) {
     if (JSON.stringify(va[k]) === JSON.stringify(vb[k])) continue
     const i = Array.isArray(va[k]) ? va[k].findIndex((v, j) => JSON.stringify(v) !== JSON.stringify(vb[k][j])) : -1
     console.log(`      ${k}${i >= 0 ? `[${i}]` : ''}\n        was ${JSON.stringify(i >= 0 ? va[k][i] : va[k])}\n        now ${JSON.stringify(i >= 0 ? vb[k][i] : vb[k])}`)
    }
   }
  }
 } finally { await browser.close() }
 console.log(failed ? `${failed} scenario(s) changed` : 'GAME IS UNCHANGED')
 process.exitCode = failed ? 1 : 0
})()
