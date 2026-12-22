"""Dibuja mapas alineados para el comparador visual de la web.
Usa los TIFF históricos verificados y la grilla codificada de la animación 2026,
no el TIFF 2026 que difiere del archivo. Vecino más próximo, sin alterar acumulados.
La georreferencia de la grilla del archivo se deduce de sus 280x263 celdas de
0,05° y las posiciones conocidas de Pilar y Asunción. No implica verificación
del ráster original de 2026 ni identidad de delimitaciones.
Requiere GDAL, NumPy y Pillow.
"""
from pathlib import Path
from osgeo import gdal,ogr
from PIL import Image,ImageDraw
import argparse,base64,io,json,re,numpy as np
from verificar_y_dibujar_tiff import main as validar
ROOT=Path(__file__).resolve().parents[1]
L=json.loads((ROOT/'lluvia-datos.js').read_text().split('=',1)[1].rstrip(';\n'))
COL=['#f2f0e4','#e2eced','#b3dddc','#73c3cc','#329daf','#16748e','#244e78','#233661','#461e5d','#2b123c']
LUT=np.array([tuple(bytes.fromhex(c[1:])) for c in COL],dtype=np.uint8)
LIM=np.array([10,25,50,75,100,150,200,300,450])
W,H=900,902
# Extensión deducida de las coordenadas de las estaciones y la malla de 0,05°.
ax,ay=-66.95,-13.95
dx,dy=.05*L['cols'],.05*L['rows']
# Incluye toda la cuenca de los TIFF y el archivo, más margen de visualización.
x0,y0,x1,y1=-67.125,-27.22,-52.83,-13.83
def xy(lon,lat):return ((lon-x0)/(x1-x0)*W,(y1-lat)/(y1-y0)*H)
def archive_xy(x,y):return xy(ax+x/L['w']*dx,ay-y/L['h']*dy)
def polygons(path):
 for seg in path.split('M')[1:]:
  a=[float(x) for x in re.findall(r'-?\d+(?:\.\d+)?',seg)]
  yield [archive_xy(x,y) for x,y in zip(a[::2],a[1::2])]
def warp(src):
 return gdal.Warp('',src,format='MEM',outputBounds=(x0,y0,x1,y1),dstSRS='EPSG:4326',width=W,height=H,resampleAlg='near',dstNodata=-9999)
def save(year,arr,valid,outline,border=()):
 colors=np.full((H,W,3),[241,245,247],dtype=np.uint8)
 colors[valid]=LUT[np.digitize(arr[valid],LIM)]
 im=Image.fromarray(colors);dr=ImageDraw.Draw(im)
 for p in border:dr.line(p,fill='#81939b',width=1)
 for p in outline:dr.line(p+[p[0]],fill='#244358',width=2)
 im.save(ROOT/f'data/mapas/comparador-{year}.png')
def main(folder):
 # Control geométrico independiente usando coordenadas ya empleadas en la web.
 for key,lon,lat in [('Pilar',-58.30,-26.86),('Asu',-57.63,-25.28)]:
  px,py=L['pts'][key]
  assert abs(ax+px/L['w']*dx-lon)<.01 and abs(ay-py/L['h']*dy-lat)<.01
 gdal.UseExceptions()
 geo=ogr.Open(str(ROOT/'data/cuencas/cuenca_pilar.geojson'))
 sr=geo.GetLayer().GetSpatialRef().ExportToWkt()
 geom=json.loads((ROOT/'data/cuencas/cuenca_pilar.geojson').read_text())['features'][0]['geometry']
 polys=geom['coordinates'] if geom['type']=='MultiPolygon' else [geom['coordinates']]
 outline=[[xy(*p) for p in ring] for poly in polys for ring in poly]
 mask=gdal.GetDriverByName('MEM').Create('',W,H,1,gdal.GDT_Byte)
 mask.SetProjection(sr);mask.SetGeoTransform((x0,(x1-x0)/W,0,y1,0,-(y1-y0)/H))
 gdal.RasterizeLayer(mask,[1],geo.GetLayer(),burn_values=[1]);inside=mask.ReadAsArray()>0
 for year in ('1983','1992','2015'):
  validar(folder,year)
  d=warp(gdal.Open(str(folder/f'Pilar_{year}_15dias.tif')))
  v=d.GetRasterBand(1).ReadAsArray();count=d.GetRasterBand(2).ReadAsArray()
  save(year,v,inside&np.isfinite(v)&(v>=0)&(count==15),outline)
 # Grilla original codificada de la propia animación, no mapa comparativo antiguo.
 a=json.loads(re.search(r'=({.*});?\s*$',(ROOT/'crecida-2026.js').read_text()).group(1))
 k=a['f'].index('2026-12-15'); cols,rows=L['cols'],L['rows']
 im=Image.open(io.BytesIO(base64.b64decode(a['img'].split(',',1)[1]))).convert('RGB')
 u,v=k%a['nc']*cols,k//a['nc']*rows
 arr=(np.asarray(im.crop((u,v,u+cols,v+rows)))[:,:,0].astype('float32')/3)**2
 d=gdal.GetDriverByName('MEM').Create('',cols,rows,1,gdal.GDT_Float32)
 d.SetProjection(sr);d.SetGeoTransform((ax,.05,0,ay,0,-.05));d.GetRasterBand(1).WriteArray(arr)
 out=warp(d).ReadAsArray()
 ap=list(polygons(L['out'])); am=Image.new('1',(W,H));ad=ImageDraw.Draw(am)
 for p in ap:ad.polygon(p,fill=1)
 valid=np.array(am)&np.isfinite(out)&(out>=0)
 save('2026',out,valid,ap,list(polygons(L['bor'])))
 m={}
 dates={'1983':'1983-05-25','1992':'1992-05-25','2015':'2015-12-25','2026':'2026-12-15'}
 for y,date in dates.items():
  m[y]={'src':f'data/mapas/comparador-{y}.png','fecha':date,'source':('IMERG · mapa del archivo de lluvias (2026).' if y=='2026' else f'CHIRPS v3 {"SAT" if y=="2015" else "RNL"} · ráster original ({y}).')}
 pts={k:[round(a/W*100,4),round(b/H*100,4)] for k,pt in L['pts'].items() for a,b in [archive_xy(*pt)]}
 (ROOT/'mapas-quincenas.js').write_text('window.MAPAS_QUINCENAS='+json.dumps(m,ensure_ascii=False)+';\nwindow.PUNTOS_COMPARADOR='+json.dumps(pts)+';\n')
 print('Comparador generado. Coincidencia de máscaras:',round((inside&np.array(am)).sum()/(inside|np.array(am)).sum(),3))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--rasters',type=Path,required=True);main(p.parse_args().rasters.resolve())
