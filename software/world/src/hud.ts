// The top bar: stockpiles, villager counts, population, Age, God Powers and the idle flag.
import { abilityHealStats, abilityMeteorStats, AGE_NAME, AGE_ROMAN, RELIC_SPECS, RESOURCES, TEAM_CSS, TEAM_NAME } from './config'
import type { GodPower, Resource } from './config'
import { cooldownRate, GOD_POWERS } from './combat'
import { closeMenus, updateMenu } from './menus'
import { buildings, canPay, game, gpCooldown, isIdleMilitary, isMilitary, myStock, popCap, popUsed, teamAbilities, teamAge, teamRelics, townCenter, units, villagerTask } from './state'
import type { VillagerTask } from './state'
import { controlGroups, hint, selectControlGroup, selected, setBoxing, ui } from './ui'
import { $, lookAt, zoomTo } from './view'

export function villagerCounts() {
 const c: Record<VillagerTask, number> = { Food: 0, Wood: 0, Stone: 0, Gold: 0, Favor: 0, build: 0, idle: 0, other: 0 }
 for (const u of units) if (u.team === game.myTeam && u.kind === 'villager') c[villagerTask(u)]++
 return c
}

export function militaryCounts() {
 let total = 0, idle = 0
 for (const u of units) {
  if (u.team !== game.myTeam || !isMilitary(u)) continue
  total++
  if (isIdleMilitary(u)) idle++
 }
 return { total, idle }
}

// Only touch the page when a value really changed.
const shown = new Map<string, unknown>()
function show<V>(key: string, value: V, apply: (v: V) => void) {
 if (shown.get(key) === value) return
 shown.set(key, value)
 apply(value)
}
const text = (id: string, v: string) => show(id + '.text', v, v => { $(id).textContent = v })
const toggle = (id: string, cls: string, on: boolean) => show(id + '.' + cls, on, on => { $(id).classList.toggle(cls, on) })
const visible = (id: string, on: boolean) => show(id + '.visible', on, on => { $(id).hidden = !on })
/** Sets the number after a chip's little villager dot. */
const badge = (id: string, n: number) => show(id + '.badge', n, n => {
 $(id).childNodes[1].nodeValue = String(n)
 $(id).classList.toggle('zero', n === 0)
})

