// Game rules and balance numbers. Change costs, stats and AI personalities here.

export type Team = 0 | 1 | 2 | 3 | 4 | 5
export type Axis = 0 | 1
export type Resource = 'Food' | 'Wood' | 'Stone' | 'Gold'
export type UnitKind = 'villager' | 'infantry' | 'ranged' | 'cavalry' | 'myth'
export type GodPower = 'heal' | 'meteor'
export type Age = 1 | 2 | 3
export type NextAge = 2 | 3

export const TEAMS: Team[] = [0, 1, 2, 3, 4, 5]
export const TEAM_HUE = [214, 4, 42, 278, 174, 22]          // Blue, Red, Gold, Purple, Teal, Orange
export const TEAM_NAME = ['Blue', 'Red', 'Gold', 'Purple', 'Teal', 'Orange']
export const TEAM_CSS = ['#3482e6', '#e0483e', '#d99e1a', '#9c52e0', '#1da69a', '#e8702a']
export const RESOURCES: Resource[] = ['Food', 'Wood', 'Stone', 'Gold']
export const MAX_POP = 60
export const MAX_QUEUE = 8

// ---------------------------------------------------------------- Tiles, resources and buildings
// Numeric ids are saved inside exported maps, so never renumber them.
export const WATER = 3
export const T = {
 TOWN_CENTER: 4, HOUSE: 5, FARM: 6, OLIVE: 7, PINE: 8, STONE: 9, GOLD: 10,
 LUMBER_CAMP: 11, GATE: 12, WALL: 13, BARRACKS: 14, TOWER: 15
} as const

export const names = [
 'Grass', 'Dirt', 'Sand', 'Water',
 'Town Center', 'House', 'Farm', 'Olive', 'Pines', 'Stone', 'Gold',
 'Lumber Camp', 'Gatehouse', 'Wall', 'Barracks', 'Watch Tower'
]
export const colors: Record<number, string> = { 7: '#329949', 8: '#24823b', 9: '#8996ac', 10: '#ffcb06' }
export const cargoColors: Record<Resource, string> = { Food: '#e65c4f', Wood: '#8b5a2b', Stone: '#8996ac', Gold: '#ffcb06' }

// What villagers gather from each tile id ('' = nothing).
export const item: ('' | Resource)[] = ['', '', '', '', '', '', 'Food', 'Wood', 'Wood', 'Stone', 'Gold', '', '', '', '', '']

const BUILDING_HP: Record<number, number> = {
 [T.TOWN_CENTER]: 850, [T.HOUSE]: 200, [T.FARM]: 140, [T.LUMBER_CAMP]: 200,
 [T.GATE]: 420, [T.WALL]: 220, [T.BARRACKS]: 450, [T.TOWER]: 340
}
export const building = (t: number) => BUILDING_HP[t] !== undefined
export const buildingMaxHp = (t: number) => BUILDING_HP[t]
export const isTreeType = (t: number) => t === T.OLIVE || t === T.PINE

const SIZE: Record<number, [number, number]> = {
 [T.TOWN_CENTER]: [5, 5], [T.HOUSE]: [2, 2], [T.FARM]: [3, 3], [T.LUMBER_CAMP]: [2, 2],
 [T.GATE]: [5, 1], [T.BARRACKS]: [4, 4], [T.TOWER]: [2, 2], [T.STONE]: [2, 2], [T.GOLD]: [2, 3]
}
const GATE_TURNED: [number, number] = [1, 5], ONE_CELL: [number, number] = [1, 1]
export function footprint(t: number, axis: Axis = 0): readonly [number, number] {
 return t === T.GATE && axis ? GATE_TURNED : SIZE[t] ?? ONE_CELL
}

export function resourceCapacity(t: number, tier: number) {
 if (t === T.GOLD) return 450
 if (t === T.STONE) return 300
 if (isTreeType(t)) return 30 * (tier + 1)
 return 150
}

// Drawn size of a full resource block: [width, depth, height]. Trees come in three heights.
type Box = readonly [number, number, number]
const BOX_GOLD: Box = [31, 46, 28], BOX_STONE: Box = [30, 30, 26]
const BOX_TREE: Box[] = [[15, 15, 12], [15, 15, 26], [15, 15, 42]]
export function resourceBox(t: number, tier: number): Box {
 return t === T.GOLD ? BOX_GOLD : t === T.STONE ? BOX_STONE : BOX_TREE[tier]
}
export const treeNames = ['Shrub', 'Tree', 'Tall tree']

