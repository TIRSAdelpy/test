#!/usr/bin/env python3
"""Pronóstico de lluvia CHIRPS3-GEFS para la cuenca del río Paraguay (Alberdi).

Lo corre el workflow de GitHub Actions cada 2 horas. Si la emisión del día ya está guardada, termina sin descargar nada.
Cuando el Climate Hazards Center (UCSB) publica una emisión nueva (cerca de las 06:30 de Paraguay):

  1. Lee los 16 rasters diarios (celdas de 0,05° ≈ 5 km), solo el recuadro de la cuenca (lectura parcial por HTTP).
  2. Lee las anomalías de 5, 10 y 15 días del CHC para obtener el normal (normal = total − anomalía).
  3. Guarda:
     data/lluvia/grilla.png          16 días de lluvia + la máscara de la cuenca, en una sola imagen en grises
                                     (la página la colorea y la anima; mm = (valor / 5)²).
     data/pronostico_lluvia.json     cifras para las pestañas (cuenca, Alberdi, normal, fechas).
     data/historial_pronostico.csv   una fila por emisión para la cuenca, 9 cuencas y 26 subcuencas (archivo).

Uso:  python scripts/actualizar_pronostico_lluvia.py [--forzar] [--emision AAAA-MM-DD] [--fuente CARPETA_LOCAL]
"""
import argparse
import csv
import json
import math
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio import features
from rasterio.errors import RasterioIOError
from rasterio.windows import from_bounds

BASE_URL = "https://data.chc.ucsb.edu/products/CHIRPS-GEFS/v3/"
UA = "Mozilla/5.0 (compatible; niveles-alberdi/1.0)"
N_DIAS = 16
ACUMULADOS = [2, 3, 5, 7, 10, 15]
VENTANAS_NORMAL = [5, 10, 15]
HORA_PUBLICACION_UTC = 9
PAUSA_S = 1.0
# Recuadro del mapa: la cuenca (-67,0 a -53,1 / -27,1 a -14,1), todo Paraguay y el sur hasta Uruguay.
# La página no deja alejarse más allá de este recuadro (así el mapa siempre queda cubierto de lluvia).
CAJA = (-69.50, -35.50, -50.50, -11.00)   # al sur llega hasta Uruguay
ALBERDI = (-58.143, -26.187)
ASUNCION = (-57.63, -25.28)
RAIZ = Path(__file__).resolve().parent.parent

GDAL_ENV = dict(
    GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",  # pedido expresamente por el CHC para lecturas remotas
    CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",
    GDAL_HTTP_MAX_RETRY="4",
    GDAL_HTTP_RETRY_DELAY="20",
    GDAL_HTTP_USERAGENT=UA,
    GDAL_HTTP_TIMEOUT="120",
)


class ServidorNoResponde(Exception):
    """El servidor del CHC no contestó después de los reintentos. No es un error nuestro:
    se avisa y se vuelve a intentar en la próxima corrida (2 horas)."""


def aviso(msg):
    """Mensaje amarillo en la pestaña Actions de GitHub (no marca el workflow como fallido)."""
    print(f"::warning title=Pronóstico de lluvia::{msg}", flush=True)


DIAS_AVISO_SIN_EMISION = 2  # si la última emisión guardada es más vieja que esto, se avisa


class Fuente:
    """Servidor del CHC o, para pruebas, una carpeta local con la misma estructura."""

    def __init__(self, local=None):
        self.local = Path(local) if local else None

    def listar(self, rel):
        if self.local:
            p = self.local / rel
            return sorted(x.name for x in p.iterdir()) if p.is_dir() else None
        req = urllib.request.Request(BASE_URL + rel, headers={"User-Agent": UA})
        ultimo = None
        for intento in range(3):
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    html = r.read().decode("utf-8", "replace")
                return sorted(set(re.findall(r'href="(c3g_[0-9.]+\.tif)"', html)))
            except urllib.error.HTTPError as e:
                if e.code == 404:  # la carpeta de esa emisión todavía no existe
                    return None
                ultimo = f"HTTP {e.code}"
            except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
                # sin respuesta, conexión cortada, tiempo agotado… (antes esto terminaba el workflow en rojo)
                ultimo = f"{type(e).__name__}: {getattr(e, 'reason', e)}"
            if intento < 2:
                print(f"  el servidor del CHC no respondió ({ultimo}); reintento en {30 * (intento + 1)} s …", flush=True)
                time.sleep(30 * (intento + 1))
        raise ServidorNoResponde(ultimo)

    def raster(self, rel):
        return str(self.local / rel) if self.local else BASE_URL + rel


