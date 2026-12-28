'use strict';
/* Pestaña «Inundación (radar)».
   Lee data/radar/indice.json (lo genera scripts/actualizar_radar.py) y muestra:
   - el mapa con la imagen de la pasada elegida (falso color, agua detectada o ambas),
   - las cifras de la pasada, la serie % de agua + nivel DMH, la dispersión y la tabla. */
(() => {
 const G = window.GRAF;
 const $ = id => document.getElementById(id);
 const root = $('vista-radar');
 if (!root || !window.L) return;
 const REFRESCO_MS = 60 * 60 * 1000;
 const COLOR = {distrito: '#0478a6', urbano: '#bd5807', nivel: '#715191'};
 let I = null, area = 'distrito', capa = 'color', idx = 0, mapa = null, capas = [], pasadas = [];

 const url = p => window.DATOS ? DATOS.url(p) : p;
 const pct = v => v == null ? '–' : v.toFixed(1).replace('.', ',') + ' %';
 const km = v => v == null ? '–' : v.toFixed(1).replace('.', ',') + ' km²';
 const fLocal = p => { const [d, h] = p.fecha_local.split(' '); return G.fecha(d, true) + ' · ' + h + ' h'; };
 const sat = p => p.plataforma.replace('S1', 'Sentinel-1');

 /* ---------- mapa ---------- */
 function crearMapa() {
  mapa = L.map('radarMapa', {zoomControl: true, attributionControl: true, zoomSnap: .25});
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
   maxZoom: 17, attribution: 'Imagen base: Esri, Maxar · Radar: Copernicus Sentinel-1 (ESA)'}).addTo(mapa);
  mapa.createPane('radar'); mapa.getPane('radar').style.zIndex = 350;
  mapa.createPane('ref'); mapa.getPane('ref').style.zIndex = 450; mapa.getPane('ref').style.pointerEvents = 'none';
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', {pane: 'ref', maxZoom: 17, opacity: .85}).addTo(mapa);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {pane: 'ref', maxZoom: 17, attribution: 'Nombres: Esri'}).addTo(mapa);
  encuadrar(false);
 }
 const limites = a => { const c = I.areas[a].caja; return [[c[1], c[0]], [c[3], c[2]]]; };
 function encuadrar(animar = true) { if (mapa && I) mapa.fitBounds(limites(area), {padding: [6, 6], animate: animar}); }
 function overlay(ruta, opacidad) {
  const o = L.imageOverlay(url(ruta), limites(area), {pane: 'radar', opacity: opacidad, interactive: false});
  o.once('error', () => o.setUrl(ruta));   // si raw.githubusercontent falla, la copia del sitio
  return o.addTo(mapa);
 }
 function pintar() {
  if (!mapa || !pasadas.length) return;
  capas.forEach(c => mapa.removeLayer(c)); capas = [];
  const p = pasadas[idx], a = p.areas[area];
  if (!a) return;
  if (capa !== 'agua') capas.push(overlay(a.img, 1));
  if (capa !== 'color') capas.push(overlay(a.agua, capa === 'agua' ? .9 : 1));
  $('radarFecha').innerHTML = '<b>' + fLocal(p) + '</b> · ' + sat(p) + ' · órbita ' + p.orbita + (idx === pasadas.length - 1 ? ' · <span class="al-ult">última pasada</span>' : '');
  cifras(p);
  document.querySelectorAll('#radarTabla tbody tr').forEach(tr => tr.classList.toggle('al-sel', tr.dataset.i == idx));
 }
 function cifras(p) {
  const fila = k => {
   const a = p.areas[k];
   return '<div class="al-cifra" style="--c:' + COLOR[k] + '"><span>' + I.areas[k].nombre + '</span><strong>' + pct(a && a.pct_agua) + '</strong><small>' + (a ? km(a.km2_agua) + ' con agua' : 'sin cobertura en esta pasada') + '</small></div>';
  };
  // cambio frente a la pasada anterior del mismo satélite y órbita (comparables)
  let comp = '';
  for (let j = idx - 1; j >= 0; j--) {
   const q = pasadas[j];
   if (q.orbita_relativa === p.orbita_relativa && q.areas[area] && p.areas[area]) {
    const d = p.areas[area].pct_agua - q.areas[area].pct_agua;
    comp = '<p class="al-comp">Frente a la pasada comparable anterior (' + G.fecha(q.fecha_local, true) + ', misma órbita): <b>' + (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(1).replace('.', ',') + ' puntos</b> de superficie con agua en el ' + (area === 'distrito' ? 'distrito' : 'casco urbano') + '.</p>';
    break;
   }
  }
  $('radarCifras').innerHTML = fila('distrito') + fila('urbano') +
   '<div class="al-cifra" style="--c:' + COLOR.nivel + '"><span>Nivel DMH en Alberdi ese día</span><strong>' + (p.nivel_alberdi_m == null ? '–' : G.m2(p.nivel_alberdi_m) + ' m') + '</strong><small>escala del puerto</small></div>' + comp;
 }
 function rango() {
  const r = $('radarRango');
  r.max = Math.max(0, pasadas.length - 1); r.value = idx;
 }
 function ir(i) { idx = Math.max(0, Math.min(pasadas.length - 1, i)); rango(); pintar(); }

 /* ---------- gráficos ---------- */
 function serie() {
  const svg = $('chartRadar'), tip = $('tipRadar');
  const {w, h} = G.lienzo(svg);
  if (!pasadas.length) return;
  const t0 = G.iso2ms(pasadas[0].fecha_utc), t1 = Math.max(G.iso2ms(pasadas[pasadas.length - 1].fecha_utc), t0 + 864e5 * 10);
  const m = {l: 44, r: 50, t: 14, b: 26};
  const x = G.escala(t0, t1, m.l, w - m.r);
  const vals = pasadas.flatMap(p => ['distrito', 'urbano'].map(k => p.areas[k] && p.areas[k].pct_agua).filter(v => v != null));
  const ymax = Math.min(100, Math.ceil((Math.max(...vals, 5) * 1.1) / 5) * 5);
  const y = G.escala(0, ymax, h - m.b, m.t);
  const nv = pasadas.map(p => p.nivel_alberdi_m).filter(v => v != null);
  const nlo = nv.length ? Math.floor(Math.min(...nv)) : 0, nhi = nv.length ? Math.ceil(Math.max(...nv)) + .5 : 1;
  const yn = G.escala(nlo, nhi, h - m.b, m.t);
  const g = G.el('g', {}, svg);
  G.ticks(0, ymax, 5).forEach(t => { G.el('line', {x1: m.l, x2: w - m.r, y1: y(t), y2: y(t), class: 'g-rej'}, g); G.el('text', {x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'g-et'}, g).textContent = t + ' %'; });
  if (nv.length) G.ticks(nlo, nhi, 4).forEach(t => G.el('text', {x: w - m.r + 6, y: yn(t) + 4, class: 'g-et', fill: COLOR.nivel}, g).textContent = G.m2(t) + ' m');
  const nt = Math.max(3, Math.floor((w - m.l - m.r) / 80));
  for (let i = 0; i <= nt; i++) { const t = t0 + (t1 - t0) * i / nt; G.el('text', {x: x(t), y: h - 6, 'text-anchor': 'middle', class: 'g-et'}, g).textContent = G.fecha(G.ms2iso(t), (t1 - t0) > 300 * 864e5); }
  const conN = pasadas.filter(p => p.nivel_alberdi_m != null);
  G.el('path', {d: G.linea(conN.map(p => [x(G.iso2ms(p.fecha_utc)), yn(p.nivel_alberdi_m)])), class: 'g-nivel'}, svg);
  const puntos = [];
  ['distrito', 'urbano'].forEach(k => {
   const ps = pasadas.map((p, i) => [p, i]).filter(([p]) => p.areas[k]);
   G.el('path', {d: G.linea(ps.map(([p]) => [x(G.iso2ms(p.fecha_utc)), y(p.areas[k].pct_agua)])), class: 'g-serie', stroke: COLOR[k]}, svg);
   ps.forEach(([p, i]) => {
    const cx = x(G.iso2ms(p.fecha_utc)), cy = y(p.areas[k].pct_agua);
    G.el('circle', {cx, cy, r: 3.4, fill: COLOR[k], class: 'g-pt'}, svg);
    puntos.push({x: cx, y: cy, i, html: '<b>' + fLocal(p) + '</b><span>' + sat(p) + ', ' + p.orbita + '</span><span>Distrito ' + pct(p.areas.distrito && p.areas.distrito.pct_agua) + ' · Urbano ' + pct(p.areas.urbano && p.areas.urbano.pct_agua) + '</span><span>Nivel ' + (p.nivel_alberdi_m == null ? '–' : G.m2(p.nivel_alberdi_m) + ' m') + '</span>'});
   });
  });
  G.tooltip(svg, tip, puntos, pt => { ir(pt.i); $('radar-mapa').scrollIntoView({behavior: 'smooth'}); });
  const ley = G.el('g', {class: 'g-ley'}, svg);
  const paso = Math.min(118, (w - m.l - m.r) / 3);
  [['Distrito', COLOR.distrito], ['Urbano', COLOR.urbano], ['Nivel (der.)', COLOR.nivel]].forEach(([t, c], i) => {
   G.el('rect', {x: m.l + 6 + i * paso, y: m.t, width: 10, height: 10, rx: 2, fill: c}, ley);
   G.el('text', {x: m.l + 20 + i * paso, y: m.t + 9, class: 'g-et'}, ley).textContent = t;
  });
 }
 function dispersion() {
  const svg = $('chartDisp'), tip = $('tipDisp');
  const {w, h} = G.lienzo(svg);
  const ps = pasadas.map((p, i) => [p, i]).filter(([p]) => p.nivel_alberdi_m != null);
  if (!ps.length) { G.el('text', {x: w / 2, y: h / 2, 'text-anchor': 'middle', class: 'g-et'}, svg).textContent = 'Sin pasadas con nivel DMH todavía'; return; }
  const nv = ps.map(([p]) => p.nivel_alberdi_m);
  const lo = Math.floor(Math.min(...nv) * 2) / 2 - .5, hi = Math.ceil(Math.max(...nv) * 2) / 2 + .5;
  const vals = ps.flatMap(([p]) => ['distrito', 'urbano'].map(k => p.areas[k] && p.areas[k].pct_agua).filter(v => v != null));
  const ymax = Math.min(100, Math.ceil((Math.max(...vals, 5) * 1.1) / 5) * 5);
  const m = {l: 44, r: 12, t: 12, b: 34};
  const x = G.escala(lo, hi, m.l, w - m.r), y = G.escala(0, ymax, h - m.b, m.t);
  const g = G.el('g', {}, svg);
  G.ticks(0, ymax, 4).forEach(t => { G.el('line', {x1: m.l, x2: w - m.r, y1: y(t), y2: y(t), class: 'g-rej'}, g); G.el('text', {x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'g-et'}, g).textContent = t + ' %'; });
  G.ticks(lo, hi, 5).forEach(t => G.el('text', {x: x(t), y: h - 16, 'text-anchor': 'middle', class: 'g-et'}, g).textContent = G.m2(t));
  G.el('text', {x: (m.l + w - m.r) / 2, y: h - 2, 'text-anchor': 'middle', class: 'g-et'}, g).textContent = 'nivel DMH en Alberdi (m)';
  const puntos = [];
  ['distrito', 'urbano'].forEach(k => ps.forEach(([p, i]) => {
   if (!p.areas[k]) return;
   const cx = x(p.nivel_alberdi_m), cy = y(p.areas[k].pct_agua);
   G.el('circle', {cx, cy, r: 4, fill: COLOR[k], 'fill-opacity': .75, class: p.orbita === 'ascendente' ? 'g-asc' : 'g-pt'}, svg);
   puntos.push({x: cx, y: cy, i, html: '<b>' + fLocal(p) + '</b><span>' + (k === 'distrito' ? 'Distrito' : 'Casco urbano') + ': ' + pct(p.areas[k].pct_agua) + '</span><span>Nivel ' + G.m2(p.nivel_alberdi_m) + ' m</span>'});
  }));
  G.tooltip(svg, tip, puntos, pt => { ir(pt.i); $('radar-mapa').scrollIntoView({behavior: 'smooth'}); });
 }
 function tabla() {
  $('radarTabla').tBodies[0].innerHTML = pasadas.map((p, i) => '<tr data-i="' + i + '" tabindex="0"><th scope="row">' + fLocal(p) + '</th><td>' + p.plataforma + ' ' + (p.orbita === 'ascendente' ? '↑' : '↓') + '</td><td>' + pct(p.areas.distrito && p.areas.distrito.pct_agua) + '</td><td>' + pct(p.areas.urbano && p.areas.urbano.pct_agua) + '</td><td>' + (p.nivel_alberdi_m == null ? '–' : G.m2(p.nivel_alberdi_m) + ' m') + '</td></tr>').reverse().join('');
  document.querySelectorAll('#radarTabla tbody tr').forEach(tr => {
   const elegir = () => { ir(+tr.dataset.i); $('radar-mapa').scrollIntoView({behavior: 'smooth'}); };
   tr.onclick = elegir; tr.onkeydown = e => { if (e.key === 'Enter') elegir(); };
  });
 }

 /* ---------- controles ---------- */
 root.querySelectorAll('[data-area]').forEach(b => b.onclick = () => {
  area = b.dataset.area; root.querySelectorAll('[data-area]').forEach(o => o.setAttribute('aria-pressed', o === b));
  encuadrar(); pintar();
 });
 root.querySelectorAll('[data-capa]').forEach(b => b.onclick = () => {
  capa = b.dataset.capa; root.querySelectorAll('[data-capa]').forEach(o => o.setAttribute('aria-pressed', o === b)); pintar();
 });
 $('radarRango').oninput = e => ir(+e.target.value);
 $('radarAnt').onclick = () => ir(idx - 1);
 $('radarSig').onclick = () => ir(idx + 1);

 function graficos() { serie(); dispersion(); }
 function cargar() {
  G.traer('data/radar/indice.json').then(r => r.ok ? r.json() : null).catch(() => null).then(d => {
   if (!d || !d.pasadas || !d.pasadas.length) {
    $('radarFecha').textContent = 'Todavía no hay pasadas procesadas. El proceso automático las va cargando; volvé en unas horas.';
    return;
   }
   const nueva = !I || d.pasadas.length !== I.pasadas.length;
   const eraUltima = !I || idx === pasadas.length - 1;
   I = d; pasadas = d.pasadas;
   $('radarUmbral').textContent = String(d.umbral_agua_db).replace('-', '−');
   if (!mapa) crearMapa();
   if (eraUltima) idx = pasadas.length - 1;
   if (nueva) { rango(); tabla(); }
   pintar(); if (!root.hidden) graficos();
  });
 }
 G.alCambiarTamano($('chartRadar'), () => { if (I) graficos(); });
 addEventListener('vista', e => {
  if (e.detail !== 'radar') return;
  requestAnimationFrame(() => { if (mapa) { mapa.invalidateSize(); encuadrar(false); } if (I) graficos(); });
 });
 cargar();
 setInterval(cargar, REFRESCO_MS);
})();
