'use strict';
/* Barra "Niveles medidos · DMH": una fila compacta con las 6 estaciones.
   Lee data/niveles_dmh.json (lo actualiza solo el workflow de GitHub cada hora). */
(function () {
 const URL_DATOS = 'data/niveles_dmh.json', REFRESCO_MS = 15 * 60 * 1000, TZ = 'America/Asuncion';
 const grid = document.getElementById('dmhGrid'), meta = document.getElementById('dmhMeta');
 if (!grid) return;
 const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
 const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
 const num = v => v.toFixed(2).replace('.', ',');
 const hoyISO = () => new Date().toLocaleDateString('en-CA', {timeZone: TZ});
 const dias = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
 const fecha = (iso, anio) => { const [y, m, d] = iso.split('-').map(Number); return d + ' ' + MES[m - 1] + (anio ? ' ' + y : ''); };
 const hace = iso => { const n = dias(iso, hoyISO()); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : 'hace ' + n + ' días'; };
 function spark(vals) {
  const w = 90, h = 24, p = 3;
  if (vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), rg = hi - lo || 1;
  const pts = vals.map((v, i) => [p + (w - 2 * p) * i / (vals.length - 1), h - p - (h - 2 * p) * (v - lo) / rg]);
  const u = pts[pts.length - 1];
  return '<svg class="dmhc-spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><polyline points="' + pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ') +
   '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="' + u[0].toFixed(1) + '" cy="' + u[1].toFixed(1) + '" r="2.6" fill="currentColor"/></svg>';
 }
 function tarjeta(e) {
  const med = e.mediciones || [];
  const cls = 'dmhc' + (e.id === 'pilar' ? ' main' : '') + (e.estado === 'desactualizada' ? ' stale' : e.estado === 'error' ? ' err' : '');
  const anio = Number(hoyISO().slice(0, 4)), conAnio = iso => Number(iso.slice(0, 4)) !== anio;
  if (!med.length) return '<a class="' + cls + '" href="' + esc(e.url) + '" target="_blank" rel="noopener"><span class="dmhc-n">' + esc(e.nombre) + '</span><span class="dmhc-f">Sin datos</span></a>';
  const u = med[0];
  let delta = '';
  if (med.length > 1 && e.estado !== 'desactualizada') {
   const cm = Math.round((u.nivel_m - med[1].nivel_m) * 100);
   delta = '<span class="dmhc-d ' + (cm > 0 ? 'up' : cm < 0 ? 'down' : 'flat') + '">' + (cm === 0 ? '=' : (cm > 0 ? '+' : '−') + Math.abs(cm) + ' cm') + '</span>';
  }
  const titulo = e.nombre + ' (' + e.rio + '). Últimas mediciones: ' + med.map(m => fecha(m.fecha, conAnio(m.fecha)) + ' ' + num(m.nivel_m) + ' m').join('; ') +
   (e.estado === 'error' ? '. No se pudo consultar la DMH; últimos datos guardados.' : '');
  const pie = e.estado === 'desactualizada' ? 'sin datos desde el ' + fecha(u.fecha, true) : fecha(u.fecha, conAnio(u.fecha)) + ' · ' + hace(u.fecha);
  return '<a class="' + cls + '" href="' + esc(e.url) + '" target="_blank" rel="noopener" title="' + esc(titulo) + '">' +
   '<span class="dmhc-n">' + esc(e.nombre) + '<small>' + esc(e.rio.replace('Río ', '')) + '</small></span>' +
   '<span class="dmhc-v"><strong>' + num(u.nivel_m) + '<small> m</small></strong>' + delta + '</span>' +
   spark(med.slice().reverse().map(m => m.nivel_m)) +
   '<span class="dmhc-f">' + pie + '</span></a>';
 }
 function dibujar(d) {
  grid.innerHTML = (d.estaciones || []).map(tarjeta).join('');
  grid.setAttribute('aria-busy', 'false');
  if (meta && d.actualizado) {
   meta.textContent = 'Fuente: DMH · actualizado ' + new Date(d.actualizado).toLocaleString('es-PY', {timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false}) + ' · tocá una estación para ver más';
  }
 }
 function falla() {
  grid.setAttribute('aria-busy', 'false');
  if (!grid.children.length) grid.innerHTML = '<p class="dmhmsg">No se pudieron cargar los niveles. Consultalos en la <a href="https://www.meteorologia.gov.py/nivel-rio/indexconvencional.php">página de la DMH</a>.</p>';
 }
 function cargar() {
  fetch(URL_DATOS, {cache: 'no-cache'}).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(dibujar).catch(falla);
 }
 cargar();
 setInterval(cargar, REFRESCO_MS);
})();
