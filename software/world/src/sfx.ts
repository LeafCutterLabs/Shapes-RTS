// Lightweight zero-dependency Web Audio procedural SFX for Shapes RTS.
// Auto-unlocks on first user gesture; safely no-ops in headless browsers without audio.

export type SfxKind =
 | 'select' | 'cmd' | 'drop' | 'build' | 'train'
 | 'arrow' | 'laser' | 'hit' | 'raid' | 'ageUp' | 'heal' | 'meteor'
 | 'victory' | 'defeat'

let audioCtx: AudioContext | null = null
let muted = false
try { muted = localStorage.oliveBayMute === '1' } catch { }

const lastPlayed: Partial<Record<SfxKind, number>> = {}
const COOLDOWNS: Partial<Record<SfxKind, number>> = {
 arrow: 110, laser: 120, hit: 95, drop: 260, select: 50, cmd: 50, build: 120, train: 140
}

function ensureCtx(): AudioContext | null {
 if (muted) return null
 if (!audioCtx) {
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try { audioCtx = new Ctor() } catch { return null }
 }
 if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => { })
 return audioCtx
}

export function unlockSfx() {
 if (!muted) ensureCtx()
}
export function isMuted() { return muted }
export function toggleMute() {
 muted = !muted
 try { localStorage.oliveBayMute = muted ? '1' : '0' } catch { }
 if (!muted) { ensureCtx(); playSfx('select') }
 return muted
}

function tone(ctx: AudioContext, freq: number, endFreq: number, dur: number, type: OscillatorType, gainVal: number, delay = 0) {
 const t0 = ctx.currentTime + delay
 const osc = ctx.createOscillator()
 const g = ctx.createGain()
 osc.type = type
 osc.frequency.setValueAtTime(Math.max(30, freq), t0)
 if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + dur)
 g.gain.setValueAtTime(0.0001, t0)
 g.gain.linearRampToValueAtTime(gainVal, t0 + Math.min(0.015, dur * 0.25))
 g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
 osc.connect(g); g.connect(ctx.destination)
 osc.start(t0); osc.stop(t0 + dur + 0.02)
}

function noiseBurst(ctx: AudioContext, dur: number, filterFreq: number, gainVal: number, delay = 0) {
 const t0 = ctx.currentTime + delay
 const len = Math.max(1, Math.floor(ctx.sampleRate * dur))
 const buf = ctx.createBuffer(1, len, ctx.sampleRate)
 const data = buf.getChannelData(0)
 for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
 const src = ctx.createBufferSource()
 src.buffer = buf
 const filt = ctx.createBiquadFilter()
 filt.type = 'lowpass'; filt.frequency.setValueAtTime(filterFreq, t0)
 const g = ctx.createGain()
 g.gain.setValueAtTime(gainVal, t0)
 g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
 src.connect(filt); filt.connect(g); g.connect(ctx.destination)
 src.start(t0)
}

export function playSfx(kind: SfxKind) {
 if (muted) return
 const now = performance.now()
 const cd = COOLDOWNS[kind] ?? 0
 if (cd && now - (lastPlayed[kind] ?? 0) < cd) return
 lastPlayed[kind] = now

 const ctx = ensureCtx()
 if (!ctx) return

 switch (kind) {
  case 'select':
   tone(ctx, 520, 620, 0.06, 'triangle', 0.06)
   break
  case 'cmd':
   tone(ctx, 410, 560, 0.07, 'sine', 0.055)
   break
  case 'drop':
   tone(ctx, 680, 920, 0.09, 'sine', 0.045)
   break
  case 'build':
   tone(ctx, 190, 110, 0.09, 'triangle', 0.09)
   noiseBurst(ctx, 0.06, 900, 0.05)
   tone(ctx, 320, 440, 0.12, 'triangle', 0.05, 0.07)
   break
  case 'train':
   tone(ctx, 440, 440, 0.09, 'triangle', 0.06)
   tone(ctx, 660, 660, 0.14, 'triangle', 0.065, 0.07)
   break
  case 'arrow':
   tone(ctx, 340, 170, 0.09, 'triangle', 0.045)
   noiseBurst(ctx, 0.07, 2200, 0.03)
   break
  case 'laser':
   tone(ctx, 1180, 420, 0.16, 'sawtooth', 0.055)
   tone(ctx, 1760, 880, 0.14, 'sine', 0.045)
   break
  case 'hit':
   tone(ctx, 145, 70, 0.08, 'sawtooth', 0.05)
   noiseBurst(ctx, 0.05, 700, 0.045)
   break
  case 'raid':
   // Classic double brass warning horn
   tone(ctx, 196, 194, 0.24, 'sawtooth', 0.075, 0)
   tone(ctx, 293.6, 291, 0.38, 'sawtooth', 0.08, 0.22)
   break
  case 'ageUp':
   // Ascending ancient 4-note fanfare
   tone(ctx, 261.6, 261.6, 0.18, 'triangle', 0.09, 0)
   tone(ctx, 329.6, 329.6, 0.18, 'triangle', 0.09, 0.13)
   tone(ctx, 392.0, 392.0, 0.22, 'triangle', 0.095, 0.26)
   tone(ctx, 523.3, 523.3, 0.45, 'triangle', 0.11, 0.40)
   tone(ctx, 523.3, 523.3, 0.45, 'sine', 0.07, 0.40)
   break
  case 'heal':
   // Shimmering ascending harp arpeggio
   for (let i = 0; i < 5; i++) {
    const f = [392, 493.9, 587.3, 784, 987.8][i]
    tone(ctx, f, f * 1.02, 0.32, 'sine', 0.065, i * 0.065)
   }
   break
  case 'meteor':
   // Fiery descent whistle + heavy impact boom
   tone(ctx, 520, 85, 0.45, 'sawtooth', 0.08, 0)
   noiseBurst(ctx, 0.55, 650, 0.14, 0.28)
   tone(ctx, 95, 36, 0.55, 'triangle', 0.16, 0.30)
   break
  case 'victory':
   tone(ctx, 392, 392, 0.18, 'triangle', 0.09, 0)
   tone(ctx, 493.9, 493.9, 0.18, 'triangle', 0.09, 0.16)
   tone(ctx, 587.3, 587.3, 0.22, 'triangle', 0.09, 0.32)
   tone(ctx, 784, 784, 0.55, 'triangle', 0.11, 0.48)
   break
  case 'defeat':
   tone(ctx, 293.6, 285, 0.26, 'sawtooth', 0.07, 0)
   tone(ctx, 261.6, 252, 0.26, 'sawtooth', 0.07, 0.24)
   tone(ctx, 220, 196, 0.52, 'sawtooth', 0.08, 0.48)
   break
 }
}
