// The Build and Train menus at the bottom of the screen.
import {
 AGE_SPEC, footprint, MAX_QUEUE, names, plans, T, TEAM_HUE, trainableAt, UNIT_SPECS
} from './config'
import type { NextAge, Plan, UnitKind } from './config'
import { issueCmd } from './net'
import { structure, unitSprite } from './sprites'
import type { Sprite } from './sprites'
import { canPay, game, popCap, popUsed, teamAge, villagerTask } from './state'
import type { WorldObj } from './state'
import { hasSelectedVillagers, hint, myUnits, selected, setBoxing, ui } from './ui'
import { $ } from './view'

const panel = $('plans')
/** "60 food + 30 gold", skipping anything free. */
const costText = (parts: [number, string][]) => parts.filter(([n]) => n).map(([n, unit]) => n + unit).join(' + ')

function iconButton(sprite: Sprite, label: string, cost: string) {
 const b = document.createElement('button'), icon = new Image(), title = document.createElement('span'), small = document.createElement('small')
 icon.src = sprite.image.toDataURL()
 title.textContent = label; small.textContent = cost
 title.append(small); b.append(icon, title)
 return { b, title, small }
}

// Refreshes the open menu in place, so buttons are never rebuilt under the player's finger.
let updaters: (() => void)[] = []
export function updateMenu() {
 if (ui.menu === 'train' && (!ui.building || ui.building.site)) closeMenus()
 updaters.forEach(update => update())
}

function open(menu: 'build' | 'train') {
 ui.menu = menu
 panel.replaceChildren(); updaters = []
 panel.hidden = false
 $('build').textContent = menu === 'build' ? 'Cancel' : 'Build'
}
function stopPlacing() { ui.plan = null; ui.previewCell = -1; ui.wall = null }

/** Closes any menu and deselects the building. */
export function closeMenus() {
 ui.building = null
 stopPlacing()
 ui.menu = 'none'; updaters = []
 panel.hidden = true
 $('build').textContent = 'Build'
}
/** Stops placing, but leaves a Train menu open. */
export function closeBuild() {
 if (ui.menu === 'train') stopPlacing()
 else closeMenus()
}

// ---------------------------------------------------------------- Training
function trainButton(o: WorldObj, kind: UnitKind) {
 const spec = UNIT_SPECS[kind], team = game.myTeam
 const toggleAuto = () => issueCmd({ t: 'toggleAuto', team, objId: o.id, kind })
 const { b, title, small } = iconButton(unitSprite(kind, TEAM_HUE[team]), spec.name, costText([[spec.food, 'f'], [spec.wood, 'w'], [spec.gold, 'g']]))
 b.id = 'train_' + kind; b.dataset.kind = kind
 b.title = `${spec.role} · Left-click to train 1, right-click to toggle Auto-queue`
 const queued = document.createElement('span')
 queued.className = 'qbadge'
 title.insertBefore(queued, small)
 b.onclick = () => {
  const used = popUsed(team), cap = popCap(team)
  if (used >= cap) return hint(`Population full (${used}/${cap}). Build a House (+5 pop).`)
  if (!canPay(team, spec)) return hint(`Gather ${costText([[spec.food, ' food'], [spec.wood, ' wood'], [spec.gold, ' gold']])} to train ${spec.name}.`)
  if (o.queue.length >= MAX_QUEUE) return hint(`Queue full (${MAX_QUEUE}).`)
  issueCmd({ t: 'train', team, objId: o.id, kind })
 }
 b.oncontextmenu = e => { e.preventDefault(); toggleAuto() }

 const auto = document.createElement('button')
 auto.id = 'auto_' + kind; auto.className = 'auto-btn'; auto.type = 'button'; auto.textContent = '↻'
 auto.title = `Toggle Auto-queue for ${spec.name} (or right-click unit)`
 auto.setAttribute('aria-label', `Auto-queue ${spec.name}`)
 auto.onclick = toggleAuto

 const wrap = document.createElement('div')
 wrap.className = 'train-wrap'; wrap.dataset.kind = kind
 wrap.append(b, auto)
 updaters.push(() => {
  const isAuto = o.autoQueue.includes(kind), n = o.queue.filter(k => k === kind).length
  wrap.classList.toggle('auto-on', isAuto)
  auto.setAttribute('aria-pressed', String(isAuto))
  b.classList.toggle('short', !canPay(team, spec) || popUsed(team) >= popCap(team))
  queued.hidden = !n && !isAuto
  queued.textContent = [n ? `×${n}` : '', isAuto ? '↻' : ''].filter(Boolean).join(' ')
 })
 return wrap
}

