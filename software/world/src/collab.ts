// Real-time collaborative map editing client (SSE + batched cell-level ops + live cursors).
import type { MapLayout, SavedObj } from './maps'
import { lan } from './net'

export type EditorOp =
 | { t: 'height'; i: number; z: number }
 | { t: 'terrain'; i: number; v: number }
 | { t: 'removeAt'; x: number; y: number; w: number; h: number; treesOnly?: boolean }
 | { t: 'addObj'; obj: SavedObj }

export interface RemoteEditor {
 eid: string
 name: string
 color: string
 cell: number
 radius: number
}

type EditorMsg =
 | { type: 'presence'; editors: RemoteEditor[] }
 | { type: 'cursor'; eid: string; cell: number; radius: number }
 | { type: 'patch'; eid: string; rev: number; ops: EditorOp[] }
 | { type: 'layout'; eid: string; name: string; rev: number; layout: MapLayout }

export const collab = {
 active: false,
 eid: null as string | null,
 room: lan.room,
 name: '',
 color: '#3482e6',
 lanUrls: [] as string[],
 peers: new Map<string, RemoteEditor>(),
 totalCount() { return this.active ? this.peers.size + 1 : 0 }
}

export const collabHooks = {
 onPatch: (_ops: EditorOp[]) => { },
 onLayout: (_layout: MapLayout, _byName: string) => { },
 onPresence: () => { }
}

let stream: EventSource | null = null
let pendingOps: EditorOp[] = []
let flushTimer: number | null = null
let lastCursorSent = 0, lastCell = -2, lastRadius = -1

function postEditor(path: string, body: Record<string, unknown>) {
 return fetch('/api/editor/' + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ room: collab.room, eid: collab.eid, ...body })
 })
}

export function shareCollabUrl() {
 const base = collab.lanUrls[0] || location.origin
 return `${base}/?edit=1&room=${encodeURIComponent(collab.room)}`
}

function updatePeers(list: RemoteEditor[]) {
 collab.peers.clear()
 for (const ed of list) {
  if (ed.eid !== collab.eid) collab.peers.set(ed.eid, ed)
 }
 collabHooks.onPresence()
}

export async function joinCollab(layout: MapLayout, room = collab.room, name?: string) {
 leaveCollab()
 collab.room = room.trim().slice(0, 32) || 'main'
 let savedName = ''
 try { savedName = localStorage.oliveBayName || '' } catch { }
 const chosen = (name ?? savedName).trim() || `Editor ${Math.floor(Math.random() * 90 + 10)}`
 try { if (!savedName) localStorage.oliveBayName = chosen } catch { }

 const res = await fetch('/api/editor/join', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ room: collab.room, name: chosen, layout })
 })
 if (!res.ok) throw Error('Could not join collaborative editor')
 const data = await res.json()
 collab.active = true
 collab.eid = data.eid
 collab.name = data.name
 collab.color = data.color
 collab.lanUrls = data.lanUrls || []
 updatePeers(data.editors || [])

 stream = new EventSource(`/editor-events?room=${encodeURIComponent(collab.room)}&eid=${encodeURIComponent(collab.eid!)}`)
 stream.onmessage = e => {
  const msg = JSON.parse(e.data) as EditorMsg
  if (msg.type === 'presence') updatePeers(msg.editors)
  else if (msg.type === 'cursor') {
   const peer = collab.peers.get(msg.eid)
   if (peer) { peer.cell = msg.cell; peer.radius = msg.radius }
  } else if (msg.type === 'patch') collabHooks.onPatch(msg.ops)
  else if (msg.type === 'layout') collabHooks.onLayout(msg.layout, msg.name)
 }
 return data as { eid: string; room: string; layout: MapLayout | null; lanUrls: string[]; editors: RemoteEditor[] }
}

export function leaveCollab() {
 if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null }
 pendingOps = []
 if (collab.active && collab.eid) {
  postEditor('leave', {}).catch(() => { })
 }
 stream?.close()
 stream = null
 collab.active = false
 collab.eid = null
 collab.peers.clear()
 lastCell = -2; lastRadius = -1
 collabHooks.onPresence()
}

export function flushEditorOps() {
 if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null }
 if (!collab.active || !pendingOps.length) { pendingOps = []; return }
 const ops = pendingOps
 pendingOps = []
 postEditor('op', { ops }).catch(() => { })
}

export function queueEditorOps(ops: EditorOp[]) {
 if (!collab.active || !ops.length) return
 pendingOps.push(...ops)
 if (pendingOps.length >= 60) { flushEditorOps(); return }
 if (flushTimer === null) flushTimer = window.setTimeout(flushEditorOps, 55)
}

export function sendEditorLayout(layout: MapLayout) {
 if (!collab.active) return
 if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null }
 pendingOps = []
 postEditor('layout', { layout }).catch(() => { })
}

export function sendEditorCursor(cell: number, radius: number) {
 if (!collab.active) return
 if (cell === lastCell && radius === lastRadius) return
 const now = performance.now()
 if (now - lastCursorSent < 75 && cell >= 0) return
 lastCursorSent = now
 lastCell = cell
 lastRadius = radius
 postEditor('cursor', { cell, radius }).catch(() => { })
}

window.addEventListener('beforeunload', () => {
 if (collab.active && collab.eid && navigator.sendBeacon) {
  navigator.sendBeacon('/api/editor/leave', new Blob([JSON.stringify({ room: collab.room, eid: collab.eid })], { type: 'application/json' }))
 }
})
