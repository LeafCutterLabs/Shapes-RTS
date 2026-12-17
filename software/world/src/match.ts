// Starts and ends matches: the classic map, solo skirmishes and LAN games.
import { aiSpec, AI_STYLE_ORDER, AI_STYLES, TEAM_NAME, TEAMS } from './config'
import type { AiLevel, AiStyle, Team } from './config'
import { assignVillager, noCounts, resetAI } from './ai'
import { clearEffects } from './effects'
import { idx, valid } from './grid'
import { syncHud, updateTeamBadge } from './hud'
import { cloneLayout, isMine, oliveBayLayout, savedLayout, sixShoresLayout, spawn, twinShoresLayout } from './maps'
import type { MapLayout } from './maps'
import { closeMenus } from './menus'
import { clearAlerts } from './minimap'
import { borderCells, walkable } from './paths'
import { playSfx } from './sfx'
import { clearMatch, game, loadObjects, seedRng, spawnUnit, townCenter } from './state'
import type { SeatInfo } from './state'
import { paintTerrain } from './terrain'
import { hint, selected, selectText, ui } from './ui'
import { $, home } from './view'

export interface SoloConfig {
 enemyCount: number
 mapName: 'six_shores' | 'olive_bay' | 'custom'
 diplomacy: 'ffa' | 'all_vs_me'
 styles: AiStyle[] // for teams 1..5
 level: AiLevel
}
export interface MatchConfig {
 aiLevel?: AiLevel
 seed: number; mode: 'ffa' | 'coop'; mapName: 'twin_shores' | 'olive_bay' | 'custom'
 customLayout: MapLayout | null; turnMs: number; seats: SeatInfo[]
}

/** The map being edited, also played as the classic map. */
export const myMap = { layout: savedLayout() ?? oliveBayLayout() }
const savedLevel = (): AiLevel => { try { return localStorage.oliveBayLevel === 'easy' ? 'easy' : 'normal' } catch { return 'normal' } }
export let soloConfig: SoloConfig = {
 level: savedLevel(),
 enemyCount: 2, mapName: 'six_shores', diplomacy: 'ffa', styles: ['rusher', 'turtle', 'archer', 'boomer', 'balanced']
}

const STARTING_VILLAGERS = 10
const emptySeat = (team: Team): SeatInfo => ({ team, kind: 'empty', pid: null, name: '', allyGroup: team })
const localPlayer: SeatInfo = { team: 0, kind: 'human', pid: 'local', name: 'Blue', allyGroup: 0 }

// ---------------------------------------------------------------- Starting units
function spawnForces({ team, kind, aiStyle = 'balanced', aiLevel }: SeatInfo, classic: boolean) {
 const tc = townCenter(team)
 if (!tc || kind === 'empty') return
 const spec = aiSpec(aiStyle, aiLevel), counts = noCounts()
 if (classic && team === 0) { for (const i of spawn) spawnUnit('villager', 0, i); return }
 if (classic && team === 1 && aiStyle === 'balanced') {
  // Red's outpost on Olive Bay: six workers and, except on Easy, a small garrison.
  if (aiLevel !== 'easy') for (const [k, x, y] of [['infantry', 55, 19], ['infantry', 57, 19], ['ranged', 55, 17], ['ranged', 58, 18], ['cavalry', 53, 20]] as const) {
   if (walkable(idx(x, y), 1)) spawnUnit(k, 1, idx(x, y), false)
  }
  for (const i of borderCells(tc, 1).slice(0, 6)) assignVillager(spawnUnit('villager', 1, i), spec, tc, counts)
  return
 }
 // Fill outward from the Town Center.
 const ring = borderCells(tc, team)
 for (let r = 1; r <= 5 && ring.length < 28; r++) {
  for (let dy = -r; dy <= tc.h + r; dy++) for (let dx = -r; dx <= tc.w + r; dx++) {
   const x = tc.x + dx, y = tc.y + dy
   if (valid(x, y) && walkable(idx(x, y), team) && !ring.includes(idx(x, y))) ring.push(idx(x, y))
  }
 }
 for (const i of ring.slice(0, kind === 'ai' ? spec.startVillagers : STARTING_VILLAGERS)) {
  const u = spawnUnit('villager', team, i)
  if (kind === 'ai') assignVillager(u, spec, tc, counts)
 }
}

// ---------------------------------------------------------------- Starting a match
interface Setup {
 mode: typeof game.mode; myTeam: Team; seats: SeatInfo[]; layout: MapLayout; seed: number
 classic: boolean; firstRaid: (team: Team) => number
}
function begin(s: Setup) {
 game.mode = s.mode; game.myTeam = s.myTeam; game.seats = s.seats
 closeMenus(); selected.clear(); ui.power = null
 clearMatch(); clearEffects(); clearAlerts()
 seedRng(s.seed)
 resetAI(s.firstRaid)
 loadObjects(s.layout)
 for (const seat of s.seats) spawnForces(seat, s.classic)
 for (const id of ['banner', 'lobby', 'soloModal']) $(id).hidden = true
 $('edit').hidden = s.mode === 'lan'
 updateTeamBadge(); syncHud(); paintTerrain(); home()
}

