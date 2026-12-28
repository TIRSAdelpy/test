'use strict';
/* Utilidades mínimas para dibujar gráficos SVG (las usan nivel.js y radar.js). */
window.GRAF = (() => {
 const NS = 'http://www.w3.org/2000/svg';
 const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
 const el = (tag, at = {}, padre) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(at)) if (v != null) e.setAttribute(k, v);
  if (padre) padre.appendChild(e);
  return e;
 };
 const lienzo = svg => {
  const w = Math.max(280, svg.clientWidth || svg.parentNode.clientWidth || 600);
  const h = Math.max(180, svg.clientHeight || svg.parentNode.clientHeight || 260);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.replaceChildren();
  return {w, h};
 };
 const escala = (d0, d1, r0, r1) => { const k = (r1 - r0) / ((d1 - d0) || 1); const f = v => r0 + (v - d0) * k; f.inv = p => d0 + (p - r0) / k; return f; };
 function ticks(a, b, n = 5) {
  const paso0 = (b - a) / Math.max(1, n), p = 10 ** Math.floor(Math.log10(paso0 || 1)), r = paso0 / p;
  const paso = (r > 5 ? 10 : r > 2 ? 5 : r > 1 ? 2 : 1) * p, out = [];
  for (let v = Math.ceil(a / paso) * paso; v <= b + paso * 1e-9; v += paso) out.push(+v.toFixed(10));
  return out;
 }
 const linea = pts => {
  let d = '', abierto = false;
  for (const p of pts) {
   if (!p || !Number.isFinite(p[1])) { abierto = false; continue; }
   d += (abierto ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1); abierto = true;
  }
  return d;
 };
 const area = (sup, inf) => sup.length ? 'M' + sup.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + 'L' +
  inf.slice().reverse().map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + 'Z' : '';
 const iso2ms = iso => Date.parse(iso.slice(0, 10) + 'T12:00:00Z');
 const ms2iso = ms => new Date(ms).toISOString().slice(0, 10);
 const sumar = (iso, n) => ms2iso(iso2ms(iso) + n * 864e5);
 const fecha = (iso, anio) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return d + ' ' + MES[m - 1] + (anio ? ' ' + y : ''); };
 const m2 = v => v == null || !Number.isFinite(v) ? '–' : v.toFixed(2).replace('.', ',');
 const n1 = v => v == null || !Number.isFinite(v) ? '–' : v.toFixed(1).replace('.', ',');
 /* Tooltip: busca el punto más cercano en x al puntero. puntos = [{x, y, html}] */
 function tooltip(svg, tip, puntos, alElegir) {
  const marca = el('circle', {r: 5, class: 'g-marca', visibility: 'hidden'}, svg);
  const mover = ev => {
   if (!puntos.length) return;
   const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
   const px = (ev.clientX - r.left) * vb.width / r.width;
   let mejor = puntos[0];
   for (const p of puntos) if (Math.abs(p.x - px) < Math.abs(mejor.x - px)) mejor = p;
   marca.setAttribute('cx', mejor.x); marca.setAttribute('cy', mejor.y); marca.setAttribute('visibility', 'visible');
   tip.innerHTML = mejor.html; tip.hidden = false;
   const sx = r.width / vb.width, tw = tip.offsetWidth;
   let left = mejor.x * sx - tw / 2; left = Math.max(0, Math.min(r.width - tw, left));
   tip.style.left = left + 'px'; tip.style.top = Math.max(0, mejor.y * sx - tip.offsetHeight - 12) + 'px';
   svg._actual = mejor;
  };
  svg.onpointermove = mover; svg.onpointerdown = mover;
  svg.onpointerleave = () => { tip.hidden = true; marca.setAttribute('visibility', 'hidden'); };
  svg.onclick = () => { if (alElegir && svg._actual) alElegir(svg._actual); };
 }
 /* Redibuja al cambiar el tamaño del contenedor. */
 function alCambiarTamano(svg, f) {
  let w = 0;
  const ro = new ResizeObserver(() => { const nw = svg.clientWidth; if (nw && Math.abs(nw - w) > 4) { w = nw; f(); } });
  ro.observe(svg);
 }
 const hoyPY = () => new Date().toLocaleDateString('en-CA', {timeZone: 'America/Asuncion'});
 const traer = p => window.DATOS ? DATOS.fetch(p, {cache: 'no-cache'}) : fetch(p, {cache: 'no-cache'});
 return {el, lienzo, escala, ticks, linea, area, iso2ms, ms2iso, sumar, fecha, m2, n1, tooltip, alCambiarTamano, hoyPY, traer, MES};
})();
