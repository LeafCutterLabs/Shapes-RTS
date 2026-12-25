// The buttons around the edge of the screen, and the Block key.
import { AGE_NAME, building, colors, footprint, item, names, RESOURCES, T, TEAM_HUE, UNIT_KINDS, UNIT_SPECS, resourceBox } from './config'
import type { GodPower } from './config'
import { cycleVillagers } from './hud'
import { isHost, lobbyAction } from './lobby'
import { soloConfig, startClassic, startSolo } from './match'
import { closeBuild, closeMenus, openBuildMenu, showTrainMenu } from './menus'
import { isMuted, toggleMute, unlockSfx } from './sfx'
import { resourcePrism, structure, unitSprite } from './sprites'
import type { Sprite } from './sprites'
import { game, gpCooldown, teamAge, townCenter } from './state'
import { hasSelectedVillagers, hint, myUnits, selected, selectText, setBoxing, ui } from './ui'
import { $, home, view, zoomTo } from './view'

// ---------------------------------------------------------------- Top bar
/** Click selects the next villager on a job; Shift+click or right-click selects them all. */
function jobButton(id: string, job: Parameters<typeof cycleVillagers>[0]) {
 $(id).onclick = e => cycleVillagers(job, e.shiftKey)
 $(id).oncontextmenu = e => { e.preventDefault(); cycleVillagers(job, true) }
}
jobButton('idleFlag', 'idle')
let lastIdleClick = 0
window.addEventListener('pointerdown', e => {
 if (!$('idleFlag').contains(e.target as Node)) lastIdleClick = 0
}, true)
$('idleFlag').onclick = e => {
 const now = performance.now()
 const all = e.shiftKey || e.detail >= 2 || now - lastIdleClick < 350
 lastIdleClick = all ? 0 : now
 cycleVillagers('idle', all)
}
$('idleFlag').ondblclick = () => { lastIdleClick = 0; cycleVillagers('idle', true) }
jobButton('buildChip', 'build')
for (const r of RESOURCES) jobButton('res_' + r, r)

function jumpToTownCenter() {
 home()
 const tc = townCenter(game.myTeam)
 if (!tc || tc.site || game.editing) return
 selected.clear(); showTrainMenu(tc)
 hint(`Town Center (${AGE_NAME[teamAge[game.myTeam]]}) · Train units or advance Age below`)
}
$('popChip').onclick = $('ageBadge').onclick = jumpToTownCenter

const showMute = () => { $('muteBtn').textContent = isMuted() ? '🔇' : '🔊' }
$('muteBtn').onclick = () => { toggleMute(); showMute() }
showMute()

function powerButton(id: string, power: GodPower, minAge: number, name: string, how: string) {
 $(id).onclick = () => {
  unlockSfx()
  if (teamAge[game.myTeam] < minAge) return
  const wait = gpCooldown[game.myTeam][power]
  if (wait > 0) return hint(`${name} recharging (${Math.ceil(wait)}s).`)
  closeBuild()
  ui.power = ui.power === power ? null : power
  ui.hudDirty = true
  hint(ui.power ? `${name} · ${how} (right-click or Esc to cancel)` : 'God Power cancelled')
 }
}
powerButton('gpHeal', 'heal', 2, 'Healing Spring', 'Click anywhere on the map to summon')
powerButton('gpMeteor', 'meteor', 3, 'Meteor Strike', 'Click an enemy base or army to strike!')

// ---------------------------------------------------------------- Play controls
$('build').onclick = () => {
 if (ui.menu === 'build') { closeBuild(); return selectText() }
 openBuildMenu()
 hint(hasSelectedVillagers() ? 'Choose a building' : 'Choose a building (auto-assigns a villager if none selected)')
}
$('plus').onclick = () => zoomTo(view.zoom * 1.25)
$('minus').onclick = () => zoomTo(view.zoom / 1.25)
$('home').onclick = home
$('box').hidden = navigator.maxTouchPoints === 0
$('box').onclick = () => { setBoxing(!ui.boxing); hint(ui.boxing ? 'Drag around units' : 'Drag on open terrain to pan') }
$('all').onclick = () => {
 if (ui.menu === 'train') closeMenus()
 myUnits().forEach(u => selected.add(u))
 setBoxing(false); selectText()
}
$('clear').onclick = () => { selected.clear(); closeMenus(); setBoxing(false); selectText() }
$('restartBtn').onclick = () => {
 if (game.mode === 'solo') return startSolo(soloConfig)
 if (game.mode === 'classic') return startClassic()
 $('banner').hidden = true
 if (isHost()) lobbyAction('resetLobby')
 else $('lobby').hidden = false
}

// ---------------------------------------------------------------- Block key
function legend(sprite: Sprite, text: string) {
 const entry = document.createElement('div'), icon = new Image()
 icon.alt = ''; icon.src = sprite.image.toDataURL()
 entry.append(icon, text)
 $('legend').append(entry)
}
for (const k of UNIT_KINDS) legend(unitSprite(k, TEAM_HUE[0]), `${UNIT_SPECS[k].name} (${UNIT_SPECS[k].role})`)
for (const t of [T.OLIVE, T.STONE, T.GOLD, T.FARM, T.TOWN_CENTER, T.HOUSE, T.LUMBER_CAMP, T.BARRACKS, T.TOWER, T.GATE, T.WALL]) {
 const [w, h] = footprint(t), name = t === T.FARM ? 'Farm / Food' : item[t] === 'Wood' ? 'Wood' : names[t]
 const prism = () => { const [a, b, tall] = resourceBox(t, 1); return resourcePrism(a, b, tall, colors[t]) }
 legend(building(t) ? structure(t, TEAM_HUE[0], t === T.WALL ? 3 : 0) : prism(), `${name} (${w}×${h})`)
}
