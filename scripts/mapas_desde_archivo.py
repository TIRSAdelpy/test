"""Redibuja exclusivamente fechas exactas de las grillas codificadas del archivo.
No reconstruye píxeles de los antiguos mapas comparativos. No son GeoTIFF originales."""
import base64,io,json,re
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1]
L=json.loads((ROOT/'lluvia-datos.js').read_text().split('=',1)[1].rstrip(';\n'))
C=['#f2f0e4','#e2eced','#b3dddc','#73c3cc','#329daf','#16748e','#244e78','#233661','#461e5d','#2b123c']
LIMIT=np.array([10,25,50,75,100,150,200,300,450])
W,H=840,842
def paths(s):
 for seg in s.split('M')[1:]:
  a=[float(x) for x in re.findall(r'-?\d+(?:\.\d+)?',seg)]
  yield [(x*W/L['w'],y*H/L['h']) for x,y in zip(a[::2],a[1::2])]
def font(n):
 try:return ImageFont.truetype(str(ROOT/'bold.ttf'),n)
 except OSError:return ImageFont.load_default()
def extract(year,date):
 d=json.loads(re.search(r'=({.*});?\s*$',(ROOT/f'crecida-{year}.js').read_text()).group(1))
 if date not in d['f']:raise ValueError('Fecha no disponible')
 i=d['f'].index(date);cols,rows=L['cols'],L['rows']
 src=Image.open(io.BytesIO(base64.b64decode(d['img'].split(',',1)[1]))).convert('RGB')
 x,y=i%d['nc']*cols,i//d['nc']*rows
 code=np.array(src.crop((x,y,x+cols,y+rows)))[:,:,0].astype(float)
 # Misma codificación y categorías que lluvia.js: mm=(valor rojo/3)^2.
 arr=np.digitize((code/3)**2,LIMIT)
 lookup=np.array([tuple(bytes.fromhex(c[1:])) for c in C],dtype=np.uint8)
 image=Image.fromarray(lookup[arr]).resize((W,H),Image.Resampling.NEAREST)
 mask=Image.new('L',(W,H));m=ImageDraw.Draw(mask)
 for poly in paths(L['out']):m.polygon(poly,fill=255)
 out=Image.new('RGB',(W,H),'#f1f5f7');out.paste(image,(0,0),mask);draw=ImageDraw.Draw(out)
 for poly in paths(L['bor']):draw.line(poly,fill='#9aa8ae',width=1)
 # Repaste grilla para no mostrar líneas de límites ajenas dentro de la cuenca.
 out.paste(image,(0,0),mask);draw=ImageDraw.Draw(out)
 for poly in paths(L['out']):draw.line(poly+[poly[0]],fill='#244358',width=2)
 names={'Pilar':'Pilar','Asu':'Asunción','Con':'Concepción','Bah':'Bahía Negra','Pan':'Pantanal'}
 for k,(xp,yp) in L['pts'].items():
  x=xp*W/L['w'];y=yp*H/L['h']
  if k in ('Pilar','Asu','Con'):draw.ellipse((x-4,y-4,x+4,y+4),fill='#d9553a',outline='white',width=1)
  # Pilar al lado y por encima de margen inferior.
  draw.text((x+8,y-16),names[k],font=font(15),fill='#183849',stroke_width=2,stroke_fill='white')
 path=ROOT/f'data/mapas/archivo-{year}.png';path.parent.mkdir(exist_ok=True,parents=True);out.save(path)
 return {'src':f'data/mapas/archivo-{year}.png','fecha':date,'source':'Mapa del archivo animado: grilla codificada de la fecha seleccionada. Promedios del archivo diario.'}
if __name__=='__main__':
    extract('2026','2026-12-15')
    print('Mapa del archivo 2026 regenerado; manifiesto conservado.')
