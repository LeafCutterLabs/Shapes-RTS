// Entry point: connects the simulation to the page and runs the frame loop.
import './debug'
import { enterCollabEdit } from './editor'
import './solo'
import './toolbar'
import './tooltip'
import { AGE_SPEC, T } from './config'
import { tickParticles, tickPings } from './effects'
import { emit } from './events'
import { updateFog } from './fog'
import { syncHud } from './hud'
import { marquee, tickInput } from './input'
import { openLobby } from './lobby'
import { showResult, startClassic } from './match'
import { closeMenus, showTrainMenu } from './menus'
import { drawMinimap } from './minimap'
import { drawFrame } from './render'
import { playSfx } from './sfx'
import { simStep } from './sim'
import { tickSmooth } from './smooth'
import { game } from './state'
import { hint, removeUnitFromGroups, selected, ui } from './ui'
import { $, resize } from './view'

emit.hint = hint
emit.sound = playSfx
emit.changed = () => { ui.hudDirty = true }
emit.unitDied = u => { selected.delete(u); removeUnitFromGroups(u) }
emit.objRemoved = o => { if (ui.building === o) closeMenus() }
emit.gameOver = showResult
emit.ageReached = (team, age) => {
 if (team !== game.myTeam) return
 playSfx('ageUp')
 if (ui.building?.type === T.TOWN_CENTER || ui.building?.type === T.TEMPLE || ui.building?.type === T.BLACKSMITH) showTrainMenu(ui.building) // new units to train
 ui.hudDirty = true
 hint(`${AGE_SPEC[age].name} reached! ${AGE_SPEC[age].unlock}`)
}

const HUD_MS = 180 // cooldowns and queues tick, so refresh the HUD this often even without events
const FOG_MS = 110
let then = performance.now(), hudAt = 0, fogAt = 0, fpsAt = then, frames = 0

function frame(now: number) {
 // The first frame's timestamp can be slightly before the page finished loading, so never step backwards.
 const dt = Math.max(0, Math.min(0.1, (now - then) / 1000))
 then = now
 frames++
 if (now - fpsAt > 1000) { $('fps').textContent = Math.round(frames * 1000 / (now - fpsAt)) + ' FPS'; frames = 0; fpsAt = now }
 tickInput(dt)
 if (game.mode !== 'lan') for (let i = 0; i < game.watchSpeed; i++) simStep(dt) // LAN matches step when the server sends a turn
 tickSmooth(dt, game.mode === 'lan')
 tickParticles(dt)
 tickPings(dt)
 if (now - fogAt > FOG_MS) { fogAt = now; updateFog() }
 if (ui.hudDirty || now - hudAt > HUD_MS) { hudAt = now; syncHud() }
 drawFrame(now, marquee())
 drawMinimap(now)
 requestAnimationFrame(frame)
}

window.onresize = resize
resize()
startClassic()
requestAnimationFrame(frame)
const params = new URLSearchParams(location.search)
if (params.has('edit')) enterCollabEdit(params.get('room') || undefined)
else if (params.has('lobby')) openLobby()