export interface Plan { type: number; wood: number; stone: number; work: number }
export const plans: Plan[] = [
 { type: T.HOUSE, wood: 40, stone: 0, work: 10 },
 { type: T.FARM, wood: 60, stone: 0, work: 14 },
 { type: T.LUMBER_CAMP, wood: 80, stone: 0, work: 16 },
 { type: T.BARRACKS, wood: 100, stone: 20, work: 18 },
 { type: T.TOWER, wood: 40, stone: 40, work: 16 },
 { type: T.WALL, wood: 0, stone: 5, work: 3 },
 { type: T.GATE, wood: 30, stone: 15, work: 14 }
]
export const planFor = (type: number) => plans.find(p => p.type === type)

// ---------------------------------------------------------------- Ages
export const AGE_NAME = ['', 'Archaic Age', 'Classical Age', 'Heroic Age']
export const AGE_ROMAN = ['', 'I', 'II', 'III']
export interface AgeSpec { name: string; food: number; gold: number; time: number; dmgMult: number; hpMult: number; unlock: string }
export const AGE_SPEC: Record<NextAge, AgeSpec> = {
 2: { name: 'Classical Age', food: 300, gold: 200, time: 18, dmgMult: 1.2, hpMult: 1.2, unlock: '+20% combat stats · Healing Spring' },
 3: { name: 'Heroic Age', food: 500, gold: 350, time: 22, dmgMult: 1.45, hpMult: 1.45, unlock: '+45% stats · Colossus · Meteor Strike' }
}

// ---------------------------------------------------------------- Units
export interface UnitSpec {
 kind: UnitKind; name: string; role: string
 hp: number; speed: number; dmg: number; range: number; reload: number
 bonusVs?: UnitKind
 food: number; wood: number; gold: number; trainTime: number
}
export const UNIT_SPECS: Record<UnitKind, UnitSpec> = {
 villager: { kind: 'villager', name: 'Villager', role: 'Gather & build', hp: 45, speed: 68, dmg: 6, range: 1.35, reload: 1.15, food: 50, wood: 0, gold: 0, trainTime: 5 },
 infantry: { kind: 'infantry', name: 'Hoplite', role: 'Strong vs Cavalry', hp: 115, speed: 64, dmg: 14, range: 1.4, reload: 1.0, bonusVs: 'cavalry', food: 60, wood: 0, gold: 30, trainTime: 5 },
 ranged: { kind: 'ranged', name: 'Toxotes', role: 'Strong vs Infantry', hp: 75, speed: 66, dmg: 11, range: 5.5, reload: 1.2, bonusVs: 'infantry', food: 0, wood: 45, gold: 35, trainTime: 5 },
 cavalry: { kind: 'cavalry', name: 'Hippeus', role: 'Fast · vs Ranged', hp: 140, speed: 98, dmg: 15, range: 1.5, reload: 1.0, bonusVs: 'ranged', food: 50, wood: 0, gold: 60, trainTime: 6 },
 myth: { kind: 'myth', name: 'Colossus', role: 'Heroic Myth · Siege Titan', hp: 360, speed: 54, dmg: 32, range: 1.6, reload: 1.25, bonusVs: 'cavalry', food: 140, wood: 0, gold: 140, trainTime: 8 }
}
export const UNIT_KINDS = Object.keys(UNIT_SPECS) as UnitKind[]
export const BONUS_DAMAGE = 1.6   // vs the unit kind in `bonusVs`
export const SIEGE_DAMAGE = 1.8   // Colossus vs buildings

/** Units a building can train at the given age. */
export function trainableAt(buildingType: number, age: number): UnitKind[] {
 if (buildingType === T.TOWN_CENTER) return age >= 3 ? ['villager', 'myth'] : ['villager']
 if (buildingType === T.BARRACKS) return ['infantry', 'ranged', 'cavalry']
 return []
}

export const canTrain = (type: number) => type === T.TOWN_CENTER || type === T.BARRACKS

