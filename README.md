# Río Paraguay en Pilar

Página informativa del nivel del río Paraguay en el puerto de Pilar, previsión orientativa a tres días y proyección exploratoria hasta siete días, niveles de las estaciones de la DMH y lluvia prevista en la cuenca.

- Los niveles observados provienen de la Dirección de Meteorología e Hidrología (DMH), https://www.meteorologia.gov.py/
- La previsión es experimental y orientativa. P10 y P90 se basan en errores históricos; P50 conserva la trayectoria central. No reemplaza los avisos oficiales de la DMH.
- El archivo pluvial de 1981 a 2026 usa CHIRPS v3 (UCSB), con IMERG para el 1 al 20 de diciembre de 2026. El código está en `lluvia.js`, los mapas en `lluvia-datos.js` y cada crecida animada en `crecida-AAAA.js`.
- La comparación de quincenas utiliza los promedios del archivo: 57,6 mm (1983), 43,1 mm (1992), 72,0 mm (2015) y 141,6 mm (2026). Los mapas históricos se generan desde GeoTIFF verificados, mientras que el de 2026 procede del archivo de lluvias. Comparador deslizante con arrastre y barrido automático; los mapas se alinearon para visualización manteniendo las delimitaciones de origen. Véase LEEME_ACTUALIZACION.txt.
- Los nombres del equipo se editan en `index.html`, en el bloque `AUTORES: NOMBRES`.
- Sitio estático (HTML, CSS y JavaScript). No necesita servidor ni base de datos.
- La página tiene un encabezado fijo con dos pestañas (`vistas.js`):
  - **Nivel del río**: nivel actual, niveles medidos (DMH), evolución del nivel, previsión (`prevision.js`), qué mide la escala, qué influye en Pilar y la crecida de 1983.
  - **Pronóstico de lluvias** (enlace directo: `#lluvias`): mapa animado CHIRPS-GEFS (`pronostico.js`), la lluvia de diciembre, la lluvia en la cuenca de 1981 a 2026 y la lluvia acumulada día por día (`lluvia.js`).
  - Fuentes, autores y pie quedan siempre al final, en ambas pestañas.

## Lo que se actualiza solo (GitHub Actions)

### Niveles y previsión de Pilar — `.github/workflows/actualizar-niveles.yml`
Todos los días a las 9:00 (hora de Paraguay):
1. `scripts/actualizar_niveles_dmh.py` lee las 6 estaciones de la DMH (Pilar, Asunción, Alberdi, Paso de Patria, Villa Florida y Pozo Hondo) y guarda `data/niveles_dmh.json` (últimas 8 lecturas) y `data/historial_dmh.csv` (todas las lecturas, se acumula).
2. `scripts/pronosticar_pilar.py` recalcula la previsión de 7 días (P10, P50, P90) con `data/base_pilar_2026.csv` + el historial, y guarda `data/pronostico_pilar.json`.

Lo usan la portada y el gráfico (`app.js`) y la barra de estaciones (`dmh.js`). Sin datos nuevos se conservan la última lectura y la última emisión.

### Lluvia prevista CHIRPS-GEFS — `.github/workflows/actualizar-pronostico.yml`
Cada 2 horas revisa si el Climate Hazards Center (UCSB) publicó la corrida del día (cerca de las 06:30 de Paraguay). Si ya está guardada, termina sin descargar nada. Si hay una nueva, `scripts/actualizar_pronostico_lluvia.py` lee el pronóstico a 16 días (celdas de 5 km) para el recuadro de la cuenca, todo Paraguay y el sur hasta Uruguay, y guarda:
- `data/lluvia/grilla.png`: la lluvia de los 16 días en una imagen en grises (la página la colorea y la anima; mm = (valor / 5)²).
- `data/pronostico_lluvia.json`: lluvia diaria de la cuenca hasta Pilar, de Paraguay, de Pilar y de Asunción, y el normal climatológico.
- `data/historial_pronostico.csv`: una fila por corrida para la cuenca, las 9 cuencas y las 26 subcuencas (para verificar el pronóstico y entrenar modelos).

Lo usan el mapa animado (`pronostico.js`, con Leaflet y el mapa de calles de Esri) y la tarjeta «Lluvia prevista» de la sección Lluvia. Geometrías en `data/cuencas/`. Dependencias: `scripts/requirements-pronostico.txt`.

GitHub desactiva los workflows programados si el repositorio pasa unos 60 días sin actividad; los commits automáticos cuentan como actividad.

Elaborado por CPI-CTC-TIRSA S.A.

Las fuentes tipográficas se distribuyen bajo la licencia SIL Open Font License (ver `OFL.txt`).
