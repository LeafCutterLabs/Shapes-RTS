// Sends the local player's commands: straight to the simulation in solo play, via the server on a LAN.
import { applyCmd } from './commands'
import type { GameCmd } from './commands'
import { game } from './state'

export const lan = {
 room: new URLSearchParams(location.search).get('room') || 'main',
 pid: null as string | null,   // set while in the lobby or a LAN match
 tick: 0
}

/** POSTs JSON to the LAN server. */
export const post = (path: string, body: Record<string, unknown> = {}) => fetch('/api/' + path, {
 method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room: lan.room, pid: lan.pid, ...body })
})

export function issueCmd(cmd: GameCmd) {
 if (game.watching) return
 if (game.mode !== 'lan') applyCmd(cmd)
 else if (lan.pid) post('cmd', { cmd }).catch(() => { })
}
