# V1 character direction

Use the same five roles, command buttons, training flow and baseline costs across civilizations. Concentrate variation in one economic perk and one magic ability per civilization. The 80/20 split is a design guideline, not a stat modifier.

| Sheet | Visual cue | Proposed perk | Magic |
| --- | --- | --- | --- |
| [Greece](../media/characters/Greece.png) | Cobalt waves | Faster building | Lightning |
| [Egypt](../media/characters/Egypt.png) | Turquoise lotus | Faster mining | Healing |
| [Nordic](../media/characters/Nordic.png) | Pine green knotwork | Faster logging | Frost |
| [Persia](../media/characters/Persia.png) | Plum rosettes | Faster villagers | Fire barrier |

The sheets are concept art. Treat red as a replaceable team color. Test at 48 and 64 pixels on grass and sand with two teams playing the same civilization. Add a matching shoulder patch or saddle cloth where cloaks obscure the sash. Keep cargo tied to current work. Use the same lighting, camera and watercolor material for all pre-rendered sprites.

## CC0 sources

- [Quaternius Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) for shared humanoid rigs. Check free tier contents before relying on source files.
- [Quaternius Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) for shared movements.
- [Lyndon Daniels horse submitted by ChadM](https://opengameart.org/content/rigged-horse) for a common horse rig. Test legacy Blender compatibility.

Imported the Standard kits and legacy horse. [CC0 terms](https://creativecommons.org/publicdomain/zero/1.0/).


## First production test

The free [base kit](https://quaternius.itch.io/universal-base-characters) and [motions](https://quaternius.itch.io/universal-animation-library) are saved in media/source as base.zip and motions.zip. See License_Standard.txt and License.txt. The [horse source](https://opengameart.org/sites/default/files/riggedHorse.blend) is horse.blend. Treat these as offline build inputs only.

From the project root run Blender 5.2 with -b --factory-startup --disable-autoexec --python-exit-code 1 -P software/art/build.py then run py -3 software/art/pack.py with Pillow installed. Rebuilding overwrites media/Family.blend and generated frames. Save manual changes separately. The scene opens on Greece. The build script switches costumes and team colors during export.

Open media/sprites/index.html locally. Ship only the WebP atlases with a client. Walk has eight 96px cells per row, two rows per variant (front and rear diagonals). Mounts has two 160px cells per variant, static. Order is Greece, Egypt, Nordic, Persia, Greece blue. Workbench materials are provisional. Check shoulder and skirt intersections before final art. Only Walk_Loop has been rendered.
