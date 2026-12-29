"""Previsión del nivel del río Paraguay en Alberdi a 7 días (P10, P50, P90).

Misma idea que el motor de Pilar: no predice el nivel sino cuánto va a CAMBIAR en h días
(h = 1..7), con una regresión ridge (lambda = 10) sobre los cambios recientes de varias
estaciones. Lo que cambia para Alberdi salió de la validación 1993-2026
(ver 1_analisis_modelo/ en la carpeta de trabajo):

  * Predictores: Alberdi Δ1 y Δ3; Asunción Δ1, Δ3 y Δ7; Pilar Δ1 y Δ3.
    (Paso de Patria y Villa Florida no mejoraron la previsión.)
  * Entrenamiento: TODOS los días anteriores con Alberdi >= 6 m (memoria de todas las
    crecidas desde 1988), no solo los últimos 113 días. Error medio a 7 días: 9,9 cm
    frente a 12,4 cm con la ventana de 113 días.
  * Franjas P10/P90: percentiles 10 y 90 de los errores históricos centrados en la
    mediana (239 emisiones 1993-2026 con Alberdi >= 7 m y suba >= 10 cm en 3 días).
    Cobertura fuera de muestra: 79-82 %.

Además publica:
  * verificacion: cómo le fue al modelo en los últimos 30 días (error real, en vivo).
  * record: si el nivel actual o la previsión superan el máximo previo de la serie.
  * data/archivo_previsiones.csv: cada previsión emitida (una fila por día previsto), para
    compararla después con lo que midió la DMH. Si el archivo no existe, se arranca con los
    últimos 30 días RECONSTRUIDOS (lo que el modelo habría dicho con los datos de ese día),
    marcados como origen = reconstruida.

Uso:  python scripts/pronosticar_alberdi.py [--data-dir data] [--hoy AAAA-MM-DD]
Requiere solo NumPy.
"""
from __future__ import annotations

import argparse
import csv
import json
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np

OBJETIVO = "alberdi"
# (estación, k): Δk = H(t) - H(t-k)
COLUMNAS = (("alberdi", 1), ("alberdi", 3),
            ("asuncion", 1), ("asuncion", 3), ("asuncion", 7),
            ("pilar", 1), ("pilar", 3))
NOMBRES = {"alberdi": "Alberdi", "asuncion": "Asunción", "pilar": "Pilar"}
ESTACIONES = ("alberdi", "asuncion", "pilar")
UMBRAL_CRECIDA = 6.0   # días de entrenamiento: Alberdi >= 6 m
MIN_PARES = 60
LAMBDA = 10.0
# validar_modelo_alberdi.py, 28/12/2026 (franjas_alberdi.csv)
FRANJAS = ((-0.02069, 0.03204), (-0.03127, 0.06658), (-0.05196, 0.07814),
           (-0.06367, 0.10839), (-0.08628, 0.11808), (-0.10481, 0.14870),
           (-0.13526, 0.17266))
MAE_HISTORICO_CM = (2.1, 3.1, 4.4, 5.7, 6.9, 8.4, 9.9)
COBERTURA_HISTORICA = 80
RECORD_PREVIO = {"nivel_m": 10.14, "fecha": "1992-06-10"}  # máximo 1988-2025
DIAS_VERIFICACION = 30
DIA = timedelta(days=1)


def leer(path: Path, series: dict[str, dict[date, float]]) -> None:
    if not path.exists():
        return
    with path.open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            if r["estacion_id"] in series and r["nivel_m"]:
                v = float(r["nivel_m"])
                if -5 <= v <= 25:
                    series[r["estacion_id"]][date.fromisoformat(r["fecha"])] = v


def fila(series, d: date, rezago: int):
    """Predictores del día d (None si falta alguna lectura; no se interpola)."""
    x = []
    for est, k in COLUMNAS:
        b = d if est == OBJETIVO else d - rezago * DIA
        s = series[est]
        if b not in s or b - k * DIA not in s:
            return None
        x.append(s[b] - s[b - k * DIA])
    return x