export function setEditing(on: boolean) {
 game.editing = on
 $('edit').textContent = on ? 'Play map' : 'Map editor'
 $('editbar').hidden = !on; $('play').hidden = on
}

/** On Easy, rivals take turns: their raids start well apart. */
const easyFirstRaid = (s: SeatInfo) => aiSpec(s.aiStyle, 'easy').firstWave + (s.team - 1) * 45

export function startClassic() {
 const aiLevel = soloConfig.level
 begin({
  mode: 'classic', myTeam: 0, layout: myMap.layout, seed: 1337, classic: true,
  firstRaid: team => aiLevel === 'easy' ? easyFirstRaid({ ...emptySeat(team), aiStyle: 'balanced' }) : 160,
  seats: TEAMS.map(t => t === 0 ? { ...localPlayer } : t === 1 ? { team: 1, kind: 'ai', pid: null, name: 'Red AI', allyGroup: 1, aiStyle: 'balanced', aiLevel } : emptySeat(t))
 })
 if (game.editing) hint('Tap tiles to paint. Play restarts gathering.')
 else selectText()
}

export function startSolo(cfg: SoloConfig) {
 const enemies = Math.max(0, Math.min(5, Math.round(cfg.enemyCount)))
 soloConfig = { ...cfg, styles: cfg.styles.slice(0, 5), mapName: enemies > 1 ? 'six_shores' : cfg.mapName }
 try { localStorage.oliveBayLevel = cfg.level } catch { }
 const allied = cfg.diplomacy === 'all_vs_me', { mapName } = soloConfig
 const seats = TEAMS.map((team): SeatInfo => {
  if (team === 0) return { ...localPlayer }
  if (team > enemies) return emptySeat(team)
  const aiStyle = cfg.styles[team - 1] ?? AI_STYLE_ORDER[(team - 1) % AI_STYLE_ORDER.length]
  return { team, kind: 'ai', pid: null, name: `${TEAM_NAME[team]} (${AI_STYLES[aiStyle].name})`, allyGroup: allied ? 1 : team, aiStyle, aiLevel: cfg.level }
 })
 let layout: MapLayout
 if (mapName === 'six_shores') layout = sixShoresLayout(seats)
 else {
  layout = mapName === 'custom' ? cloneLayout(savedLayout() ?? myMap.layout) : oliveBayLayout()
  if (!enemies) layout.objs = layout.objs.filter(isMine)
 }
 setEditing(false)
 begin({
  mode: 'solo', myTeam: 0, seats, layout, classic: mapName === 'olive_bay',
  seed: 1337 + enemies * 97 + (allied ? 31 : 7),
  firstRaid: t => seats[t].kind !== 'ai' ? 9999 : cfg.level === 'easy' ? easyFirstRaid(seats[t]) : AI_STYLES[seats[t].aiStyle!].firstWave + (t - 1) * 4
 })
 if (!enemies) return hint('Peaceful Sandbox · No enemies — build, farm, and clear forests at your own pace.')
 const rivals = seats.filter(s => s.kind === 'ai').map(s => `${TEAM_NAME[s.team]} ${AI_STYLES[s.aiStyle!].name}`).join(', ')
 hint(`${cfg.level === 'easy' ? 'Easy ' : ''}Solo Skirmish (${allied ? 'All AI vs You' : 'FFA'}) · Rivals: ${rivals}`)
}

export function startLan(match: MatchConfig, pid: string | null) {
 const seats = TEAMS.map((team): SeatInfo => {
  const s = match.seats.find(s => s.team === team)
  return s ? { ...s, aiStyle: s.aiStyle ?? 'balanced', aiLevel: match.aiLevel } : emptySeat(team)
 })
 const myTeam = seats.find(s => s.pid === pid && pid)?.team ?? 0
 setEditing(false)
 begin({
  mode: 'lan', myTeam, seats, seed: match.seed, classic: false,
  firstRaid: t => match.aiLevel === 'easy' ? easyFirstRaid(seats[t]) : 160,
  layout: match.mapName === 'custom' && match.customLayout ? match.customLayout
   : match.mapName === 'olive_bay' ? oliveBayLayout() : twinShoresLayout(seats)
 })
 hint(`LAN Match started! You are ${TEAM_NAME[myTeam]} · ${match.mode === 'coop' ? 'Co-op vs AI' : 'Free-for-All'}`)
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
 $('restartBtn').textContent = lan ? 'Back to Lobby' : 'Play again'
 $('bannerSetupBtn').hidden = lan
 $('banner').hidden = false
}
