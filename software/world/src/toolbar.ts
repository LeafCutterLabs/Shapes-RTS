// The buttons around the edge of the screen, and the Block key.
import { AGE_NAME, building, colors, footprint, GOD_POWER_SPECS, item, names, RELIC_SPECS, RESOURCES, T, TEAM_HUE, UNIT_KINDS, UNIT_SPECS, resourceBox } from './config'
import type { GodPower } from './config'
import { cooldownRate } from './combat'
import { cycleIdleMilitary, cycleVillagers, selectAllMilitary, syncHud } from './hud'
import { isHost, lobbyAction } from './lobby'
import { soloConfig, startClassic, startSolo } from './match'
import { closeBuild, closeMenus, openBuildMenu, openPowersMenu, showTrainMenu } from './menus'
import { issueCmd } from './net'
import { isMuted, toggleMute, unlockSfx } from './sfx'
import { relicSprite, resourcePrism, settlementSprite, structure, unitSprite } from './sprites'
import type { Sprite } from './sprites'
import { canPay, game, gpCooldown, teamAge, teamRelics, townCenter } from './state'
import type { Stance } from './state'
import { hasSelectedVillagers, hint, myUnits, selected, selectedIds, selectText, setAttackMove, setBoxing, setPower, ui } from './ui'
import { $, home, view, zoomTo } from './view'

// ---------------------------------------------------------------- Top bar
/** Click selects the next villager on a job; Shift+click or right-click selects them all. */
function jobButton(id: string, job: Parameters<typeof cycleVillagers>[0]) {
 $(id).onclick = e => cycleVillagers(job, e.shiftKey)
 $(id).oncontextmenu = e => { e.preventDefault(); cycleVillagers(job, true) }
}
jobButton('idleFlag', 'idle')
let lastIdleClick = 0, lastIdleMilClick = 0
window.addEventListener('pointerdown', e => {
 if (!$('idleFlag').contains(e.target as Node)) lastIdleClick = 0
 if (!$('idleMilFlag').contains(e.target as Node)) lastIdleMilClick = 0
}, true)
$('idleFlag').onclick = e => {
 const now = performance.now()
 const all = e.shiftKey || e.detail >= 2 || now - lastIdleClick < 350
 lastIdleClick = all ? 0 : now
 cycleVillagers('idle', all)
}
$('idleFlag').ondblclick = () => { lastIdleClick = 0; cycleVillagers('idle', true) }
$('idleMilFlag').onclick = e => {
 const now = performance.now()
 const all = e.shiftKey || e.detail >= 2 || now - lastIdleMilClick < 350
 lastIdleMilClick = all ? 0 : now
 cycleIdleMilitary(all)
}
$('idleMilFlag').ondblclick = () => { lastIdleMilClick = 0; cycleIdleMilitary(true) }
$('idleMilFlag').oncontextmenu = e => { e.preventDefault(); lastIdleMilClick = 0; cycleIdleMilitary(true) }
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
$('relicChip').onclick = () => {
 const list = teamRelics[game.myTeam]
 if (!list.length) return
 const text = list.map(k => { const s = RELIC_SPECS[k] ?? RELIC_SPECS[0]; return `${s.name} (${s.bonus})` }).join(' · ')
 hint(`Garrisoned Relics (${list.length}): ${text}`)
}

const showMute = () => { $('muteBtn').textContent = isMuted() ? '🔇' : '🔊' }
$('muteBtn').onclick = () => { toggleMute(); showMute() }
showMute()
$('keysBtn').onclick = () => { $('keysModal').hidden = !$('keysModal').hidden }
$('closeKeysBtn').onclick = () => { $('keysModal').hidden = true }
$('keysModal').onclick = e => { if (e.target === $('keysModal')) $('keysModal').hidden = true }

