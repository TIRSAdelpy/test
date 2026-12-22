'use strict';
/* Apartado "Niveles medidos · DMH".
   Lee data/niveles_dmh.json (lo actualiza solo el workflow de GitHub cada hora) y dibuja una tarjeta por estación
   con las últimas 5 mediciones. No depende de ninguna otra parte de la página. */
(function () {
 const URL_DATOS = 'data/niveles_dmh.json', REFRESCO_MS = 15 * 60 * 1000, TZ = 'America/Asuncion';
 const grid = document.getElementById('dmhGrid'), meta = document.getElementById('dmhMeta');
 if (!grid) return;
 const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
 const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
 const num = v => v.toFixed(2).replace('.', ',');
 const hoyISO = () => new Date().toLocaleDateString('en-CA', {timeZone: TZ});
 const dias = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
 function fecha(iso, conAnio) {
  const [y, m, d] = iso.split('-').map(Number);
  return d + ' ' + MES[m - 1] + (conAnio ? ' ' + y : '');
 }
 const anioActual = () => Number(hoyISO().slice(0, 4));
 function hace(iso) {
  const n = dias(iso, hoyISO());
  return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : 'hace ' + n + ' días';
 }
 function cambio(cm) {
  const r = Math.round(cm);
  if (r === 0) return {txt: 'sin cambio', cls: 'flat'};
  return {txt: (r > 0 ? '+' : '−') + Math.abs(r) + ' cm', cls: r > 0 ? 'up' : 'down'};
 }
 function spark(vals) { // vals: de la más vieja a la más nueva
  const w = 132, h = 38, p = 4;
  if (vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), rg = hi - lo || 1;
  const pts = vals.map((v, i) => [p + (w - 2 * p) * i / (vals.length - 1), h - p - (h - 2 * p) * (v - lo) / rg]);
  const last = pts[pts.length - 1];
  return '<svg class="dmhspark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><polyline points="' +
   pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ') +
   '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="' +
   last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="3.4" fill="currentColor"/></svg>';
 }
 function tarjeta(e) {
  const med = e.mediciones || [];
  const cls = ['dmhcard', e.estado === 'ok' ? '' : e.estado === 'desactualizada' ? 'stale' : 'err', e.id === 'pilar' ? 'main' : ''].join(' ').replace(/\s+/g, ' ').trim();
  const cab = '<div class="dmhhead"><h3>' + esc(e.nombre) + '</h3><span class="dmhriver">' + esc(e.rio) + '</span></div>';
  if (!med.length) {
   return '<article class="' + cls + '">' + cab + '<p class="dmhmsg">Todavía no hay mediciones guardadas para esta estación.</p>' +
    '<a class="link" href="' + esc(e.url) + '" target="_blank" rel="noopener">Ver en la DMH</a></article>';
  }
  const ult = med[0], hayLluvia = med.some(m => m.precip_mm !== undefined);
  const anio = anioActual();
  const conAnio = iso => Number(iso.slice(0, 4)) !== anio;
  let delta = '';
  if (med.length > 1 && e.estado !== 'desactualizada') {
   const c = cambio((ult.nivel_m - med[1].nivel_m) * 100);
   delta = '<span class="dmhdelta ' + c.cls + '" title="Respecto de la medición del ' + fecha(med[1].fecha, conAnio(med[1].fecha)) + '">' + c.txt + '</span>';
  }
  let aviso = '';
  if (e.estado === 'desactualizada') {
   aviso = '<p class="dmhmsg warn">Sin datos nuevos desde el ' + fecha(ult.fecha, true) + ' (' + hace(ult.fecha) + ').</p>';
  } else if (e.estado === 'error') {
   aviso = '<p class="dmhmsg warn">No se pudo consultar la DMH. Se muestran los últimos datos guardados.</p>';
  }
  const filas = med.map((m, i) => '<tr' + (i === 0 ? ' class="first"' : '') + '><td>' + fecha(m.fecha, conAnio(m.fecha)) + '</td><td>' + num(m.nivel_m) + ' m</td>' +
   (hayLluvia ? '<td>' + (m.precip_mm !== undefined ? String(m.precip_mm).replace('.', ',') + ' mm' : '–') + '</td>' : '') + '</tr>').join('');
  return '<article class="' + cls + '">' + cab +
   '<div class="dmhnow"><strong>' + num(ult.nivel_m) + ' <span>m</span></strong>' + delta + '</div>' +
   '<div class="dmhdate">' + fecha(ult.fecha, conAnio(ult.fecha)) + ' · ' + hace(ult.fecha) + '</div>' + aviso +
   spark(med.slice().reverse().map(m => m.nivel_m)) +
   '<table class="dmhlist"><caption>Últimas ' + med.length + ' mediciones</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Nivel</th>' + (hayLluvia ? '<th scope="col">Lluvia</th>' : '') + '</tr></thead><tbody>' + filas + '</tbody></table>' +
   '<a class="link" href="' + esc(e.url) + '" target="_blank" rel="noopener">Ver en la DMH</a></article>';
 }
 function dibujar(d) {
  grid.innerHTML = (d.estaciones || []).map(tarjeta).join('');
  grid.setAttribute('aria-busy', 'false');
  if (meta) {
   let t = 'Fuente: DMH.';
   if (d.actualizado) {
    const f = new Date(d.actualizado);
    t += ' Datos guardados el ' + f.toLocaleString('es-PY', {timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false}) + ' (hora de Paraguay).';
   }
   meta.textContent = t;
  }
 }
 function falla() {
  grid.setAttribute('aria-busy', 'false');
  if (!grid.children.length) grid.innerHTML = '<p class="dmhmsg warn">No se pudieron cargar los niveles. Consultá las estaciones directamente en la <a href="https://www.meteorologia.gov.py/nivel-rio/indexconvencional.php">página de la DMH</a>.</p>';
 }
 function cargar() {
  fetch(URL_DATOS, {cache: 'no-cache'}).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(dibujar).catch(falla);
 }
 cargar();
 setInterval(cargar, REFRESCO_MS);
})();
