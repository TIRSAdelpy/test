# Río Paraguay en Alberdi

Página pública: `https://<usuario>.github.io/Niveles_Alberdi/`

Nivel del río Paraguay en Alberdi (Ñeembucú), previsión experimental a 7 días (P10, P50 y P90),
superficie con agua vista por el radar Sentinel-1 y lluvia prevista. CPI-CTC-TIRSA S.A.

Las estimaciones son experimentales y **no son alertas oficiales**.

## Qué se actualiza solo

| Workflow | Cuándo | Qué hace | Archivos que escribe |
|---|---|---|---|
| `actualizar-niveles.yml` | cada 15 min de 06:00 a 11:45, y 14:00 y 18:00 (Paraguay); se detiene en cuanto encuentra la lectura del día | Lee la DMH (6 estaciones), recalcula la previsión de Alberdi y anota a qué hora publicó la DMH | `data/niveles_dmh.json`, `data/historial_dmh.csv`, `data/pronostico_alberdi.json`, `data/archivo_previsiones.csv`, `data/publicacion_dmh.csv` |
| `actualizar-radar.yml` | cada 6 horas | Busca pasadas nuevas de Sentinel-1 y genera imágenes y % de agua | `data/radar/` |
| `actualizar-lluvia.yml` | cada 2 horas | Lluvia prevista CHIRPS-GEFS | `data/pronostico_lluvia.json`, `data/historial_pronostico.csv`, `data/lluvia/` |

**No subir a mano** los archivos de esa última columna: pisarían datos más nuevos.

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | Estructura y textos de la página (3 pestañas) |
| `style.css`, `alberdi.css` | Diseño (el primero viene de Pilar; el segundo, lo propio de Alberdi) |
| `datos.js` | Lee los datos directo del repositorio (raw.githubusercontent) |
| `vistas.js` | Pestañas |
| `graficos.js` | Utilidades para dibujar gráficos |
| `nivel.js` | Pestaña «Nivel del río» |
| `dmh.js`, `prevision.js` | Barra de estaciones DMH y barras P10–P90 |
| `radar.js` | Pestaña «Inundación (radar)» |
| `pronostico.js` | Pestaña «Lluvias» |
| `data/base_alberdi.csv` | Serie histórica DMH 1988–2026 de 5 estaciones (fija; la usa el modelo) |
| `data/crecidas_alberdi.json` | Crecidas históricas alineadas (fija) |
| `data/radar/areas.json` | Recuadros de las 2 áreas del radar (editable) |
| `scripts/` | Scripts de los workflows |

## Modelo de previsión

`scripts/pronosticar_alberdi.py`. Ridge (λ = 10) sobre los cambios de 1, 3 y 7 días de Alberdi, Asunción y Pilar,
entrenado con todos los días con Alberdi ≥ 6 m desde 1988. Franjas P10/P90 de 239 emisiones 1993–2026
(cobertura fuera de muestra 79–82 %). La validación completa está fuera del repositorio, en
`C:\CLAUDE\Alberdi\1_analisis_modelo\`.

## Radar

`scripts/actualizar_radar.py`. Sentinel-1 GRD (1A, 1C y 1D) desde Microsoft Planetary Computer, sin clave.
Calibración a sigma0, georreferenciación con los puntos de control de la escena, falso color VV / VH / VV−VH
y agua = VV < −18 dB tras un filtro de 5 × 5. Carga histórica: correr el workflow a mano con «desde».