export function syncHud() {
 ui.hudDirty = false
 if (game.watching) {
  for (const {team, kind} of game.seats) {
   if (kind !== 'ai') continue
   const btn = $('watchTeam' + team) as HTMLButtonElement
   btn.disabled = !townCenter(team)
   const label = TEAM_NAME[team] + (btn.disabled ? ' - out' : ' / ' + AGE_ROMAN[teamAge[team]] + ' / ' + popUsed(team))
   if (btn.textContent !== label) btn.textContent = label
  }
  return
 }
 const team = game.myTeam, age = teamAge[team]
 // Single pass over units for pop, villager job counts, and military counts.
 const counts: Record<VillagerTask, number> = { Food: 0, Wood: 0, Stone: 0, Gold: 0, Favor: 0, build: 0, idle: 0, other: 0 }
 let livingPop = 0, milTotal = 0, milIdle = 0
 for (let i = 0; i < units.length; i++) {
  const u = units[i]
  if (u.team !== team) continue
  if (!(u.illusionLeft && u.illusionLeft > 0)) livingPop++
  if (u.kind === 'villager') counts[villagerTask(u)]++
  else { milTotal++; if (isIdleMilitary(u)) milIdle++ }
 }
 let queuedPop = 0
 for (const o of buildings.values()) if (o.team === team) queuedPop += o.queue.length
 const used = livingPop + queuedPop, cap = popCap(team)
 text('popVal', `${used}/${cap}`)
 toggle('popChip', 'full', used >= cap)
 for (const r of RESOURCES) {
  const have = myStock()[r]
  text('val_' + r, String(have))
  badge('vil_' + r, counts[r])
  show('res_' + r, `${r}: ${have}, ${counts[r]} villagers`, v => $('res_' + r).setAttribute('aria-label', v))
 }
 badge('vil_Build', counts.build)
 visible('buildChip', !game.editing && counts.build > 0)
 const relics = teamRelics[team]
 text('relicVal', String(relics.length))
 visible('relicChip', !game.editing && relics.length > 0)
 if (relics.length) {
  const desc = relics.map(k => { const s = RELIC_SPECS[k] ?? RELIC_SPECS[0]; return `${s.name} (${s.bonus})` }).join(' · ')
  show('relicChip.title', desc, v => { $('relicChip').title = `Garrisoned Relics: ${v}` })
 }
 text('idleCount', String(counts.idle))
 visible('idleFlag', !game.editing && counts.idle > 0)
 text('idleMilCount', String(milIdle))
 visible('idleMilFlag', !game.editing && milIdle > 0)
 visible('allMil', !game.editing && milTotal > 0)
 show('allMil.n', milTotal, n => {
  $('allMil').innerHTML = `🛡<span class=sr-only> Army (${n})</span><span class=mini-n>${n}</span>`
 })
 visible('atkMove', !game.editing && selected.size > 0)
 toggle('atkMove', 'active', ui.attackMove)
 visible('roamBtn', !game.editing && selected.size > 0)
 let anyRoaming = false, selMilCount = 0, allAgg = true, allDef = true, allHold = true
 const selIds: number[] = []
 for (const u of selected) {
  selIds.push(u.id)
  if (u.roaming) anyRoaming = true
  if (u.team === team && isMilitary(u)) {
   selMilCount++
   if (u.stance !== 'aggressive') allAgg = false
   if (u.stance !== 'defensive') allDef = false
   if (u.stance !== 'stand') allHold = false
  }
 }
 toggle('roamBtn', 'active', anyRoaming)
 visible('killBtn', !game.editing && selected.size > 0)
 const selSig = selIds.length ? selIds.sort((a, b) => a - b).join(',') : ''
 show('killBtn.sel', selSig, () => {
  const b = $('killBtn')
  if (b.classList.contains('confirming')) { b.classList.remove('confirming'); b.textContent = '🗑' }
 })
 visible('stances', !game.editing && selMilCount > 0)
 toggle('stanceAgg', 'active', selMilCount > 0 && allAgg)
 toggle('stanceDef', 'active', selMilCount > 0 && allDef)
 toggle('stanceHold', 'active', selMilCount > 0 && allHold)
 const grpKey = controlGroups.map((g, n) => n > 0 && g.size ? `${n}:${g.size}` : '').filter(Boolean).join(',')
 show('groups.sig', game.editing ? '' : grpKey, sig => {
  const box = $('groups')
  box.hidden = !sig
  box.replaceChildren()
  if (!sig) return
  for (let n = 1; n <= 9; n++) {
   const g = controlGroups[n]
   if (!g.size) continue
   const b = document.createElement('button')
   b.type = 'button'; b.className = 'grp-btn'; b.id = 'grp_' + n
   b.textContent = `${n} (${g.size})`
   b.title = `Control Group ${n} · Click to select, double-click to center camera`
   b.onclick = () => selectControlGroup(n, false)
   b.ondblclick = () => selectControlGroup(n, true)
   box.append(b)
  }
 })
 text('ageBadge', AGE_ROMAN[age])
 show('ageBadge.title', `${AGE_NAME[age]} · Click to jump to Town Center`, v => { $('ageBadge').title = v })
 const cdRate = cooldownRate(team), ab = teamAbilities[team]
 const power = (id: string, kind: GodPower, _label: string, icon: string, minAge: number, tip: string) => {
  const wait = Math.ceil(gpCooldown[team][kind] / cdRate)
  const favor = GOD_POWERS[kind].favor
  visible(id, !game.editing && age >= minAge)
  toggle(id, 'cooling', wait > 0)
  toggle(id, 'short', wait <= 0 && !canPay(team, { favor }))
  toggle(id, 'active', ui.power === kind)
  text(id, wait > 0 ? `${icon} ${wait}s` : icon)
  show(id + '.tip', tip, v => { $(id).dataset.tipDesc = v })
 }
 const hs = abilityHealStats(ab.heal), ms = abilityMeteorStats(ab.meteor)
 power('gpHeal', 'heal', 'Heal', '✨', 2, `Healing Spring (Lv ${ab.heal + 1}) · ${GOD_POWERS.heal.favor}✦ Favor · ${hs.rate} HP/s, ${hs.duration}s · ${Math.round(GOD_POWERS.heal.cooldown / cdRate)}s cooldown`)
 power('gpMeteor', 'meteor', 'Meteor', '☄', 3, `Meteor Strike (Lv ${ab.meteor + 1}) · ${GOD_POWERS.meteor.favor}✦ Favor · ${ms.unitDmg}/${ms.buildingDmg} dmg · ${Math.round(GOD_POWERS.meteor.cooldown / cdRate)}s cooldown`)
 updateMenu()
}

