// The Solo Skirmish setup screen.
import { AI_STYLE_ORDER, AI_STYLES, TEAM_CSS, TEAM_NAME } from './config'
import type { AiLevel, AiStyle } from './config'
import { leaveLobby } from './lobby'
import { soloConfig, startSolo } from './match'
import type { SoloConfig } from './match'
import { $ } from './view'

const watch = $('godView') as HTMLInputElement
const mapSelect = $('soloMap') as HTMLSelectElement
const diplomacySelect = $('soloDip') as HTMLSelectElement
const levelSelect = $('soloLevel') as HTMLSelectElement
const countButtons = $('soloCountBar').querySelectorAll<HTMLButtonElement>('.count-btn')
const copy = (c: SoloConfig): SoloConfig => ({ ...c, styles: c.styles.slice() })
let draft = copy(soloConfig)

function rivalRow(i: number) {
 const team = i + 1, style = team === 0 ? draft.blueStyle ?? 'balanced' : draft.styles[i] ?? AI_STYLE_ORDER[i % AI_STYLE_ORDER.length]
 const make = (tag: string, cls: string, text = '') => { const el = document.createElement(tag); el.className = cls; el.textContent = text; return el }
 const row = make('div', 'ai-row'), swatch = make('span', 'swatch'), meta = make('div', 'ai-meta')
 const desc = make('div', 'ai-desc', AI_STYLES[style].desc), select = document.createElement('select')
 swatch.style.background = TEAM_CSS[team]
 meta.append(make('div', 'ai-title', `${TEAM_NAME[team]} AI`), desc)
 select.dataset.aiIndex = String(i)
 select.setAttribute('aria-label', `${TEAM_NAME[team]} AI style`)
 for (const key of AI_STYLE_ORDER) select.add(new Option(AI_STYLES[key].name, key, false, key === style))
 select.onchange = () => {
  const choice = select.value as AiStyle
  if (team === 0) draft.blueStyle = choice
  else draft.styles[i] = choice
  desc.textContent = AI_STYLES[choice].desc
 }
 row.append(swatch, meta, select)
 return row
}

function render() {
 const n = draft.enemyCount
 watch.checked = !!draft.watching
 $('countLabel').textContent = watch.checked ? 'AI players:' : 'AI Enemies:'
 $('startSoloBtn').textContent = watch.checked ? 'Watch battle' : 'Start Solo Match'
 countButtons.forEach(b => {
  const count = Number(b.dataset.n)
  b.hidden = watch.checked && !count
  b.textContent = String(count + Number(watch.checked))
  b.classList.toggle('active', count === n)
 })
 mapSelect.hidden = watch.checked
 // Only Six Shores has room for more than one rival.
 for (const opt of mapSelect.options) if (opt.value !== 'six_shores') opt.disabled = n > 1
 if (n > 1) draft.mapName = 'six_shores'
 mapSelect.value = draft.mapName
 diplomacySelect.value = draft.diplomacy
 diplomacySelect.hidden = watch.checked || n < 2
 levelSelect.value = draft.level
 levelSelect.hidden = n === 0
 $('randAiBtn').hidden = n === 0
 if (n) return $('soloEnemies').replaceChildren(...(watch.checked ? [rivalRow(-1)] : []), ...Array.from({ length: n }, (_, i) => rivalRow(i)))
 const note = document.createElement('div')
 note.className = 'sandbox-note'
 note.textContent = 'Peaceful Sandbox — No enemy bases or raids. Build, farm, wall up, and clear forests at your own pace.'
 $('soloEnemies').replaceChildren(note)
}

function openSetup() {
 draft = copy(soloConfig)
 $('banner').hidden = true
 $('lobby').hidden = true
 $('soloModal').hidden = false
 render()
}

countButtons.forEach(b => { b.onclick = () => { draft.enemyCount = Number(b.dataset.n); render() } })
watch.onchange = () => {
 draft.watching = watch.checked
 if (watch.checked) draft.enemyCount = Math.max(1, draft.enemyCount)
 render()
}
mapSelect.onchange = () => { draft.mapName = mapSelect.value as SoloConfig['mapName'] }
diplomacySelect.onchange = () => { draft.diplomacy = diplomacySelect.value as SoloConfig['diplomacy'] }
levelSelect.onchange = () => { draft.level = levelSelect.value as AiLevel }
$('randAiBtn').onclick = () => {
 if (draft.watching) draft.blueStyle = AI_STYLE_ORDER[Math.floor(Math.random() * AI_STYLE_ORDER.length)]
 draft.styles = draft.styles.map(() => AI_STYLE_ORDER[Math.floor(Math.random() * AI_STYLE_ORDER.length)])
 render()
}
$('cancelSoloBtn').onclick = () => { $('soloModal').hidden = true }
$('startSoloBtn').onclick = () => { leaveLobby(); startSolo(draft) }
$('soloBtn').onclick = openSetup
$('bannerSetupBtn').onclick = openSetup
