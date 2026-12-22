#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Recolector de niveles del río publicados por la DMH (Dirección de Meteorología e Hidrología).

Qué hace
  1. Baja la página de cada estación (6 en total).
  2. Extrae de la tabla las mediciones (fecha + nivel en metros; en Villa Florida también la lluvia).
  3. Guarda las 8 últimas por estación en  data/niveles_dmh.json   (lo lee la página).
  4. Acumula TODAS las mediciones vistas en  data/historial_dmh.csv (base de datos que crece sola).

Solo usa la biblioteca estándar de Python (no hay que instalar nada).
Solo escribe archivos si hubo cambios; así GitHub no registra commits inútiles.

Uso
  python scripts/actualizar_niveles_dmh.py
  python scripts/actualizar_niveles_dmh.py --fixtures carpeta_con_html   (prueba sin internet)

Código de salida: 0 si al menos una estación se actualizó; 2 si fallaron todas.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone
from html import unescape
from pathlib import Path

try:
    from zoneinfo import ZoneInfo
    TZ = ZoneInfo("America/Asuncion")
except Exception:  # sin base de zonas horarias: Paraguay usa UTC-3 todo el año
    TZ = timezone(timedelta(hours=-3))

BASE = "https://www.meteorologia.gov.py/nivel-rio/"

# ----------------------------------------------------------------------------------------------
# ESTACIONES. Para agregar o quitar una, editar esta lista (el orden es el de la página).
#   tipo "convencional": vermas_convencional.php  (una lectura por día, últimas 15 filas)
#   tipo "diario":       vermas_diario.php        (nivel + lluvia; se pide un rango de fechas)
# NOTA Villa Florida: el código 2000086262 (convencional) no se actualiza desde el 28/02/2025.
#   La estación al día es la 2000086260 (diario), la misma que ya enlazaba la página.
# ----------------------------------------------------------------------------------------------
ESTACIONES = [
    {"id": "pilar", "nombre": "Pilar", "rio": "Río Paraguay", "code": "2000086255", "tipo": "convencional"},
    {"id": "asuncion", "nombre": "Asunción", "rio": "Río Paraguay", "code": "2000086218", "tipo": "convencional"},
    {"id": "alberdi", "nombre": "Alberdi", "rio": "Río Paraguay", "code": "2000086254", "tipo": "convencional"},
    {"id": "paso-de-patria", "nombre": "Paso de Patria", "rio": "Río Paraná", "code": "2000086258", "tipo": "convencional"},
    {"id": "villa-florida", "nombre": "Villa Florida", "rio": "Río Tebicuary", "code": "2000086260", "tipo": "diario"},
    {"id": "pozo-hondo", "nombre": "Pozo Hondo", "rio": "Río Pilcomayo", "code": "2000086067", "tipo": "convencional"},
]

N_ULTIMAS = 8            # mediciones que muestra la página por estación
DIAS_ATRAS_DIARIO = 30   # rango pedido a las estaciones tipo "diario"
UMBRAL_DESACTUALIZADA = 3  # días sin dato nuevo para marcarla "desactualizada"
NIVEL_MIN, NIVEL_MAX = -5.0, 25.0  # descarta lecturas absurdas
USER_AGENT = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/124.0 Safari/537.36 NivelesPilar/1.0")

RE_FILA = re.compile(r"<tr\b[^>]*>(.*?)</tr>", re.S | re.I)
RE_CELDA = re.compile(r"<td\b[^>]*>(.*?)</td>", re.S | re.I)
RE_TAGS = re.compile(r"<[^>]+>")
RE_FECHA = re.compile(r"^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$")
RE_NUM = re.compile(r"-?\d+(?:[.,]\d+)?")


def url_estacion(est: dict, hoy: date, con_rango: bool = True) -> str:
    if est["tipo"] == "diario":
        url = f"{BASE}vermas_diario.php?code={est['code']}"
        if con_rango:
            ini = (hoy - timedelta(days=DIAS_ATRAS_DIARIO)).strftime("%d-%m-%Y")
            url += f"&inicio={ini}&fin={hoy.strftime('%d-%m-%Y')}"
        return url
    return f"{BASE}vermas_convencional.php?code={est['code']}"