// ---------------------------------------------------------------- AI personalities
export type AiStyle = 'balanced' | 'rusher' | 'turtle' | 'archer' | 'boomer'
export interface AiStyleSpec {
 id: AiStyle; name: string; desc: string
 firstWave: number; waveEvery: number; raidMax: number; maxArmy: number   // seconds, seconds, soldiers, soldiers
 minRaidSize: number; maxTowers: number; keepHome: number
 mix: UnitKind[]; startVillagers: number; targetVils: number
 ratios: Record<Resource, number>
 defendRadius: number; targetPref: 'tc' | 'economy' | 'army' | 'outskirts'
 think: number; maxAge: Age     // seconds between economy decisions
 raidWarning: number            // seconds of notice before a raid sets off
}
export const AI_STYLE_ORDER: AiStyle[] = ['balanced', 'rusher', 'turtle', 'archer', 'boomer']
const NORMAL = { think: 1.5, maxAge: 3 as Age, raidWarning: 0 }
export const AI_STYLES: Record<AiStyle, AiStyleSpec> = {
 balanced: {
  id: 'balanced', name: 'Standard', desc: 'Balanced economy, mixed army & steady attacks',
  firstWave: 110, waveEvery: 65, raidMax: 8, maxArmy: 14, minRaidSize: 4, maxTowers: 1, keepHome: 0,
  mix: ['infantry', 'ranged', 'cavalry'], startVillagers: 10, targetVils: 12,
  ratios: { Food: 0.40, Wood: 0.25, Stone: 0.10, Gold: 0.25 },
  defendRadius: 11, targetPref: 'tc', ...NORMAL
 },
 rusher: {
  id: 'rusher', name: 'Rusher', desc: 'Fast Food & Gold economy pumping early Cavalry raids',
  firstWave: 55, waveEvery: 48, raidMax: 7, maxArmy: 14, minRaidSize: 3, maxTowers: 0, keepHome: 0,
  mix: ['cavalry', 'cavalry', 'infantry', 'cavalry', 'ranged'], startVillagers: 10, targetVils: 10,
  ratios: { Food: 0.46, Wood: 0.10, Stone: 0.0, Gold: 0.44 },
  defendRadius: 7, targetPref: 'economy', ...NORMAL
 },
 turtle: {
  id: 'turtle', name: 'Defender', desc: 'Mines Stone for walls & Watch Towers with archer defense',
  firstWave: 175, waveEvery: 95, raidMax: 8, maxArmy: 15, minRaidSize: 4, maxTowers: 3, keepHome: 5,
  mix: ['ranged', 'ranged', 'infantry', 'ranged'], startVillagers: 10, targetVils: 12,
  ratios: { Food: 0.28, Wood: 0.30, Stone: 0.22, Gold: 0.20 },
  defendRadius: 16, targetPref: 'tc', ...NORMAL
 },
 archer: {
  id: 'archer', name: 'Marksman', desc: 'Heavy Wood & Gold economy training Toxotes squads',
  firstWave: 85, waveEvery: 58, raidMax: 8, maxArmy: 15, minRaidSize: 4, maxTowers: 1, keepHome: 0,
  mix: ['ranged', 'ranged', 'ranged', 'infantry'], startVillagers: 10, targetVils: 12,
  ratios: { Food: 0.24, Wood: 0.42, Stone: 0.04, Gold: 0.30 },
  defendRadius: 10, targetPref: 'army', ...NORMAL
 },
 boomer: {
  id: 'boomer', name: 'Conqueror', desc: 'Booms villagers early, ages up fast & trains Colossi',
  firstWave: 155, waveEvery: 68, raidMax: 10, maxArmy: 18, minRaidSize: 5, maxTowers: 1, keepHome: 0,
  mix: ['cavalry', 'infantry', 'ranged', 'cavalry', 'infantry'], startVillagers: 10, targetVils: 16,
  ratios: { Food: 0.44, Wood: 0.20, Stone: 0.06, Gold: 0.30 },
  defendRadius: 12, targetPref: 'tc', ...NORMAL
 }
}

// ---------------------------------------------------------------- Difficulty
export type AiLevel = 'easy' | 'normal'
export const EASY_DAMAGE = 0.3
/** The same personalities for young and new players: a slower economy, a small army and late, small, announced raids. */
const easy = (s: AiStyleSpec): AiStyleSpec => ({
 ...s, firstWave: 300 + s.firstWave, waveEvery: 150, raidMax: 3, minRaidSize: 2, maxArmy: 5,
 maxTowers: Math.min(1, s.maxTowers), keepHome: Math.min(1, s.keepHome),
 startVillagers: 6, targetVils: 8, targetPref: 'outskirts', think: 4, maxAge: 2, raidWarning: 20
})
const EASY_STYLES = Object.fromEntries(AI_STYLE_ORDER.map(k => [k, easy(AI_STYLES[k])])) as Record<AiStyle, AiStyleSpec>
export const aiSpec = (style: AiStyle = 'balanced', level: AiLevel = 'normal') => (level === 'easy' ? EASY_STYLES : AI_STYLES)[style]
