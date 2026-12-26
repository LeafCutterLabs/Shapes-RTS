// Instant rich hover tooltip card (#tip) for icon-first HUD and command menus.
import { $ } from './view'

const tip = $('tip')
let active: HTMLElement | null = null

function parseFallback(raw: string) {
 const parts = raw.split(/\s*·\s*/)
 return { title: parts[0] || '', desc: parts.slice(1).join(' · ') }
}

function showFor(el: HTMLElement) {
 // Move native `title` into `data-tip` so the browser's slow native tooltip never overlaps ours.
 const native = el.getAttribute('title')
 if (native) {
  el.dataset.tip = native
  el.removeAttribute('title')
 }
 const title = el.dataset.tipTitle || (el.dataset.tip ? parseFallback(el.dataset.tip).title : '')
 const key = el.dataset.tipKey || el.dataset.hk?.toUpperCase() || ''
 const cost = el.dataset.tipCost || ''
 const desc = el.dataset.tipDesc || (el.dataset.tip ? parseFallback(el.dataset.tip).desc : '')
 if (!title && !desc) { hide(); return }

 tip.replaceChildren()
 const head = document.createElement('div')
 head.className = 'tip-head'
 const nameEl = document.createElement('strong')
 nameEl.textContent = title
 head.append(nameEl)
 if (key) {
  const kbd = document.createElement('kbd')
  kbd.textContent = key
  head.append(kbd)
 }
 tip.append(head)
 if (cost) {
  const costEl = document.createElement('div')
  costEl.className = 'tip-cost'
  costEl.textContent = cost
  tip.append(costEl)
 }
 if (desc) {
  const descEl = document.createElement('div')
  descEl.className = 'tip-desc'
  descEl.textContent = desc
  tip.append(descEl)
 }

 tip.hidden = false
 const r = el.getBoundingClientRect()
 const tw = tip.offsetWidth, th = tip.offsetHeight
 const pad = 8
 let left = r.left + r.width / 2 - tw / 2
 left = Math.max(pad, Math.min(window.innerWidth - tw - pad, left))
 // Prefer above for bottom controls, below for top bar controls.
 const preferBelow = r.top < window.innerHeight * 0.35
 let top = preferBelow ? r.bottom + 8 : r.top - th - 8
 if (top < pad) top = r.bottom + 8
 if (top + th > window.innerHeight - pad) top = Math.max(pad, r.top - th - 8)
 tip.style.left = `${Math.round(left)}px`
 tip.style.top = `${Math.round(top)}px`
}

function hide() {
 active = null
 tip.hidden = true
}

function findTipTarget(node: EventTarget | null): HTMLElement | null {
 if (!(node instanceof Element)) return null
 return node.closest('[data-tip-title],[data-tip],[title]') as HTMLElement | null
}

document.addEventListener('pointerover', e => {
 if (e.pointerType === 'touch') return
 const el = findTipTarget(e.target)
 if (!el) { if (active) hide(); return }
 active = el
 showFor(el)
})

document.addEventListener('pointerout', e => {
 if (!active) return
 const next = findTipTarget(e.relatedTarget)
 if (next === active) return
 if (next) { active = next; showFor(next) } else hide()
})

document.addEventListener('pointerdown', hide, true)
window.addEventListener('blur', hide)

/** Helper to attach rich hover metadata to any button or chip. */
export function setTip(el: HTMLElement, title: string, desc = '', cost = '', key = '') {
 el.dataset.tipTitle = title
 el.dataset.tipDesc = desc
 el.dataset.tipCost = cost
 if (key) el.dataset.tipKey = key
 el.removeAttribute('title')
 if (active === el) showFor(el)
}
