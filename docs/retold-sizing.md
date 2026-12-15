# Retold sizing study

Read-only inspection of the local Steam install. No game art included. In game/data/Data.bar, gameplay/proto.xml.xmb records obstructionradiusx and obstructionradiusz. Both values below are doubled. These are nominal obstruction spans in engine units. They do not establish actual rendered pixel sizes, a universal grid spacing, or the shape of every collision boundary.

| Object | X by Z | X in house widths |
|---|---|---|
| Greek villager | 0.98 by 0.98 | 0.245 |
| Oak, pine, olive, sentry tower, wall connector | 2 by 2 | 0.5 |
| House, granary, storehouse | 4 by 4 | 1 |
| Small, medium and large gold mines | 4 by 6 | 1 |
| Farm | 6 by 6 | 1.5 |
| Stable, military academy, barracks | 8 by 8 | 2 |
| Town center, temple, fortress | 10 by 10 | 2.5 |
| Short, medium and long walls | 4.5, 7 and 10 by 2 | 1.125, 1.75 and 2.5 |
| Gate | 10 by 2 | 2.5 |

## Model estimates

Interpreted six floats in the VS records of game/modelcache/ArtModelCacheMeta.bar as opposite bounding corners. For buildings, combined available transformed model boxes using the Greek composite layouts in game/art/ArtGreek.bar. These estimates exclude effects, decals, missing records and runtime scaling. They are not measured screenshots. The first-age town center had 24 of 25 model references readable.

| Greek model | X | Height | Z |
|---|---:|---:|---:|
| House A, age 1 | 4.21 | 3.34 | 4.04 |
| House B, age 1 | 4.43 | 2.99 | 4.21 |
| House C, age 1 | 4.49 | 3.27 | 4.29 |
| Storehouse, age 1 | 4.74 | 3.02 | 4.65 |
| Town center, age 1 | 10.39 | 3.99 | 10.60 |
| Town center, age 4 | 10.59 | 6.24 | 10.30 |

Pine variants A through D span 2.75-3.87 in X and 8.73-12.24 in height. Oak A spans 3.49 by 3.52 and stands 9.24 high. Crowns can fill more space than the trunk obstructs.

| Gold model suffix | X | Height | Z |
|---|---:|---:|---:|
| 100 | 4.62 | 1.84 | 5.63 |
| 75 | 4.56 | 1.43 | 5.56 |
| 50 | 4.54 | 1.12 | 5.51 |
| 25 | 3.92 | 0.92 | 5.33 |
| 0 | 3.52 | 0.51 | 4.47 |

## Olive Bay implications

The current grid projects each tile to 68 by 34 canvas units before zoom. Every structure occupies one logical tile, including passable completed gates. The nominal art widths in software/world/main.ts are 62 house, 74 farm, 83 lumber camp, 98 gate, 132 town center, 68 wall, 63 wood, 86 stone and 104 gold. Actual silhouettes may be narrower. These should not be equated with obstruction widths.

For a footprint experiment, try a half-house grid. A tree occupies one cell, house and storage 2 by 2, farm 3 by 3, town center 5 by 5 and gate 5 by 1. Subdivide the current grid before trying these sizes to preserve map density. Separately test lowering gold height first while keeping its base readable. No gameplay changes applied.
