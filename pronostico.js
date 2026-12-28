'use strict';
/* Datos automáticos: directo del repositorio (ver datos.js); si no, del sitio. */
const traer = p => window.DATOS ? DATOS.fetch(p, {cache: 'no-cache'}) : fetch(p, {cache: 'no-cache'});
/* Fecha de hoy en Paraguay (AAAA-MM-DD). La corrida del CHC trae 16 días desde su emisión:
   si la última corrida publicada es de días atrás, la página arranca en HOY dentro de esa corrida
   (y no en su primer día, que ya pasó). */
const hoyPY = () => new Date().toLocaleDateString('en-CA', {timeZone: 'America/Asuncion'});
const desdeHoy = dias => { const h = hoyPY(), i = dias.indexOf(h); return i >= 0 ? i : (dias.length && h < dias[0] ? 0 : dias.length); };
/* Sección "Lluvia prevista" (CHIRPS-GEFS).
   Izquierda: mapa de calles (Esri) con la lluvia de cada celda de 5 km, animada día por día.
   Derecha: pestañas Para Alberdi / Para Paraguay, con los mm de cada día y una animación de lluvia
   que se hace más intensa cuantos más mm caen en el día que muestra el mapa.
   Datos: data/pronostico_lluvia.json + data/lluvia/grilla.png (workflow de GitHub) y data/niveles_dmh.json. */
/* Tarjeta "Lluvia prevista" de la sección Lluvia: se completa sola con la última corrida (10 días). */
(function () {
 const card = document.getElementById('lluvia-prevista');
 if (!card) return;
 const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
 const f = iso => { const d = new Date(iso + 'T12:00:00Z'); return d.getUTCDate() + ' ' + MES[d.getUTCMonth()]; };
 const n1 = v => v == null ? '–' : v.toFixed(1).replace('.', ',');
 traer('data/pronostico_lluvia.json').then(r => r.ok ? r.json() : null).then(p => {
  if (!p || !p.cuenca) return;
  const o = desdeHoy(p.dias), d = p.dias.slice(o, o + 10), v = p.cuenca.diario.slice(o, o + 10);
  if (d.length < 2) return;
  const z = d.length - 1, total = v.reduce((s, x) => s + (x || 0), 0);
  let k = 0;
  for (let i = 1; i < v.length - 1; i++) if ((v[i] || 0) + (v[i + 1] || 0) > (v[k] || 0) + (v[k + 1] || 0)) k = i;
  const a = d[0].slice(0, 4), em = p.emision.split('-');
  card.querySelector('#rpPeriodo').textContent = f(d[0]) + '–' + f(d[z]) + ' ' + d[z].slice(0, 4) + ' · CHIRPS3-GEFS';
  card.querySelector('#rpValor').textContent = n1(total);
  card.querySelector('#rpTexto').innerHTML = 'El ' + f(d[k]) + ' y ' + f(d[k + 1]) + ' concentran <b>' + n1((v[k] || 0) + (v[k + 1] || 0)) + ' mm</b>.';
  card.querySelector('#rpTabla').innerHTML = d.map((x, i) => '<tr><th scope="row">' + f(x) + '</th><td>' + n1(v[i]) + '</td></tr>').join('');
  const l = card.querySelector('#rpCorrida');
  l.href = 'https://data.chc.ucsb.edu/products/CHIRPS-GEFS/v3/daily/global/' + em.join('/') + '/';
  l.textContent = 'Corrida del ' + f(p.emision);
 }).catch(() => {});
})();

