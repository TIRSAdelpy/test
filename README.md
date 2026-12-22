# Río Paraguay en Pilar

Página informativa del nivel del río Paraguay en el puerto de Pilar y previsión orientativa a tres días.
Edición del 21 de diciembre de 2026.

- Los niveles observados provienen de la Dirección de Meteorología e Hidrología (DMH), https://www.meteorologia.gov.py/
- La previsión es experimental y orientativa. No reemplaza los avisos oficiales de la DMH.
- La sección de lluvia y la de «28 años» usan CHIRPS v3 (UCSB). El código está en `lluvia.js`, los mapas en `lluvia-datos.js` y cada crecida animada en `crecida-AAAA.js`.
- Los nombres del equipo se editan en `index.html`, en el bloque `EQUIPO: NOMBRES`.
- Sitio estático (HTML, CSS y JavaScript). No necesita servidor ni base de datos.
- El informe y el pronóstico de 3 días son una edición fija: cada nueva edición requiere recalcular los valores y reemplazar `index.html` y `niveles.js`.
- La sección «Niveles medidos» (`dmh.js`) SÍ se actualiza sola. Un workflow de GitHub Actions (`.github/workflows/actualizar-niveles.yml`) corre cada hora `scripts/actualizar_niveles_dmh.py`, que lee las 6 estaciones de la DMH y guarda:
  - `data/niveles_dmh.json`: las 5 últimas mediciones de cada estación (lo que muestra la página).
  - `data/historial_dmh.csv`: todas las mediciones vistas, acumuladas (base de datos que crece sola).
- Las estaciones se editan en la lista `ESTACIONES` de `scripts/actualizar_niveles_dmh.py`.

Elaborado por CPI-CTC-TIRSA S.A.

Las fuentes tipográficas se distribuyen bajo la licencia SIL Open Font License (ver `OFL.txt`).
