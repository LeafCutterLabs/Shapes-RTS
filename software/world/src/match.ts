// Starts and ends matches: the classic map, solo skirmishes and LAN games.
import { aiSpec, AI_STYLE_ORDER, AI_STYLES, HERD_SPECS, STARTING_VILLAGERS, TEAM_NAME, TEAMS, WATER } from './config'
import type { AiLevel, AiStyle, Team } from './config'
import { resetAI } from './ai'
import { clearEffects } from './effects'
import { resetFog, updateFog } from './fog'
import { syncHud, updateTeamBadge } from './hud'
import { idx, N, setSize, valid } from './grid'
import { classicAomLayout, isAomMapId } from './aom_maps'
import type { AomMapId } from './aom_maps'
import { cloneLayout, isMine, layoutCapacity, oliveBayLayout, savedLayout, sixShoresLayout, startCells, twinShoresLayout } from './maps'
import type { MapLayout } from './maps'
import { closeMenus } from './menus'
import { clearAlerts } from './minimap'
import { borderCells, canWalkBetween, walkable } from './paths'
import { playSfx } from './sfx'
import { clearMatch, game, loadObjects, nextRand, occ, seedRng, spawnHerd, spawnUnit, townCenter } from './state'
import type { SeatInfo } from './state'
import { paintTerrain } from './terrain'
import { clearControlGroups, hint, selected, selectedHerds, selectText, setAttackMove, setPower } from './ui'
import { $, home } from './view'

export type SoloMapName = 'six_shores' | 'olive_bay' | 'custom' | AomMapId
export type LanMapName = 'twin_shores' | 'olive_bay' | 'custom' | AomMapId
export interface SoloConfig {
 watching?: boolean
 blueStyle?: AiStyle
 enemyCount: number
 mapName: SoloMapName
 diplomacy: 'ffa' | 'all_vs_me'
 styles: AiStyle[] // for teams 1..7
 level: AiLevel
}
export interface MatchConfig {
 aiLevel?: AiLevel
 seed: number; mode: 'ffa' | 'coop'; mapName: LanMapName
 customLayout: MapLayout | null; turnMs: number; seats: SeatInfo[]
}

/** The map being edited, also played as the classic map. */
export const myMap = { layout: savedLayout() ?? oliveBayLayout() }
const savedLevel = (): AiLevel => { try { return localStorage.oliveBayLevel === 'easy' ? 'easy' : 'normal' } catch { return 'normal' } }
export let soloConfig: SoloConfig = {
 level: savedLevel(),
 enemyCount: 2, mapName: 'six_shores', diplomacy: 'ffa', styles: ['rusher', 'turtle', 'archer', 'boomer', 'balanced']
}

const FIRST_RAID = 220   // seconds, for the classic map and LAN on Normal
const emptySeat = (team: Team): SeatInfo => ({ team, kind: 'empty', pid: null, name: '', allyGroup: team })
const localPlayer: SeatInfo = { team: 0, kind: 'human', pid: 'local', name: 'Blue', allyGroup: 0 }

// ---------------------------------------------------------------- Starting units
/** The same for everyone: villagers in front of the Town Center, or around it where the map is in the way. */
function spawnVillagers({ team, kind }: SeatInfo) {
 const tc = townCenter(team)
 if (!tc || kind === 'empty') return
 const cells = startCells(tc.x, tc.y).filter(i => walkable(i, team))
 for (const i of borderCells(tc, team)) if (!cells.includes(i)) cells.push(i)
 for (const i of cells.slice(0, STARTING_VILLAGERS)) spawnUnit('villager', team, i)
}

