"""Regenera la previsión de Pilar con las lecturas oficiales acumuladas."""
from __future__ import annotations

import argparse
import csv
import json
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np

ESTACIONES = ("pilar", "alberdi", "asuncion", "paso-de-patria", "villa-florida")
NOMBRES = ("Pilar", "Alberdi", "Asunción", "Paso de Patria", "Villa Florida")
VARIANTES = ((0,1,2,3,4,5), (0,1,2,3,4,5,8,9), (0,1,2,3,4,5,6,7), tuple(range(10)))
# P10 y P90 de errores de referencia, centrados en la mediana. Informe del 22/12.
FRANJAS = (
    (-0.02580, 0.03753), (-0.05025, 0.06907), (-0.06972, 0.10778),
    (-0.10726, 0.13570), (-0.12836, 0.15269), (-0.15631, 0.18274),
    (-0.17915, 0.21188),
)
DIA = timedelta(days=1)
VENTANA = 113

def nivel_diario(path: Path) -> dict[str, dict[date, float]]:
    series: dict[str, dict[date, float]] = {station: {} for station in ESTACIONES}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            if row["estacion_id"] not in series:
                continue
            level = float(row["nivel_m"])
            if -5 <= level <= 25:
                series[row["estacion_id"]][date.fromisoformat(row["fecha"])] = level
    return series

def predictores(series, fecha, rezago):
    cols = []
    for station in ESTACIONES:
        base = fecha if station == "pilar" else fecha-rezago*DIA
        records = series[station]
        if not all(base-k*DIA in records for k in (0,1,3)):
            return None
        cols.extend(records[base]-records[base-k*DIA] for k in (1,3))
    return cols

def entrenar(X, y, origen, idx):
    valores = X[:,idx]
    mu = valores.mean(0)
    sd = valores.std(0).clip(1e-8)
    z = (valores-mu)/sd
    beta = np.linalg.solve(z.T@z+10*np.eye(len(idx)), z.T@(y-y.mean()))
    return float(y.mean()+(origen[list(idx)]-mu)@(beta/sd))

def proyectar(series, corte, rezago):
    actual = predictores(series,corte,rezago)
    if actual is None:
        return None
    pilar=series["pilar"]
    fechas=[corte-k*DIA for k in range(VENTANA-1,-1,-1)]
    historial={day:predictores(series,day,rezago) for day in fechas}
    origen=np.asarray(actual)
    valores=[]
    for h, (bajo, alto) in enumerate(FRANJAS,1):
        plazo=h*DIA
        pares=[(x, pilar[day+plazo]-pilar[day])
               for day,x in historial.items()
               if x is not None and day+plazo<=corte and day in pilar and day+plazo in pilar]
        if len(pares)<60:
            return None
        X=np.asarray([pair[0] for pair in pares])
        y=np.asarray([pair[1] for pair in pares])
        mediana=pilar[corte]+float(np.median([entrenar(X,y,origen,idx) for idx in VARIANTES]))
        fuera=(origen<X.min(axis=0)-1e-8)|(origen>X.max(axis=0)+1e-8)
        estaciones=[nombre for i,nombre in enumerate(NOMBRES) if fuera[2*i:2*i+2].any()]
        valores.append(dict(fecha=(corte+plazo).isoformat(),p10=round(mediana+bajo,5),
                            p50=round(mediana,5),p90=round(mediana+alto,5),
                            fuera_del_ajuste=estaciones))
    return valores

def calcular(series, hoy):
    pilar=series["pilar"]
    corte=max((d for d in pilar if d<=hoy),default=None)
    if corte is None:
        return None
    for lag in (0,1):
        pred=proyectar(series,corte,lag)
        if pred is not None:
            previous=[pilar.get(corte-i*DIA) for i in range(30,-1,-1)]
            return {"version":1,"corte":corte.isoformat(),"rezago_estaciones_dias":lag,
                    "inicio_observaciones":(corte-30*DIA).isoformat(),
                    "observaciones":previous,"prevision":pred}
    return None

def generar(data_dir: Path, hoy: date) -> None:
    file=data_dir/"pronostico_pilar.json"
    anterior=json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
    base = data_dir / "base_pilar_2026.csv"
    series = nivel_diario(base) if base.exists() else {station: {} for station in ESTACIONES}
    for station, measurements in nivel_diario(data_dir / "historial_dmh.csv").items():
        series[station].update(measurements)
    nuevo = calcular(series, hoy)
    if nuevo is None or nuevo["corte"]<anterior.get("corte",""):
        print("Faltan lecturas para una nueva emisión. Se conserva el último pronóstico.")
        return
    if nuevo=={k:v for k,v in anterior.items() if k!="emision"}:
        print("La previsión no cambió.")
        return
    nuevo["emision"]=hoy.isoformat()
    file.write_text(json.dumps(nuevo,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(f"Pronóstico emitido el {hoy}. Lectura base: {nuevo['corte']}.")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir",type=Path,default=Path(__file__).resolve().parent.parent/"data")
    parser.add_argument("--hoy",type=date.fromisoformat,default=datetime.now(ZoneInfo("America/Asuncion")).date())
    args=parser.parse_args()
    generar(args.data_dir,args.hoy)
