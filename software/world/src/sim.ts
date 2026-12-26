// One step of the match. Solo play steps every frame; LAN play steps only when the server sends a turn.
import { tickAI } from './ai'
import { tickGodPowers, tickProjectiles } from './combat'
import { tickBuildings } from './production'
import { game, units } from './state'
import { tickHerds, tickTrees, tickUnit } from './units'

export function simStep(dt: number) {
 if (game.editing || game.over) return
 tickBuildings(dt)
 tickTrees(dt)
 tickHerds(dt)
 tickGodPowers(dt)
 tickAI(dt)
 tickProjectiles(dt)
 for (const u of units.slice()) if (u.hp > 0) tickUnit(u, dt)
}