export function updateTeamBadge() {
 const el = $('teamBadge'), rivals = game.seats.filter(s => s.kind === 'ai')
 const panel = $('spectators'), speed = $('watchSpeed') as HTMLSelectElement
 panel.hidden = !game.watching
 panel.replaceChildren(speed)
 speed.value = '1'
 speed.onchange = () => { game.watchSpeed = Number(speed.value); speed.blur() }
 el.hidden = game.mode === 'classic'
 el.style.background = game.mode === 'solo' && !rivals.length ? '#2b8a57' : TEAM_CSS[game.myTeam]
 if (game.watching) {
  el.textContent = 'God View | ' + rivals.length + ' AI | Age / Population'
  el.style.background = '#18374a'
  for (const { team, name } of rivals) {
   const btn = document.createElement('button')
   btn.id = 'watchTeam' + team
   btn.style.setProperty('--team', TEAM_CSS[team])
   btn.title = name + ' - focus Town Center'
   btn.onclick = () => {
    const tc = townCenter(team)
    if (tc) { zoomTo(1); lookAt(tc.cx, tc.cy) }
   }
   panel.append(btn)
  }
  return
 }
 if (game.mode === 'lan') el.textContent = `${TEAM_NAME[game.myTeam]} · ${game.seats[game.myTeam].name || TEAM_NAME[game.myTeam]}`
 else if (!rivals.length) el.textContent = 'Solo · Peaceful Sandbox'
 else el.textContent = `Solo · ${rivals.length} AI (${rivals.length > 1 && new Set(rivals.map(s => s.allyGroup)).size === 1 ? 'All vs You' : 'FFA'})${rivals[0].aiLevel === 'easy' ? ' · Easy' : ''}`
}

// ---------------------------------------------------------------- Finding villagers by job
type Job = Resource | 'idle' | 'build'
const lastShown = new Map<Job, number>()

/** Selects the next villager doing a job and moves the camera there, or selects all of them. */
export function cycleVillagers(job: Job, all = false) {
 if (game.editing) return
 const list = units.filter(u => u.team === game.myTeam && u.kind === 'villager' && villagerTask(u) === job).sort((a, b) => a.id - b.id)
 const idle = job === 'idle', building = job === 'build', n = list.length, s = n > 1 ? 's' : ''
 if (!n) return hint(idle ? 'No idle villagers' : building ? 'No active builders' : `No villagers gathering ${job}`)

 const current = selected.size === 1 ? list.indexOf([...selected][0]) : -1
 selected.clear(); closeMenus(); setBoxing(false)
 if (all) {
  list.forEach(u => selected.add(u))
  lookAt(list[0].x, list[0].y)
  return hint(idle ? `${n} idle villager${s} selected · Right-click a resource or Build` : building ? `${n} builder${s} selected` : `${n} ${job} gatherer${s} selected`)
 }
 // Step by id, so nobody is skipped when someone leaves the list.
 const next = current >= 0 ? (current + 1) % n : Math.max(0, list.findIndex(u => u.id > (lastShown.get(job) ?? -1)))
 const u = list[next], at = `${next + 1}/${n}`
 lastShown.set(job, u.id)
 selected.add(u); lookAt(u.x, u.y)
 syncHud()
 hint(idle ? `Idle villager (${at}) · Click flag or press . for next, double-click or Shift+click for all`
  : building ? `Builder (${at}) · Click again for next`
  : `${job} gatherer (${at}) · Click again for next, Shift+click for all`)
}

let lastIdleMil = -1
/** Selects the next idle military unit and pans there, or selects all idle military. */
export function cycleIdleMilitary(all = false) {
 if (game.editing) return
 const list = units.filter(u => u.team === game.myTeam && isIdleMilitary(u)).sort((a, b) => a.id - b.id)
 const n = list.length, s = n > 1 ? 's' : ''
 if (!n) return hint('No idle military units')

 const current = selected.size === 1 ? list.indexOf([...selected][0]) : -1
 selected.clear(); closeMenus(); setBoxing(false)
 if (all) {
  list.forEach(u => selected.add(u))
  lookAt(list[0].x, list[0].y)
  syncHud()
  return hint(`${n} idle soldier${s} selected · Press Q for Attack-Move or pick a stance`)
 }
 const next = current >= 0 ? (current + 1) % n : Math.max(0, list.findIndex(u => u.id > lastIdleMil))
 const u = list[next], at = `${next + 1}/${n}`
 lastIdleMil = u.id
 selected.add(u); lookAt(u.x, u.y)
 syncHud()
 hint(`Idle soldier (${at}) · Click flag or press , for next, double-click or Shift+click for all`)
}

/** Selects all living military units of the local player (excluding villagers). */
export function selectAllMilitary(center = false) {
 if (game.editing) return
 const list = units.filter(u => u.team === game.myTeam && isMilitary(u))
 if (!list.length) return hint('No military units trained yet · Train soldiers at a Barracks or Temple')
 if (ui.menu === 'train') closeMenus()
 selected.clear()
 let sx = 0, sy = 0
 for (const u of list) { selected.add(u); sx += u.x; sy += u.y }
 if (center) lookAt(sx / list.length, sy / list.length)
 setBoxing(false)
 syncHud()
 hint(`${list.length} military unit${list.length === 1 ? '' : 's'} selected · Press Q for Attack-Move or choose a stance`)
}