def ridge(X, y, x0):
    mu, sd = X.mean(0), X.std(0).clip(1e-8)
    z = (X - mu) / sd
    beta = np.linalg.solve(z.T @ z + LAMBDA * np.eye(X.shape[1]), z.T @ (y - y.mean()))
    return float(y.mean() + ((x0 - mu) / sd) @ beta)


def proyectar(series, corte: date, rezago: int, tabla=None):
    """Δ previsto (h=1..7) y estaciones fuera del ajuste, usando solo datos <= corte."""
    x0 = fila(series, corte, rezago)
    if x0 is None:
        return None
    x0 = np.asarray(x0)
    alb = series[OBJETIVO]
    if tabla is None:
        tabla = {d: fila(series, d, rezago) for d in alb if alb[d] >= UMBRAL_CRECIDA}
    res = []
    for h in range(1, 8):
        pares = [(x, alb[d + h * DIA] - alb[d]) for d, x in tabla.items()
                 if x is not None and d + h * DIA <= corte and d + h * DIA in alb]
        if len(pares) < MIN_PARES:
            return None
        X = np.asarray([p[0] for p in pares])
        y = np.asarray([p[1] for p in pares])
        fuera = (x0 < X.min(0) - 1e-8) | (x0 > X.max(0) + 1e-8)
        est_fuera = sorted({NOMBRES[COLUMNAS[i][0]] for i in np.flatnonzero(fuera)},
                           key=list(NOMBRES.values()).index)
        res.append((ridge(X, y, x0), est_fuera))
    return res


def verificar(series, corte: date, rezago: int):
    """Re-emite el modelo en los últimos 30 días y lo compara con lo que pasó."""
    alb = series[OBJETIVO]
    tabla = {d: fila(series, d, rezago) for d in alb if alb[d] >= UMBRAL_CRECIDA}
    errores = {h: [] for h in range(1, 8)}
    for i in range(DIAS_VERIFICACION, 0, -1):
        t = corte - i * DIA
        if t not in alb:
            continue
        sub = {d: x for d, x in tabla.items() if d <= t}
        p = proyectar(series, t, rezago, sub)
        if p is None:
            continue
        for h, (delta, _) in enumerate(p, 1):
            obj = t + h * DIA
            if obj <= corte and obj in alb:
                errores[h].append(alb[obj] - (alb[t] + delta))
    out = []
    for h in range(1, 8):
        e = np.asarray(errores[h])
        out.append({"h": h, "casos": int(e.size),
                    "error_medio_cm": round(float(np.abs(e).mean()) * 100, 1) if e.size else None,
                    "sesgo_cm": round(float(e.mean()) * 100, 1) if e.size else None})
    return out


CAMPOS_ARCHIVO = ["emitida_con_lectura_del", "fecha_prevista", "plazo_dias", "p10", "p50", "p90",
                  "rezago", "origen"]
DIAS_RECONSTRUIR = 30


def filas_archivo(series, corte: date, origen: str):
    """Previsión que el modelo emite con la lectura de 'corte' (solo datos <= corte)."""
    alb = series[OBJETIVO]
    for rezago in (0, 1):
        p = proyectar(series, corte, rezago)
        if p is None:
            continue
        out = []
        for h, ((delta, _), (bajo, alto)) in enumerate(zip(p, FRANJAS), 1):
            p50 = alb[corte] + delta
            out.append({"emitida_con_lectura_del": corte.isoformat(),
                        "fecha_prevista": (corte + h * DIA).isoformat(), "plazo_dias": h,
                        "p10": f"{p50 + bajo:.3f}", "p50": f"{p50:.3f}", "p90": f"{p50 + alto:.3f}",
                        "rezago": rezago, "origen": origen})
        return out
    return []


