"""Run from project root with Blender 5.2 -b --factory-startup -P software/art/build.py"""
import bpy as b, math, pathlib, zipfile
from mathutils import Vector
D=pathlib.Path('media/source').resolve()
P=D.parent/'sprites'
def extract(pack,match):
 z=zipfile.ZipFile(D/(pack+'.zip'))
 for i in z.namelist():
  if match in i and not i.endswith('/'):
   (D/i.split('/')[-1]).write_bytes(z.read(i))
extract('base','Godot - UE/')
extract('base','License_Standard.txt')
extract('motions','UAL1_Standard.glb')
extract('motions','License.txt')
for name in ['T_Eye_Normal','T_Eye_Brown']:
 (D/(name+'_png.png')).write_bytes((D/(name+'.png')).read_bytes())
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
def imp(file):
 old=set(s.objects)
 b.ops.import_scene.gltf(filepath=str(D/file))
 return set(s.objects)-old
def remove(o):b.data.objects.remove(o,do_unlink=True)
body=imp('Superhero_Female_FullBody.gltf')
rig=next(o for o in body if o.type=='ARMATURE')
for o in imp('UAL1_Standard.glb'):remove(o)
for a in list(b.data.actions):
 if a.name in ['Walk_Loop','Idle_Loop','Interact','Fixing_Kneeling','PickUp_Table']:a.use_fake_user=True
 else:b.data.actions.remove(a)
rig.animation_data_create()
def pose(action):
 a=b.data.actions[action]
 rig.animation_data.action=a
 rig.animation_data.action_slot=a.slots[0]
 s.frame_set(0)
 return a.frame_range[1]
end=pose('Walk_Loop')
print('walk',end,rig.pose.bones['hand_l'].head,flush=True)
def mat(name):
 m=b.data.materials.new(name)
 return m
skin,hair,cloth,trim,team,boot,gold,eye,coat,mane=[mat(n) for n in 'Skin Hair Linen Culture Team Leather Brass Eyes Horse Mane'.split()]
def assign(o,*ms):
 o.data.materials.clear()
 for m in ms:o.data.materials.append(m)
 for p in o.data.polygons:p.material_index=0
for o in body:
 if o.type!='MESH':continue
 if o.name=='Icosphere':remove(o);continue
 if 'Superhero' in o.name:
  assign(o,skin,cloth,boot,trim)
  for f in o.data.polygons:
   x,y,z=o.matrix_world@f.center
   f.material_index=2 if z<.325 else 3 if z<.96 else 1 if z<1.49 and abs(x)<.32 else 0
 else:assign(o,hair if 'Eyebrows' in o.name else eye)
 for v in o.data.vertices:
  p=o.matrix_world@v.co
  if p.z>1.51 and abs(p.x)<.19:
   p=Vector((0,.01,1.51))+(p-Vector((0,.01,1.51)))*(1+.46*min(1,(p.z-1.51)/.06))
   v.co=o.matrix_world.inverted()@p
rig.scale=(1.16,1.16,1)
def part(name,xyz,scale,m,bone=None,shape=0):
 if shape:b.ops.mesh.primitive_cone_add(vertices=24,radius1=1,radius2=shape,depth=2)
 else:b.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=12)
 o=b.context.object;o.name=name;o.scale=scale;o.location=xyz;assign(o,m)
 if bone:
  o.parent=rig;o.parent_type='BONE';o.parent_bone=bone
  q=rig.data.bones[bone]
  o.matrix_parent_inverse=(q.matrix_local @ __import__('mathutils').Matrix.Translation((0,q.length,0))).inverted()
 return o
def head(*args):return part(*args,'Head')
head('Hair',(0,.078,1.737),(.178,.163,.193),hair)
head('Crown',(0,.01,1.833),(.198,.207,.121),trim)
head('Band',(0,.01,1.814),(.193,.201,.046),gold)
head('Knot',(0,.21,1.78),(.113,.11,.111),team)
for k in [-1,1]:
 for j in range(4):head('Braid',(.148*k,.058,1.747-.074*j),(.049,.06,.063),hair)
