// Short-lived visuals. Nothing here may influence the match (it uses Math.random).

export const particles: {
 x: number; y: number; vx: number; vy: number; z: number; vz: number; color: string; age: number; life: number
}[] = []
export const shockwaves: { x: number; y: number; age: number; dur: number; maxR: number; color: string }[] = []
export const beams: { sx: number; sy: number; tx: number; ty: number; age: number; dur: number }[] = []
export const pings: { x: number; y: number; color: string; age: number }[] = []

export function addBeam(sx: number, sy: number, tx: number, ty: number, dur = 0.36) {
 beams.push({ sx, sy, tx, ty, age: 0, dur })
}

export function spawnBurst(x: number, y: number, color: string, n: number) {
 for (let k = 0; k < n; k++) {
  const a = Math.random() * Math.PI * 2, spd = 18 + Math.random() * 44
  particles.push({
   x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd * 0.55,
   z: 6 + Math.random() * 12, vz: 35 + Math.random() * 45,
   color, age: 0, life: 0.45 + Math.random() * 0.25
  })
 }
}

export function healSparkle(x: number, y: number) {
 const a = Math.random() * Math.PI * 2, r = Math.random() * 64
 particles.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.5, vx: 0, vy: -8, z: 2, vz: 28, color: '#84fff2', age: 0, life: 0.7 })
}

/** Ring drawn where a command was given. */
export function addPing(x: number, y: number, color: string) {
 pings.push({ x, y, color, age: 0 })
 if (pings.length > 12) pings.shift()
}

export function tickParticles(dt: number) {
 for (let k = particles.length - 1; k >= 0; k--) {
  const p = particles[k]
  p.age += dt
  if (p.age >= p.life) { particles.splice(k, 1); continue }
  p.x += p.vx * dt; p.y += p.vy * dt
  p.z = Math.max(0, p.z + p.vz * dt); p.vz -= 160 * dt
 }
 for (let k = beams.length - 1; k >= 0; k--) {
  if ((beams[k].age += dt) >= beams[k].dur) beams.splice(k, 1)
 }
}

export function tickShockwaves(dt: number) {
 for (let k = shockwaves.length - 1; k >= 0; k--) if ((shockwaves[k].age += dt) >= shockwaves[k].dur) shockwaves.splice(k, 1)
}

export function clearEffects() { particles.length = 0; shockwaves.length = 0; beams.length = 0 }

export function tickPings(dt: number) {
 for (let k = pings.length - 1; k >= 0; k--) if ((pings[k].age += dt) >= 0.4) pings.splice(k, 1)
}
