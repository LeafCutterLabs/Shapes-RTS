"""Run from project root with Python, ReportLab and Node 24."""
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor,Color
import subprocess,json,colorsys
from pathlib import Path
js="""
import {readFileSync} from 'node:fs'; import {stripTypeScriptTypes} from 'node:module'; const {structure}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('software/world/structures.ts','utf8'))).toString('base64'))
let shapes={},points,ys,faces
const c={scale(){},translate(){},transform(a,b,d,e){ys=e},
 beginPath(){points=[]},lineTo(x,y){points.push([x,y*ys])},closePath(){},
 fill(){faces.push([this.fillStyle,points])},stroke(){},getImageData(){return {}}}
globalThis.document={createElement:()=>({getContext:()=>c})}
for(let id of [4,5,6,11,12,13]){
 faces=[];ys=1;structure(id,214);shapes[id]=faces
}
console.log(JSON.stringify(shapes))
"""
shapes=json.loads(subprocess.check_output(['node','--input-type=module','-e',js]))
pdf=Canvas('docs/Olive-Bay-Sketchbook.pdf',pagesize=(792,612))
pdf.setTitle('Olive Bay | Isometric sketchbook')
pdf.setAuthor('Olive Bay')
ink='#17384B';blue='#205B93';muted='#486574'
def label(x,y,text,size=10,col=ink,bold=False,center=False):
 pdf.setFillColor(HexColor(col));pdf.setFont('Helvetica-Bold' if bold else 'Helvetica',size)
 (pdf.drawCentredString if center else pdf.drawString)(x,y,text)
def line(x,y,u,v,col='#9FB3BD',w=.6):
 pdf.setStrokeColor(HexColor(col));pdf.setLineWidth(w);pdf.line(x,y,u,v)
def grid(x,y,w,h,step):
 pdf.saveState()
 p=pdf.beginPath();p.rect(x,y,w,h);pdf.clipPath(p,stroke=0)
 for m in (-.5,.5):
  for j in range(-100,101):
   b=y+h/2+step*(j+.5)
   line(x,b-m*w/2,x+w,b+m*w/2,'#B9C9D0',.43)
 pdf.restoreState();pdf.setStrokeColor(HexColor('#97AFBA'));pdf.setLineWidth(.65);pdf.rect(x,y,w,h,stroke=1,fill=0)
def poly(points,color,edge,weight):
 p=pdf.beginPath();p.moveTo(*points[0])
 for xy in points[1:]:p.lineTo(*xy)
 p.close();pdf.setFillColor(color);pdf.setStrokeColor(edge);pdf.setLineWidth(weight);pdf.drawPath(p,fill=1,stroke=1)
def tint(h,l,s=.78):return Color(*colorsys.hls_to_rgb(h/360,l,s))
def asset(t,x,y,w):
 pdf.saveState();pdf.translate(x,y);pdf.scale(w/200,-w/200);pdf.setLineJoin(1)
 if str(t) in shapes:
  for color,pts in shapes[str(t)]:
   poly(pts,tint(214,int(color.split()[2][:-2])/100),tint(214,.24),max(1.6,55/w))
 else:
  h,hue,sat,light={'S':(46,125,.52,.43),'T':(100,142,.53,.39),'P':(158,148,.54,.33),'G':(100,47,.99,.53),'R':(100,217,.18,.59)}[t]
  for pts,shade in [([(-100,-h),(0,50-h),(0,50),(-100,0)],-.095),([(0,50-h),(100,-h),(100,0),(0,50)],0),([(-100,-h),(0,-50-h),(100,-h),(0,50-h)],.125)]:
   poly(pts,tint(hue,light+shade,sat),tint(hue,light*.53,sat),2)
 pdf.restoreState()
def header(num,title):
 label(36,563,'OLIVE BAY',12,blue,True);line(116,558,116,577,blue,1)
 label(130,561,title,18,ink,True)
 label(493,563,'IDEA',8,muted,True);line(521,560,651,560)
 label(662,563,'DATE',8,muted,True);line(692,560,756,560)
 label(36,32,'2:1  /  ISOMETRIC',8,muted,True)
 label(140,32,'US LETTER     /     LANDSCAPE',8,muted)
 label(727,32,'%02d / 03'%num,8,blue,True)
names={4:'Town center',5:'House',6:'Farm',11:'Lumber camp',12:'Gatehouse',13:'Wall','S':'Shrub','T':'Tree','P':'Tall tree','R':'Stone','G':'Gold'}
for n in (1,2):
 header(n,'Settlement study' if n==1 else 'Open map')
 grid(36,112,720,420,20)
 if n==1:
  pieces=[(4,-3,3,78),(5,-6,2,37),(5,-6,-2,37),(6,-9,-1,44),(11,-9,3,49),(12,-2,-4,58),(13,-3,-3,40),(13,-1,-5,40),('G',9,5,61),('R',13,-1,51),('T',-13,5,37),('P',-12,6,37),('S',-11,5,37),('T',-12,4,37),('P',-14,4,37),('S',-13,3,37)]
  for t,a,b,w in sorted(pieces,key=lambda p:-p[2]):asset(t,396+a*20,322+b*10,w)
 for j,(t,name) in enumerate(names.items()):
  x=70+j*65
  asset(t,x,78,36 if t==4 else 27)
  label(x,54,name,8.5,ink,False,True)
 pdf.showPage()
header(3,'Building variations')
for j,t in enumerate([4,5,6,11,12,13]):
 x=36+(j%3)*244;y=308-(j//3)*249
 label(x,y+218,names[t],11,blue,True)
 grid(x,y,232,207,14)
 asset(t,x+46,y+151,66 if t==4 else 58)
pdf.showPage();pdf.save()


