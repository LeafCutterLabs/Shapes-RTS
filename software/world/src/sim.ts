// One step of the match. Solo play steps every frame; LAN play steps only when the server sends a turn.
import { tickAI } from './ai'
import { tickGodPowers, tickProjectiles } from './combat'
import { tickBuildings } from './production'
import { game, units } from './state'
import type { Unit } from './state'
import { tickHerds, tickTrees, tickUnit } from './units'

const unitScratch: Unit[] = []

export function simStep(dt: number) {
 if (game.editing || game.over) return
 tickBuildings(dt)
 tickTrees(dt)
 tickHerds(dt)
 tickGodPowers(dt)
 tickAI(dt)
 tickProjectiles(dt)
 const n = units.length
 unitScratch.length = n
 for (let i = 0; i < n; i++) unitScratch[i] = units[i]
 for (let i = 0; i < n; i++) {
  const u = unitScratch[i]
  if (u.hp > 0) tickUnit(u, dt)
 }
 unitScratch.length = 0
}
