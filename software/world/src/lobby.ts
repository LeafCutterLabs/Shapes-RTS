// LAN play: the lobby screen and the server's event stream.
import { applyCmd } from './commands'
import type { GameCmd } from './commands'
import { TEAM_CSS, TEAM_NAME } from './config'
import { myMap, startClassic, startLan } from './match'
import type { MatchConfig } from './match'
import { savedLayout } from './maps'
import { lan, post } from './net'
import { simStep } from './sim'
import { startGlide } from './smooth'
import { game } from './state'
import type { SeatInfo } from './state'
import { $ } from './view'

interface LobbyState extends Pick<MatchConfig, 'mode' | 'mapName' | 'aiLevel'> {
 state: 'lobby' | 'playing'; hostPid: string | null; lanUrls: string[]
 seats: Pick<SeatInfo, 'team' | 'kind' | 'pid' | 'name'>[]
}
type ServerMsg = { type: 'lobby'; lobby: LobbyState } | { type: 'start'; match: MatchConfig } | { type: 'turn'; tick: number; cmds: GameCmd[] }

const nameInput = $('playerName') as HTMLInputElement
const modeSelect = $('mpMode') as HTMLSelectElement
const mapSelect = $('mpMap') as HTMLSelectElement
const levelSelect = $('mpLevel') as HTMLSelectElement
let lobby: LobbyState | null = null, stream: EventSource | null = null

const saveName = (name: string) => { try { localStorage.oliveBayName = name } catch { } }
try { nameInput.value = localStorage.oliveBayName || '' } catch { }

export const isHost = () => lobby?.hostPid === lan.pid
export async function lobbyAction(action: string, extra: Record<string, unknown> = {}) {
 if (lan.pid) await post('lobby', { action, ...extra }).catch(() => { })
}

// ---------------------------------------------------------------- Lobby screen
function seatText(s: LobbyState['seats'][number], l: LobbyState): [string, string] {
 const color = TEAM_NAME[s.team], coop = l.mode === 'coop'
 if (s.kind === 'human') return [(s.name || color) + (s.pid === lan.pid ? ' (You)' : ''), (s.pid === l.hostPid ? 'Host · ' : '') + color + (coop ? ' · Ally' : '')]
 if (s.kind === 'ai') return [`${color} AI${l.aiLevel === 'easy' ? ' (Easy)' : ''}`, coop ? 'Computer Enemy' : 'Computer Bot']
 return [`Open (${color})`, 'Empty seat']
}
function seatRow(s: LobbyState['seats'][number], l: LobbyState) {
 const add = (parent: HTMLElement, tag: string, cls: string, text = '') => {
  const el = document.createElement(tag)
  el.className = cls; el.textContent = text
  parent.append(el)
  return el
 }
 const row = document.createElement('div'), [name, detail] = seatText(s, l)
 row.className = 'seat' + (s.pid === lan.pid ? ' mine' : '')
 add(row, 'span', 'swatch').style.background = TEAM_CSS[s.team]
 const info = add(row, 'div', 'seat-info')
 add(info, 'div', 'seat-name', name)
 add(info, 'div', 'seat-sub', detail)
 if (s.kind !== 'human' && l.state === 'lobby') {
  add(row, 'button', '', 'Join').onclick = () => lobbyAction('pickSeat', { team: s.team })
  if (isHost()) add(row, 'button', '', s.kind === 'ai' ? 'Clear' : '+ AI').onclick = () => lobbyAction('toggleAI', { team: s.team })
 }
 return row
}
function render(l: LobbyState) {
 lobby = l
 const host = isHost()
 $('lanBox').textContent = l.lanUrls.length ? 'Share on home Wi-Fi: ' + l.lanUrls.join('  ·  ') : 'Open on this computer: ' + location.origin
 $('lobbyStatus').textContent = host
  ? 'You are the Host — pick a mode & map, then press Start Match!'
  : 'Waiting for the Host to start the match… (click any open color to switch)'
 modeSelect.value = l.mode; modeSelect.disabled = !host
 mapSelect.value = l.mapName; mapSelect.disabled = !host
 levelSelect.value = l.aiLevel ?? 'normal'; levelSelect.disabled = !host
 $('startMpBtn').hidden = !host
 $('seats').replaceChildren(...l.seats.map(s => seatRow(s, l)))
}

// ---------------------------------------------------------------- Connection
function receive(msg: ServerMsg) {
 if (msg.type === 'start') { lan.tick = 0; startLan(msg.match, lan.pid) }
 else if (msg.type === 'turn') {
  if (game.mode !== 'lan') return
  lan.tick = msg.tick
  msg.cmds.forEach(applyCmd)
  // Two fixed 40 ms steps per 80 ms server turn, the same on every device.
  simStep(0.04)
  simStep(0.04)
  startGlide()
 } else {
  render(msg.lobby)
  if (msg.lobby.state === 'lobby' && game.mode === 'lan') {
   game.mode = 'classic'
   $('banner').hidden = true
   $('lobby').hidden = false
  }
 }
}

export async function openLobby() {
 $('lobby').hidden = false
 if (lan.pid && stream) { if (lobby) render(lobby); return }
 const name = nameInput.value.trim() || `Player ${Math.floor(Math.random() * 90 + 10)}`
 nameInput.value = name
 saveName(name)
 try {
  const res = await post('join', { name }), data = await res.json()
  if (!res.ok) { $('lobbyStatus').textContent = data.error || 'Could not join lobby.'; return }
  lan.pid = data.pid
  render(data.lobby)
  stream = new EventSource(`/events?room=${encodeURIComponent(lan.room)}&pid=${encodeURIComponent(data.pid)}`)
  stream.onmessage = e => receive(JSON.parse(e.data))
 } catch {
  $('lobbyStatus').textContent = 'Online GitHub Pages runs Solo Skirmish (0–5 AI) right in your browser. For LAN Multiplayer, run node software/world/serve.cjs on your home Wi-Fi.'
  $('lanBox').textContent = 'Local LAN server not detected at ' + location.origin
 }
}

/** Disconnects, if connected. */
export function leaveLobby() {
 if (lan.pid) post('leave').catch(() => { })
 lan.pid = null
 stream?.close(); stream = null
 $('lobby').hidden = true
}

nameInput.onchange = () => { const name = nameInput.value.trim(); saveName(name); lobbyAction('name', { name }) }
modeSelect.onchange = () => lobbyAction('mode', { mode: modeSelect.value })
levelSelect.onchange = () => lobbyAction('level', { aiLevel: levelSelect.value })
mapSelect.onchange = async () => {
 const players = (savedLayout() ?? myMap.layout).players
 const res = await post('lobby', { action: 'map', mapName: mapSelect.value, players })
 if (!res.ok && lobby) { render(lobby); $('lobbyStatus').textContent = (await res.json()).error }
}
$('startMpBtn').onclick = () => {
 if (lan.pid) post('start', { customLayout: mapSelect.value === 'custom' ? savedLayout() ?? myMap.layout : null }).catch(() => { })
}
$('mpBtn').onclick = openLobby
$('leaveMpBtn').onclick = () => { leaveLobby(); startClassic() }