rel_diaria = lambda em: f"daily/global/{em:%Y/%m/%d}/"
rel_anom = lambda n, em: f"{n:02d}_day/global/anom/{em:%Y}/c3g_anom_{em:%Y.%m.%d}.tif"


def leer(fuente, rel):
    ruta = fuente.raster(rel)
    for intento in range(3):
        try:
            with rasterio.Env(**GDAL_ENV), rasterio.open(ruta) as src:
                win = from_bounds(*CAJA, transform=src.transform).round_offsets().round_lengths()
                arr = src.read(1, window=win, boundless=True, fill_value=-9999).astype("float64")
                arr[arr <= -999] = np.nan
                return arr, src.window_transform(win)
        except RasterioIOError as e:
            if fuente.local or intento == 2:
                raise
            print(f"  reintento ({e}) …", flush=True)
            time.sleep(30 * (intento + 1))


def geojson(nombre):
    return json.loads((RAIZ / "data/cuencas" / nombre).read_text(encoding="utf-8"))["features"]


class Mascaras:
    def __init__(self, transform, shape, unidades):
        self.transform, self.shape = transform, shape
        lat = transform.f + transform.e * (np.arange(shape[0]) + 0.5)
        self.peso = np.repeat(np.cos(np.radians(lat))[:, None], shape[1], axis=1)
        self.m = {}
        for uid, geoms in unidades.items():
            m = features.rasterize([(g, 1) for g in geoms], out_shape=shape, transform=transform, fill=0, dtype="uint8").astype(bool)
            if m.sum() < 4:
                m = features.rasterize([(g, 1) for g in geoms], out_shape=shape, transform=transform, fill=0,
                                       dtype="uint8", all_touched=True).astype(bool)
            self.m[uid] = m

    def media(self, arr, uid):
        sel = self.m[uid] & np.isfinite(arr)
        w = self.peso[sel]
        return float(np.sum(arr[sel] * w) / w.sum()) if w.sum() > 0 else None