part('Tunic',(0,.026,1.278),(.227,.204,.244),cloth,'spine_02')
part('Yoke',(0,.035,1.442),(.251,.214,.078),trim,'spine_03')
part('Sash',(0,.028,1.069),(.228,.2,.077),team,'spine_01',1)
part('Brooch',(0,-.179,1.07),(.042,.02,.042),gold,'spine_01')
part('Overskirt',(0,.04,.893),(.286,.309,.121),cloth,'pelvis',.76)
part('Border',(0,.04,.777),(.295,.313,.033),trim,'pelvis',.96)
part('Basket',(0,.275,1.244),(.187,.136,.172),boot,'spine_02',1.24)
for j in range(4):part('Weave',(0,.275,1.13+j*.087),(.204+j*.012,.151+j*.008,.035 if j==2 else .014),team if j==2 else gold,'spine_02',1)
for j in range(5):part('Fruit',(.123*math.sin(j*2),.27+.07*math.cos(j*2),1.42+.03*(j%2)),(.063,.06,.062),team,'spine_02')
with b.data.libraries.load(str(D/'horse.blend'),link=False) as (src,dst):dst.objects=[n for n in src.objects if n.startswith(('Plane','Sphere','BezierCurve','Armature'))]
horse=b.data.objects.new('Mount',None);s.collection.objects.link(horse)
horse.scale=(.205,)*3;horse.location=(3.6,.23,1.03)
for o in dst.objects:
 s.collection.objects.link(o)
 if not o.parent:o.parent=horse
 if o.type=='MESH':assign(o,coat if o.name.startswith('Plane') else eye if o.name.startswith('Sphere') else mane)
for n,z,sc,m in [('Blanket',2.1,(2.07,2.45,1.21),trim),('Saddle',2.86,(1.58,1.91,.64),boot),('Team stripe',2.11,(2.32,.82,1.43),team)]:
 o=part(n,(0,0,z),sc,m);o.parent=horse
s.view_settings.exposure=.85
s.render.engine='BLENDER_WORKBENCH'
sh=s.display.shading;sh.light='STUDIO';sh.color_type='MATERIAL';sh.show_cavity=True;sh.cavity_type='WORLD';sh.show_specular_highlight=False
s.render.film_transparent=True;s.view_settings.view_transform='Standard'
s.render.resolution_x=640;s.render.resolution_y=320;s.render.resolution_percentage=100
b.ops.object.camera_add()
cam=s.camera=b.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=6.8
def camera(reverse=False):
 target=Vector((1.8,0,1))
 cam.location=target+Vector((0,9 if reverse else -9,4.8))
 cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
camera()
palettes={'Greece':'cd865e 4b2922 fff0cb 2450b0 ca6834','Egypt':'95512e 211923 fff4d8 009995 ce8647','Nordic':'f4b081 bb6127 e2c79f 295343 e2b773','Persia':'b56942 302022 edca86 763479 4b383c'}
def palette(civ):
 for m,h in zip([skin,hair,cloth,trim,coat,team,boot,gold,eye,mane],(palettes[civ]+' e53620 794026 ffc358 231b19 331f1c').split()):
  m.diffuse_color=tuple((x/255)**2.2 for x in bytes.fromhex(h))+(1,)
palette('Greece')
def render(name):
 s.render.filepath=str(P/(name+'.png'));b.ops.render.render(write_still=True)


turn=b.data.objects.new('Heading',None);s.collection.objects.link(turn);rig.parent=turn
turn.rotation_euler.z=horse.rotation_euler.z=-.77
for o in s.objects:
 if o.type=='MESH':
  for f in o.data.polygons:f.use_smooth=True
def variant(civ):
 palette(civ)
 for o in s.objects:
  if o.name.startswith('Braid'):o.hide_render=civ!='Nordic'
  if o.name=='Knot':o.hide_render=civ=='Egypt'
  if o.name=='Crown':o.scale.z={'Greece':.12,'Egypt':.115,'Nordic':.113,'Persia':.157}[civ]
  if o.name=='Band':o.scale.z=.065 if civ=='Egypt' else .032
  if o.name=='Yoke':o.data.materials[0]=gold if civ=='Egypt' else trim
  if o.name=='Hair':o.data.materials[0]=cloth if civ=='Greece' else hair
variant('Greece')


for side,x in [('l',.11),('r',-.11)]:
 part('Shoe',(x,-.042,.055),(.082,.166,.078),boot,'foot_'+side)
for o in s.objects:
 if o.name.startswith('Sphere'):o.scale*=1.33
b.context.preferences.filepaths.save_version=0
b.ops.outliner.orphans_purge(do_recursive=True)
s.frame_start=0;s.frame_end=int(end)-1
s.render.filepath='//sprites/sample.png'
b.ops.wm.save_as_mainfile(filepath=str(D.parent/'Family.blend'),relative_remap=False)
for civ in list(palettes)+['GreeceBlue']:
 variant('Greece' if civ=='GreeceBlue' else civ)
 if civ=='GreeceBlue':team.diffuse_color=(.015,.25,1,1)
 for direction in range(2):
  camera(bool(direction))
  for i in range(8):
   s.frame_set(int(end*i/8))
   render(civ+str(direction)+str(i))


