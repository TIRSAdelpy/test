'use strict';
/* Pestaña «Inundación (radar)».
   Lee data/radar/indice.json (lo genera scripts/actualizar_radar.py) y muestra:
   - un mapa grande y FIJO (sin zoom ni arrastre) con la pasada elegida: desborde, radar o ambas,
   - una ficha con la fecha, el satélite y el nivel de la DMH ese día,
   - el historial del desborde (% de la planicie bajo agua) junto al nivel de la DMH. */
(() => {
 const G = window.GRAF;
 const $ = id => document.getElementById(id);
 const root = $('vista-radar');
 if (!root || !window.L) return;
 const REFRESCO_MS = 60 * 60 * 1000;
 const C_DESB = '#00c2e0', C_HAB = '#10347a', C_NIVEL = '#715191';
 let I = null, area = 'distrito', capa = 'desborde', idx = 0, mapa = null, capas = [], pasadas = [];

 const url = p => window.DATOS ? DATOS.url(p) : p;
 const n1 = v => v == null ? '–' : v.toFixed(1).replace('.', ',');
 const fLocal = p => { const [d, h] = p.fecha_local.split(' '); return {d: G.fecha(d, true), h}; };
 const sat = p => p.plataforma.replace('S1', 'Sentinel-1');

 /* ---------- mapa fijo ---------- */
 const bnd = c => L.latLngBounds([c[1], c[0]], [c[3], c[2]]);
 function crearMapa() {
  mapa = L.map('radarMapa', {zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
   boxZoom: false, keyboard: false, touchZoom: false, tap: false, zoomSnap: 0, attributionControl: true, fadeAnimation: false});
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
   maxZoom: 18, attribution: 'Imagen base: Esri, Maxar · Radar: Copernicus Sentinel-1 (ESA)'}).addTo(mapa);
  mapa.createPane('radar'); mapa.getPane('radar').style.zIndex = 350;
  mapa.createPane('ref'); mapa.getPane('ref').style.zIndex = 450; mapa.getPane('ref').style.pointerEvents = 'none';
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', {pane: 'ref', maxZoom: 18, opacity: .8}).addTo(mapa);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {pane: 'ref', maxZoom: 18, attribution: 'Nombres: Esri'}).addTo(mapa);
  encuadrar();
  if ('ResizeObserver' in window) new ResizeObserver(() => { mapa.invalidateSize({pan: false}); encuadrar(); }).observe($('radarMapa'));
 }
 // Encuadra la vista y acerca hasta que todo lo visible quede dentro de la imagen de radar.
 function encuadrar() {
  if (!mapa || !I) return;
  const a = I.areas[area], caja = bnd(a.caja);
  mapa.fitBounds(bnd(a.vista || a.caja), {padding: [0, 0], animate: false});
  for (let k = 0; k < 40 && !caja.contains(mapa.getBounds()); k++) mapa.setZoom(mapa.getZoom() + .05, {animate: false});
 }
 function overlay(ruta, opacidad) {
  const o = L.imageOverlay(url(ruta), bnd(I.areas[area].caja), {pane: 'radar', opacity: opacidad, interactive: false});
  o.once('error', () => o.setUrl(ruta));   // si raw.githubusercontent falla, la copia del sitio
  return o.addTo(mapa);
 }
 function pintar() {
  if (!mapa || !pasadas.length) return;
  capas.forEach(c => mapa.removeLayer(c)); capas = [];
  const p = pasadas[idx], a = p.areas[area];
  if (!a) { ficha(p); return; }
  if (capa !== 'desborde') capas.push(overlay(a.img, 1));
  if (capa !== 'radar') capas.push(overlay(a.desborde || a.agua, capa === 'desborde' ? 1 : .95));
  ficha(p); leyenda(a);
  marcarBarra();
 }
 function ficha(p) {
  const f = fLocal(p), a = p.areas[area];
  const desb = a && a.km2_desborde != null
   ? '<div class="al-ficha-d"><i style="background:' + C_DESB + '"></i><span><b>' + n1(a.pct_desborde) + ' %</b> de la planicie bajo agua desbordada · ' + n1(a.km2_desborde) + ' km²</span></div>'
   : a ? '<div class="al-ficha-d al-gris">Calculando el agua habitual: faltan pasadas con el río bajo.</div>' : '<div class="al-ficha-d al-gris">Esta pasada no cubre esta vista.</div>';
  $('radarFicha').innerHTML =
   '<span class="al-ficha-f">' + f.d + ' · ' + f.h + ' h' + (idx === pasadas.length - 1 ? ' <em>última pasada</em>' : '') + '</span>' +
   '<span class="al-ficha-s">' + sat(p) + ' · órbita ' + p.orbita + '</span>' +
   '<span class="al-ficha-n"><small>Nivel DMH en Alberdi ese día</small><b>' + (p.nivel_alberdi_m == null ? '–' : G.m2(p.nivel_alberdi_m) + '<span> m</span>') + '</b></span>' + desb;
 }
 function leyenda(a) {
  const it = [];
  if (capa !== 'radar') {
   if (a.desborde) it.push(['Río y lagunas habituales', C_HAB], ['Agua desbordada', C_DESB]);
   else it.push(['Agua detectada', '#2078e6']);
  }
  if (capa !== 'desborde') it.push(['Radar: tierra y vegetación', '#b4c34e'], ['Radar: agua', '#1d1f4f']);
  $('radarLeyenda').innerHTML = it.map(([t, c]) => '<span><i style="background:' + c + '"></i>' + t + '</span>').join('');
 }
 function rango() {
  const r = $('radarRango');
  r.max = Math.max(0, pasadas.length - 1); r.value = idx;
  if (pasadas.length) $('radarExtremos').innerHTML = '<span>' + fLocal(pasadas[0]).d + '</span><span>' + pasadas.length + ' pasadas</span><span>' + fLocal(pasadas[pasadas.length - 1]).d + '</span>';
 }
 function ir(i) { idx = Math.max(0, Math.min(pasadas.length - 1, i)); rango(); pintar(); }

 /* ---------- historial del desborde ---------- */
 function kpis() {
  const conD = pasadas.filter(p => p.areas[area] && p.areas[area].pct_desborde != null);
  const ref = I.referencia && I.referencia[area];
  $('desbArea').textContent = area === 'distrito' ? 'distrito' : 'casco urbano';
  if (!conD.length) {
   $('desbKpis').innerHTML = '<p class="al-espera">Para medir el desborde hace falta conocer el agua habitual, y eso requiere pasadas con el río bajo (Alberdi a 4 m o menos). El proceso automático las va cargando hacia atrás, hasta enero de 2025; en uno o dos días aparece el cálculo. Mientras tanto, el mapa muestra toda el agua detectada.</p>';
   return;
  }
  const u = conD[conD.length - 1].areas[area];
  const max = conD.reduce((m, p) => p.areas[area].pct_desborde > m.areas[area].pct_desborde ? p : m);
  $('desbKpis').innerHTML =
   '<div class="al-kpi al-kpi-d"><span>Planicie bajo agua desbordada · última pasada</span><strong>' + n1(u.pct_desborde) + ' %</strong><small>' + n1(u.km2_desborde) + ' km² fuera del cauce y las lagunas habituales</small></div>' +
   '<div class="al-kpi"><span>Mayor desborde de la serie</span><strong>' + n1(max.areas[area].pct_desborde) + ' %</strong><small>' + fLocal(max).d + (max.nivel_alberdi_m != null ? ' · nivel ' + G.m2(max.nivel_alberdi_m) + ' m' : '') + '</small></div>' +
   (ref && ref.lista ? '<div class="al-kpi"><span>Agua habitual (referencia)</span><strong>' + n1(ref.km2_habitual) + ' km²</strong><small>' + ref.pasadas + ' pasadas con el río bajo, ' + G.fecha(ref.desde, true) + ' a ' + G.fecha(ref.hasta, true) + '</small></div>' : '');
 }
 let barras = [];
 function serie() {
  const svg = $('chartRadar'), tip = $('tipRadar');
  const {w, h} = G.lienzo(svg);
  barras = [];
  if (!pasadas.length) return;
  const t0 = G.iso2ms(pasadas[0].fecha_utc), t1 = Math.max(G.iso2ms(pasadas[pasadas.length - 1].fecha_utc), t0 + 864e5 * 10);
  const m = {l: 44, r: 52, t: 24, b: 26};
  const x = G.escala(t0 - 864e5, t1 + 864e5, m.l, w - m.r);
  const vals = pasadas.map(p => p.areas[area] && p.areas[area].pct_desborde).filter(v => v != null);
  const ymax = Math.max(5, Math.ceil(Math.max(0, ...vals) * 1.12 / 5) * 5);
  const y = G.escala(0, ymax, h - m.b, m.t);
  const nv = pasadas.map(p => p.nivel_alberdi_m).filter(v => v != null);
  const nlo = nv.length ? Math.floor(Math.min(...nv)) : 0, nhi = nv.length ? Math.ceil(Math.max(...nv)) + .5 : 1;
  const yn = G.escala(nlo, nhi, h - m.b, m.t);
  const g = G.el('g', {}, svg);
  G.ticks(0, ymax, 5).forEach(t => { G.el('line', {x1: m.l, x2: w - m.r, y1: y(t), y2: y(t), class: 'g-rej'}, g); G.el('text', {x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'g-et'}, g).textContent = t + ' %'; });
  if (nv.length) G.ticks(nlo, nhi, 4).forEach(t => G.el('text', {x: w - m.r + 6, y: yn(t) + 4, class: 'g-et', fill: C_NIVEL}, g).textContent = G.m2(t) + ' m');
  const nt = Math.max(3, Math.floor((w - m.l - m.r) / 85)), largo = (t1 - t0) > 300 * 864e5;
  for (let i = 0; i <= nt; i++) { const t = t0 + (t1 - t0) * i / nt; G.el('text', {x: x(t), y: h - 6, 'text-anchor': 'middle', class: 'g-et'}, g).textContent = G.fecha(G.ms2iso(t), largo); }
  const ancho = Math.max(2, Math.min(18, (w - m.l - m.r) / Math.max(pasadas.length, 1) * .7));
  const puntos = [];
  pasadas.forEach((p, i) => {
   const a = p.areas[area], cx = x(G.iso2ms(p.fecha_utc));
   const v = a && a.pct_desborde;
   if (v != null) {
    const r = G.el('rect', {x: cx - ancho / 2, y: y(v), width: ancho, height: Math.max(1, y(0) - y(v)), rx: Math.min(3, ancho / 3), class: 'g-barra'}, svg);
    barras.push([i, r]);
   }
   puntos.push({x: cx, y: v != null ? y(v) : y(0), i, html: '<b>' + fLocal(p).d + '</b><span>' + sat(p) + ', ' + p.orbita + '</span>' +
    (v != null ? '<span>Desborde: ' + n1(v) + ' % · ' + n1(a.km2_desborde) + ' km²</span>' : '') +
    '<span>Nivel DMH: ' + (p.nivel_alberdi_m == null ? '–' : G.m2(p.nivel_alberdi_m) + ' m') + '</span>'});
  });
  const conN = pasadas.filter(p => p.nivel_alberdi_m != null);
  G.el('path', {d: G.linea(conN.map(p => [x(G.iso2ms(p.fecha_utc)), yn(p.nivel_alberdi_m)])), class: 'g-nivel'}, svg);
  const ley = G.el('g', {class: 'g-ley'}, svg);
  [['Desborde (% de la planicie)', C_DESB], ['Nivel DMH (der.)', C_NIVEL]].forEach(([t, c], i) => {
   const x0 = m.l + 4 + i * Math.min(190, (w - m.l) / 2);
   G.el('rect', {x: x0, y: 4, width: 10, height: 10, rx: 2, fill: c}, ley);
   G.el('text', {x: x0 + 14, y: 13, class: 'g-et'}, ley).textContent = t;
  });
  G.tooltip(svg, tip, puntos, pt => { ir(pt.i); $('radar-mapa').scrollIntoView({behavior: 'smooth'}); });
  marcarBarra();
 }
 function marcarBarra() { barras.forEach(([i, r]) => r.classList.toggle('g-barra-sel', i === idx)); }

 /* ---------- controles ---------- */
 root.querySelectorAll('[data-area]').forEach(b => b.onclick = () => {
  area = b.dataset.area; root.querySelectorAll('[data-area]').forEach(o => o.setAttribute('aria-pressed', o === b));
  encuadrar(); pintar(); kpis(); serie();
 });
 root.querySelectorAll('[data-capa]').forEach(b => b.onclick = () => {
  capa = b.dataset.capa; root.querySelectorAll('[data-capa]').forEach(o => o.setAttribute('aria-pressed', o === b)); pintar();
 });
 $('radarRango').oninput = e => ir(+e.target.value);
 $('radarAnt').onclick = () => ir(idx - 1);
 $('radarSig').onclick = () => ir(idx + 1);

 function cargar() {
  G.traer('data/radar/indice.json').then(r => r.ok ? r.json() : null).catch(() => null).then(d => {
   if (!d || !d.pasadas || !d.pasadas.length) {
    $('radarFicha').innerHTML = '<span class="al-ficha-f">Todavía no hay pasadas procesadas</span><span class="al-ficha-s">El proceso automático las va cargando; volvé en unas horas.</span>';
    return;
   }
   const eraUltima = !I || idx === pasadas.length - 1;
   I = d; pasadas = d.pasadas.filter(p => Object.keys(p.areas).length);
   $('radarUmbral').textContent = String(d.umbral_agua_db).replace('-', '−');
   const ref = d.referencia && d.referencia.distrito;
   $('refTexto').textContent = ref && ref.lista ? 'Hoy la referencia usa ' + ref.pasadas + ' pasadas, del ' + G.fecha(ref.desde, true) + ' al ' + G.fecha(ref.hasta, true) + '.' : 'La referencia se arma sola a medida que se cargan pasadas con el río bajo.';
   if (!mapa) crearMapa(); else encuadrar();
   if (eraUltima) idx = pasadas.length - 1;
   rango(); pintar(); kpis(); if (!root.hidden) serie();
  });
 }
 G.alCambiarTamano($('chartRadar'), () => { if (I) serie(); });
 addEventListener('vista', e => {
  if (e.detail !== 'radar') return;
  requestAnimationFrame(() => { if (mapa) { mapa.invalidateSize(); encuadrar(); } if (I) serie(); });
 });
 cargar();
 setInterval(cargar, REFRESCO_MS);
})();