def r1(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else round(v, 1)


def clasificar(total, normal):
    if total is None or normal is None:
        return None
    dif = total - normal
    pct = total / normal * 100 if normal > 0.5 else None
    if dif >= 25 and (pct is None or pct >= 175):
        return "muy_alta"
    if dif >= 10 and (pct is None or pct >= 125):
        return "alta"
    if dif <= -10 and pct is not None and pct <= 60:
        return "baja"
    return "normal"


def codificar(mm):
    """mm → 0..255 con raíz cuadrada: ±0,4 mm en lluvias chicas, ±2 mm hacia 25 mm. Pocos niveles = imagen liviana."""
    v = np.sqrt(np.clip(np.nan_to_num(mm, nan=0.0), 0, None)) * 5
    return np.clip(np.round(v), 0, 255).astype(np.uint8)


def procesar(fuente, emision, nombres, data_dir):
    cuenca = geojson("cuenca_pilar.geojson")
    princ = geojson("cuencas_principales.geojson")
    subs = geojson("subcuencas.geojson")
    unidades = {"cuenca": [f["geometry"] for f in cuenca], "paraguay": [f["geometry"] for f in geojson("paraguay.geojson")]}
    unidades.update({f["properties"]["id"]: [f["geometry"]] for f in princ})
    unidades.update({f["properties"]["id"]: [f["geometry"]] for f in subs})

    rel = rel_diaria(emision)
    fechas = [emision + timedelta(days=i) for i in range(N_DIAS)]
    dias, M = [], None
    for i, f in enumerate(fechas):
        arch = f"c3g_{f:%Y.%m.%d}.tif"
        if arch not in nombres:
            raise RuntimeError(f"falta {arch} en {rel}")
        print(f"  día {i + 1:2d}/{N_DIAS}: {arch}", flush=True)
        arr, tr = leer(fuente, rel + arch)
        if M is None:
            M = Mascaras(tr, arr.shape, unidades)
        elif arr.shape != M.shape or tr != M.transform:
            raise RuntimeError("los rasters diarios no comparten la misma grilla")
        dias.append(arr)
        if not fuente.local:
            time.sleep(PAUSA_S)
    dias = np.array(dias)

    normal_mapa = {}
    for n in VENTANAS_NORMAL:
        try:
            print(f"  anomalía {n} días", flush=True)
            anom, tr = leer(fuente, rel_anom(n, emision))
            if anom.shape == M.shape and tr == M.transform:
                normal_mapa[n] = np.clip(np.nansum(dias[:n], axis=0) - anom, 0, None)
            else:
                print(f"  AVISO: la anomalía de {n} días tiene otra grilla; se omite.")
        except Exception as e:
            print(f"  AVISO: sin anomalía de {n} días ({e}).")
        if not fuente.local:
            time.sleep(PAUSA_S)

    def bloque(uid):
        d = [M.media(dias[i], uid) for i in range(N_DIAS)]
        acum = {str(n): r1(sum(x for x in d[:n] if x is not None)) for n in ACUMULADOS}
        norm = {str(n): r1(M.media(normal_mapa[n], uid)) if n in normal_mapa else None for n in VENTANAS_NORMAL}
        if norm["5"] is not None and norm["10"] is not None:  # 7 días: interpolado entre 5 y 10
            norm["7"] = r1(norm["5"] + (norm["10"] - norm["5"]) * 2 / 5)
        else:
            norm["7"] = None
        clase = {k: clasificar(acum.get(k), v) for k, v in norm.items()}
        pct = {k: (round(acum[k] / v * 100) if v and v > 0.5 else None) for k, v in norm.items()}
        return {"diario": [r1(x) for x in d], "acum": acum, "normal": norm, "pct_normal": pct, "clase": clase}

    def celda(lon, lat):  # serie diaria de la celda de 5 km que contiene el punto
        col = int((lon - M.transform.c) / M.transform.a)
        fila = int((lat - M.transform.f) / M.transform.e)
        return [r1(float(dias[i, fila, col])) if np.isfinite(dias[i, fila, col]) else None for i in range(N_DIAS)]
    pil = celda(*ALBERDI)

    # Imagen de datos: 16 bandas de lluvia + 1 de máscara (255 dentro de la cuenca), apiladas verticalmente
    ny, nx = M.shape
    banda_mask = np.where(M.m["cuenca"], 255, 0).astype(np.uint8)
    sprite = np.vstack([codificar(dias[i]) for i in range(N_DIAS)] + [banda_mask])
    carpeta = data_dir / "lluvia"
    carpeta.mkdir(parents=True, exist_ok=True)
    tmp = carpeta / "grilla.tmp.png"
    Image.fromarray(sprite, mode="L").save(tmp, optimize=True)
    tmp.replace(carpeta / "grilla.png")

    lon0, lat0 = M.transform.c, M.transform.f
    res = M.transform.a
    salida = {
        "emision": emision.isoformat(),
        "dias": [f.isoformat() for f in fechas],
        "grilla": {"archivo": "data/lluvia/grilla.png", "lon_oeste": round(lon0, 4), "lat_norte": round(lat0, 4),
                   "res": round(res, 6), "nx": nx, "ny": ny, "bandas": N_DIAS, "banda_mascara": N_DIAS,
                   "codificacion": "mm = (valor / 5)^2"},
        "cuenca": {"nombre": "Cuenca del río Paraguay (hasta Pilar; incluye la de Alberdi)",
                   "area_km2": round(float(M.peso[M.m["cuenca"]].sum() * (res * 111.32) ** 2)), **bloque("cuenca")},
        "alberdi": {"lon": ALBERDI[0], "lat": ALBERDI[1], "diario": pil},
        "paraguay": {"nombre": "Paraguay", **bloque("paraguay")},
        "asuncion": {"lon": ASUNCION[0], "lat": ASUNCION[1], "diario": celda(*ASUNCION)},
        "cuencas": [{"id": f["properties"]["id"], "nombre": f["properties"]["nombre"], **bloque(f["properties"]["id"])} for f in princ],
    }
    subbloques = {f["properties"]["id"]: bloque(f["properties"]["id"]) for f in subs}
    return salida, subbloques


COLS_CSV = (["emision", "tipo", "id", "nombre"] + [f"d{i:02d}" for i in range(1, N_DIAS + 1)]
            + [f"acum{n}" for n in ACUMULADOS] + [f"normal{n}" for n in VENTANAS_NORMAL])


def fila_csv(em, tipo, uid, nombre, b):
    f = {"emision": em, "tipo": tipo, "id": uid, "nombre": nombre}
    for i, v in enumerate(b["diario"], 1):
        f[f"d{i:02d}"] = "" if v is None else v
    for n in ACUMULADOS:
        f[f"acum{n}"] = b["acum"][str(n)]
    for n in VENTANAS_NORMAL:
        v = b["normal"][str(n)]
        f[f"normal{n}"] = "" if v is None else v
    return f


def guardar_historial(ruta, salida, subbloques):
    filas = {}
    if ruta.exists():
        with ruta.open(encoding="utf-8", newline="") as fh:
            for f in csv.DictReader(fh):
                filas[(f["emision"], f["id"])] = f
    em = salida["emision"]
    nuevas = [fila_csv(em, "cuenca_total", "cuenca", salida["cuenca"]["nombre"], salida["cuenca"])]
    nuevas += [fila_csv(em, "cuenca", c["id"], c["nombre"], c) for c in salida["cuencas"]]
    nuevas += [fila_csv(em, "subcuenca", k, k, b) for k, b in subbloques.items()]
    for f in nuevas:
        filas[(f["emision"], f["id"])] = f
    orden = sorted(filas.values(), key=lambda f: (f["emision"], {"cuenca_total": 0, "cuenca": 1}.get(f["tipo"], 2), f["id"]))
    tmp = ruta.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLS_CSV, extrasaction="ignore")
        w.writeheader()
        w.writerows(orden)
    tmp.replace(ruta)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=str(RAIZ / "data"))
    ap.add_argument("--fuente", help="carpeta local con la misma estructura del CHC (pruebas)")
    ap.add_argument("--emision", help="AAAA-MM-DD")
    ap.add_argument("--forzar", action="store_true")
    ap.add_argument("--ahora", help="fecha-hora UTC simulada AAAA-MM-DDTHH (pruebas)")
    a = ap.parse_args()

    data = Path(a.data_dir)
    data.mkdir(parents=True, exist_ok=True)
    ruta_json, ruta_csv = data / "pronostico_lluvia.json", data / "historial_pronostico.csv"
    previo = json.loads(ruta_json.read_text(encoding="utf-8")) if ruta_json.exists() else {}
    ultima = previo.get("emision")
    fuente = Fuente(a.fuente)

    if a.emision:
        candidatas = [date.fromisoformat(a.emision)]
    else:
        ahora = datetime.strptime(a.ahora, "%Y-%m-%dT%H").replace(tzinfo=timezone.utc) if a.ahora else datetime.now(timezone.utc)
        hoy = ahora.date() if ahora.hour >= HORA_PUBLICACION_UTC else ahora.date() - timedelta(days=1)
        candidatas = [hoy, hoy - timedelta(days=1)]
    candidatas = [c for c in candidatas if a.forzar or not ultima or c.isoformat() > ultima]
    if not candidatas:
        print(f"Sin novedades: la emisión {ultima} ya está procesada.")
        return 0

    sin_respuesta = False
    for emision in candidatas:
        try:
            nombres = fuente.listar(rel_diaria(emision))
        except ServidorNoResponde as e:
            aviso(f"El servidor del CHC (UCSB) no respondió al buscar la emisión {emision} ({e}). "
                  "Se reintenta en la próxima corrida.")
            sin_respuesta = True
            break  # si no contesta para una fecha, tampoco va a contestar para la otra
        if not nombres or len([n for n in nombres if n.startswith("c3g_")]) < N_DIAS:
            print(f"Emisión {emision}: todavía no está completa en el servidor.")
            continue
        print(f"Procesando emisión {emision} …", flush=True)
        try:
            salida, subbloques = procesar(fuente, emision, nombres, data)
        except Exception as e:
            print(f"ERROR al procesar {emision}: {e}")
            if a.emision:
                return 2
            continue
        guardar_historial(ruta_csv, salida, subbloques)
        salida = {"version": 2, "actualizado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                  "fuente": "CHIRPS3-GEFS, Climate Hazards Center (UC Santa Barbara)",
                  "fuente_url": "https://www.chc.ucsb.edu/data/chirps-gefs", **salida}
        tmp = ruta_json.with_suffix(".tmp")
        tmp.write_text(json.dumps(salida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        tmp.replace(ruta_json)
        c = salida["cuenca"]
        print(f"Listo: emisión {emision}. Cuenca: {c['acum']['7']} mm en 7 días, {c['acum']['15']} mm en 15 días "
              f"(normal 15 días: {c['normal']['15']} mm).")
        return 0

    if ultima:
        print(f"Sin emisión nueva disponible; se mantiene la {ultima}.")
        atraso = (datetime.now(timezone.utc).date() - date.fromisoformat(ultima)).days
        if atraso > DIAS_AVISO_SIN_EMISION:
            aviso(f"La última emisión guardada es del {ultima} ({atraso} días). "
                  "El CHC no publicó emisiones nuevas desde entonces; la página sigue mostrando esa.")
        return 0
    if sin_respuesta:
        return 0
    print("ERROR: no se pudo obtener ninguna emisión.")
    return 2


if __name__ == "__main__":
    sys.exit(main())
