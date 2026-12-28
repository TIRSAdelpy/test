"""Radar Sentinel-1 sobre Alberdi: imágenes en falso color y superficie con agua.

Qué hace cada corrida:
  1. Busca en Microsoft Planetary Computer (colección sentinel-1-grd, acceso libre, sin
     clave) las pasadas de Sentinel-1A, 1C y 1D (modo IW, VV+VH) sobre Alberdi.
  2. Descarta las que ya están en data/radar/historial_radar.csv.
  3. Para cada pasada nueva y cada área de data/radar/areas.json:
       - lee SOLO el recorte necesario de las bandas VV y VH (sin bajar la escena entera),
       - calibra a sigma0 con la tabla oficial de calibración de ESA,
       - georreferencia con los puntos de control de la escena a una grilla lat/lon,
       - guarda una imagen en falso color (R = VV, G = VH, B = VV − VH, en dB) y una
         máscara de agua (VV < −18 dB tras un filtro de 5×5 píxeles contra el moteado),
       - calcula el % y los km² del área con retorno bajo (compatible con agua).
  4. Calcula el DESBORDE con el mismo criterio que el servicio Global Flood Monitoring de
     Copernicus: se separa el agua habitual (máscara de referencia) del agua nueva.
       - Agua habitual: píxeles con agua en al menos el 50 % de las pasadas tomadas con el
         río en aguas medias o bajas (Alberdi <= 4,0 m, la mediana de la serie 1988-2026).
       - Desborde: agua de la pasada que cae FUERA del agua habitual.
     Se informa en km² y como % de la planicie que normalmente está seca.
  5. Agrega una fila por pasada y área a historial_radar.csv y regenera indice.json,
     que es lo que lee la página. También anota el nivel DMH de Alberdi de ese día.
  6. Carga histórica automática: si la serie empieza después de INICIO_HISTORICO, en cada
     corrida también procesa pasadas más viejas (de la más nueva a la más vieja).

Uso:
  python scripts/actualizar_radar.py                  # últimas 3 semanas
  python scripts/actualizar_radar.py --maximo 40      # más pasadas viejas por corrida
  python scripts/actualizar_radar.py --prueba carpeta  # sin internet, con escenas falsas

Importante: un retorno bajo del radar es COMPATIBLE con agua, no es una clasificación
oficial de inundación. El agua bajo vegetación densa o el viento sobre el río pueden
confundir la medición.
Requiere: numpy, scipy, rasterio, pillow.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.control import GroundControlPoint
from rasterio.transform import from_bounds, from_gcps
from rasterio.warp import Resampling, reproject
from rasterio.windows import Window
from scipy.interpolate import RegularGridInterpolator
from scipy.ndimage import uniform_filter

STAC = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
TOKEN = "https://planetarycomputer.microsoft.com/api/sas/v1/token/sentinel-1-grd"
COLECCION = "sentinel-1-grd"
UMBRAL_AGUA_DB = -18.0
FILTRO = 5
MARGEN_PX = 200
ESCALAS_DB = {"vv": (-25.0, 0.0), "vh": (-32.0, -8.0), "ratio": (2.0, 16.0)}
ZONA = timezone(timedelta(hours=-3))  # Paraguay, UTC−3 todo el año
CAMPOS = ["id", "fecha_utc", "fecha_local", "plataforma", "orbita", "orbita_relativa",
          "area", "pct_agua", "km2_agua", "km2_area", "pct_valido", "umbral_db", "nivel_alberdi_m",
          "km2_desborde", "pct_desborde"]
INICIO_HISTORICO = date(2025, 1, 1)   # la serie se completa sola hacia atrás hasta esta fecha
NIVEL_REFERENCIA_M = 4.0              # mediana de Alberdi 1988-2026: aguas medias o bajas
FRACCION_REFERENCIA = 0.5             # agua habitual = agua en >= 50 % de esas pasadas
MIN_PASADAS_REFERENCIA = 3
COLOR_HABITUAL = (16, 52, 120, 215)   # azul profundo: río y lagunas habituales
COLOR_DESBORDE = (0, 224, 255, 235)   # celeste intenso: agua fuera de lo habitual

RAIZ = Path(__file__).resolve().parent.parent
DIR = RAIZ / "data" / "radar"


# ───────────────────────── red ─────────────────────────
def pedir(url, datos=None, intentos=3):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, data=datos, headers={
                "User-Agent": "Niveles_Alberdi/1.0", "Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except (urllib.error.URLError, TimeoutError) as e:
            if i == intentos - 1:
                raise
            print(f"  reintento ({e})")
            time.sleep(10 * (i + 1))


_token = {"valor": None, "vence": 0.0}


def firmar(href: str) -> str:
    if time.time() > _token["vence"] - 300:
        t = json.loads(pedir(TOKEN))
        _token["valor"] = t["token"]
        _token["vence"] = datetime.fromisoformat(t["msft:expiry"].replace("Z", "+00:00")).timestamp()
    return f"{href}?{_token['valor']}"


def buscar(caja, desde: date, hasta: date):
    cuerpo = {"collections": [COLECCION], "bbox": caja, "limit": 100,
              "datetime": f"{desde.isoformat()}T00:00:00Z/{hasta.isoformat()}T23:59:59Z",
              "query": {"sar:instrument_mode": {"eq": "IW"}}}
    items, url = [], STAC
    while url:
        r = json.loads(pedir(url, json.dumps(cuerpo).encode()))
        items += r.get("features", [])
        sig = [l for l in r.get("links", []) if l.get("rel") == "next"]
        if not sig:
            break
        url = sig[0]["href"]
        cuerpo = sig[0].get("body", cuerpo)
    utiles = [i for i in items if {"vv", "vh"} <= set(i["assets"])]
    return sorted(utiles, key=lambda i: i["properties"]["datetime"])


# ───────────────────────── procesamiento ─────────────────────────
def leer_calibracion(xml_bytes: bytes):
    raiz = ET.fromstring(xml_bytes)
    lineas, pixeles, sigma = [], None, []
    for v in raiz.iter("calibrationVector"):
        lineas.append(int(v.find("line").text))
        px = np.array(v.find("pixel").text.split(), dtype=float)
        sg = np.array(v.find("sigmaNought").text.split(), dtype=float)
        if pixeles is None:
            pixeles = px
        n = min(len(pixeles), len(sg))
        sigma.append(np.interp(pixeles[:n], px, sg)[:n] if len(px) != len(pixeles) else sg[:n])
    n = min(len(s) for s in sigma)
    return np.array(lineas, float), pixeles[:n], np.array([s[:n] for s in sigma])


def ventana_para(src, caja):
    """Ventana de la escena que cubre la caja (con margen) y los GCP cercanos."""
    gcps, crs = src.gcps
    aprox = from_gcps(gcps)
    o, s, e, n = caja
    cols, filas = [], []
    for x, y in ((o, s), (o, n), (e, s), (e, n)):
        c, f = ~aprox * (x, y)
        cols.append(c); filas.append(f)
    c0 = max(0, int(min(cols)) - MARGEN_PX); c1 = min(src.width, int(max(cols)) + MARGEN_PX)
    f0 = max(0, int(min(filas)) - MARGEN_PX); f1 = min(src.height, int(max(filas)) + MARGEN_PX)
    if c1 <= c0 or f1 <= f0:
        return None, None, None
    # GCP más cercanos al recorte, desplazados al origen de la ventana
    cc, fc = (c0 + c1) / 2, (f0 + f1) / 2
    orden = sorted(gcps, key=lambda g: (g.col - cc) ** 2 + (g.row - fc) ** 2)[:16]
    locales = [GroundControlPoint(row=g.row - f0, col=g.col - c0, x=g.x, y=g.y, z=g.z) for g in orden]
    return Window(c0, f0, c1 - c0, f1 - f0), locales, crs


def sigma0(href, cal_xml, caja):
    with rasterio.open(href) as src:
        win, gcps, crs = ventana_para(src, caja)
        if win is None:
            return None
        dn = src.read(1, window=win).astype(np.float32)
    lin, pix, sig = leer_calibracion(cal_xml)
    interp = RegularGridInterpolator((lin, pix), sig, bounds_error=False, fill_value=None)
    filas = np.arange(win.row_off, win.row_off + win.height, dtype=float)
    cols = np.arange(win.col_off, win.col_off + win.width, dtype=float)
    # la tabla es suave: se evalúa en una grilla gruesa y se interpola
    paso = 16
    fg, cg = filas[::paso], cols[::paso]
    grueso = interp(np.stack(np.meshgrid(fg, cg, indexing="ij"), -1))
    a = RegularGridInterpolator((fg, cg), grueso, bounds_error=False, fill_value=None)(
        np.stack(np.meshgrid(filas, cols, indexing="ij"), -1)).astype(np.float32)
    s0 = np.where(dn > 0, dn ** 2 / np.maximum(a, 1e-6) ** 2, np.nan).astype(np.float32)
    return s0, gcps, crs


def a_grilla(s0, gcps, crs, caja, paso_m):
    o, s, e, n = caja
    lat = (s + n) / 2
    ancho = max(2, round((e - o) * 111320 * np.cos(np.radians(lat)) / paso_m))
    alto = max(2, round((n - s) * 110574 / paso_m))
    destino = np.full((alto, ancho), np.nan, np.float32)
    reproject(s0, destino, gcps=gcps, src_crs=crs, src_nodata=np.nan,
              dst_transform=from_bounds(o, s, e, n, ancho, alto), dst_crs="EPSG:4326",
              dst_nodata=np.nan, resampling=Resampling.bilinear, SRC_METHOD="GCP_TPS")
    return destino


def filtrar(x):
    valido = np.isfinite(x)
    a = uniform_filter(np.where(valido, x, 0), FILTRO)
    w = uniform_filter(valido.astype(np.float32), FILTRO)
    return np.where(valido, a / np.maximum(w, 1e-6), np.nan)


def db(x):
    with np.errstate(divide="ignore", invalid="ignore"):
        return 10 * np.log10(x)


def escalar(x, lo, hi):
    return np.clip((x - lo) / (hi - lo) * 255, 0, 255).astype(np.uint8)


def productos(vv, vh, caja, destino_img: Path, destino_agua: Path):
    vvf, vhf = filtrar(vv), filtrar(vh)
    vv_db, vh_db = db(vvf), db(vhf)
    valido = np.isfinite(vv_db) & np.isfinite(vh_db)
    rgb = np.zeros(vv.shape + (3,), np.uint8)
    rgb[..., 0] = escalar(vv_db, *ESCALAS_DB["vv"])
    rgb[..., 1] = escalar(vh_db, *ESCALAS_DB["vh"])
    rgb[..., 2] = escalar(vv_db - vh_db, *ESCALAS_DB["ratio"])
    rgb[~valido] = 0
    destino_img.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgb).save(destino_img, "WEBP", quality=82, method=4)
    agua = valido & (vv_db < UMBRAL_AGUA_DB)
    capa = np.zeros(vv.shape + (4,), np.uint8)
    capa[agua] = (32, 120, 230, 200)
    Image.fromarray(capa).save(destino_agua, "PNG")
    o, s, e, n = caja
    km2 = (e - o) * 111.32 * np.cos(np.radians((s + n) / 2)) * (n - s) * 110.574
    pv = valido.mean()
    pct = agua.sum() / max(valido.sum(), 1) * 100
    return {"pct_agua": round(float(pct), 2), "km2_agua": round(float(km2 * pct / 100), 3),
            "km2_area": round(float(km2), 2), "pct_valido": round(float(pv * 100), 1)}


# ───────────────────────── nivel DMH ─────────────────────────
def niveles_alberdi():
    niveles = {}
    for nombre in ("base_alberdi.csv", "historial_dmh.csv"):
        p = RAIZ / "data" / nombre
        if p.exists():
            with p.open(encoding="utf-8-sig", newline="") as f:
                for r in csv.DictReader(f):
                    if r["estacion_id"] == "alberdi" and r["nivel_m"]:
                        niveles[r["fecha"]] = float(r["nivel_m"])
    return niveles


# ───────────────────────── historial e índice ─────────────────────────
def leer_historial():
    p = DIR / "historial_radar.csv"
    if not p.exists():
        return []
    with p.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def escribir_historial(filas):
    filas.sort(key=lambda r: (r["fecha_utc"], r["area"]))
    with (DIR / "historial_radar.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, CAMPOS, restval="", extrasaction="ignore")
        w.writeheader()
        w.writerows(filas)


# ───────────────────────── desborde ─────────────────────────
def ruta_img(area, r, sufijo):
    return DIR / "img" / area / (nombre_archivo(r["id"], r["fecha_utc"]) + sufijo)


def mascara(path: Path):
    return np.asarray(Image.open(path))[..., 3] > 0


def calcular_desborde(filas, areas) -> dict:
    """Máscara de agua habitual por área y desborde de cada pasada. Devuelve info de referencia."""
    info = {}
    for area, cfg in areas.items():
        propias = [r for r in filas if r["area"] == area and ruta_img(area, r, "_agua.png").exists()]
        refs = [r for r in propias if r.get("nivel_alberdi_m") not in ("", None)
                and float(r["nivel_alberdi_m"]) <= NIVEL_REFERENCIA_M]
        if not propias:
            continue
        forma = mascara(ruta_img(area, propias[0], "_agua.png")).shape
        pila = [m for m in (mascara(ruta_img(area, r, "_agua.png")) for r in refs) if m.shape == forma]
        km2 = float(propias[0]["km2_area"] or 0)
        destino_ref = DIR / "img" / area / "referencia_agua.png"
        if len(pila) < MIN_PASADAS_REFERENCIA:
            info[area] = {"pasadas": len(pila), "lista": False}
            for r in propias:
                r["km2_desborde"] = r["pct_desborde"] = ""
            continue
        habitual = np.mean(pila, axis=0) >= FRACCION_REFERENCIA
        capa = np.zeros(forma + (4,), np.uint8)
        capa[habitual] = COLOR_HABITUAL
        Image.fromarray(capa).save(destino_ref, "PNG")
        frac_hab = habitual.mean()
        seco = max(1 - frac_hab, 1e-6)
        for r in propias:
            m = mascara(ruta_img(area, r, "_agua.png"))
            if m.shape != forma:
                r["km2_desborde"] = r["pct_desborde"] = ""
                continue
            nuevo = m & ~habitual
            r["km2_desborde"] = round(float(nuevo.mean() * km2), 3)
            r["pct_desborde"] = round(float(nuevo.mean() / seco * 100), 2)
            capa = np.zeros(forma + (4,), np.uint8)
            capa[m & habitual] = COLOR_HABITUAL
            capa[nuevo] = COLOR_DESBORDE
            destino = ruta_img(area, r, "_desborde.png")
            img = Image.fromarray(capa)
            # solo se reescribe si cambió (evita commits enormes cuando nada cambió)
            if destino.exists() and np.array_equal(np.asarray(Image.open(destino)), capa):
                continue
            img.save(destino, "PNG")
        fechas = sorted(r["fecha_local"][:10] for r in refs)
        info[area] = {"lista": True, "pasadas": len(pila), "desde": fechas[0], "hasta": fechas[-1],
                      "km2_habitual": round(frac_hab * km2, 2), "km2_area": km2,
                      "img": f"data/radar/img/{area}/referencia_agua.png"}
    return info


def escribir_indice(filas, areas, referencia):
    """indice.json: lo que lee la página. Solo pasadas con imagen."""
    pasadas = {}
    for r in filas:
        if r["area"] not in areas:
            continue
        p = pasadas.setdefault(r["id"], {
            "id": r["id"], "fecha_utc": r["fecha_utc"], "fecha_local": r["fecha_local"],
            "plataforma": r["plataforma"], "orbita": r["orbita"],
            "orbita_relativa": r["orbita_relativa"],
            "nivel_alberdi_m": float(r["nivel_alberdi_m"]) if r["nivel_alberdi_m"] else None,
            "areas": {}})
        clave = nombre_archivo(r["id"], r["fecha_utc"])
        num = lambda k: float(r[k]) if r.get(k) not in ("", None) else None
        p["areas"][r["area"]] = {
            "pct_agua": num("pct_agua"), "km2_agua": num("km2_agua"),
            "pct_valido": num("pct_valido"),
            "km2_desborde": num("km2_desborde"), "pct_desborde": num("pct_desborde"),
            "img": f"data/radar/img/{r['area']}/{clave}.webp",
            "agua": f"data/radar/img/{r['area']}/{clave}_agua.png",
            "desborde": f"data/radar/img/{r['area']}/{clave}_desborde.png" if num("km2_desborde") is not None else None}
    indice = {
        "version": 1,
        "actualizado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "fuente": "Copernicus Sentinel-1 GRD (ESA), vía Microsoft Planetary Computer",
        "umbral_agua_db": UMBRAL_AGUA_DB,
        "escalas_db": ESCALAS_DB,
        "areas": {k: {"nombre": v["nombre"], "caja": v["caja"], "vista": v.get("vista", v["caja"])}
                  for k, v in areas.items()},
        "referencia": {"criterio": f"agua en >= {int(FRACCION_REFERENCIA * 100)} % de las pasadas con "
                                   f"Alberdi <= {NIVEL_REFERENCIA_M:.1f} m", **referencia},
        "pasadas": sorted(pasadas.values(), key=lambda p: p["fecha_utc"]),
    }
    (DIR / "indice.json").write_text(json.dumps(indice, ensure_ascii=False, indent=1) + "\n",
                                     encoding="utf-8")


def nombre_archivo(item_id, fecha_utc):
    t = datetime.fromisoformat(fecha_utc.replace("Z", "+00:00"))
    return f"{t:%Y%m%d_%H%M}_{item_id[:3]}"


def plataforma(item):
    p = item["properties"].get("platform", item["id"][:3]).upper()
    return p.replace("SENTINEL-", "S")


# ───────────────────────── principal ─────────────────────────
def procesar(item, areas, niveles, abrir_href, leer_xml):
    props = item["properties"]
    t = datetime.fromisoformat(props["datetime"].replace("Z", "+00:00"))
    local = t.astimezone(ZONA)
    nivel = niveles.get(local.date().isoformat(), "")
    cal = {pol: leer_xml(item["assets"][f"schema-calibration-{pol}"]["href"]) for pol in ("vv", "vh")}
    filas = []
    for clave, area in areas.items():
        bandas = {}
        for pol in ("vv", "vh"):
            r = sigma0(abrir_href(item["assets"][pol]["href"]), cal[pol], area["caja"])
            if r is None:
                break
            bandas[pol] = a_grilla(*r, area["caja"], area["paso_m"])
        if len(bandas) < 2:
            continue
        base = DIR / "img" / clave / nombre_archivo(item["id"], props["datetime"])
        res = productos(bandas["vv"], bandas["vh"], area["caja"],
                        base.with_suffix(".webp"), base.parent / (base.name + "_agua.png"))
        if res["pct_valido"] < 60:  # la pasada apenas toca el área
            for f in (base.with_suffix(".webp"), base.parent / (base.name + "_agua.png")):
                f.unlink(missing_ok=True)
            continue
        filas.append({"id": item["id"], "fecha_utc": t.strftime("%Y-%m-%dT%H:%M:%SZ"),
                      "fecha_local": local.strftime("%Y-%m-%d %H:%M"),
                      "plataforma": plataforma(item),
                      "orbita": {"ascending": "ascendente", "descending": "descendente"}.get(
                          props.get("sat:orbit_state", ""), props.get("sat:orbit_state", "")),
                      "orbita_relativa": props.get("sat:relative_orbit", ""),
                      "area": clave, **res, "umbral_db": UMBRAL_AGUA_DB,
                      "nivel_alberdi_m": nivel})
    return filas


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--desde", type=date.fromisoformat, default=None)
    ap.add_argument("--maximo", type=int, default=15, help="pasadas nuevas por corrida")
    ap.add_argument("--prueba", type=Path, default=None, help="carpeta con escenas falsas (sin internet)")
    a = ap.parse_args()

    areas = json.loads((DIR / "areas.json").read_text(encoding="utf-8"))["areas"]
    filas = leer_historial()
    hechos = {r["id"] for r in filas}
    niveles = niveles_alberdi()
    hoy = datetime.now(ZONA).date()

    if a.prueba:
        items = json.loads((a.prueba / "items.json").read_text())
        abrir = lambda h: str(a.prueba / h)
        leer_xml = lambda h: (a.prueba / h).read_bytes()
    else:
        desde = a.desde or (hoy - timedelta(days=21))
        o = min(v["caja"][0] for v in areas.values()); s = min(v["caja"][1] for v in areas.values())
        e = max(v["caja"][2] for v in areas.values()); n = max(v["caja"][3] for v in areas.values())
        try:
            items = buscar([o, s, e, n], desde, hoy)
            # carga histórica automática: completa hacia atrás hasta INICIO_HISTORICO
            utiles = sorted(r["fecha_utc"][:10] for r in filas)
            primera = date.fromisoformat(utiles[0]) if utiles else desde
            if primera > INICIO_HISTORICO:
                viejas = buscar([o, s, e, n], INICIO_HISTORICO, min(primera, desde))
                viejas = [i for i in reversed(viejas) if i["id"] not in hechos]  # de nueva a vieja
                print(f"Carga histórica: {len(viejas)} pasadas pendientes desde {INICIO_HISTORICO}.")
                vistas = {i["id"] for i in items}
                items = items + [i for i in viejas if i["id"] not in vistas]
        except Exception as e:  # el servicio caído no debe poner el workflow en rojo
            print(f"::warning::No se pudo consultar Planetary Computer: {e}")
            return 0
        abrir = firmar
        leer_xml = lambda h: pedir(firmar(h))

    recientes = [i for i in items if i["id"] not in hechos]
    # primero lo más reciente; después la carga histórica (ya viene de nueva a vieja)
    nuevos = sorted([i for i in recientes if i["properties"]["datetime"] >= (hoy - timedelta(days=21)).isoformat()],
                    key=lambda i: i["properties"]["datetime"], reverse=True) + \
             [i for i in recientes if i["properties"]["datetime"] < (hoy - timedelta(days=21)).isoformat()]
    print(f"{len(items)} pasadas encontradas, {len(nuevos)} nuevas; se procesan hasta {a.maximo}.")
    procesadas = 0
    for item in nuevos[: a.maximo]:
        print(f"- {item['id']}")
        try:
            nuevas = procesar(item, areas, niveles, abrir, leer_xml)
        except Exception as e:
            print(f"::warning::Falló {item['id']}: {e}")
            continue
        if not nuevas:  # la pasada no cubre las áreas: se anota para no reintentar
            nuevas = [{"id": item["id"], "fecha_utc": item["properties"]["datetime"][:19] + "Z",
                       "fecha_local": "", "plataforma": plataforma(item), "orbita": "",
                       "orbita_relativa": "", "area": "sin_cobertura", "pct_agua": "",
                       "km2_agua": "", "km2_area": "", "pct_valido": "0",
                       "umbral_db": UMBRAL_AGUA_DB, "nivel_alberdi_m": ""}]
        filas += nuevas
        procesadas += 1
    # historial de una versión anterior, sin columnas de desborde: se calcula una vez
    falta_desborde = any(r["area"] in areas and r.get("km2_desborde") is None for r in filas)
    if procesadas or falta_desborde:
        DIR.mkdir(parents=True, exist_ok=True)
        referencia = calcular_desborde(filas, areas)
        escribir_historial(filas)   # incluye las pasadas sin cobertura, para no reintentarlas
        escribir_indice(filas, areas, referencia)
    print(f"Listo: {procesadas} pasadas procesadas.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
