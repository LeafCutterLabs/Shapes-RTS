"""Pack Blender output into transparent browser atlases. Requires Pillow."""
from pathlib import Path
from PIL import Image
P=Path('media/sprites')
units=Image.new('RGBA',(768,960))
mounts=Image.new('RGBA',(320,800))
for row,c in enumerate(['Greece','Egypt','Nordic','Persia','GreeceBlue']):
 for d in range(2):
  y=row*2+d
  for f in range(8):
   with Image.open(P/f'{c}{d}{f}.png') as frame:
    for k in range(2):
     a=320*(k^d)
     tile=frame.crop((a,0,a+320,320))
     x0,y0,x1,y1=tile.getbbox()
     assert min(x0,y0,320-x1,320-y1)>0
     if not k:
      assert min(x0,y0,320-x1,320-y1)>32
      units.paste(tile.crop((32,32,288,288)).resize((96,96),Image.Resampling.LANCZOS),(96*f,96*y))
     elif not f:mounts.paste(tile.resize((160,160),Image.Resampling.LANCZOS),(160*d,160*row))
for atlas,name in [(units,'walk'),(mounts,'mounts')]:
 atlas.save(P/(name+'.webp'),lossless=True,method=6)
 print(name,(P/(name+'.webp')).stat().st_size)
