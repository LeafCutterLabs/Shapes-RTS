// The Solo Skirmish setup screen.
import { AI_STYLE_ORDER, AI_STYLES, TEAM_CSS, TEAM_NAME } from './config'
import type { AiLevel, AiStyle } from './config'
import { leaveLobby } from './lobby'
import { soloConfig, startSolo } from './match'
import type { SoloConfig } from './match'
import { $ } from './view'

const mapSelect = $('soloMap') as HTMLSelectElement
const diplomacySelect = $('soloDip') as HTMLSelectElement
const levelSelect = $('soloLevel') as HTMLSelectElement
const countButtons = $('soloCountBar').querySelectorAll<HTMLButtonElement>('.count-btn')
const copy = (c: SoloConfig): SoloConfig => ({ ...c, styles: c.styles.slice() })
let draft = copy(soloConfig)

function rivalRow(i: number) {
 const team = i + 1, style = draft.styles[i] ?? AI_STYLE_ORDER[i % AI_STYLE_ORDER.length]
 const make = (tag: string, cls: string, text = '') => { const el = document.createElement(tag); el.className = cls; el.textContent = text; return el }
 const row = make('div', 'ai-row'), swatch = make('span', 'swatch'), meta = make('div', 'ai-meta')
 const desc = make('div', 'ai-desc', AI_STYLES[style].desc), select = document.createElement('select')
 swatch.style.background = TEAM_CSS[team]
 meta.append(make('div', 'ai-title', `${TEAM_NAME[team]} AI`), desc)
 select.dataset.aiIndex = String(i)
 select.setAttribute('aria-label', `${TEAM_NAME[team]} AI style`)
 for (const key of AI_STYLE_ORDER) select.add(new Option(AI_STYLES[key].name, key, false, key === style))
 select.onchange = () => {
  draft.styles[i] = select.value as AiStyle
  desc.textContent = AI_STYLES[draft.styles[i]].desc
 }
 row.append(swatch, meta, select)
 return row
}

function render() {
 const n = draft.enemyCount
 countButtons.forEach(b => b.classList.toggle('active', Number(b.dataset.n) === n))
 // Only Six Shores has room for more than one rival.
 for (const opt of mapSelect.options) if (opt.value !== 'six_shores') opt.disabled = n > 1
 if (n > 1) draft.mapName = 'six_shores'
 mapSelect.value = draft.mapName
 diplomacySelect.value = draft.diplomacy
 diplomacySelect.hidden = n < 2
 levelSelect.value = draft.level
 levelSelect.hidden = n === 0
 $('randAiBtn').hidden = n === 0
 if (n) return $('soloEnemies').replaceChildren(...Array.from({ length: n }, (_, i) => rivalRow(i)))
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
mapSelect.onchange = () => { draft.mapName = mapSelect.value as SoloConfig['mapName'] }
diplomacySelect.onchange = () => { draft.diplomacy = diplomacySelect.value as SoloConfig['diplomacy'] }
levelSelect.onchange = () => { draft.level = levelSelect.value as AiLevel }
$('randAiBtn').onclick = () => {
 draft.styles = draft.styles.map(() => AI_STYLE_ORDER[Math.floor(Math.random() * AI_STYLE_ORDER.length)])
 render()
}
$('cancelSoloBtn').onclick = () => { $('soloModal').hidden = true }
$('startSoloBtn').onclick = () => { leaveLobby(); startSolo(draft) }
$('soloBtn').onclick = openSetup
$('bannerSetupBtn').onclick = openSetup