/** Deterministic AoM-style field livestock: 1 starter flock near each active Town Center + wild flocks across the field. */
function spawnLivestock(seats: SeatInfo[]) {
 const openCell = (gx: number, gy: number) => valid(gx, gy) && game.terrain[idx(gx, gy)] < WATER && occ[idx(gx, gy)] < 0
 const placeFlock = (cx: number, cy: number, count: number, kind: number) => {
  const spots: number[] = []
  for (let r = 0; r <= 3 && spots.length < count; r++) {
   for (let dy = -r; dy <= r && spots.length < count; dy++) {
    for (let dx = -r; dx <= r && spots.length < count; dx++) {
     if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
     const gx = cx + dx, gy = cy + dy
     if (openCell(gx, gy)) spots.push(idx(gx, gy))
    }
   }
  }
  for (const cellIdx of spots) spawnHerd(kind, cellIdx, -1)
  return spots.length > 0
 }

 const tcPositions: [number, number][] = []
 // 1. Starter flock (2-3 Goats/Sheep) 8-11 tiles from each active Town Center, guaranteed reachable on foot
 for (const s of seats) {
  if (s.kind === 'empty') continue
  const tc = townCenter(s.team)
  if (!tc) continue
  const tcAnchor = borderCells(tc, s.team)[0]
  if (tcAnchor === undefined) continue
  const tcx = tc.x + Math.floor(tc.w / 2), tcy = tc.y + Math.floor(tc.h / 2)
  tcPositions.push([tcx, tcy])
  const kind = Math.floor(nextRand() * 2) // 0=Goat or 1=Sheep
  for (let attempt = 0; attempt < 48; attempt++) {
   const ang = nextRand() * Math.PI * 2
   const dist = 8.5 + nextRand() * 3.5
   const gx = Math.round(tcx + Math.cos(ang) * dist), gy = Math.round(tcy + Math.sin(ang) * dist)
   if (openCell(gx, gy) && canWalkBetween(tcAnchor, idx(gx, gy), s.team) && placeFlock(gx, gy, 3, kind)) break
  }
 }

 // 2. Wild flocks scattered across open meadows (all 5 species, grey-to-brown, small to large)
 const wildFlocks = Math.max(4, Math.min(8, Math.round(N / 14)))
 let placed = 0
 for (let attempt = 0; attempt < 180 && placed < wildFlocks; attempt++) {
  const gx = 5 + Math.floor(nextRand() * (N - 10))
  const gy = 5 + Math.floor(nextRand() * (N - 10))
  if (!openCell(gx, gy)) continue
  if (tcPositions.some(([tx, ty]) => Math.hypot(gx - tx, gy - ty) < 11)) continue
  // Ensure variety across all 5 species (Goat, Sheep, Pig, Cow, Ox)
  const kind = placed < HERD_SPECS.length ? placed : Math.floor(nextRand() * HERD_SPECS.length)
  const size = kind >= 3 ? 2 : 2 + Math.floor(nextRand() * 2) // larger livestock in pairs, smaller in 2-3
  if (placeFlock(gx, gy, size, kind)) placed++
 }
}

// ---------------------------------------------------------------- Starting a match
interface Setup {
 watching?: boolean
 mode: typeof game.mode; myTeam: Team; seats: SeatInfo[]; layout: MapLayout; seed: number
 firstRaid: (team: Team) => number
}
function begin(s: Setup) {
 setSize(s.layout.n)
 game.watching = !!s.watching
 game.watchSpeed = 1
 document.body.classList.toggle('watching', game.watching)
 game.mode = s.mode; game.myTeam = s.myTeam; game.seats = s.seats
 closeMenus(); selected.clear(); selectedHerds.clear(); clearControlGroups(); setPower(null); setAttackMove(false)
 clearMatch(); clearEffects(); clearAlerts(); resetFog()
 seedRng(s.seed)
 resetAI(s.firstRaid)
 loadObjects(s.layout)
 s.seats.forEach(spawnVillagers)
 if (!game.editing) spawnLivestock(s.seats)
 updateFog()
 for (const id of ['banner', 'lobby', 'soloModal']) $(id).hidden = true
 $('edit').hidden = s.mode === 'lan'
 updateTeamBadge(); syncHud(); paintTerrain(); home()
}

export function setEditing(on: boolean) {
 game.editing = on
 $('edit').textContent = on ? '▶' : '🗺'
 $('edit').dataset.tipTitle = on ? 'Play Map' : 'Map Editor'
 $('edit').dataset.tipDesc = on ? 'Exit editor and play this map' : 'Paint terrain, presets, elevation & symmetry'
 $('editbar').hidden = !on; $('play').hidden = on
}

/** On Easy, rivals take turns: their raids start well apart. */
const easyFirstRaid = (s: SeatInfo) => aiSpec(s.aiStyle, 'easy').firstWave + (s.team - 1) * 45

export function startClassic() {
 const aiLevel = soloConfig.level, players = layoutCapacity(myMap.layout)
 begin({
  mode: 'classic', myTeam: 0, layout: myMap.layout, seed: 1337,
  firstRaid: team => aiLevel === 'easy' ? easyFirstRaid({ ...emptySeat(team), aiStyle: 'balanced' }) : FIRST_RAID,
  seats: TEAMS.map(t => t === 0 ? { ...localPlayer } : t < players ? { team: t, kind: 'ai', pid: null, name: TEAM_NAME[t] + ' AI', allyGroup: t, aiStyle: 'balanced', aiLevel } : emptySeat(t))
 })
 if (game.editing) hint('Drag to paint. Each step can differ by up to 2 levels.')
 else selectText()
}