function ageUpButton(o: WorldObj, target: NextAge) {
 const team = game.myTeam, spec = AGE_SPEC[target], cost = { food: spec.food, gold: spec.gold }
 const { b, title } = iconButton(structure(T.TOWN_CENTER, TEAM_HUE[team], target - 1), '', `${spec.food}f + ${spec.gold}g · ${spec.unlock}`)
 const label = document.createElement('b')
 label.className = 'age-lbl'
 title.prepend(label)
 b.id = 'ageUpBtn'; b.className = 'ageup-btn'; b.type = 'button'
 b.title = `Advance to ${spec.name}: ${spec.unlock}`
 const percent = () => `${Math.round((o.ageUp?.prog ?? 0) * 100)}%`
 b.onclick = () => {
  if (o.ageUp) return hint(`Advancing to ${spec.name} (${percent()})…`)
  if (!canPay(team, cost)) return hint(`Gather ${spec.food} food + ${spec.gold} gold to advance to ${spec.name}.`)
  issueCmd({ t: 'ageUp', team, objId: o.id })
 }
 updaters.push(() => {
  b.classList.toggle('short', !o.ageUp && !canPay(team, cost))
  b.classList.toggle('active', !!o.ageUp)
  label.textContent = o.ageUp ? `Advancing · ${percent()}` : `Advance · ${spec.name}`
 })
 return b
}

export function showTrainMenu(o: WorldObj) {
 stopPlacing()
 ui.power = null
 ui.building = o
 open('train')
 const age = teamAge[game.myTeam]
 panel.append(...trainableAt(o.type, age).map(kind => trainButton(o, kind)))
 if (o.type === T.TOWN_CENTER && age < 3) panel.append(ageUpButton(o, (age + 1) as NextAge))
 updateMenu()
}

// ---------------------------------------------------------------- Building
function planButton(p: Plan) {
 const gate = p.type === T.GATE, wall = p.type === T.WALL, axis = gate ? ui.gateAxis : 0
 const name = names[p.type], [w, h] = footprint(p.type, axis), price = { wood: p.wood, stone: p.stone }
 const cost = costText([[p.wood, ' wood'], [p.stone, ' stone']]) + (wall ? ' / tile' : gate ? ' on wall' : '')
 const { b } = iconButton(structure(p.type, TEAM_HUE[game.myTeam], wall ? 3 : axis), `${name} (${w}×${h})`, cost)
 b.id = 'plan' + p.type; b.dataset.planType = String(p.type)
 b.onclick = () => {
  if (!canPay(game.myTeam, price)) return hint(`Gather ${cost} for ${name}.`)
  if (!hasSelectedVillagers()) {
   const villagers = myUnits().filter(u => u.kind === 'villager')
   if (!villagers.length) return hint('Train a villager at the Town Center first.')
   selected.add(villagers.find(u => villagerTask(u) === 'idle') ?? villagers[0])
  }
  stopPlacing()
  ui.plan = p; ui.gateTurned = false
  setBoxing(false)
  updateMenu()
  hint(wall ? 'Wall · Left-drag to snap a wall line (right-click to cancel).'
   : gate ? 'Gatehouse · Click onto a straight 5-tile wall to convert it into a gate.'
   : `${name} · Left-click open land to build, Shift+click to chain.`)
 }
 updaters.push(() => {
  b.classList.toggle('short', !canPay(game.myTeam, price))
  b.classList.toggle('active', ui.plan === p)
 })
 return b
}

export function openBuildMenu() {
 ui.building = null
 open('build')
 panel.append(...plans.map(planButton))
 updateMenu()
}

/** Turns the gate being placed. */
export function turnGate() {
 ui.gateAxis = ui.gateAxis ? 0 : 1
 ui.gateTurned = true
 openBuildMenu()
}