def descargar(url: str, intentos: int = 3, espera: float = 5.0) -> str:
    ultimo: Exception | None = None
    for i in range(1, intentos + 1):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": USER_AGENT,
                "Accept": "text/html,application/xhtml+xml",
                "Accept-Language": "es-PY,es;q=0.9",
            })
            with urllib.request.urlopen(req, timeout=40) as r:
                raw = r.read()
                charset = r.headers.get_content_charset() or "utf-8"
            return raw.decode(charset, errors="replace")
        except Exception as e:  # red, TLS, HTTP 4xx/5xx...
            ultimo = e
            if i < intentos:
                time.sleep(espera * i)
    raise RuntimeError(f"{type(ultimo).__name__}: {ultimo}")


def limpiar(texto: str) -> str:
    return re.sub(r"\s+", " ", unescape(RE_TAGS.sub(" ", texto))).strip()


def a_numero(texto: str) -> float | None:
    m = RE_NUM.search(texto)
    return float(m.group(0).replace(",", ".")) if m else None


def parsear(html: str) -> list[dict]:
    """Devuelve las mediciones de la tabla, de la más nueva a la más vieja."""
    por_fecha: dict[str, dict] = {}
    for fila in RE_FILA.findall(html):
        celdas = [limpiar(c) for c in RE_CELDA.findall(fila)]
        if len(celdas) < 2:
            continue
        mf = RE_FECHA.match(celdas[0])
        if not mf:
            continue
        d, m, a = (int(x) for x in mf.groups())
        try:
            iso = date(a, m, d).isoformat()
        except ValueError:
            continue
        nivel = a_numero(celdas[1])
        if nivel is None or not (NIVEL_MIN <= nivel <= NIVEL_MAX):
            continue
        med = {"fecha": iso, "nivel_m": round(nivel, 2)}
        if len(celdas) > 2 and "mm" in celdas[2].lower():
            ll = a_numero(celdas[2])
            if ll is not None and ll >= 0:
                med["precip_mm"] = round(ll, 1)
        por_fecha[iso] = med
    return [por_fecha[k] for k in sorted(por_fecha, reverse=True)]


def registro_base(est: dict, hoy: date) -> dict:
    return {
        "id": est["id"], "nombre": est["nombre"], "rio": est["rio"], "codigo": est["code"],
        "url": url_estacion(est, hoy, con_rango=False),
    }


def registro_ok(est: dict, filas: list[dict], hoy: date) -> dict:
    r = registro_base(est, hoy)
    ultimas = filas[:N_ULTIMAS]
    dias = (hoy - date.fromisoformat(ultimas[0]["fecha"])).days
    r.update({
        "estado": "ok" if dias <= UMBRAL_DESACTUALIZADA else "desactualizada",
        "ultima_fecha": ultimas[0]["fecha"],
        "mediciones": ultimas,
        "error": None,
    })
    return r


def sin_marca_tiempo(doc: dict | None) -> dict | None:
    if not doc:
        return None
    return {k: v for k, v in doc.items() if k != "actualizado"}


def leer_json(ruta: Path) -> dict | None:
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except Exception:
        return None


def actualizar_historial(ruta: Path, filas_por_estacion: dict[str, tuple[dict, list[dict]]]) -> int:
    """Mezcla las mediciones vistas con el CSV existente. Devuelve cuántas filas nuevas o corregidas."""
    campos = ["fecha", "estacion_id", "estacion", "nivel_m", "precip_mm"]
    datos: dict[tuple[str, str], dict] = {}
    if ruta.exists():
        with ruta.open(encoding="utf-8", newline="") as f:
            for fila in csv.DictReader(f):
                datos[(fila["estacion_id"], fila["fecha"])] = fila
    cambios = 0
    for est_id, (est, filas) in filas_por_estacion.items():
        for med in filas:
            nueva = {
                "fecha": med["fecha"], "estacion_id": est_id, "estacion": est["nombre"],
                "nivel_m": f"{med['nivel_m']:.2f}",
                "precip_mm": f"{med['precip_mm']:.1f}" if "precip_mm" in med else "",
            }
            clave = (est_id, med["fecha"])
            if datos.get(clave) != nueva:
                datos[clave] = nueva
                cambios += 1
    if cambios or not ruta.exists():
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with ruta.open("w", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=campos, lineterminator="\n")
            w.writeheader()
            for clave in sorted(datos, key=lambda k: (k[0], k[1])):
                w.writerow(datos[clave])
    return cambios


