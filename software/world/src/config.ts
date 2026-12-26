// Game rules and balance numbers. Change costs, stats and AI personalities here.

export type Team = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
export type Axis = 0 | 1
export type Resource = 'Food' | 'Wood' | 'Stone' | 'Gold' | 'Favor'
export type GatherResource = 'Food' | 'Wood' | 'Stone' | 'Gold'
export type UnitKind = 'villager' | 'infantry' | 'ranged' | 'cavalry' | 'hero' | 'myth' | 'ballista' | 'catapult' | 'siege_tower' | 'trebuchet'
export type GodPower =
 | 'forest' | 'goldvein' | 'harvest' | 'skyeye'
 | 'heal' | 'quicksand' | 'shock' | 'mirage' | 'mist' | 'stonering' | 'frost' | 'aegis' | 'warcry'
 | 'meteor' | 'tornado' | 'storm'
export type AbilityUpgrade = 'cooldown' | 'heal' | 'meteor' | 'mastery'
export type TowerSpec = 'oil' | 'sun'
export type TechId = 'longSight' | 'economyTools' | 'plow' | 'copperWeapons' | 'copperArmor' | 'masonry' | 'divineFavor' | 'siegeEngineers'
export type Age = 1 | 2 | 3
export type NextAge = 2 | 3

export const TEAMS: Team[] = [0, 1, 2, 3, 4, 5, 6, 7]
export const TEAM_HUE = [214, 4, 42, 278, 174, 22, 320, 104]          // Blue, Red, Gold, Purple, Teal, Orange
export const TEAM_NAME = ['Blue', 'Red', 'Gold', 'Purple', 'Teal', 'Orange', 'Pink', 'Green']
export const TEAM_CSS = ['#3482e6', '#e0483e', '#d99e1a', '#9c52e0', '#1da69a', '#e8702a', '#e75ca7', '#78bb40']
export const RESOURCES: Resource[] = ['Food', 'Wood', 'Stone', 'Gold', 'Favor']
/** Every player, human or computer, begins with this many villagers, a Town Center and nothing else. */
export const STARTING_VILLAGERS = 5
export const MAX_POP = 80
export const MAX_QUEUE = 8

// ---------------------------------------------------------------- Tiles, resources and buildings
// Numeric ids are saved inside exported maps, so never renumber them.
export const WATER = 3
export const T = {
 TOWN_CENTER: 4, HOUSE: 5, FARM: 6, OLIVE: 7, PINE: 8, STONE: 9, GOLD: 10,
 LUMBER_CAMP: 11, GATE: 12, WALL: 13, BARRACKS: 14, TOWER: 15,
 SETTLEMENT: 16, RELIC: 17, TEMPLE: 18, BLACKSMITH: 19
} as const

export const names = [
 'Grass', 'Dirt', 'Sand', 'Water',
 'Town Center', 'House', 'Farm', 'Olive', 'Pines', 'Stone', 'Gold',
 'Resource Depot', 'Gatehouse', 'Wall', 'Barracks', 'Watch Tower',
 'Settlement', 'Relic', 'Temple', 'Blacksmith'
]
export const colors: Record<number, string> = { 7: '#329949', 8: '#24823b', 9: '#8996ac', 10: '#ffcb06', 16: '#c9b48a', 17: '#e08cff', 18: '#5ce6ff', 19: '#e08b4a' }
export const cargoColors: Record<Resource, string> = { Food: '#e65c4f', Wood: '#8b5a2b', Stone: '#8996ac', Gold: '#ffcb06', Favor: '#5ce6ff' }

// What villagers gather from each tile id ('' = nothing).
export const item: ('' | Resource)[] = ['', '', '', '', '', '', 'Food', 'Wood', 'Wood', 'Stone', 'Gold', '', '', '', '', '', '', '', 'Favor', '']

const BUILDING_HP: Record<number, number> = {
 [T.TOWN_CENTER]: 850, [T.HOUSE]: 200, [T.FARM]: 140, [T.LUMBER_CAMP]: 200,
 [T.GATE]: 420, [T.WALL]: 220, [T.BARRACKS]: 450, [T.TOWER]: 340, [T.TEMPLE]: 420, [T.BLACKSMITH]: 440
}
export const building = (t: number) => BUILDING_HP[t] !== undefined
export const buildingMaxHp = (t: number) => BUILDING_HP[t]
export const isTreeType = (t: number) => t === T.OLIVE || t === T.PINE