function powerButton(id: string, power: GodPower, minAge: number, name: string, how: string) {
 $(id).onclick = () => {
  unlockSfx()
  const team = game.myTeam, favor = GOD_POWER_SPECS[power].favor
  if (teamAge[team] < minAge) return
  const wait = gpCooldown[team][power]
  if (wait > 0) return hint(`${name} recharging (${Math.ceil(wait / cooldownRate(team))}s).`)
  if (!canPay(team, { favor })) return hint(`Need ${favor} Favor for ${name} (build a Temple & assign villagers to pray).`)
  closeBuild()
  setPower(ui.power === power ? null : power)
  hint(ui.power ? `${name} (${favor}✦) · ${how} (right-click or Esc to cancel)` : 'God Power cancelled')
 }
}
powerButton('gpHeal', 'heal', 2, 'Healing Spring', 'Click anywhere on the map to summon')
powerButton('gpMeteor', 'meteor', 3, 'Meteor Strike', 'Click an enemy base or army to strike!')
$('powersBtn').onclick = () => {
 unlockSfx()
 if (ui.menu === 'powers') { closeMenus(); return selectText() }
 openPowersMenu()
 hint('God Powers · Choose a power, then hover the map to preview and click to cast')
}

// ---------------------------------------------------------------- Play controls
$('build').onclick = () => {
 if (ui.menu === 'build') { closeBuild(); return selectText() }
 openBuildMenu()
 hint(hasSelectedVillagers() ? 'Choose a building' : 'Choose a building (auto-assigns a villager if none selected)')
}
$('atkMove').onclick = () => {
 if (!selected.size) return hint('Select units first, then click Attack-Move (or press Q).')
 setAttackMove(!ui.attackMove)
 hint(ui.attackMove ? 'Attack-Move · Click anywhere on the map (right-click or Esc to cancel)' : 'Attack-Move cancelled')
}
$('roamBtn').onclick = () => {
 unlockSfx()
 const ids = selectedIds()
 if (!ids.length) return hint('Select units first, then click Roam (or press O) to explore the map.')
 issueCmd({ t: 'roam', team: game.myTeam, ids })
 syncHud()
}
function stanceButton(id: string, stance: Stance) {
 $(id).onclick = () => {
  unlockSfx()
  const ids = selectedIds()
  if (!ids.length) return
  issueCmd({ t: 'setStance', team: game.myTeam, ids, stance })
  syncHud()
 }
}
stanceButton('stanceAgg', 'aggressive')
stanceButton('stanceDef', 'defensive')
stanceButton('stanceHold', 'stand')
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
$('allMil').onclick = () => selectAllMilitary(false)
$('allMil').ondblclick = () => selectAllMilitary(true)
$('clear').onclick = () => { selected.clear(); closeMenus(); setBoxing(false); selectText() }
let killTimer = 0
const resetKillBtn = () => {
 clearTimeout(killTimer)
 const b = $('killBtn')
 b.classList.remove('confirming')
 b.textContent = '🗑'
}
$('killBtn').onclick = () => {
 unlockSfx()
 const ids = selectedIds()
 if (!ids.length) return resetKillBtn()
 const b = $('killBtn')
 if (!b.classList.contains('confirming')) {
  b.classList.add('confirming')
  b.innerHTML = '!<span class=sr-only> Confirm delete?</span>'
  const n = ids.length
  hint(`Click Delete or press Delete again to remove ${n} unit${n === 1 ? '' : 's'} (frees ${n} pop).`)
  clearTimeout(killTimer)
  killTimer = window.setTimeout(resetKillBtn, 4000)
  return
 }
 resetKillBtn()
 issueCmd({ t: 'killUnits', team: game.myTeam, ids })
 syncHud()
}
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
for (const t of [T.OLIVE, T.STONE, T.GOLD, T.FARM, T.TOWN_CENTER, T.HOUSE, T.LUMBER_CAMP, T.BARRACKS, T.BLACKSMITH, T.TEMPLE, T.TOWER, T.GATE, T.WALL, T.SETTLEMENT, T.RELIC]) {
 const [w, h] = footprint(t), name = t === T.FARM ? 'Farm / Food' : item[t] === 'Wood' ? 'Wood' : names[t]
 const prism = () => { const [a, b, tall] = resourceBox(t, 1); return resourcePrism(a, b, tall, colors[t]) }
 const sp = t === T.SETTLEMENT ? settlementSprite() : t === T.RELIC ? relicSprite(0) : building(t) ? structure(t, TEAM_HUE[0], t === T.WALL ? 3 : 0) : prism()
 legend(sp, `${name} (${w}×${h})`)
}