def main() -> int:
    ap = argparse.ArgumentParser(description="Recolector de niveles del DMH")
    ap.add_argument("--data-dir", type=Path, default=Path(__file__).resolve().parent.parent / "data")
    ap.add_argument("--fixtures", type=Path, help="carpeta con <id>.html por estación (prueba sin internet)")
    ap.add_argument("--hoy", help="fecha AAAA-MM-DD a usar como 'hoy' (pruebas)")
    args = ap.parse_args()

    hoy = date.fromisoformat(args.hoy) if args.hoy else datetime.now(TZ).date()
    ruta_json = args.data_dir / "niveles_dmh.json"
    ruta_csv = args.data_dir / "historial_dmh.csv"
    previo = leer_json(ruta_json)
    previo_por_id = {e["id"]: e for e in (previo or {}).get("estaciones", [])}

    registros: list[dict] = []
    vistas: dict[str, tuple[dict, list[dict]]] = {}
    fallaron = 0
    for est in ESTACIONES:
        try:
            if args.fixtures:
                html = (args.fixtures / f"{est['id']}.html").read_text(encoding="utf-8")
            else:
                html = descargar(url_estacion(est, hoy))
            filas = [fila for fila in parsear(html) if fila["fecha"] <= hoy.isoformat()]
            if not filas:
                raise RuntimeError("no se encontraron mediciones en la página (¿cambió el formato?)")
            fecha_previa = (previo_por_id.get(est["id"]) or {}).get("ultima_fecha")
            if fecha_previa and filas[0]["fecha"] < fecha_previa:
                raise RuntimeError("la fuente devolvió datos anteriores a la última lectura guardada")
            registros.append(registro_ok(est, filas, hoy))
            vistas[est["id"]] = (est, filas)
            r = registros[-1]
            print(f"[{est['nombre']}] {r['estado']}: {r['mediciones'][0]['fecha']} = {r['mediciones'][0]['nivel_m']:.2f} m "
                  f"({len(filas)} filas leídas)")
        except Exception as e:
            fallaron += 1
            r = dict(previo_por_id.get(est["id"]) or registro_base(est, hoy))
            r.update(registro_base(est, hoy))  # por si cambió algún dato de configuración
            r.setdefault("mediciones", [])
            r.setdefault("ultima_fecha", None)
            r["estado"] = "error"
            r["error"] = str(e)[:200]
            registros.append(r)
            print(f"[{est['nombre']}] ERROR: {e}", file=sys.stderr)

    nuevo = {
        "version": 1,
        "fuente": "Dirección de Meteorología e Hidrología (DMH)",
        "fuente_url": "https://www.meteorologia.gov.py/nivel-rio/indexconvencional.php",
        "zona_horaria": "America/Asuncion",
        "estaciones": registros,
    }
    if sin_marca_tiempo(previo) != nuevo:
        nuevo = {**nuevo, "actualizado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
        # 'actualizado' primero, para que sea fácil de leer
        nuevo = {"version": nuevo["version"], "actualizado": nuevo["actualizado"],
                 **{k: v for k, v in nuevo.items() if k not in ("version", "actualizado")}}
        ruta_json.parent.mkdir(parents=True, exist_ok=True)
        ruta_json.write_text(json.dumps(nuevo, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print("niveles_dmh.json actualizado.")
    else:
        print("niveles_dmh.json sin cambios.")

    cambios = actualizar_historial(ruta_csv, vistas)
    print(f"historial_dmh.csv: {cambios} filas nuevas o corregidas.")

    return 2 if fallaron == len(ESTACIONES) else 0


if __name__ == "__main__":
    sys.exit(main())
