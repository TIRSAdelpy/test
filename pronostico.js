'use strict';
/* Sección "Lluvia prevista" (CHIRPS-GEFS).
   Mapa de calles (Esri) con la cuenca del río Paraguay hasta Pilar, la lluvia de cada celda de 5 km animada día por día,
   y a la derecha 4 pestañas con un mensaje cada una. Datos: data/pronostico_lluvia.json + data/lluvia/grilla.png
   (los actualiza solo el workflow de GitHub) y data/niveles_dmh.json (pestaña Para Pilar). */
(function () {
 const root = document.getElementById('pron');
 if (!root || !window.L) return;
 const $ = s => root.querySelector(s);
 const TZ = 'America/Asuncion';
 const DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
 const DIAC = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
 const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
 // Misma escala de colores que el resto del sitio: arena → turquesa → azul → violeta
 const PAL = ['#f4ede1', '#dcebea', '#b3dfe0', '#7cc5d3', '#3ea3b8', '#1f7a99', '#1d4f7a', '#27315c', '#4a1a5b', '#2a1440'];
 const CORTES = {dia: [1, 3, 6, 10, 15, 20, 30, 45, 65], acum: [10, 25, 50, 75, 100, 150, 200, 300, 450]};
 const PASO_MS = 1100, REFRESCO_MS = 30 * 60 * 1000;
 const reducir = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

 const iso2d = iso => new Date(iso + 'T12:00:00Z');
 const fCorta = iso => { const d = iso2d(iso); return d.getUTCDate() + ' ' + MES[d.getUTCMonth()]; };
 const fDia = iso => DIA[iso2d(iso).getUTCDay()];
 const fDiaC = iso => DIAC[iso2d(iso).getUTCDay()];
 const mm = (v, dec) => v == null ? '–' : (dec && v < 10 ? v.toFixed(1).replace('.', ',') : String(Math.round(v)));
 const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
 const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

 let P = null, N = null, G = null;            // pronóstico, niveles, grilla decodificada
 let modo = 'dia', dia = 0, timer = null, tab = 'hoy';
 const DEC = new Float32Array(256);            // valor de la imagen → mm
 for (let v = 0; v < 256; v++) DEC[v] = (v / 5) ** 2;

 /* ---------------- mapa ---------------- */
 const mapa = L.map($('#pronMapa'), {zoomControl: false, attributionControl: true, scrollWheelZoom: false, minZoom: 4, maxZoom: 13, zoomSnap: 0.25});
 L.control.zoom({position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar'}).addTo(mapa);
 mapa.attributionControl.setPrefix(false);
 L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 13, attribution: 'Mapa: Esri, HERE, Garmin, © OpenStreetMap · Lluvia: CHIRPS-GEFS (UCSB)'
 }).addTo(mapa);
 const VISTA = [[-27.3, -67.1], [-14.1, -53.1]];
 mapa.fitBounds(VISTA, {padding: [8, 8]});
 mapa.on('focus click', () => mapa.scrollWheelZoom.enable());
 mapa.on('blur mouseout', () => mapa.scrollWheelZoom.disable());

 mapa.createPane('lluvia'); mapa.getPane('lluvia').style.zIndex = 390;
 mapa.createPane('lineas'); mapa.getPane('lineas').style.zIndex = 420;
 const capas = [null, null]; let capaVisible = 0;

 fetch('data/cuencas/paraguay.geojson').then(r => r.json()).then(g => L.geoJSON(g, {pane: 'lineas', interactive: false,
  style: {color: '#c2185b', weight: 2, dashArray: '7 5', fill: false}}).addTo(mapa)).catch(() => {});
 fetch('data/cuencas/cuenca_pilar.geojson').then(r => r.json()).then(g => L.geoJSON(g, {pane: 'lineas', interactive: false,
  style: {color: '#0a2f48', weight: 2.6, fill: false}}).addTo(mapa)).catch(() => {});
 L.circleMarker([-26.86, -58.30], {pane: 'lineas', radius: 7, color: '#fff', weight: 2.2, fillColor: '#f47230', fillOpacity: 1})
  .bindTooltip('Pilar', {permanent: true, direction: 'right', offset: [8, 0], className: 'pron-lbl'}).addTo(mapa);

 /* ---------------- grilla: decodificar la imagen en grises ---------------- */
 function cargarGrilla(meta, version) {
  return new Promise((ok, mal) => {
   const img = new Image();
   img.onload = () => {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, img.width, img.height).data;
    const n = meta.nx * meta.ny, bandas = [];
    for (let b = 0; b <= meta.bandas; b++) {
     const a = new Uint8Array(n), off = b * n * 4;
     for (let i = 0; i < n; i++) a[i] = px[off + i * 4];
     bandas.push(a);
    }
    const sur = meta.lat_norte - meta.ny * meta.res, este = meta.lon_oeste + meta.nx * meta.res;
    // filas de salida en Mercator, para que las celdas coincidan con el mapa a cualquier zoom
    const H = meta.ny * 2, y = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
    const yN = y(meta.lat_norte), yS = y(sur), filas = new Int32Array(H);
    for (let r = 0; r < H; r++) {
     const yy = yN - (r + 0.5) / H * (yN - yS);
     const lat = (2 * Math.atan(Math.exp(yy)) - Math.PI / 2) * 180 / Math.PI;
     filas[r] = Math.min(meta.ny - 1, Math.max(0, Math.floor((meta.lat_norte - lat) / meta.res)));
    }
    ok({meta, bandas, mask: bandas[meta.banda_mascara], filas, H, bounds: [[sur, meta.lon_oeste], [meta.lat_norte, este]]});
   };
   img.onerror = mal;
   img.src = meta.archivo + '?v=' + encodeURIComponent(version);
  });
 }
 function valores(d, m) {
  const n = G.meta.nx * G.meta.ny, out = new Float32Array(n);
  const desde = m === 'dia' ? d : 0;
  for (let b = desde; b <= d; b++) { const a = G.bandas[b]; for (let i = 0; i < n; i++) out[i] += DEC[a[i]]; }
  return out;
 }
 const RGB = PAL.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
 function pintar(d, m) {
  const {nx} = G.meta, cortes = CORTES[m], v = valores(d, m);
  const c = document.createElement('canvas'); c.width = nx; c.height = G.H;
  const g = c.getContext('2d'), im = g.createImageData(nx, G.H), px = im.data;
  for (let r = 0; r < G.H; r++) {
   const base = G.filas[r] * nx;
   for (let x = 0; x < nx; x++) {
    const i = base + x, val = v[i];
    if (val < cortes[0]) continue;
    let k = 0; while (k < cortes.length && val >= cortes[k]) k++;
    const o = (r * nx + x) * 4, col = RGB[k], a = Math.min(225, 110 + k * 16);
    px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = G.mask[i] ? a : a * 0.45;
   }
  }
  g.putImageData(im, 0, 0);
  const url = c.toDataURL();
  const sig = 1 - capaVisible;
  if (!capas[sig]) {
   capas[sig] = L.imageOverlay(url, G.bounds, {pane: 'lluvia', opacity: 0, className: 'pron-ov', interactive: false}).addTo(mapa);
  } else capas[sig].setUrl(url);
  capas[sig].setOpacity(1);
  if (capas[capaVisible]) capas[capaVisible].setOpacity(0);
  capaVisible = sig;
 }

 /* ---------------- reproductor ---------------- */
 const btn = $('#pronPlay'), ticks = $('#pronTicks');
 function dibujarTicks() {
  const v = P.cuenca.diario, mx = Math.max(1, ...v.map(x => x || 0));
  ticks.innerHTML = '';
  P.dias.forEach((iso, i) => {
   const b = el('button', '', '<i></i>');
   b.type = 'button';
   b.setAttribute('aria-label', cap(fDia(iso)) + ' ' + fCorta(iso) + ': ' + mm(v[i], true) + ' mm en promedio');
   b.firstChild.style.height = Math.max(10, (v[i] || 0) / mx * 100) + '%';
   b.addEventListener('click', () => { pausar(); irA(i); });
   ticks.appendChild(b);
  });
 }
 function irA(i) {
  dia = i;
  pintar(dia, modo);
  ticks.querySelectorAll('button').forEach((b, k) => { b.classList.toggle('now', k === i); b.classList.toggle('past', k < i); });
  const iso = P.dias[i];
  const cuando = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : 'Día ' + (i + 1);
  $('#pronCuando').textContent = cap(fDiaC(iso)) + ' ' + fCorta(iso) + ' · ' + cuando;
  $('#pronModo').textContent = modo === 'dia' ? 'Lluvia de cada día' : 'Acumulada hasta este día';
 }
 function reproducir() {
  if (timer) return;
  btn.classList.add('on'); btn.setAttribute('aria-label', 'Pausar la animación');
  timer = setInterval(() => irA(dia >= P.dias.length - 1 ? 0 : dia + 1), PASO_MS);
 }
 function pausar() {
  clearInterval(timer); timer = null;
  btn.classList.remove('on'); btn.setAttribute('aria-label', 'Reproducir la animación');
 }
 btn.addEventListener('click', () => timer ? pausar() : reproducir());
 root.querySelectorAll('[data-modo]').forEach(b => b.addEventListener('click', () => { ponerModo(b.dataset.modo); }));
 function ponerModo(m) {
  modo = m;
  root.querySelectorAll('[data-modo]').forEach(b => b.setAttribute('aria-pressed', b.dataset.modo === m));
  leyenda();
  if (G) irA(dia);
 }
 function leyenda() {
  const c = CORTES[modo];
  $('#pronLey').innerHTML = '<b>' + (modo === 'dia' ? 'mm por día' : 'mm acumulados') + '</b><span class="bar">' +
   PAL.slice(0, 9).map(h => '<i style="background:' + h + '"></i>').join('') + '</span><span class="lb"><span>' + c[0] + '</span><span>' + c[3] +
   '</span><span>' + c[6] + '</span><span>' + c[8] + '+</span></span>';
 }

 /* valor al tocar el mapa */
 mapa.on('click', e => {
  if (!G) return;
  const {lat, lng} = e.latlng, m = G.meta;
  const x = Math.floor((lng - m.lon_oeste) / m.res), y = Math.floor((m.lat_norte - lat) / m.res);
  if (x < 0 || y < 0 || x >= m.nx || y >= m.ny) return;
  const i = y * m.nx + x;
  let v = 0; for (let b = modo === 'dia' ? dia : 0; b <= dia; b++) v += DEC[G.bandas[b][i]];
  const iso = P.dias[dia];
  L.popup({className: 'pron-pop', closeButton: false, autoPan: false}).setLatLng(e.latlng).setContent(
   '<span>' + (modo === 'dia' ? cap(fDia(iso)) + ' ' + fCorta(iso) : 'Acumulado hasta el ' + fCorta(iso)) + '</span><b>' + mm(v, true) +
   ' mm</b><span>celda de 5 × 5 km' + (G.mask[i] ? '' : ' · fuera de la cuenca') + '</span>').openOn(mapa);
 });

 /* ---------------- pestañas ---------------- */
 const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
 tabs.forEach((t, i) => {
  t.addEventListener('click', () => elegir(t.dataset.tab, true));
  t.addEventListener('keydown', e => {
   const j = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : null;
   if (j != null) { e.preventDefault(); tabs[j].focus(); elegir(tabs[j].dataset.tab, true); }
  });
 });
 function elegir(id, delUsuario) {
  tab = id;
  tabs.forEach(t => { const on = t.dataset.tab === id; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
  if (P) tarjeta();
  if (!delUsuario || !G) return;
  pausar();
  if (id === 'pilar') { ponerModo('dia'); irA(0); mapa.flyTo([-26.86, -58.30], 10, {duration: reducir ? 0 : 1.2}); return; }
  const fin = {hoy: 1, d7: 6, d15: 14}[id];
  ponerModo('acum'); irA(fin);
  mapa.flyToBounds(VISTA, {padding: [8, 8], duration: reducir ? 0 : 1});
 }

 function diaMax(n) {
  const v = P.cuenca.diario.slice(0, n); let k = 0;
  v.forEach((x, i) => { if ((x || 0) > (v[k] || 0)) k = i; });
  return k;
 }
 function pill(clase, pct) {
  const t = {muy_alta: ['▲▲', 'Mucha más lluvia que lo normal', 'up'], alta: ['▲', 'Más lluvia que lo normal', 'up'],
   normal: ['●', 'Dentro de lo normal para esta época', 'flat'], baja: ['▼', 'Menos lluvia que lo normal', 'down']}[clase];
  if (!t) return '';
  return '<span class="pron-pill ' + t[2] + '"><i aria-hidden="true">' + t[0] + '</i>' + t[1] + (pct != null && clase !== 'normal' ? ' · ' + pct + ' %' : '') + '</span>';
 }
 function titulo(n) {
  const c = P.cuenca, k = String(n), cl = c.clase[k], v = c.acum[k];
  if (cl === 'muy_alta') return n >= 15 ? 'Se viene una quincena muy lluviosa' : 'Se viene una semana muy lluviosa';
  if (cl === 'alta') return n >= 15 ? 'Quincena más lluviosa que lo normal' : 'Semana más lluviosa que lo normal';
  if (cl === 'baja') return n >= 15 ? 'Quincena con poca lluvia en la cuenca' : 'Semana con poca lluvia en la cuenca';
  if (cl === 'normal') return n >= 15 ? 'Quincena con lluvias normales' : 'Semana con lluvias normales';
  return v < n ? 'Pocas lluvias en la cuenca' : 'Lluvias en la cuenca';
 }
 function barras(n) {
  const v = P.cuenca.diario.slice(0, n), mx = Math.max(1, ...v.map(x => x || 0)), k = diaMax(n);
  return '<div class="pron-bars" style="--n:' + n + '" aria-hidden="true">' + v.map((x, i) =>
   '<i class="' + (i === k ? 'hi' : '') + '" style="height:' + Math.max(6, (x || 0) / mx * 100) + '%"></i>').join('') + '</div>' +
   '<div class="pron-barl"><span>hoy</span><span>lluvia por día</span><span>' + fCorta(P.dias[n - 1]) + '</span></div>';
 }
 function tarjeta() {
  const c = P.cuenca, card = $('#pronCard');
  let h = '';
  if (tab === 'hoy') {
   const v0 = c.diario[0] || 0, v1 = c.diario[1] || 0, t = v0 + v1;
   const head = t < 2 ? 'Hoy y mañana, casi sin lluvia en la cuenca' : t < 8 ? 'Lluvias aisladas hoy y mañana' : t < 20 ? 'Llueve en buena parte de la cuenca' : 'Lluvias fuertes hoy y mañana';
   const p0 = P.pilar.diario[0], p1 = P.pilar.diario[1];
   h = '<span class="pron-tag">Hoy y mañana</span><h3>' + head + '</h3><p class="pron-big">' + mm(t, true) + '<small> mm</small></p>' +
    '<p class="pron-say">de lluvia en promedio sobre la cuenca hasta Pilar.' + (p0 != null ? ' En <b>Pilar</b>: ' + mm(p0, true) + ' mm hoy y ' + mm(p1, true) + ' mm mañana.' : '') + '</p>' +
    '<div class="pron-2d"><div><span>Hoy · ' + fDiaC(P.dias[0]) + ' ' + fCorta(P.dias[0]) + '</span><b>' + mm(v0, true) + ' mm</b></div>' +
    '<div><span>Mañana · ' + fDiaC(P.dias[1]) + ' ' + fCorta(P.dias[1]) + '</span><b>' + mm(v1, true) + ' mm</b></div></div>';
  } else if (tab === 'd7' || tab === 'd15') {
   const n = tab === 'd7' ? 7 : 15, k = diaMax(n);
   h = '<span class="pron-tag">Próximos ' + n + ' días</span><h3>' + titulo(n) + '</h3><p class="pron-big">' + mm(c.acum[String(n)]) + '<small> mm</small></p>' +
    '<p class="pron-say">en promedio sobre toda la cuenca hasta Pilar. Lo más fuerte llega el <b>' + fDia(P.dias[k]) + ' ' + fCorta(P.dias[k]) + '</b>' +
    ' (' + mm(c.diario[k], true) + ' mm en el día).</p>' + pill(c.clase[String(n)], c.pct_normal[String(n)]) + barras(n);
  } else {
   const e = ((N && N.estaciones) || []).find(s => s.id === 'pilar');
   const ms = (e && e.mediciones) || [];
   if (!ms.length) { h = '<span class="pron-tag">Para Pilar</span><h3>Sin datos recientes del nivel en Pilar</h3>'; }
   else {
    const u = ms[0], prev = ms[1], viejo = ms[ms.length - 1];
    const dAyer = prev ? Math.round((u.nivel_m - prev.nivel_m) * 100) : null;
    const dias = Math.max(1, Math.round((iso2d(u.fecha) - iso2d(viejo.fecha)) / 864e5));
    const dTot = Math.round((u.nivel_m - viejo.nivel_m) * 100), tasa = dTot / dias;
    const arriba = ['asuncion', 'alberdi'].map(id => (N.estaciones || []).find(s => s.id === id)).filter(s => s && s.mediciones && s.mediciones.length > 1)
     .map(s => (s.mediciones[0].nivel_m - s.mediciones[s.mediciones.length - 1].nivel_m) * 100 /
      Math.max(1, Math.round((iso2d(s.mediciones[0].fecha) - iso2d(s.mediciones[s.mediciones.length - 1].fecha)) / 864e5)));
    const tArriba = arriba.length ? arriba.reduce((a, b) => a + b, 0) / arriba.length : 0;
    const lluvia7 = c.clase['7'];
    const head = tasa >= 3 ? 'El río en Pilar sigue subiendo' : tasa <= -3 ? 'El río en Pilar está bajando' : 'El río en Pilar se mantiene estable';
    const sigue = tArriba >= 3 ? (lluvia7 === 'alta' || lluvia7 === 'muy_alta' ? 'aguas arriba también sube y la lluvia prevista es mayor a la normal: <b>la subida seguiría en los próximos días.</b>' : 'aguas arriba también sube: <b>la subida seguiría en los próximos días.</b>')
     : tArriba <= -3 ? (lluvia7 === 'baja' ? 'aguas arriba baja y se espera poca lluvia: <b>el descenso seguiría.</b>' : 'aguas arriba el río baja.')
     : 'aguas arriba el río está estable.';
    const pts = ms.slice().reverse(), lo = Math.min(...pts.map(x => x.nivel_m)), hi = Math.max(...pts.map(x => x.nivel_m)), rg = hi - lo || 1;
    const poly = pts.map((x, i) => (10 + i * 280 / Math.max(1, pts.length - 1)).toFixed(0) + ',' + (68 - (x.nivel_m - lo) / rg * 56).toFixed(0)).join(' ');
    const p0 = P.pilar.diario[0] || 0, p1 = P.pilar.diario[1] || 0;
    h = '<span class="pron-tag">Para Pilar</span><h3>' + head + '</h3><p class="pron-big">' + u.nivel_m.toFixed(2).replace('.', ',') + '<small> m</small></p>' +
     '<p class="pron-say">' + (dAyer != null ? '<b>' + (dAyer >= 0 ? '+' : '−') + Math.abs(dAyer) + ' cm desde la medición anterior</b> y ' + (dTot >= 0 ? '+' : '−') + Math.abs(dTot) + ' cm en ' + dias + ' días. ' : '') +
     'En Pilar se esperan <b>' + mm(p0 + p1, true) + ' mm</b> de lluvia hoy y mañana; ' + sigue + '</p>' +
     '<svg class="pron-spark" viewBox="0 0 300 78" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + poly + '" fill="none" stroke="#fdba74" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
     '<p class="pron-foot">Nivel medido por la DMH (' + fCorta(u.fecha) + '). Lectura orientativa: no es un pronóstico numérico del nivel.</p>';
   }
  }
  card.innerHTML = h;
 }

 /* ---------------- carga ---------------- */
 function cargar() {
  Promise.all([
   fetch('data/pronostico_lluvia.json', {cache: 'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null),
   fetch('data/niveles_dmh.json', {cache: 'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null)
  ]).then(([p, n]) => {
   N = n || N;
   if (!p || !p.grilla) {
    if (!P) $('#pronCard').innerHTML = '<span class="pron-tag">Pronóstico de lluvia</span><h3>Esperando la primera actualización automática</h3><p class="pron-say">El pronóstico se carga solo una vez por día, cuando el Climate Hazards Center publica la emisión nueva.</p>';
    return;
   }
   const nuevo = !P || p.emision !== P.emision;
   P = p;
   $('#pronMeta').textContent = 'Pronóstico emitido el ' + fCorta(p.emision) + ' · CHIRPS-GEFS (UCSB)';
   tarjeta();
   if (!nuevo && G) return;
   cargarGrilla(p.grilla, p.emision).then(g => {
    G = g; root.classList.remove('is-loading');
    dibujarTicks(); irA(0);
    if (!reducir) reproducir();
   }).catch(() => { $('#pronCuando').textContent = 'No se pudo cargar el mapa de lluvia'; });
  });
 }
 leyenda(); elegir('hoy', false); cargar();
 setInterval(cargar, REFRESCO_MS);
 document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });
})();