def archivar(data_dir: Path, series, nuevo: dict) -> None:
    """Guarda la previsión emitida en archivo_previsiones.csv (una sola por lectura base)."""
    ruta = data_dir / "archivo_previsiones.csv"
    filas = []
    if ruta.exists():
        with ruta.open(encoding="utf-8", newline="") as f:
            filas = list(csv.DictReader(f))
    else:
        corte = date.fromisoformat(nuevo["corte"])
        for i in range(DIAS_RECONSTRUIR, 0, -1):
            t = corte - i * DIA
            if t in series[OBJETIVO]:
                filas += filas_archivo(series, t, "reconstruida")
        print(f"Archivo de previsiones creado con {len(filas) // 7} días reconstruidos.")
    filas = [r for r in filas if r["emitida_con_lectura_del"] != nuevo["corte"]]
    for d in nuevo["prevision"]:
        filas.append({"emitida_con_lectura_del": nuevo["corte"], "fecha_prevista": d["fecha"],
                      "plazo_dias": (date.fromisoformat(d["fecha"]) - date.fromisoformat(nuevo["corte"])).days,
                      "p10": f"{d['p10']:.3f}", "p50": f"{d['p50']:.3f}", "p90": f"{d['p90']:.3f}",
                      "rezago": nuevo["rezago_estaciones_dias"], "origen": "publicada"})
    filas.sort(key=lambda r: (r["emitida_con_lectura_del"], int(r["plazo_dias"])))
    with ruta.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, CAMPOS_ARCHIVO)
        w.writeheader()
        w.writerows(filas)


def calcular(series, hoy: date):
    alb = series[OBJETIVO]
    corte = max((d for d in alb if d <= hoy), default=None)
    if corte is None:
        return None
    for rezago in (0, 1):
        p = proyectar(series, corte, rezago)
        if p is None:
            continue
        base = alb[corte]
        prevision = []
        for h, ((delta, fuera), (bajo, alto)) in enumerate(zip(p, FRANJAS), 1):
            p50 = base + delta
            prevision.append({"fecha": (corte + h * DIA).isoformat(),
                              "p10": round(p50 + bajo, 5), "p50": round(p50, 5),
                              "p90": round(p50 + alto, 5), "fuera_del_ajuste": fuera})
        return {
            "version": 1, "estacion": "alberdi", "corte": corte.isoformat(),
            "rezago_estaciones_dias": rezago,
            "inicio_observaciones": (corte - 30 * DIA).isoformat(),
            "observaciones": [alb.get(corte - i * DIA) for i in range(30, -1, -1)],
            "prevision": prevision,
            "verificacion_30_dias": verificar(series, corte, rezago),
            "referencia_historica": {"error_medio_cm": list(MAE_HISTORICO_CM),
                                     "cobertura_p10_p90_pct": COBERTURA_HISTORICA,
                                     "periodo": "1993-2026"},
            "record": {**RECORD_PREVIO,
                       "maximo_serie_m": max(alb.values()),
                       "fecha_maximo_serie": max(alb, key=alb.get).isoformat(),
                       "supera_hoy": base > RECORD_PREVIO["nivel_m"],
                       "supera_p50": any(d["p50"] > RECORD_PREVIO["nivel_m"] for d in prevision)},
        }
    return None


def generar(data_dir: Path, hoy: date) -> None:
    archivo = data_dir / "pronostico_alberdi.json"
    anterior = json.loads(archivo.read_text(encoding="utf-8")) if archivo.exists() else {}
    series: dict[str, dict[date, float]] = {e: {} for e in ESTACIONES}
    leer(data_dir / "base_alberdi.csv", series)
    leer(data_dir / "historial_dmh.csv", series)  # pisa la base en fechas repetidas
    nuevo = calcular(series, hoy)
    if nuevo is None or nuevo["corte"] < anterior.get("corte", ""):
        print("Faltan lecturas para una nueva emisión. Se conserva el último pronóstico.")
        return
    if nuevo == {k: v for k, v in anterior.items() if k != "emision"}:
        if not (data_dir / "archivo_previsiones.csv").exists():
            archivar(data_dir, series, anterior)
        print("La previsión no cambió.")
        return
    archivar(data_dir, series, nuevo)
    nuevo["emision"] = hoy.isoformat()
    archivo.write_text(json.dumps(nuevo, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Pronóstico emitido el {hoy}. Lectura base: {nuevo['corte']}.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data-dir", type=Path, default=Path(__file__).resolve().parent.parent / "data")
    ap.add_argument("--hoy", type=date.fromisoformat,
                    default=datetime.now(ZoneInfo("America/Asuncion")).date())
    a = ap.parse_args()
    generar(a.data_dir, a.hoy)
