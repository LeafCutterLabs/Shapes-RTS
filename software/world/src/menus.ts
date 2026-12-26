// The Build and Train menus at the bottom of the screen.
import {
 ABILITY_UPGRADE_ORDER, ABILITY_UPGRADES, AGE_SPEC, BUILDING_UPGRADES, buildingUpgradeSpec, colors, destroyRefund, footprint, MAX_ABILITY_LEVEL, MAX_BUILDING_LEVEL, MAX_QUEUE, names, plans, SIEGE_TOWER_SPECS, T, TEAM_HUE, TECH_IDS, techsForBuilding, TOWER_SPECS, trainableAt, UNIT_SPECS
} from './config'
import type { AbilityUpgrade, NextAge, Plan, TechSpec, TowerSpec, UnitKind } from './config'
import { issueCmd } from './net'
import { resourcePrism, structure, unitSprite } from './sprites'
import type { Sprite } from './sprites'
import { canPay, game, hasTech, objs, popCap, popUsed, teamAbilities, teamAge, teamSiegeTowerSpec, teamTechs, villagerTask } from './state'
import type { WorldObj } from './state'
import { hasSelectedVillagers, hint, myUnits, selected, setBoxing, setPower, ui } from './ui'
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
let shownSite = false, shownLevel = 1, shownSpec = '', shownStSpec = '', shownAge = 1, shownAbSig = '', shownTechSig = ''
const abSig = () => { const a = teamAbilities[game.myTeam]; return `${a.cooldown},${a.heal},${a.meteor}` }
const techSig = () => TECH_IDS.map(id => teamTechs[game.myTeam][id] ? '1' : '0').join('')
export function updateMenu() {
 if (ui.menu === 'train') {
  const b = ui.building
  if (!b || !objs.has(b.id)) { closeMenus(); return }
  const curSpec = b.towerSpec ? 'done:' + b.towerSpec : b.specProg ? 'prog:' + b.specProg.target : ''
  const curSt = teamSiegeTowerSpec[game.myTeam]
  if (shownSite !== !!b.site || shownLevel !== b.level || shownSpec !== curSpec || shownStSpec !== curSt || shownTechSig !== techSig() || (b.type === T.TOWN_CENTER && (shownAge !== teamAge[game.myTeam] || shownAbSig !== abSig()))) {
   showTrainMenu(b); return
  }
 }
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

function addKeyBadge(b: HTMLElement, key: string) {
 b.dataset.hk = key.toLowerCase()
 const hk = document.createElement('kbd')
 hk.className = 'hk'; hk.textContent = key.toUpperCase()
 b.append(hk)
}

const TRAIN_KEY: Record<UnitKind, string> = {
 villager: 'v', hero: 'h', infantry: 'i', ranged: 'r', cavalry: 'c', myth: 'm',
 ballista: 'g', catapult: 'c', siege_tower: 'v', trebuchet: 't'
}
const ABILITY_KEY: Record<AbilityUpgrade, string> = { cooldown: 'f', heal: 'e', meteor: 'm' }
const TECH_KEY: Record<string, string> = {
 boilingOil: 'o', longSight: 'n', economyTools: 't', plow: 'p',
 copperWeapons: 'e', copperArmor: 'f', masonry: 'm', divineFavor: 'f', siegeEngineers: 'j'
}

/** Handles keyboard shortcuts while a building action/train menu is open. */
export function triggerBuildingKey(key: string, shift: boolean): boolean {
 if (ui.menu !== 'train') return false
 const k = key.toLowerCase()
 const btn = panel.querySelector(`button[data-hk="${k}"]:not(:disabled)`) as HTMLButtonElement | null
 if (!btn) return false
 if (shift && btn.dataset.kind) {
  const auto = document.getElementById('auto_' + btn.dataset.kind) as HTMLButtonElement | null
  if (auto) { auto.click(); return true }
 }
 btn.click()
 return true
}

// ---------------------------------------------------------------- Training
function trainButton(o: WorldObj, kind: UnitKind) {
 const spec = UNIT_SPECS[kind], team = game.myTeam, hk = TRAIN_KEY[kind]
 const toggleAuto = () => issueCmd({ t: 'toggleAuto', team, objId: o.id, kind })
 const { b, title, small } = iconButton(unitSprite(kind, TEAM_HUE[team]), spec.name, costText([[spec.food, 'f'], [spec.wood, 'w'], [spec.gold, 'g'], [spec.favor, '✦']]))
 b.id = 'train_' + kind; b.dataset.kind = kind
 b.title = `${spec.role} · [${hk.toUpperCase()}] train 1, [Shift+${hk.toUpperCase()}] or right-click to toggle Auto-queue`
 addKeyBadge(b, hk)
 const queued = document.createElement('span')
 queued.className = 'qbadge'
 title.insertBefore(queued, small)
 b.onclick = () => {
  const used = popUsed(team), cap = popCap(team)
  if (used >= cap) return hint(`Population full (${used}/${cap}). Build a House (+5 pop).`)
  if (!canPay(team, spec)) return hint(`Gather ${costText([[spec.food, ' food'], [spec.wood, ' wood'], [spec.gold, ' gold'], [spec.favor, ' favor']])} to train ${spec.name}.`)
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
 b.title = `Advance to ${spec.name} [U]: ${spec.unlock}`
 addKeyBadge(b, 'u')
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

function upgradeButton(o: WorldObj) {
 const team = game.myTeam
 const nextTier = Math.max(0, Math.min(2, o.level))
 const variant = o.type === T.WALL ? (3 | (nextTier << 4))
  : o.type === T.GATE ? (o.axis | (nextTier << 1))
  : (o.type === T.TOWER || o.type === T.HOUSE) ? nextTier
  : 0
 const sprite = structure(o.type, TEAM_HUE[team], variant)
 if (o.level >= MAX_BUILDING_LEVEL) {
  const { b } = iconButton(sprite, `Lv ${o.level} · Max`, 'Fully upgraded')
  b.id = 'upgradeBtn'; b.className = 'upgrade-btn maxed'; b.type = 'button'; b.disabled = true
  return b
 }
 const target = o.level + 1, spec = buildingUpgradeSpec(o.type, target)!
 const cost = { wood: spec.wood, stone: spec.stone, gold: spec.gold }
 const costStr = costText([[spec.wood, 'w'], [spec.stone, 's'], [spec.gold, 'g']])
 const { b, title } = iconButton(sprite, '', `${costStr} · ${spec.desc}`)
 const label = document.createElement('b')
 label.className = 'age-lbl'
 title.prepend(label)
 b.id = 'upgradeBtn'; b.className = 'upgrade-btn'; b.type = 'button'
 b.title = `Upgrade ${names[o.type]} to Lv ${target} [U]: ${spec.desc}`
 addKeyBadge(b, 'u')
 const percent = () => `${Math.round((o.upgrade?.prog ?? 0) * 100)}%`
 b.onclick = () => {
  if (o.upgrade) return hint(`Upgrading ${names[o.type]} to Lv ${target} (${percent()})…`)
  if (!canPay(team, cost)) {
   return hint(`Gather ${costText([[spec.wood, ' wood'], [spec.stone, ' stone'], [spec.gold, ' gold']])} to upgrade ${names[o.type]}.`)
  }
  issueCmd({ t: 'upgradeBuilding', team, objId: o.id })
 }
 updaters.push(() => {
  b.classList.toggle('short', !o.upgrade && !canPay(team, cost))
  b.classList.toggle('active', !!o.upgrade)
  label.textContent = o.upgrade ? `Upgrading · ${percent()}` : `Upgrade · Lv ${target}`
 })
 return b
}

function destroyButton(o: WorldObj) {
 const team = game.myTeam, refund = destroyRefund(o.type)
 const refundText = costText([[refund.wood, 'w'], [refund.stone, 's']])
 const baseLabel = o.site ? 'Cancel build' : 'Destroy'
 const baseSub = refundText ? `Refund +${refundText}` : 'Remove building'
 const b = document.createElement('button'), icon = document.createElement('span'), title = document.createElement('span'), small = document.createElement('small')
 const label = document.createElement('b')
 b.id = 'destroyBtn'; b.className = 'destroy-btn'; b.type = 'button'
 icon.className = 'act-icon'; icon.textContent = '✕'
 label.textContent = baseLabel; small.textContent = baseSub
 title.append(label, small); b.append(icon, title)
 b.title = `${baseLabel} ${names[o.type]} [X or Del] (press twice to confirm)`
 addKeyBadge(b, 'x')
 let confirming = false, timer = 0
 const reset = () => {
  confirming = false; clearTimeout(timer)
  b.classList.remove('confirming')
  label.textContent = baseLabel; small.textContent = baseSub
 }
 b.onclick = () => {
  if (!confirming) {
   confirming = true
   b.classList.add('confirming')
   label.textContent = o.site ? 'Confirm cancel?' : 'Confirm destroy?'
   small.textContent = 'Click again to confirm'
   hint(`Click "${label.textContent}" again to remove ${names[o.type]}.`)
   timer = window.setTimeout(reset, 4000)
   return
  }
  reset()
  issueCmd({ t: 'destroyBuilding', team, objId: o.id })
 }
 return b
}

function abilityUpgradeButton(ability: AbilityUpgrade) {
 const team = game.myTeam, spec = ABILITY_UPGRADES[ability], cur = teamAbilities[team][ability]
 const b = document.createElement('button'), icon = document.createElement('span'), title = document.createElement('span'), small = document.createElement('small')
 const label = document.createElement('b')
 b.id = 'ab_' + ability; b.className = 'ability-btn'; b.type = 'button'
 icon.className = 'act-icon'; icon.textContent = spec.icon
 title.append(label, small); b.append(icon, title)
 if (cur >= MAX_ABILITY_LEVEL) {
  b.classList.add('maxed'); b.disabled = true
  label.textContent = `${spec.name} · Max`
  small.textContent = spec.levels[MAX_ABILITY_LEVEL - 1].desc
  return b
 }
 const lvSpec = spec.levels[cur], cost = { food: lvSpec.food, gold: lvSpec.gold }
 label.textContent = `${spec.name} Lv ${cur + 1}`
 small.textContent = `${lvSpec.food}f + ${lvSpec.gold}g · ${lvSpec.desc}`
 b.title = `Upgrade ${spec.name} to Lv ${cur + 1} [${ABILITY_KEY[ability].toUpperCase()}]: ${lvSpec.desc}`
 addKeyBadge(b, ABILITY_KEY[ability])
 b.onclick = () => {
  if (!canPay(team, cost)) return hint(`Gather ${lvSpec.food} food + ${lvSpec.gold} gold to upgrade ${spec.name}.`)
  issueCmd({ t: 'upgradeAbility', team, ability })
 }
 updaters.push(() => { b.classList.toggle('short', !canPay(team, cost)) })
 return b
}

function techButton(spec: TechSpec) {
 const team = game.myTeam, owned = hasTech(team, spec.id)
 const b = document.createElement('button'), icon = document.createElement('span'), title = document.createElement('span'), small = document.createElement('small')
 const label = document.createElement('b')
 b.id = 'tech_' + spec.id; b.className = 'tech-btn'; b.type = 'button'
 icon.className = 'act-icon'; icon.textContent = spec.icon
 title.append(label, small); b.append(icon, title)
 if (owned) {
  b.classList.add('maxed'); b.disabled = true
  label.textContent = `${spec.name} ✓`
  small.textContent = spec.desc
  return b
 }
 const cost = { food: spec.food, wood: spec.wood, stone: spec.stone, gold: spec.gold }
 const costStr = costText([[spec.food, 'f'], [spec.wood, 'w'], [spec.stone, 's'], [spec.gold, 'g']])
 label.textContent = spec.name
 small.textContent = `${costStr} · ${spec.desc}`
 const thk = TECH_KEY[spec.id]
 b.title = `Research ${spec.name}${thk ? ` [${thk.toUpperCase()}]` : ''}: ${spec.desc}`
 if (thk) addKeyBadge(b, thk)
 b.onclick = () => {
  if (!canPay(team, cost)) {
   return hint(`Gather ${costText([[spec.food, ' food'], [spec.wood, ' wood'], [spec.stone, ' stone'], [spec.gold, ' gold']])} to research ${spec.name}.`)
  }
  issueCmd({ t: 'researchTech', team, tech: spec.id })
 }
 updaters.push(() => { b.classList.toggle('short', !canPay(team, cost)) })
 return b
}

function towerSpecButton(o: WorldObj, spec: TowerSpec) {
 const team = game.myTeam, tier = Math.max(0, Math.min(2, o.level - 1))
 const def = TOWER_SPECS[spec], specBits = spec === 'oil' ? 1 : 2
 const sprite = structure(T.TOWER, TEAM_HUE[team], tier | (specBits << 2))
 const cls = spec === 'sun' ? 'sun-btn' : 'oil-btn'
 if (o.towerSpec === spec) {
  const { b } = iconButton(sprite, `${def.icon} ${def.name} ✓`, def.desc)
  b.id = 'spec_' + spec; b.className = `${cls} maxed`; b.type = 'button'; b.disabled = true
  return b
 }
 const cost = { wood: def.wood, stone: def.stone, gold: def.gold }
 const costStr = costText([[def.wood, 'w'], [def.stone, 's'], [def.gold, 'g']])
 const { b, title } = iconButton(sprite, '', `${costStr} · ${def.desc}`)
 const label = document.createElement('b')
 label.className = 'age-lbl'
 title.prepend(label)
 const shk = spec === 'oil' ? 'o' : 'l'
 b.id = 'spec_' + spec; b.className = cls; b.type = 'button'
 b.title = `Choose ${def.name} [${shk.toUpperCase()}] (mutually exclusive): ${def.desc}`
 addKeyBadge(b, shk)
 const percent = () => `${Math.round((o.specProg?.prog ?? 0) * 100)}%`
 b.onclick = () => {
  if (o.specProg?.target === spec) return hint(`Upgrading to ${def.name} (${percent()})…`)
  if (o.towerSpec || o.specProg) return
  if (!canPay(team, cost)) return hint(`Gather ${def.wood} wood + ${def.stone} stone + ${def.gold} gold for ${def.name}.`)
  issueCmd({ t: 'upgradeTowerSpec', team, objId: o.id, spec })
 }
 updaters.push(() => {
  const active = o.specProg?.target === spec
  b.classList.toggle('short', !active && !canPay(team, cost))
  b.classList.toggle('active', active)
  label.textContent = active ? `${def.name} · ${percent()}` : `${def.icon} ${def.name}`
 })
 return b
}

function siegeTowerSpecButton(spec: TowerSpec) {
 const team = game.myTeam, def = SIEGE_TOWER_SPECS[spec], chosen = teamSiegeTowerSpec[team]
 const sprite = unitSprite('siege_tower', TEAM_HUE[team], 0, 0, spec === 'oil' ? 1 : 2)
 const cls = spec === 'sun' ? 'sun-btn' : 'oil-btn'
 if (chosen === spec) {
  const { b } = iconButton(sprite, `${def.icon} ${def.name} ✓`, def.desc)
  b.id = 'siege_spec_' + spec; b.className = `${cls} maxed`; b.type = 'button'; b.disabled = true
  return b
 }
 const cost = { wood: def.wood, gold: def.gold }
 const costStr = costText([[def.wood, 'w'], [def.gold, 'g']])
 const { b } = iconButton(sprite, `${def.icon} ${def.name}`, `${costStr} · ${def.desc}`)
 const shk = spec === 'oil' ? 'o' : 'l'
 b.id = 'siege_spec_' + spec; b.className = cls; b.type = 'button'
 b.title = `Choose ${def.name} [${shk.toUpperCase()}] (mutually exclusive): ${def.desc}`
 addKeyBadge(b, shk)
 b.onclick = () => {
  if (teamSiegeTowerSpec[team]) return
  if (!canPay(team, cost)) return hint(`Gather ${def.wood} wood + ${def.gold} gold for ${def.name}.`)
  issueCmd({ t: 'chooseSiegeTowerSpec', team, spec })
 }
 updaters.push(() => { b.classList.toggle('short', !canPay(team, cost)) })
 return b
}

export function showTrainMenu(o: WorldObj) {
 stopPlacing()
 setPower(null)
 ui.building = o
 shownSite = !!o.site
 shownLevel = o.level
 shownSpec = o.towerSpec ? 'done:' + o.towerSpec : o.specProg ? 'prog:' + o.specProg.target : ''
 shownStSpec = teamSiegeTowerSpec[game.myTeam]
 shownAge = teamAge[game.myTeam]
 shownAbSig = abSig()
 shownTechSig = techSig()
 open('train')
 const age = teamAge[game.myTeam]
 if (!o.site) {
  panel.append(...trainableAt(o.type, age).map(kind => trainButton(o, kind)))
  if (o.type === T.TOWN_CENTER && age < 3) panel.append(ageUpButton(o, (age + 1) as NextAge))
  else if (o.type !== T.TOWN_CENTER && BUILDING_UPGRADES[o.type]) panel.append(upgradeButton(o))
  if (o.type === T.TOWER) {
   const locked = o.towerSpec ?? o.specProg?.target
   if (!locked || locked === 'oil') panel.append(towerSpecButton(o, 'oil'))
   if (!locked || locked === 'sun') panel.append(towerSpecButton(o, 'sun'))
  }
  if (o.type === T.BLACKSMITH) {
   const locked = teamSiegeTowerSpec[game.myTeam]
   if (!locked || locked === 'oil') panel.append(siegeTowerSpecButton('oil'))
   if (!locked || locked === 'sun') panel.append(siegeTowerSpecButton('sun'))
  }
  for (const tech of techsForBuilding(o.type)) if (age >= tech.age) panel.append(techButton(tech))
  if (o.type === T.TOWN_CENTER) {
   for (const ab of ABILITY_UPGRADE_ORDER) if (age >= ABILITY_UPGRADES[ab].age) panel.append(abilityUpgradeButton(ab))
  }
 }
 if (o.type !== T.TOWN_CENTER) panel.append(destroyButton(o))
 updateMenu()
}

// ---------------------------------------------------------------- Building
function pickPlan(p: Plan) {
 const gate = p.type === T.GATE, wall = p.type === T.WALL, plant = p.type === T.OLIVE, tc = p.type === T.TOWN_CENTER
 const name = plant ? 'Plant Tree' : names[p.type], price = { wood: p.wood, stone: p.stone }
 const cost = costText([[p.wood, 'w'], [p.stone, 's']]) + (wall || plant ? '/tile' : gate ? ' · wall' : tc ? ' · site' : '')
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
  : plant ? 'Plant Tree · Click or drag a line to plant saplings that grow into a forest barrier (right-click to cancel).'
  : gate ? 'Gatehouse · Click onto a straight 5-tile wall to convert it into a gate.'
  : tc ? 'Town Center · Click onto a neutral Settlement foundation to expand (+10 pop).'
  : `${name} · Left-click open land to build, Shift+click to chain.`)
}

export function selectPlanByKey(key: string): boolean {
 const p = plans.find(pl => pl.key === key)
 if (!p) return false
 if (ui.menu !== 'build') openBuildMenu()
 pickPlan(p)
 return true
}

function planButton(p: Plan) {
 const gate = p.type === T.GATE, wall = p.type === T.WALL, plant = p.type === T.OLIVE, tc = p.type === T.TOWN_CENTER, axis = gate ? ui.gateAxis : 0
 const name = plant ? 'Plant Tree' : names[p.type], [w, h] = footprint(p.type, axis), price = { wood: p.wood, stone: p.stone }
 const cost = costText([[p.wood, 'w'], [p.stone, 's']]) + (wall || plant ? '/tile' : gate ? ' · wall' : tc ? ' · site' : '')
 const spr = plant ? resourcePrism(15, 15, 26, colors[T.OLIVE]) : structure(p.type, TEAM_HUE[game.myTeam], wall ? 3 : axis)
 const { b } = iconButton(spr, `${name} (${w}×${h})`, cost)
 const hk = document.createElement('kbd')
 hk.className = 'hk'; hk.textContent = p.key.toUpperCase()
 b.append(hk)
 b.id = 'plan' + p.type; b.dataset.planType = String(p.type)
 b.title = `${name} [${p.key.toUpperCase()}] · ${cost}`
 b.onclick = () => pickPlan(p)
 updaters.push(() => {
  b.classList.toggle('short', !canPay(game.myTeam, price))
  b.classList.toggle('active', ui.plan === p)
 })
 return b
}

export function openBuildMenu() {
 setPower(null)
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