(function () {
 const root = document.getElementById('pron');
 if (!root || !window.L) return;
 const $ = s => root.querySelector(s);
 const DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
 const DIAC = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
 const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
 const PAL = ['#f4ede1', '#dcebea', '#b3dfe0', '#7cc5d3', '#3ea3b8', '#1f7a99', '#1d4f7a', '#27315c', '#4a1a5b', '#2a1440'];
 const CORTES = [1, 3, 6, 10, 15, 20, 30, 45, 65];      // mm por día
 const PASO_MS = 1300, REFRESCO_MS = 30 * 60 * 1000;
 const ALBERDI = [-26.187, -58.143];
 const reducir = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
 let O = 0, F = 6, HOY = 0;   // días que se muestran (índices dentro de la corrida) y cuál es hoy
 const PY = [[-27.7, -62.8], [-19.2, -54.1]];

 const iso2d = iso => new Date(iso + 'T12:00:00Z');
 const fCorta = iso => { const d = iso2d(iso); return d.getUTCDate() + ' ' + MES[d.getUTCMonth()]; };
 const fDia = iso => DIA[iso2d(iso).getUTCDay()];
 const fDiaC = iso => DIAC[iso2d(iso).getUTCDay()];
 const mm = v => v == null ? '–' : v < 10 ? v.toFixed(1).replace('.', ',') : String(Math.round(v));
 const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
 const etiqueta = i => i === HOY ? 'Hoy' : i === HOY + 1 ? 'Mañana' : null;
 // Ubica hoy dentro de la corrida. Devuelve true si cambió la ventana (por ejemplo, pasó la medianoche).
 function ventana() {
  const o = desdeHoy(P.dias), f = Math.min(P.dias.length - 1, o + 6);
  const cambio = o !== O || f !== F;
  O = o; F = f; HOY = P.dias[o] === hoyPY() ? o : -1;
  return cambio;
 }
 // Total y comparación con lo normal para los días que se muestran (no para los primeros 7 de la corrida).
 function semana(b) {
  const tot = b.diario.slice(O, F + 1).reduce((s, x) => s + (x || 0), 0);
  const nor = F - O === 6 ? b.normal['7'] : null;
  const pct = nor && nor > 0.5 ? Math.round(tot / nor * 100) : null, dif = nor == null ? null : tot - nor;
  const clase = nor == null ? null : dif >= 25 && (pct == null || pct >= 175) ? 'muy_alta' : dif >= 10 && (pct == null || pct >= 125) ? 'alta'
   : dif <= -10 && pct != null && pct <= 60 ? 'baja' : 'normal';
  return {tot, clase, pct};
 }

 let P = null, N = null, G = null, dia = 0, timer = null, tab = 'alberdi';
 const DEC = new Float32Array(256);
 for (let v = 0; v < 256; v++) DEC[v] = (v / 5) ** 2;

 /* ---------------- mapa ---------------- */
 // Recuadro del raster (el mismo que usa el script). No se deja alejar más allá: el mapa siempre queda cubierto.
 let LIMITE = L.latLngBounds([[-35.5, -69.5], [-11.0, -50.5]]);
 const mapa = L.map($('#pronMapa'), {zoomControl: false, scrollWheelZoom: false, maxZoom: 12, zoomSnap: 0.25,
  maxBounds: LIMITE, maxBoundsViscosity: 1, worldCopyJump: false});
 L.control.zoom({position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar'}).addTo(mapa);
 mapa.attributionControl.setPrefix(false);
 L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 12, attribution: 'Mapa: Esri, HERE, Garmin, © OpenStreetMap · Lluvia: CHIRPS-GEFS (UCSB)'
 }).addTo(mapa);
 function limitarZoom() {
  const s = mapa.getSize(); if (!s.x || !s.y) return;     // pestaña oculta: todavía sin tamaño
  const z = mapa.getBoundsZoom(LIMITE, true);           // el menor zoom con el que la vista entra en el recuadro
  mapa.setMinZoom(z);
  if (mapa.getZoom() < z) mapa.setZoom(z);
 }
 function vistaInicial() {
  limitarZoom();
  mapa.setView(ALBERDI, Math.max(mapa.getMinZoom(), 8), {animate: false});
 }
 vistaInicial();
 mapa.on('resize', limitarZoom);
 mapa.on('focus click', () => mapa.scrollWheelZoom.enable());
 mapa.on('blur mouseout', () => mapa.scrollWheelZoom.disable());

 mapa.createPane('lluvia'); mapa.getPane('lluvia').style.zIndex = 390;
 mapa.createPane('lineas'); mapa.getPane('lineas').style.zIndex = 420;
 const capas = [null, null]; let capaVisible = 0;
 fetch('data/cuencas/paraguay.geojson').then(r => r.json()).then(g => L.geoJSON(g, {pane: 'lineas', interactive: false,
  style: {color: '#c2185b', weight: 1.8, dashArray: '6 5', fill: false, opacity: .8}}).addTo(mapa)).catch(() => {});
 L.circleMarker(ALBERDI, {pane: 'lineas', radius: 7, color: '#fff', weight: 2.2, fillColor: '#f47230', fillOpacity: 1, interactive: false})
  .bindTooltip('Alberdi', {permanent: true, direction: 'right', offset: [8, 0], className: 'pron-lbl'}).addTo(mapa);

 /* ---------------- grilla ---------------- */
 function cargarGrilla(meta, version) {
  return new Promise((ok, mal) => {
   const img = new Image();
   img.onload = () => {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, img.width, img.height).data;
    const n = meta.nx * meta.ny, bandas = [];
    for (let b = 0; b < meta.bandas; b++) {
     const a = new Uint8Array(n), off = b * n * 4;
     for (let i = 0; i < n; i++) a[i] = px[off + i * 4];
     bandas.push(a);
    }
    const sur = meta.lat_norte - meta.ny * meta.res, este = meta.lon_oeste + meta.nx * meta.res;
    const H = meta.ny * 2, y = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
    const yN = y(meta.lat_norte), yS = y(sur), filas = new Int32Array(H);
    for (let r = 0; r < H; r++) {
     const yy = yN - (r + 0.5) / H * (yN - yS);
     const lat = (2 * Math.atan(Math.exp(yy)) - Math.PI / 2) * 180 / Math.PI;
     filas[r] = Math.min(meta.ny - 1, Math.max(0, Math.floor((meta.lat_norte - lat) / meta.res)));
    }
    ok({meta, bandas, filas, H, bounds: L.latLngBounds([[sur, meta.lon_oeste], [meta.lat_norte, este]])});
   };
   img.onerror = mal;
   const q = '?v=' + encodeURIComponent(version);
   if (window.DATOS) DATOS.imagen(img, meta.archivo, q); else img.src = meta.archivo + q;
  });
 }
 const RGB = PAL.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
 function pintar(d) {
  const nx = G.meta.nx, a = G.bandas[d];
  const c = document.createElement('canvas'); c.width = nx; c.height = G.H;
  const g = c.getContext('2d'), im = g.createImageData(nx, G.H), px = im.data;
  for (let r = 0; r < G.H; r++) {
   const base = G.filas[r] * nx;
   for (let x = 0; x < nx; x++) {
    const val = DEC[a[base + x]];
    if (val < CORTES[0]) continue;
    let k = 0; while (k < CORTES.length && val >= CORTES[k]) k++;
    const o = (r * nx + x) * 4, col = RGB[k];
    px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = Math.min(220, 105 + k * 15);
   }
  }
  g.putImageData(im, 0, 0);
  const url = c.toDataURL(), sig = 1 - capaVisible;
  if (!capas[sig]) capas[sig] = L.imageOverlay(url, G.bounds, {pane: 'lluvia', opacity: 0, className: 'pron-ov', interactive: false}).addTo(mapa);
  else capas[sig].setUrl(url);
  capas[sig].setOpacity(1);
  if (capas[capaVisible]) capas[capaVisible].setOpacity(0);
  capaVisible = sig;
 }

 /* ---------------- reproductor ---------------- */
 const btn = $('#pronPlay'), ticks = $('#pronTicks');
 const serieTab = () => tab === 'paraguay' && P.paraguay ? P.paraguay : P.cuenca;
 function dibujarTicks() {
  const v = serieTab().diario, mx = Math.max(1, ...v.slice(O, F + 1).map(x => x || 0));
  ticks.innerHTML = '';
  P.dias.forEach((iso, i) => {
   if (i < O || i > F) return;
   const b = document.createElement('button');
   b.type = 'button'; b.innerHTML = '<i></i>'; b.dataset.d = i;
   b.setAttribute('aria-label', cap(fDia(iso)) + ' ' + fCorta(iso) + ': ' + mm(v[i]) + ' mm en promedio');
   b.firstChild.style.height = Math.max(10, (v[i] || 0) / mx * 100) + '%';
   b.addEventListener('click', () => { pausar(); irA(i); });
   ticks.appendChild(b);
  });
 }
 function irA(i) {
  dia = i;
  pintar(dia);
  ticks.querySelectorAll('button').forEach(b => {
   const k = +b.dataset.d;
   b.classList.toggle('now', k === i); b.classList.toggle('past', k < i);
  });
  const iso = P.dias[i], et = etiqueta(i);
  $('#pronCuando').textContent = cap(fDia(iso)) + ' ' + fCorta(iso) + (et ? ' · ' + et : '');
  $('#pronModo').textContent = mm(serieTab().diario[i]) + ' mm ' + (tab === 'paraguay' ? 'en Paraguay' : 'en la cuenca');
  root.querySelectorAll('.pron-dias [data-d]').forEach(r => r.classList.toggle('now', +r.dataset.d === i));
  lluvia.objetivo(tab === 'alberdi' ? ((P.alberdi || P.pilar).diario[i] || 0) : ((P.paraguay || P.cuenca).diario[i] || 0));
 }
 function siguiente() {
  irA(dia < O || dia >= F ? O : dia + 1);
 }
 function reproducir() {
  if (timer || !G) return;
  btn.classList.add('on'); btn.setAttribute('aria-label', 'Pausar la animación');
  timer = setInterval(siguiente, PASO_MS);
 }
 function pausar() {
  clearInterval(timer); timer = null;
  btn.classList.remove('on'); btn.setAttribute('aria-label', 'Reproducir la animación');
 }
 btn.addEventListener('click', () => timer ? pausar() : reproducir());
 $('#pronLey').innerHTML = '<b>mm por día</b><span class="bar">' + PAL.slice(0, 9).map(h => '<i style="background:' + h + '"></i>').join('') +
  '</span><span class="lb"><span>' + CORTES[0] + '</span><span>' + CORTES[3] + '</span><span>' + CORTES[6] + '</span><span>' + CORTES[8] + '+</span></span>';

 /* ---------------- animación de lluvia en la tarjeta ---------------- */
 const lluvia = (function () {
  const cv = $('#pronLluvia'), ctx = cv.getContext('2d');
  let gotas = [], salpic = [], meta = 0, actual = 0, raf = null, W = 0, H = 0, dpr = 1, visible = true;
  function medir() {
   dpr = Math.min(2, window.devicePixelRatio || 1);
   W = cv.clientWidth; H = cv.clientHeight;
   cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
   ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const cantidad = v => v < 0.3 ? 0 : Math.min(240, 14 + v * 11);   // más mm, más gotas
  function nueva(arriba) {
   const z = Math.random();                                          // profundidad: gotas lejanas más finas y lentas
   return {x: Math.random() * (W + 60), y: arriba ? -Math.random() * H * 0.4 : Math.random() * H,
    l: 8 + z * 16, v: 5 + z * 9, a: 0.12 + z * 0.33, w: 0.6 + z * 0.9};
  }
  function cuadro() {
   raf = null;
   if (!visible) return;
   actual += (meta - actual) * 0.04;
   const n = Math.round(actual);
   while (gotas.length < n) gotas.push(nueva(true));
   if (gotas.length > n) gotas.length = n;
   ctx.clearRect(0, 0, W, H);
   const viento = -0.18;
   for (const g of gotas) {
    g.y += g.v; g.x += g.v * viento;
    if (g.y > H - 4) {
     if (g.a > 0.28 && salpic.length < 60) salpic.push({x: g.x, y: H - 3, r: 1, a: g.a});
     Object.assign(g, nueva(true), {y: -g.l});
    }
    ctx.strokeStyle = 'rgba(200,232,252,' + g.a.toFixed(2) + ')';
    ctx.lineWidth = g.w;
    ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(g.x - g.l * viento, g.y - g.l); ctx.stroke();
   }
   for (let i = salpic.length - 1; i >= 0; i--) {
    const s = salpic[i]; s.r += 0.6; s.a *= 0.9;
    if (s.a < 0.03) { salpic.splice(i, 1); continue; }
    ctx.strokeStyle = 'rgba(200,232,252,' + s.a.toFixed(2) + ')'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r * 2, s.r * 0.6, 0, Math.PI, 2 * Math.PI); ctx.stroke();
   }
   if (gotas.length || salpic.length || meta > 0) raf = requestAnimationFrame(cuadro);
  }
  function arrancar() { if (!raf && !reducir && visible) raf = requestAnimationFrame(cuadro); }
  medir();
  new ResizeObserver(medir).observe(cv);
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) arrancar(); }).observe(cv);
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; if (visible) arrancar(); });
  return {objetivo(v) { meta = cantidad(v); arrancar(); }};
 })();

 /* ---------------- pestañas y tarjeta ---------------- */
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
  if (!P) return;
  tarjeta();
  if (!G) return;
  if (delUsuario) {
   if (id === 'alberdi') mapa.flyTo(ALBERDI, 8, {duration: reducir ? 0 : 1.2});
   else mapa.flyToBounds(PY, {padding: [10, 10], duration: reducir ? 0 : 1.2});
  }
  dibujarTicks();
  irA(O);
  if (!reducir && aLaVista()) { pausar(); reproducir(); }
 }
 function titulo(cl) {
  if (cl === 'muy_alta') return 'Semana muy lluviosa';
  if (cl === 'alta') return 'Semana más lluviosa que lo normal';
  if (cl === 'baja') return 'Semana con poca lluvia';
  if (cl === 'normal') return 'Semana con lluvias normales';
  return 'Lluvia prevista para la semana';
 }
 function pill(clase, pct) {
  const t = {muy_alta: ['▲▲', 'Mucha más lluvia que lo normal', 'up'], alta: ['▲', 'Más lluvia que lo normal', 'up'],
   normal: ['●', 'Normal para esta época', 'flat'], baja: ['▼', 'Menos lluvia que lo normal', 'down']}[clase];
  return t ? '<span class="pron-pill ' + t[2] + '"><i aria-hidden="true">' + t[0] + '</i>' + t[1] + (pct != null && clase !== 'normal' ? ' (' + pct + ' %)' : '') + '</span>' : '';
 }
 // Lista día por día: fecha, barra y mm (serie principal) y una segunda columna (ciudad).
 // La fila del día que muestra el mapa queda resaltada.
 function listaDias(n, serie, nombre, serie2, nombre2) {
  const v = serie.slice(O, F + 1), pv = serie2 ? serie2.slice(O, F + 1) : [];
  const mx = Math.max(5, ...v.map(x => x || 0), ...pv.map(x => x || 0));
  return '<ol class="pron-dias con-pilar">' +
   '<li class="cab"><span></span><span>' + nombre + '</span><span>' + (nombre2 || '') + '</span></li>' +
   v.map((x, j) => {
    const i = O + j, iso = P.dias[i], et = etiqueta(i);
    return '<li data-d="' + i + '" tabindex="0" role="button" aria-label="Ver ' + fDia(iso) + ' ' + fCorta(iso) + ' en el mapa">' +
     '<span class="d"><b>' + (et || cap(fDiaC(iso))) + '</b> ' + fCorta(iso) + '</span>' +
     '<span class="b"><i style="width:' + Math.max(2, (x || 0) / mx * 100).toFixed(0) + '%"></i><em>' + mm(x) + ' mm</em></span>' +
     '<span class="p">' + (serie2 ? mm(pv[j]) + ' mm' : '') + '</span></li>';
   }).join('') + '</ol>';
 }
 const nDias = () => F - O === 6 ? 'próximos 7 días' : 'próximos ' + (F - O + 1) + ' días';
 function tarjeta() {
  const c = P.cuenca, body = $('#pronCardBody');
  let h = '';
  if (tab === 'paraguay') {
   const py = P.paraguay || c, s = semana(py);
   h = '<span class="pron-tag">Para Paraguay · ' + nDias() + '</span><h3>' + titulo(s.clase) + '</h3>' +
    '<p class="pron-tot"><b>' + mm(s.tot) + ' mm</b> en promedio en todo el país ' + pill(s.clase, s.pct) + '</p>' +
    listaDias(7, py.diario, 'Paraguay (promedio)', P.asuncion && P.asuncion.diario, 'Asunción') +
    '<p class="pron-say">mm de lluvia por día: promedio sobre todo el territorio paraguayo y en la celda de 5 km de Asunción.</p>';
  } else {
   const e = ((N && N.estaciones) || []).find(s => s.id === 'alberdi'), ms = (e && e.mediciones) || [];
   let cab = '<span class="pron-tag">Para Alberdi · ' + nDias() + '</span>';
   if (!ms.length) cab += '<h3>Lluvia prevista para Alberdi y la cuenca</h3>';
   else {
    const u = ms[0], prev = ms[1], viejo = ms[Math.min(ms.length - 1, 4)];
    const dAyer = prev ? Math.round((u.nivel_m - prev.nivel_m) * 100) : null;
    const nd = Math.max(1, Math.round((iso2d(u.fecha) - iso2d(viejo.fecha)) / 864e5));
    const tasa = (u.nivel_m - viejo.nivel_m) * 100 / nd;
    const arriba = ['asuncion'].map(id => ((N && N.estaciones) || []).find(s => s.id === id)).filter(s => s && s.mediciones && s.mediciones.length > 1)
     .map(s => { const a = s.mediciones, k = Math.min(a.length - 1, 4), d = Math.max(1, Math.round((iso2d(a[0].fecha) - iso2d(a[k].fecha)) / 864e5)); return (a[0].nivel_m - a[k].nivel_m) * 100 / d; });
    const tA = arriba.length ? arriba.reduce((x, y) => x + y, 0) / arriba.length : 0, cl7 = semana(c).clase;
    const head = tasa >= 3 ? 'El río en Alberdi sigue subiendo' : tasa <= -3 ? 'El río en Alberdi está bajando' : 'El río en Alberdi está estable';
    const sigue = tA >= 3 ? (cl7 === 'alta' || cl7 === 'muy_alta' ? 'En Asunción también sube y en la cuenca se espera más lluvia que lo normal.' : 'En Asunción también sube.')
     : tA <= -3 ? (cl7 === 'baja' ? 'En Asunción baja y en la cuenca se espera poca lluvia.' : 'En Asunción el río baja.') : 'En Asunción el río está estable.';
    cab += '<h3>' + head + '</h3><p class="pron-tot"><b>' + u.nivel_m.toFixed(2).replace('.', ',') + ' m</b> el ' + fCorta(u.fecha) +
     (dAyer != null ? ' <span class="pron-pill ' + (dAyer > 0 ? 'up' : dAyer < 0 ? 'down' : 'flat') + '">' + (dAyer >= 0 ? '+' : '−') + Math.abs(dAyer) + ' cm</span>' : '') +
     '</p><p class="pron-say">' + sigue + ' <a href="#prevision">Ver la previsión del nivel</a></p>';
   }
   h = cab + listaDias(7, c.diario, 'Cuenca del río Paraguay (promedio)', (P.alberdi || P.pilar).diario, 'Alberdi') +
    '<p class="pron-foot">mm de lluvia por día. Nivel medido por la DMH.</p>';
  }
  body.innerHTML = h;
  body.querySelectorAll('.pron-dias [data-d]').forEach(r => {
   const ir = () => { pausar(); irA(+r.dataset.d); };
   r.addEventListener('click', ir);
   r.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ir(); } });
  });
  if (G) root.querySelectorAll('.pron-dias [data-d]').forEach(r => r.classList.toggle('now', +r.dataset.d === dia));
 }

 /* ---------------- carga ---------------- */
 function cargar() {
  Promise.all([
   traer('data/pronostico_lluvia.json').then(r => r.ok ? r.json() : null).catch(() => null),
   traer('data/niveles_dmh.json').then(r => r.ok ? r.json() : null).catch(() => null)
  ]).then(([p, n]) => {
   N = n || N;
   if (!p || !p.grilla) {
    if (!P) $('#pronCardBody').innerHTML = '<span class="pron-tag">Pronóstico de lluvia</span><h3>Esperando la primera actualización automática</h3>';
    return;
   }
   const nuevo = !P || p.emision !== P.emision;
   P = p;
   const corrida = ventana();
   const atraso = Math.round((iso2d(hoyPY()) - iso2d(p.emision)) / 864e5);
   $('#pronMeta').textContent = 'Pronóstico emitido el ' + fCorta(p.emision) + ' · CHIRPS-GEFS (UCSB)' +
    (atraso >= 2 ? ' · Es la última corrida publicada: el CHC no publicó corridas nuevas desde entonces.' : '');
   if (O > P.dias.length - 1) {   // la última corrida ya no tiene días por delante
    pausar();
    $('#pronCardBody').innerHTML = '<span class="pron-tag">Pronóstico de lluvia</span><h3>Sin pronóstico vigente</h3>' +
     '<p class="pron-say">La última corrida publicada por el CHC (UCSB) es del ' + fCorta(p.emision) + ' y ya no cubre los próximos días.</p>';
    return;
   }
   if (!nuevo && G) { if (corrida) elegir(tab, false); else tarjeta(); return; }
   cargarGrilla(p.grilla, p.emision).then(g => {
    G = g; root.classList.remove('is-loading');
    LIMITE = g.bounds; mapa.setMaxBounds(LIMITE); limitarZoom();
    elegir(tab, false);
    if (reducir) irA(O);
   }).catch(() => { $('#pronCuando').textContent = 'No se pudo cargar el mapa de lluvia'; });
  });
 }
 // Pestaña «Pronóstico de lluvias»: el mapa se arma oculto; al mostrarla se recalcula su tamaño
 function aLaVista() { const v = document.getElementById('vista-lluvia'); return !v || !v.hidden; }
 addEventListener('vista', e => {
  if (e.detail !== 'lluvia') { pausar(); return; }
  requestAnimationFrame(() => {
   mapa.invalidateSize({pan: false}); limitarZoom();
   if (tab === 'paraguay') mapa.fitBounds(PY, {padding: [10, 10], animate: false});
   else mapa.setView(ALBERDI, Math.max(mapa.getMinZoom(), 8), {animate: false});
   if (G && !reducir) reproducir();
  });
 });

 elegir('alberdi', false);
 cargar();
 setInterval(cargar, REFRESCO_MS);
 document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });
})();