const SIZE: Record<number, [number, number]> = {
 [T.TOWN_CENTER]: [5, 5], [T.HOUSE]: [2, 2], [T.FARM]: [3, 3], [T.LUMBER_CAMP]: [2, 2],
 [T.GATE]: [5, 1], [T.BARRACKS]: [4, 4], [T.TOWER]: [2, 2], [T.STONE]: [2, 2], [T.GOLD]: [2, 3],
 [T.SETTLEMENT]: [5, 5], [T.TEMPLE]: [3, 3], [T.BLACKSMITH]: [3, 3]
}
const GATE_TURNED: [number, number] = [1, 5], ONE_CELL: [number, number] = [1, 1]
export function footprint(t: number, axis: Axis = 0): readonly [number, number] {
 if (t === T.GOLD && axis) return [3, 2]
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

export interface Plan { type: number; key: string; wood: number; stone: number; work: number }
export const plans: Plan[] = [
 { type: T.HOUSE, key: 'h', wood: 40, stone: 0, work: 10 },
 { type: T.FARM, key: 'f', wood: 60, stone: 0, work: 14 },
 { type: T.LUMBER_CAMP, key: 'd', wood: 80, stone: 0, work: 16 },
 { type: T.BARRACKS, key: 'b', wood: 100, stone: 20, work: 18 },
 { type: T.BLACKSMITH, key: 'k', wood: 110, stone: 35, work: 18 },
 { type: T.TEMPLE, key: 'e', wood: 100, stone: 40, work: 18 },
 { type: T.TOWER, key: 't', wood: 50, stone: 50, work: 17 },
 { type: T.WALL, key: 'w', wood: 0, stone: 5, work: 3 },
 { type: T.GATE, key: 'g', wood: 30, stone: 15, work: 14 },
 { type: T.OLIVE, key: 'p', wood: 5, stone: 0, work: 2.5 },
 { type: T.TOWN_CENTER, key: 'c', wood: 200, stone: 100, work: 30 }
]
export const planFor = (type: number) => plans.find(p => p.type === type)

// ---------------------------------------------------------------- Relics & Vision
export interface RelicSpec { id: number; name: string; bonus: string }
export const RELIC_SPECS: RelicSpec[] = [
 { id: 0, name: 'Pelt of Argus', bonus: '+2 vision range' },
 { id: 1, name: 'Anvil of Hephaestus', bonus: '+15% soldier damage' },
 { id: 2, name: 'Girdle of Hippolyta', bonus: '+15% villager gather speed' },
 { id: 3, name: 'Sistrum of Bast', bonus: '+20% tower & TC arrow damage' }
]
// ---------------------------------------------------------------- Livestock / Herdables (AoM-style)
export interface HerdSpec {
 id: number; name: string; radius: number; height: number; speed: number
 foodStart: number; foodMax: number; fattenRate: number
 hue: number; sat: number; light: number
}
export const HERD_SPECS: readonly HerdSpec[] = [
 { id: 0, name: 'Goat',  radius: 4.5, height: 8.5, speed: 52, foodStart: 100, foodMax: 180, fattenRate: 2.0, hue: 36, sat: 9,  light: 66 }, // warm light grey
 { id: 1, name: 'Sheep', radius: 5.2, height: 9.0, speed: 48, foodStart: 120, foodMax: 200, fattenRate: 2.2, hue: 38, sat: 14, light: 74 }, // soft wool grey-cream
 { id: 2, name: 'Pig',   radius: 5.9, height: 8.5, speed: 46, foodStart: 140, foodMax: 220, fattenRate: 2.4, hue: 26, sat: 20, light: 54 }, // dusty taupe-brown
 { id: 3, name: 'Cow',   radius: 7.0, height: 9.2, speed: 42, foodStart: 180, foodMax: 280, fattenRate: 2.8, hue: 26, sat: 36, light: 40 }, // warm saddle brown
 { id: 4, name: 'Ox',    radius: 8.0, height: 9.8, speed: 38, foodStart: 220, foodMax: 320, fattenRate: 3.0, hue: 24, sat: 22, light: 30 }  // deep dark brown-grey
]
export const VISION_UNIT: Record<UnitKind, number> = {
 villager: 7, infantry: 7, ranged: 8, cavalry: 10, hero: 9, myth: 8,
 ballista: 9, catapult: 9, siege_tower: 8, trebuchet: 12
}
export const VISION_BUILDING: Record<number, number> = {
 [T.TOWN_CENTER]: 13, [T.TOWER]: 14, [T.BARRACKS]: 7, [T.BLACKSMITH]: 7, [T.TEMPLE]: 8, [T.HOUSE]: 6, [T.FARM]: 5, [T.LUMBER_CAMP]: 6, [T.GATE]: 6, [T.WALL]: 4
}

// ---------------------------------------------------------------- Building upgrades & demolish
export const MAX_BUILDING_LEVEL = 3
export interface BuildingUpgradeSpec {
 wood: number; stone: number; gold: number; time: number; hpMult: number; desc: string
}
export const BUILDING_UPGRADES: Partial<Record<number, readonly [BuildingUpgradeSpec, BuildingUpgradeSpec]>> = {
 [T.HOUSE]: [
  { wood: 35, stone: 0, gold: 20, time: 8, hpMult: 1.5, desc: '+3 pop · +50% HP' },
  { wood: 55, stone: 0, gold: 40, time: 10, hpMult: 2.0, desc: '+4 pop · +100% HP' }
 ],
 [T.FARM]: [
  { wood: 45, stone: 0, gold: 25, time: 8, hpMult: 1.5, desc: '14 Food/load · +50% HP' },
  { wood: 70, stone: 0, gold: 45, time: 10, hpMult: 2.0, desc: '18 Food/load · +100% HP' }
 ],
 [T.LUMBER_CAMP]: [
  { wood: 50, stone: 0, gold: 25, time: 8, hpMult: 1.5, desc: '+30% drop-off · +50% HP' },
  { wood: 80, stone: 0, gold: 50, time: 10, hpMult: 2.0, desc: '+60% drop-off · +100% HP' }
 ],
 [T.BARRACKS]: [
  { wood: 70, stone: 0, gold: 40, time: 10, hpMult: 1.4, desc: '+30% train speed · +40% HP' },
  { wood: 110, stone: 0, gold: 70, time: 12, hpMult: 1.8, desc: '+60% train speed · +80% HP' }
 ],
 [T.BLACKSMITH]: [
  { wood: 75, stone: 25, gold: 45, time: 10, hpMult: 1.4, desc: '+30% siege build speed · +40% HP' },
  { wood: 120, stone: 40, gold: 80, time: 12, hpMult: 1.8, desc: '+60% siege build speed · +80% HP' }
 ],
 [T.TEMPLE]: [
  { wood: 70, stone: 25, gold: 45, time: 10, hpMult: 1.4, desc: '+35% Favor & train speed · +40% HP' },
  { wood: 110, stone: 40, gold: 80, time: 12, hpMult: 1.8, desc: '+70% Favor & train speed · +80% HP' }
 ],
 [T.TOWER]: [
  { wood: 40, stone: 35, gold: 30, time: 10, hpMult: 1.6, desc: 'Taller · +50% dmg · +1 range · +60% HP' },
  { wood: 60, stone: 50, gold: 60, time: 12, hpMult: 2.3, desc: 'Tallest · +110% dmg · +2 range · +130% HP' }
 ],
 [T.WALL]: [
  { wood: 0, stone: 10, gold: 5, time: 4, hpMult: 2.2, desc: 'Taller · 2.2× HP' },
  { wood: 0, stone: 15, gold: 10, time: 5, hpMult: 3.5, desc: 'Tallest · 3.5× HP' }
 ],
 [T.GATE]: [
  { wood: 0, stone: 25, gold: 20, time: 6, hpMult: 2.0, desc: 'Taller · 2× HP' },
  { wood: 0, stone: 40, gold: 35, time: 8, hpMult: 3.2, desc: 'Tallest · 3.2× HP' }
 ]
}
export function buildingUpgradeSpec(type: number, targetLevel: number): BuildingUpgradeSpec | undefined {
 const list = BUILDING_UPGRADES[type]
 return list && targetLevel >= 2 && targetLevel <= MAX_BUILDING_LEVEL ? list[targetLevel - 2] : undefined
}
export function buildingLevelHpMult(type: number, level: number) {
 return level <= 1 ? 1 : (buildingUpgradeSpec(type, level)?.hpMult ?? 1)
}
export const housePopBonus = (level: number) => level >= 3 ? 12 : level === 2 ? 8 : 5
export const farmFoodLoad = (level: number) => level >= 3 ? 18 : level === 2 ? 14 : 10
export const lumberCampBonus = (level: number) => level >= 3 ? 1.6 : level === 2 ? 1.3 : 1
export const barracksTrainMult = (level: number) => level >= 3 ? 1.6 : level === 2 ? 1.3 : 1
export const templeFavorMult = (level: number) => level >= 3 ? 1.7 : level === 2 ? 1.35 : 1
export const towerLevelBonus = (level: number) =>
 level >= 3 ? { dmgMult: 2.1, rangeAdd: 2 } : level === 2 ? { dmgMult: 1.5, rangeAdd: 1 } : { dmgMult: 1, rangeAdd: 0 }
export interface TowerSpecDef {
 name: string; icon: string; wood: number; stone: number; gold: number; time: number
 hpMult: number; dmgMult: number; rangeAdd: number; reload: number; desc: string
}
export const TOWER_SPECS: Record<TowerSpec, TowerSpecDef> = {
 oil: {
  name: 'Arrow & Oil Tower', icon: '🔥', wood: 90, stone: 60, gold: 90, time: 7,
  hpMult: 1.3, dmgMult: 1.15, rangeAdd: 0.5, reload: 1.0,
  desc: 'Area effect · 3-arrow volley + boiling tar AoE (+30% HP)'
 },
 sun: {
  name: 'Sun Tower', icon: '☀', wood: 100, stone: 80, gold: 120, time: 8,
  hpMult: 1.35, dmgMult: 2.1, rangeAdd: 2, reload: 0.78,
  desc: 'Focused · giant sun mirror laser (+2 range, +110% dmg, +35% HP)'
 }
}
export interface SiegeTowerSpecDef {
 name: string; icon: string; wood: number; gold: number
 dmgMult: number; rangeAdd: number; splash: number; desc: string
}
export const SIEGE_TOWER_SPECS: Record<TowerSpec, SiegeTowerSpecDef> = {
 oil: {
  name: 'Siege Tower: Oil & Volley', icon: '🔥', wood: 110, gold: 100,
  dmgMult: 1.1, rangeAdd: 0.5, splash: 2.1,
  desc: 'Area effect · splash tar volleys + close boiling oil'
 },
 sun: {
  name: 'Siege Tower: Sun Beam', icon: '☀', wood: 120, gold: 120,
  dmgMult: 1.75, rangeAdd: 1.8, splash: 0,
  desc: 'Focused · sun mirror laser beam (+1.8 range, +75% dmg)'
 }
}
export function destroyRefund(type: number) {
 const plan = planFor(type)
 return { wood: plan ? Math.floor(plan.wood * 0.5) : 0, stone: plan ? Math.floor(plan.stone * 0.5) : 0 }
}

// ---------------------------------------------------------------- Ages
export const AGE_NAME = ['', 'Archaic Age', 'Classical Age', 'Heroic Age']
export const AGE_ROMAN = ['', 'I', 'II', 'III']
export interface AgeSpec { name: string; food: number; gold: number; time: number; dmgMult: number; hpMult: number; unlock: string }
export const AGE_SPEC: Record<NextAge, AgeSpec> = {
 2: { name: 'Classical Age', food: 300, gold: 200, time: 18, dmgMult: 1.2, hpMult: 1.2, unlock: '+20% combat stats · Hero · Siege Tower · Healing Spring' },
 3: { name: 'Heroic Age', food: 500, gold: 350, time: 22, dmgMult: 1.45, hpMult: 1.45, unlock: '+45% stats · Colossus · Trebuchet · Meteor Strike' }
}

// ---------------------------------------------------------------- Units
export type ProjectileKind = 'arrow' | 'bolt' | 'boulder' | 'fireboulder'
export interface UnitSpec {
 kind: UnitKind; name: string; role: string
 hp: number; speed: number; dmg: number; range: number; reload: number
 bonusVs?: UnitKind
 buildingMult?: number
 splash?: number
 projectile?: ProjectileKind
 food: number; wood: number; gold: number; favor: number; trainTime: number
}
export const UNIT_SPECS: Record<UnitKind, UnitSpec> = {
 villager: { kind: 'villager', name: 'Villager', role: 'Gather, build & pray', hp: 45, speed: 68, dmg: 6, range: 1.35, reload: 1.15, food: 50, wood: 0, gold: 0, favor: 0, trainTime: 5 },
 infantry: { kind: 'infantry', name: 'Hoplite', role: 'Strong vs Cavalry', hp: 115, speed: 64, dmg: 14, range: 1.4, reload: 1.0, bonusVs: 'cavalry', food: 60, wood: 0, gold: 30, favor: 0, trainTime: 5 },
 ranged: { kind: 'ranged', name: 'Toxotes', role: 'Strong vs Infantry', hp: 75, speed: 66, dmg: 11, range: 5.5, reload: 1.2, bonusVs: 'infantry', food: 0, wood: 45, gold: 35, favor: 0, trainTime: 5 },
 cavalry: { kind: 'cavalry', name: 'Hippeus', role: 'Fast · vs Ranged', hp: 160, speed: 102, dmg: 16, range: 1.5, reload: 1.0, bonusVs: 'ranged', food: 50, wood: 0, gold: 60, favor: 0, trainTime: 6 },
 hero: { kind: 'hero', name: 'Hero', role: 'Strong vs Myth · Self-heals', hp: 165, speed: 74, dmg: 18, range: 1.5, reload: 0.95, bonusVs: 'myth', food: 85, wood: 0, gold: 55, favor: 0, trainTime: 6 },
 myth: { kind: 'myth', name: 'Colossus', role: 'Heroic Myth · Strong vs Humans & Buildings', hp: 360, speed: 54, dmg: 32, range: 1.6, reload: 1.25, buildingMult: 1.8, food: 140, wood: 0, gold: 140, favor: 15, trainTime: 8 },
 ballista: { kind: 'ballista', name: 'Giant Crossbow', role: 'Siege · Long-range bolts vs Infantry', hp: 135, speed: 46, dmg: 26, range: 8.0, reload: 1.8, bonusVs: 'infantry', buildingMult: 1.5, projectile: 'bolt', food: 0, wood: 100, gold: 60, favor: 0, trainTime: 7 },
 catapult: { kind: 'catapult', name: 'Catapult', role: 'Siege · Splash boulders vs Buildings', hp: 175, speed: 42, dmg: 36, range: 8.5, reload: 2.8, buildingMult: 2.4, splash: 2.0, projectile: 'boulder', food: 0, wood: 120, gold: 80, favor: 0, trainTime: 8 },
 siege_tower: { kind: 'siege_tower', name: 'Siege Tower', role: 'Armored Assault · High HP vs Walls & Towers', hp: 480, speed: 44, dmg: 28, range: 4.5, reload: 1.3, buildingMult: 2.5, projectile: 'arrow', food: 0, wood: 140, gold: 80, favor: 0, trainTime: 9 },
 trebuchet: { kind: 'trebuchet', name: 'Trebuchet', role: 'Heroic Siege · Extreme-range flaming boulders', hp: 220, speed: 34, dmg: 58, range: 11.5, reload: 4.0, buildingMult: 3.2, splash: 2.6, projectile: 'fireboulder', food: 0, wood: 180, gold: 130, favor: 0, trainTime: 10 }
}
export const UNIT_KINDS = Object.keys(UNIT_SPECS) as UnitKind[]
export const isSiegeKind = (k: UnitKind) => k === 'ballista' || k === 'catapult' || k === 'siege_tower' || k === 'trebuchet'
export const BONUS_DAMAGE = 1.6   // vs the unit kind in `bonusVs`
export const HERO_VS_MYTH = 2.5   // Hero counter multiplier vs Myth units
export const MYTH_VS_HUMAN = 1.4  // Myth bonus vs human soldiers (infantry/ranged/cavalry)
export const SIEGE_DAMAGE = 1.8   // Legacy fallback for buildings

/** Units a building can train at the given age. */
export function trainableAt(buildingType: number, age: number): UnitKind[] {
 if (buildingType === T.TOWN_CENTER) return age >= 2 ? ['villager', 'hero'] : ['villager']
 if (buildingType === T.BARRACKS) return ['infantry', 'ranged', 'cavalry']
 if (buildingType === T.TEMPLE) return age >= 3 ? ['hero', 'myth'] : age >= 2 ? ['hero'] : []
 if (buildingType === T.BLACKSMITH) return age >= 3 ? ['ballista', 'catapult', 'siege_tower', 'trebuchet'] : age >= 2 ? ['ballista', 'catapult', 'siege_tower'] : ['ballista', 'catapult']
 return []
}

export const canTrain = (type: number) => type === T.TOWN_CENTER || type === T.BARRACKS || type === T.TEMPLE || type === T.BLACKSMITH

// ---------------------------------------------------------------- AI personalities
export type AiStyle = 'balanced' | 'rusher' | 'turtle' | 'archer' | 'boomer'
export interface AiStyleSpec {
 id: AiStyle; name: string; desc: string
 firstWave: number; waveEvery: number; raidMax: number; maxArmy: number   // seconds, seconds, soldiers, soldiers
 minRaidSize: number; maxTowers: number; keepHome: number
 mix: UnitKind[]; targetVils: number
 ratios: Record<GatherResource, number>
 defendRadius: number; targetPref: 'tc' | 'economy' | 'army' | 'outskirts'
 think: number; maxAge: Age     // seconds between economy decisions
 raidWarning: number            // seconds of notice before a raid sets off
}
export const AI_STYLE_ORDER: AiStyle[] = ['balanced', 'rusher', 'turtle', 'archer', 'boomer']
const NORMAL = { think: 1.5, maxAge: 3 as Age, raidWarning: 0 }
export const AI_STYLES: Record<AiStyle, AiStyleSpec> = {
 balanced: {
  id: 'balanced', name: 'Standard', desc: 'Balanced economy, mixed army & steady attacks',
  firstWave: 165, waveEvery: 60, raidMax: 12, maxArmy: 20, minRaidSize: 4, maxTowers: 1, keepHome: 0,
  mix: ['infantry', 'ranged', 'cavalry'], targetVils: 13,
  ratios: { Food: 0.38, Wood: 0.26, Stone: 0.10, Gold: 0.26 },
  defendRadius: 11, targetPref: 'tc', ...NORMAL
 },
 rusher: {
  id: 'rusher', name: 'Rusher', desc: 'Fast Food & Gold economy pumping early Cavalry raids',
  firstWave: 115, waveEvery: 48, raidMax: 11, maxArmy: 19, minRaidSize: 3, maxTowers: 1, keepHome: 0,
  mix: ['cavalry', 'cavalry', 'infantry', 'cavalry', 'ranged'], targetVils: 10,
  ratios: { Food: 0.44, Wood: 0.14, Stone: 0.04, Gold: 0.38 },
  defendRadius: 9, targetPref: 'economy', ...NORMAL
 },
 turtle: {
  id: 'turtle', name: 'Defender', desc: 'Mines Stone for Watch Towers with archer defense',
  firstWave: 235, waveEvery: 90, raidMax: 10, maxArmy: 18, minRaidSize: 4, maxTowers: 1, keepHome: 3,
  mix: ['ranged', 'ranged', 'infantry', 'ranged'], targetVils: 13,
  ratios: { Food: 0.32, Wood: 0.28, Stone: 0.16, Gold: 0.24 },
  defendRadius: 14, targetPref: 'tc', ...NORMAL
 },
 archer: {
  id: 'archer', name: 'Marksman', desc: 'Heavy Wood & Gold economy training Toxotes squads',
  firstWave: 155, waveEvery: 58, raidMax: 11, maxArmy: 19, minRaidSize: 4, maxTowers: 1, keepHome: 0,
  mix: ['ranged', 'ranged', 'ranged', 'infantry'], targetVils: 13,
  ratios: { Food: 0.28, Wood: 0.38, Stone: 0.06, Gold: 0.28 },
  defendRadius: 10, targetPref: 'army', ...NORMAL
 },
 boomer: {
  id: 'boomer', name: 'Conqueror', desc: 'Booms villagers early, ages up fast & trains Colossi',
  firstWave: 180, waveEvery: 60, raidMax: 14, maxArmy: 24, minRaidSize: 5, maxTowers: 1, keepHome: 0,
  mix: ['cavalry', 'infantry', 'ranged', 'cavalry', 'infantry'], targetVils: 16,
  ratios: { Food: 0.42, Wood: 0.22, Stone: 0.06, Gold: 0.30 },
  defendRadius: 12, targetPref: 'tc', ...NORMAL
 }
}

// ---------------------------------------------------------------- Difficulty
export type AiLevel = 'easy' | 'normal'
export const EASY_DAMAGE = 0.3
/** The same personalities for young and new players: a slower economy, a small army and late, small, announced raids. */
const easy = (s: AiStyleSpec): AiStyleSpec => ({
 ...s, firstWave: 240 + s.firstWave, waveEvery: 150, raidMax: 3, minRaidSize: 2, maxArmy: 5,
 maxTowers: Math.min(1, s.maxTowers), keepHome: Math.min(1, s.keepHome),
 targetVils: 8, targetPref: 'outskirts', think: 4, maxAge: 2, raidWarning: 20
})
const EASY_STYLES = Object.fromEntries(AI_STYLE_ORDER.map(k => [k, easy(AI_STYLES[k])])) as Record<AiStyle, AiStyleSpec>
export const aiSpec = (style: AiStyle = 'balanced', level: AiLevel = 'normal') => (level === 'easy' ? EASY_STYLES : AI_STYLES)[style]

// ---------------------------------------------------------------- God Powers & Ability upgrades
export const GOD_POWER_ORDER: readonly GodPower[] = [
 'forest', 'goldvein', 'harvest', 'skyeye',
 'heal', 'quicksand', 'shock', 'mirage', 'mist', 'stonering', 'frost', 'aegis', 'warcry',
 'meteor', 'tornado', 'storm'
]
export interface GodPowerSpec {
 name: string; icon: string; age: Age; favor: number; cooldown: number; radius: number; buildingRadius: number
 color: string; desc: string; how: string
}
export const GOD_POWER_SPECS: Record<GodPower, GodPowerSpec> = {
 forest:    { name: 'Grow Forest',      icon: '🌲', age: 1, favor: 10, cooldown: 55, radius: 74,  buildingRadius: 0,   color: '#46c96b', desc: 'Sprouts harvestable trees on open land',          how: 'Click open land to grow a grove or block a pass' },
 goldvein:  { name: 'Gold Vein',        icon: '🪙', age: 1, favor: 20, cooldown: 70, radius: 42,  buildingRadius: 0,   color: '#ffd43b', desc: 'Summons a Gold Mine (or refills one +300g)',      how: 'Click open land or an existing Gold Mine' },
 harvest:   { name: 'Harvest Blessing', icon: '☀', age: 1, favor: 15, cooldown: 60, radius: 105, buildingRadius: 0,   color: '#ffe066', desc: '2× gather & farm speed in area (20s)',            how: 'Click over your villagers or Farms' },
 skyeye:    { name: 'Sky Eye',          icon: '🔭', age: 1, favor: 10, cooldown: 45, radius: 165, buildingRadius: 0,   color: '#8ce3ff', desc: 'Reveals Fog of War in a huge circle (25s)',       how: 'Click anywhere to spy through the fog' },
 heal:      { name: 'Healing Spring',   icon: '✨', age: 2, favor: 20, cooldown: 75, radius: 95,  buildingRadius: 0,   color: '#5cf5e6', desc: 'Heals allied units inside over 25s',              how: 'Click anywhere on the map to summon' },
 quicksand: { name: 'Quicksand Trap',   icon: '🏜', age: 2, favor: 15, cooldown: 55, radius: 85,  buildingRadius: 0,   color: '#e6b85c', desc: 'Hidden trap · slows & damages enemies (9s)',      how: 'Click a choke point to hide a Quicksand trap' },
 shock:     { name: 'Shock Rune',       icon: '⚡', age: 2, favor: 18, cooldown: 60, radius: 80,  buildingRadius: 0,   color: '#5ce1ff', desc: 'Hidden rune · stuns (3.5s) & zaps enemies',       how: 'Click ground to hide an invisible Shock Rune' },
 mirage:    { name: 'Mirage Army',      icon: '👻', age: 2, favor: 20, cooldown: 60, radius: 68,  buildingRadius: 0,   color: '#c084ff', desc: 'Spawns 5 decoy soldiers that draw fire (20s)',    how: 'Click where to summon illusion soldiers' },
 mist:      { name: 'Mist Cloak',       icon: '🌫', age: 2, favor: 20, cooldown: 65, radius: 105, buildingRadius: 0,   color: '#b8d8e8', desc: 'Hides allied units inside from enemies (14s)',    how: 'Click over your army to cloak them in mist' },
 stonering: { name: 'Stone Ring',       icon: '🪨', age: 2, favor: 20, cooldown: 65, radius: 88,  buildingRadius: 0,   color: '#a3b1c6', desc: 'Raises temporary stone walls around spot (16s)',  how: 'Click to cage enemies or shield your villagers' },
 frost:     { name: 'Frost Nova',       icon: '❄', age: 2, favor: 25, cooldown: 70, radius: 95,  buildingRadius: 105, color: '#7ee8ff', desc: 'Freezes enemy units & towers in ice (7s)',        how: 'Click enemy troops or towers to freeze them' },
 aegis:     { name: 'Aegis Dome',       icon: '🛡', age: 2, favor: 25, cooldown: 70, radius: 100, buildingRadius: 105, color: '#ffd970', desc: 'Allies & buildings inside take 70% less dmg (10s)', how: 'Click over your army or base to shield it' },
 warcry:    { name: 'War Cry',          icon: '⚔', age: 2, favor: 25, cooldown: 65, radius: 105, buildingRadius: 0,   color: '#ff7043', desc: 'Allies gain +35% speed & +40% attack (15s)',      how: 'Click over your army to rally them' },
 meteor:    { name: 'Meteor Strike',    icon: '☄', age: 3, favor: 40, cooldown: 90, radius: 115, buildingRadius: 125, color: '#ff5722', desc: 'Massive blast damaging enemy units & buildings',  how: 'Click an enemy base or army to strike!' },
 tornado:   { name: 'Tornado',          icon: '🌪', age: 3, favor: 35, cooldown: 85, radius: 76,  buildingRadius: 84,  color: '#b0e0ff', desc: 'Roaming vortex tossing & shredding enemies (12s)', how: 'Click where to unleash the roaming Tornado' },
 storm:     { name: 'Lightning Storm',  icon: '🌩', age: 3, favor: 45, cooldown: 95, radius: 135, buildingRadius: 140, color: '#80d8ff', desc: 'Repeatedly strikes enemies with lightning (10s)', how: 'Click an enemy army or base to call the storm' }
}

export const MAX_ABILITY_LEVEL = 3
export const ABILITY_UPGRADE_ORDER: readonly AbilityUpgrade[] = ['cooldown', 'heal', 'meteor', 'mastery']
export interface AbilityUpgradeLevel { food: number; gold: number; desc: string }
export interface AbilityUpgradeSpec {
 name: string; icon: string; age: number
 levels: readonly [AbilityUpgradeLevel, AbilityUpgradeLevel, AbilityUpgradeLevel]
}
export const ABILITY_UPGRADES: Record<AbilityUpgrade, AbilityUpgradeSpec> = {
 cooldown: {
  name: 'Power Recharge', icon: '⚡', age: 2,
  levels: [
   { food: 120, gold: 120, desc: '+30% faster ability cooldowns' },
   { food: 200, gold: 200, desc: '+65% faster ability cooldowns' },
   { food: 300, gold: 300, desc: '2× faster ability cooldowns' }
  ]
 },
 heal: {
  name: 'Healing Spring+', icon: '✨', age: 2,
  levels: [
   { food: 120, gold: 100, desc: '+25% heal · +18% area · +5s' },
   { food: 200, gold: 180, desc: '+55% heal · +35% area · +10s' },
   { food: 300, gold: 260, desc: '+90% heal · +52% area · +15s' }
  ]
 },
 meteor: {
  name: 'Meteor Strike+', icon: '☄', age: 3,
  levels: [
   { food: 160, gold: 160, desc: '+30% dmg · +20% blast area' },
   { food: 260, gold: 260, desc: '+65% dmg · +40% blast area' },
   { food: 380, gold: 380, desc: '+105% dmg · +60% blast area' }
  ]
 },
 mastery: {
  name: 'Power Mastery', icon: '🔮', age: 2,
  levels: [
   { food: 140, gold: 140, desc: '+20% power, area & duration for all God Powers' },
   { food: 230, gold: 230, desc: '+45% power, area & duration for all God Powers' },
   { food: 340, gold: 340, desc: '+75% power, area & duration for all God Powers' }
  ]
 }
}

const COOLDOWN_RATES = [1, 1.3, 1.65, 2.0] as const
const MASTERY_MULTS = [1, 1.2, 1.45, 1.75] as const
const HEAL_TIERS = [
 { rate: 24, radius: 95, duration: 25 },
 { rate: 30, radius: 112, duration: 30 },
 { rate: 37, radius: 128, duration: 35 },
 { rate: 46, radius: 144, duration: 40 }
] as const
const METEOR_TIERS = [
 { unitDmg: 160, buildingDmg: 220, radius: 115, buildingRadius: 125 },
 { unitDmg: 208, buildingDmg: 286, radius: 138, buildingRadius: 150 },
 { unitDmg: 264, buildingDmg: 363, radius: 161, buildingRadius: 175 },
 { unitDmg: 328, buildingDmg: 451, radius: 184, buildingRadius: 200 }
] as const

const clampLv = (lv: number) => Math.max(0, Math.min(MAX_ABILITY_LEVEL, lv))
export const abilityCooldownRate = (lv: number) => COOLDOWN_RATES[clampLv(lv)]
export const abilityMasteryMult = (lv: number) => MASTERY_MULTS[clampLv(lv)]
export const abilityHealStats = (lv: number) => HEAL_TIERS[clampLv(lv)]
export const abilityMeteorStats = (lv: number) => METEOR_TIERS[clampLv(lv)]

// ---------------------------------------------------------------- AoM-style team technologies
export interface TechSpec {
 id: TechId; name: string; icon: string; buildings: number[]; age: number
 food: number; wood: number; stone: number; gold: number; desc: string
}
export const TECH_IDS: readonly TechId[] = [
 'longSight', 'economyTools', 'plow', 'copperWeapons', 'copperArmor', 'masonry', 'divineFavor', 'siegeEngineers'
]
export const TECH_SPECS: Record<TechId, TechSpec> = {
 longSight: {
  id: 'longSight', name: 'Signal Fires', icon: '👁', buildings: [T.TOWER], age: 1,
  food: 0, wood: 70, stone: 0, gold: 70, desc: '+4 tower sight · +2 TC sight · +1.5 tower range'
 },
 economyTools: {
  id: 'economyTools', name: 'Hand Axe & Pickaxe', icon: '⛏', buildings: [T.LUMBER_CAMP], age: 1,
  food: 90, wood: 0, stone: 0, gold: 75, desc: '+25% faster Wood, Stone & Gold gathering'
 },
 plow: {
  id: 'plow', name: 'Plow', icon: '🌾', buildings: [T.FARM], age: 1,
  food: 0, wood: 80, stone: 0, gold: 60, desc: '+25% faster farming · +3 Food/load'
 },
 copperWeapons: {
  id: 'copperWeapons', name: 'Copper Weapons', icon: '⚔', buildings: [T.BARRACKS, T.BLACKSMITH], age: 1,
  food: 110, wood: 0, stone: 0, gold: 90, desc: '+20% soldier attack damage'
 },
 copperArmor: {
  id: 'copperArmor', name: 'Copper Armor', icon: '🛡', buildings: [T.BARRACKS, T.BLACKSMITH], age: 1,
  food: 110, wood: 0, stone: 0, gold: 90, desc: '+20% soldier max HP'
 },
 masonry: {
  id: 'masonry', name: 'Masonry', icon: '🧱', buildings: [T.WALL, T.GATE], age: 1,
  food: 0, wood: 90, stone: 75, gold: 0, desc: '+30% max HP for all buildings & walls'
 },
 divineFavor: {
  id: 'divineFavor', name: 'Divine Favor', icon: '✦', buildings: [T.TEMPLE], age: 1,
  food: 90, wood: 0, stone: 0, gold: 90, desc: '+40% Favor rate · +20% Colossus HP & dmg'
 },
 siegeEngineers: {
  id: 'siegeEngineers', name: 'Siege Engineers', icon: '⚙', buildings: [T.BLACKSMITH], age: 1,
  food: 0, wood: 100, stone: 0, gold: 100, desc: '+25% siege damage · +1.5 siege range'
 }
}
export const techsForBuilding = (type: number): TechSpec[] =>
 TECH_IDS.map(id => TECH_SPECS[id]).filter(s => s.buildings.includes(type))
