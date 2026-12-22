"""Verifica y dibuja un GeoTIFF de precipitación sin modificar sus valores.
Requiere GDAL (osgeo), numpy, pillow. Ejemplo:
python scripts/verificar_y_dibujar_tiff.py --rasters /ruta/rasters --year 2015
La media usa una aproximación de áreas fraccionales (8x subpíxeles) y pesos cos(lat).
No se usa para sustituir las cifras del archivo diario.
"""
from pathlib import Path
import argparse,csv,datetime,json
from osgeo import gdal,ogr,osr
import numpy as np
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
DATES={'1983':'1983-05-25','1992':'1992-05-25','2015':'2015-12-25','2026':'2026-12-15'}
PAL=['#f2f0e4','#e2eced','#b3dddc','#73c3cc','#329daf','#16748e','#244e78','#233661','#461e5d','#2b123c']
LIMIT=np.array([10,25,50,75,100,150,200,300,450])
W=840;H=842
gdal.UseExceptions()
def main(folder,year):
 L=json.loads((ROOT/'lluvia-datos.js').read_text().split('=',1)[1].rstrip(';\n'))
 G=json.loads((ROOT/'data/cuencas/cuenca_pilar.geojson').read_text())['features'][0]['geometry']
 geo=ogr.Open(str(ROOT/'data/cuencas/cuenca_pilar.geojson'))
 d=gdal.Open(str(folder/f'Pilar_{year}_15dias.tif'))
 gt=d.GetGeoTransform();w,h=d.RasterXSize,d.RasterYSize
 srs=osr.SpatialReference();srs.ImportFromWkt(d.GetProjection());srs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
 if not srs.IsGeographic() or d.RasterCount<2 or gt[2]!=0 or gt[4]!=0: raise ValueError('Se requiere TIFF geográfico de dos bandas')
 sr=geo.GetLayer().GetSpatialRef();sr.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
 if not srs.IsSame(sr):raise ValueError('El TIFF y la cuenca deben estar en EPSG:4326')
 f=8;m=gdal.GetDriverByName('MEM').Create('',w*f,h*f,1,gdal.GDT_Byte)
 m.SetProjection(d.GetProjection());m.SetGeoTransform((gt[0],gt[1]/f,0,gt[3],0,gt[5]/f))
 gdal.RasterizeLayer(m,[1],geo.GetLayer(),burn_values=[1])
 frac=m.ReadAsArray().reshape(h,f,w,f).mean(axis=(1,3))
 vals=d.GetRasterBand(1).ReadAsArray();counts=d.GetRasterBand(2).ReadAsArray()
 wt=frac*np.cos(np.radians(gt[3]+(np.arange(h)+.5)*gt[5]))[:,None]
 valid=np.isfinite(vals)&(vals>=0)&(wt>0)&(counts==(720 if year=='2026' else 15))
 cover=wt[valid].sum()/wt.sum();mean=(vals[valid]*wt[valid]).sum()/wt[valid].sum()
 date=datetime.date.fromisoformat(DATES[year]);archive=L['daily'][year][(date-datetime.date(date.year,1,1)).days]
 rows=[]
 for c in folder.glob('Pilar_control_raster*.csv'):
  with c.open(encoding='utf-8-sig') as stream:rows.extend(csv.DictReader(stream))
 row=next((r for r in rows if str(r['year'])==year),None)
 expected=(720 if year=='2026' else 15)
 if row is None:raise ValueError('Falta control CSV correspondiente al año')
 end=date+datetime.timedelta(days=1)
 if row['inicio_UTC']!=(end-datetime.timedelta(days=15)).isoformat() or row['fin_exclusivo_UTC']!=end.isoformat() or int(float(row['imagenes']))!=expected:
  raise ValueError('Período o número de observaciones incorrectos')
 if abs(mean-float(row['media_raster_mm']))>.5 or cover<.995:raise ValueError('El TIFF no concuerda con el CSV o no tiene suficiente cobertura')
 print(f'{year}: archivo {archive:.1f} mm; control GEE {float(row["media_raster_mm"]):.3f}; TIFF {mean:.3f} mm; cobertura {cover:.2%}; diferencia {mean-archive:+.3f} mm.')
 if abs(mean-archive)>.5:raise SystemExit('No se dibuja para publicación: no coincide con archivo diario.')
 polys=G['coordinates'] if G['type']=='MultiPolygon' else [G['coordinates']]
 xy=[p for polygon in polys for p in polygon[0]]
 x0=min(p[0] for p in xy)-.12;x1=max(p[0] for p in xy)+.12;y0=min(p[1] for p in xy)-.12;y1=max(p[1] for p in xy)+.12
 warp=gdal.Warp('',d,format='MEM',outputBounds=(x0,y0,x1,y1),dstSRS='EPSG:4326',width=W,height=H,resampleAlg='near',dstNodata=-9999)
 dest=warp.GetRasterBand(1).ReadAsArray();coverage=warp.GetRasterBand(2).ReadAsArray()
 mask=gdal.GetDriverByName('MEM').Create('',W,H,1,gdal.GDT_Byte);mask.SetGeoTransform(warp.GetGeoTransform());mask.SetProjection(warp.GetProjection());gdal.RasterizeLayer(mask,[1],geo.GetLayer(),burn_values=[1])
 inside=mask.ReadAsArray().astype(bool)
 good=inside&np.isfinite(dest)&(dest>=0)&(coverage==expected)
 colors=np.full((H,W,3),[241,245,247],dtype=np.uint8);colors[inside&~good]=[190,190,190]
 lut=np.array([tuple(bytes.fromhex(c[1:])) for c in PAL],dtype=np.uint8)
 colors[good]=lut[np.digitize(dest[good],LIMIT)]
 im=Image.fromarray(colors);draw=ImageDraw.Draw(im)
 for polygon in polys:
  for ring in polygon:
   pts=[((x-x0)/(x1-x0)*W,(y1-y)/(y1-y0)*H) for x,y in ring]
   draw.line(pts,fill='#244358',width=2)
 target=ROOT/f'data/mapas/original-{year}.png';im.save(target)
 print('Mapa original generado:',target.name)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--rasters',type=Path,required=True);p.add_argument('--year',choices=DATES,required=True);a=p.parse_args();main(a.rasters,a.year)
