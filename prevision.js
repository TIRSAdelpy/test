/* Previsión del nivel: dibuja la barra P10–P90 (con el punto P50) de cada fecha,
   en una misma escala para las tres tablas. Se redibuja cuando app.js actualiza los datos. */
(() => {
 const box = document.getElementById('prevision');
 if (!box) return;
 const num = s => parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
 const fmt = v => v.toFixed(1).replace('.', ',');
 let pend = false;

 function dibujar() {
  pend = false;
  obs.disconnect();
  try { pintar(); } finally { observar(); }
 }

 function pintar() {
  const tablas = [...box.querySelectorAll('table.fcv-table')];
  const filas = [];
  tablas.forEach(t => t.querySelectorAll('tbody tr:not(.fcv-axis)').forEach(tr => {
   const td = tr.querySelectorAll('td:not(.fcv-bar)');
   if (td.length < 3) return;
   const v = [num(td[0].textContent), num(td[1].textContent), num(td[2].textContent)];
   if (v.every(Number.isFinite)) filas.push({tr, v});
  }));
  if (!filas.length) return;
  const lo = Math.floor((Math.min(...filas.map(f => f.v[0])) - .05) * 2) / 2;
  const hi = Math.ceil((Math.max(...filas.map(f => f.v[2])) + .05) * 2) / 2;
  const x = v => ((v - lo) / (hi - lo) * 100).toFixed(2) + '%';
  filas.forEach(({tr, v}) => {
   let c = tr.querySelector('td.fcv-bar');
   if (!c) { c = document.createElement('td'); c.className = 'fcv-bar'; c.setAttribute('aria-hidden', 'true'); tr.appendChild(c); }
   c.innerHTML = '<span class="fcv-track"><span class="fcv-range" style="left:' + x(v[0]) + ';width:calc(' + x(v[2]) + ' - ' + x(v[0]) + ')"></span><span class="fcv-dot" style="left:' + x(v[1]) + '"></span></span>';
  });
  // Eje con marcas cada 0,5 m debajo de la última tabla
  box.querySelectorAll('tr.fcv-axis').forEach(r => r.remove());
  const ult = tablas[tablas.length - 1].querySelector('tbody');
  let marcas = '';
  for (let v = lo; v <= hi + 1e-9; v += .5) marcas += '<span class="fcv-tick" style="left:' + x(v) + '">' + fmt(v) + ' m</span>';
  ult.insertAdjacentHTML('beforeend', '<tr class="fcv-axis" aria-hidden="true"><td></td><td></td><td></td><td></td><td class="fcv-bar"><span class="fcv-track">' + marcas + '</span></td></tr>');
 }

 const pedir = () => { if (!pend) { pend = true; requestAnimationFrame(dibujar); } };
 const obs = new MutationObserver(pedir);
 const observar = () => box.querySelectorAll('table.fcv-table tbody').forEach(tb => obs.observe(tb, {childList: true}));
 observar();
 pedir();
})();
