"""Anota a qué hora apareció en la DMH la lectura del día de Alberdi.

El workflow consulta la DMH cada 15 minutos por la mañana. La primera corrida que encuentra
la lectura de hoy la guarda y este script anota la hora en data/publicacion_dmh.csv.
Con unas semanas de registro se sabe a qué hora publica la DMH y se puede ajustar el horario.

Uso: python scripts/registrar_publicacion.py   (después de actualizar_niveles_dmh.py)
"""
from __future__ import annotations

import csv
from datetime import datetime, timedelta, timezone
from pathlib import Path

try:
    from zoneinfo import ZoneInfo
    TZ = ZoneInfo("America/Asuncion")
except Exception:
    TZ = timezone(timedelta(hours=-3))

DATA = Path(__file__).resolve().parent.parent / "data"
ESTACIONES = ("alberdi", "asuncion", "pilar")


def main() -> None:
    ahora = datetime.now(TZ)
    hoy = ahora.date().isoformat()
    with (DATA / "historial_dmh.csv").open(encoding="utf-8-sig", newline="") as f:
        presentes = {r["estacion_id"] for r in csv.DictReader(f) if r["fecha"] == hoy and r["nivel_m"]}
    if "alberdi" not in presentes:
        print(f"La DMH todavía no publicó la lectura de hoy ({ahora:%H:%M}).")
        return
    reg = DATA / "publicacion_dmh.csv"
    filas = []
    if reg.exists():
        with reg.open(encoding="utf-8", newline="") as f:
            filas = list(csv.DictReader(f))
    if any(r["fecha"] == hoy for r in filas):
        return
    filas.append({"fecha": hoy, "detectada_hora_py": ahora.strftime("%H:%M"),
                  "estaciones": " ".join(e for e in ESTACIONES if e in presentes)})
    with reg.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, ["fecha", "detectada_hora_py", "estaciones"])
        w.writeheader()
        w.writerows(filas)
    print(f"Lectura de hoy detectada a las {ahora:%H:%M} (hora de Paraguay).")


if __name__ == "__main__":
    main()