export function startSolo(cfg: SoloConfig) {
 const custom = cfg.mapName === 'custom' && !cfg.watching ? savedLayout() ?? myMap.layout : null
 const customCap = custom ? layoutCapacity(custom) : 0
 const capacity = custom ? customCap : 6
 const enemies = Math.max(cfg.watching ? 1 : 0, Math.min(capacity - 1, Math.round(cfg.enemyCount)))
 const multiOk = cfg.mapName === 'six_shores' || isAomMapId(cfg.mapName)
 const resolvedMap: SoloMapName = cfg.watching
  ? (multiOk ? cfg.mapName : 'six_shores')
  : (enemies > 1 && !multiOk && customCap <= 2 ? 'six_shores' : cfg.mapName)
 soloConfig = { ...cfg, styles: cfg.styles.slice(0, 7), mapName: resolvedMap }
 try { localStorage.oliveBayLevel = cfg.level } catch { }
 const allied = !cfg.watching && cfg.diplomacy === 'all_vs_me', { mapName } = soloConfig
 const seats = TEAMS.slice(0, Math.max(6, capacity)).map((team): SeatInfo => {
  if (team === 0 && !cfg.watching) return { ...localPlayer }
  if (team > enemies) return emptySeat(team)
  const aiStyle = team === 0 ? cfg.blueStyle ?? 'balanced' : cfg.styles[team - 1] ?? AI_STYLE_ORDER[(team - 1) % AI_STYLE_ORDER.length]
  return { team, kind: 'ai', pid: null, name: `${TEAM_NAME[team]} (${AI_STYLES[aiStyle].name})`, allyGroup: allied ? 1 : team, aiStyle, aiLevel: cfg.level }
 })
 let layout: MapLayout
 if (mapName === 'six_shores') layout = sixShoresLayout(seats)
 else if (isAomMapId(mapName)) layout = classicAomLayout(mapName, seats)
 else {
  layout = mapName === 'custom' ? cloneLayout(custom!) : oliveBayLayout()
  layout.objs = layout.objs.filter(o => isMine(o) || (o.m ?? 0) <= enemies)
 }
 setEditing(false)
 begin({
  mode: 'solo', watching: cfg.watching, myTeam: 0, seats, layout,
  seed: 1337 + enemies * 97 + (allied ? 31 : 7),
  firstRaid: t => seats[t]?.kind !== 'ai' ? 9999 : cfg.level === 'easy' ? easyFirstRaid(seats[t]) : AI_STYLES[seats[t].aiStyle!].firstWave + (t - 1) * 4
 })
 if (!enemies) return hint('Peaceful Sandbox · No enemies. Chop wood first, then build a farm for food.')
 const rivals = seats.filter(s => s.kind === 'ai').map(s => `${TEAM_NAME[s.team]} ${AI_STYLES[s.aiStyle!].name}`).join(', ')
 hint(`${cfg.level === 'easy' ? 'Easy ' : ''}Solo Skirmish (${allied ? 'All AI vs You' : 'FFA'}) · Rivals: ${rivals} · Chop wood first, then build a farm`)
}

export function startLan(match: MatchConfig, pid: string | null) {
 const seats = TEAMS.map((team): SeatInfo => {
  const s = match.seats.find(s => s.team === team)
  return s ? { ...s, aiStyle: s.aiStyle ?? 'balanced', aiLevel: match.aiLevel } : emptySeat(team)
 })
 const myTeam = seats.find(s => s.pid === pid && pid)?.team ?? 0
 setEditing(false)
 begin({
  mode: 'lan', myTeam, seats, seed: match.seed,
  firstRaid: t => match.aiLevel === 'easy' ? easyFirstRaid(seats[t]) : FIRST_RAID,
  layout: match.mapName === 'custom' && match.customLayout ? {
   ...match.customLayout, objs: match.customLayout.objs.filter(o => o.m === undefined || seats[o.m]?.kind !== 'empty')
  }
   : match.mapName === 'olive_bay' ? oliveBayLayout()
   : isAomMapId(match.mapName) ? classicAomLayout(match.mapName, seats)
   : twinShoresLayout(seats)
 })
 hint(`LAN Match started! You are ${TEAM_NAME[myTeam]} · ${match.mode === 'coop' ? 'Co-op vs AI' : 'Free-for-All'} · Chop wood first, then build a farm`)
}

// ---------------------------------------------------------------- Ending a match
export function showResult(outcome: 'victory' | 'defeat', winner: string) {
 const lan = game.mode === 'lan', won = outcome === 'victory', rivals = game.seats.filter(s => s.kind === 'ai').length
 playSfx(outcome)
 $('bannerTitle').textContent = won ? 'Victory!' : 'Defeat'
 $('bannerMsg').textContent = !won ? (winner ? `${winner} won the match.` : 'Your Town Center fell. Rally your forces and try again!')
  : lan ? `${winner || TEAM_NAME[game.myTeam]} wins the match!`
  : rivals > 1 ? `You defeated all ${rivals} AI rivals and claimed the island!`
  : 'You defeated the enemy outpost and secured the island!'
 if (game.watching) {
  $('bannerTitle').textContent = 'Match complete'
  $('bannerMsg').textContent = winner ? winner + ' wins!' : 'Draw'
 }
 $('restartBtn').textContent = lan ? 'Back to Lobby' : 'Play again'
 $('bannerSetupBtn').hidden = lan
 $('banner').hidden = false
}
