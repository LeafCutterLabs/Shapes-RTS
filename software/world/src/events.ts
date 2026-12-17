// The simulation never touches the page. It reports what happened here, and main.ts connects these
// to the HUD, menus and sound. With nothing connected the simulation still runs (for example in Node).
import type { Team, NextAge } from './config'
import type { SfxKind } from './sfx'
import type { Unit, WorldObj } from './state'

export const emit = {
 /** Message for the local player. */
 hint: (_msg: string) => { },
 sound: (_kind: SfxKind) => { },
 /** Stockpiles, queues or population changed. */
 changed: () => { },
 unitDied: (_u: Unit) => { },
 objRemoved: (_o: WorldObj) => { },
 ageReached: (_team: Team, _age: NextAge) => { },
 gameOver: (_outcome: 'victory' | 'defeat', _winner: string) => { }
}
