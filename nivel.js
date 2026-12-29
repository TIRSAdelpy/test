'use strict';
/* Pestaña «Nivel del río»: portada, contexto histórico, previsión, control de calidad,
   gráfico de evolución y comparación con crecidas anteriores.
   Datos (los actualiza el workflow diario):
     data/niveles_dmh.json        últimas lecturas de la DMH
     data/pronostico_alberdi.json previsión P10/P50/P90, verificación y récord
     data/historial_dmh.csv       todas las lecturas desde el 22/12/2026
     data/crecidas_alberdi.json   crecidas históricas alineadas (fijo) */
(() => {
 const G = window.GRAF;
 const $ = id => document.getElementById(id);
 const REFRESCO_MS = 15 * 60 * 1000;
 const RECORD_DEF = {nivel_m: 10.14, fecha: '1992-06-10'};
 let P = null, N = null, C = null, NIV = {}, periodo = 14, A = [], plazo = 1;
 const ocultos = new Set();

 const json = p => G.traer(p).then(r => r.ok ? r.json() : null).catch(() => null);
 const texto = p => G.traer(p).then(r => r.ok ? r.text() : '').catch(() => '');

 /* ---------- niveles: une todo lo disponible en un mapa fecha → nivel ---------- */
 function armarNiveles(csv) {
  const m = {};
  if (C) { const a = C.eventos.find(e => e.nombre.startsWith('2026')); if (a) a.niveles.forEach((v, i) => { if (v != null) m[G.sumar(a.inicio, i)] = v; }); }
  csv.split(/\r?\n/).slice(1).forEach(l => { const c = l.split(','); if (c[1] === 'alberdi' && c[3]) m[c[0]] = +c[3]; });
  if (P) P.observaciones.forEach((v, i) => { if (v != null) m[G.sumar(P.inicio_observaciones, i)] = v; });
  const e = N && (N.estaciones || []).find(s => s.id === 'alberdi');
  if (e) (e.mediciones || []).forEach(x => { m[x.fecha] = x.nivel_m; });
  NIV = m;
 }
 const ultima = () => Object.keys(NIV).sort().pop();

 /* ---------- portada ---------- */
 function portada() {
  const u = ultima();
  if (!u) return;
  const v = NIV[u];
  $('readingDate').textContent = G.fecha(u, true);
  $('readingDate').setAttribute('datetime', u);
  $('readingLevel').innerHTML = G.m2(v) + ' <span>m</span>';
  const a = NIV[G.sumar(u, -1)], s = NIV[G.sumar(u, -7)];
  $('readingDayChange').textContent = a == null ? '–' : (v >= a ? '+' : '−') + Math.abs(Math.round((v - a) * 100)) + ' cm';
  $('readingWeekChange').textContent = s == null ? '–' : (v >= s ? '+' : '−') + G.m2(Math.abs(v - s)) + ' m';
  const st = $('readingStatus'), hoy = G.hoyPY();
  if (u < hoy) { st.hidden = false; st.textContent = u === G.sumar(hoy, -1) ? 'La DMH todavía no publicó la lectura de hoy. Se muestra la de ayer.' : 'Última lectura disponible: ' + G.fecha(u, true) + '.'; }
  else st.hidden = true;
  contexto(u, v);
 }

 function contexto(u, v) {
  const r = (P && P.record) || RECORD_DEF;
  const act = C && C.eventos.find(e => e.nombre.startsWith('2026'));
  const previas = C ? C.eventos.filter(e => !e.nombre.startsWith('2026')) : [];
  let h = '<dl class="al-dl">';
  h += '<div><dt>Máximo previo de la serie</dt><dd><b>' + G.m2(r.nivel_m) + ' m</b> · ' + G.fecha(r.fecha, true) + '</dd></div>';
  h += '<div><dt>Nivel actual frente a ese máximo</dt><dd><b class="' + (v > r.nivel_m ? 'al-sube' : '') + '">' + (v >= r.nivel_m ? '+' : '−') + Math.abs(Math.round((v - r.nivel_m) * 100)) + ' cm</b></dd></div>';
  if (act && u >= act.cruce) {
   const dias = Math.round((G.iso2ms(u) - G.iso2ms(act.cruce)) / 864e5);
   const rangos = previas.map(e => Math.round((G.iso2ms(e.fecha_pico) - G.iso2ms(e.cruce)) / 864e5));
   h += '<div><dt>Días desde que pasó los 7 m</dt><dd><b>' + dias + '</b> (desde el ' + G.fecha(act.cruce) + ')</dd></div>';
   if (rangos.length) h += '<div><dt>En crecidas anteriores, del cruce de 7 m al pico</dt><dd>' + Math.min(...rangos) + ' a ' + Math.max(...rangos) + ' días</dd></div>';
  }
  h += '</dl>';
  $('contextoCuerpo').innerHTML = h;
  const av = $('avisoRecord');
  if (v > r.nivel_m) {
   av.hidden = false;
   av.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#info"/></svg><span><b>Nivel récord en la serie disponible (1988–2026).</b> Alberdi marca ' + G.m2(v) + ' m, por encima del máximo de ' + G.m2(r.nivel_m) + ' m de ' + r.fecha.slice(0, 4) + '. La previsión trabaja fuera de lo que el modelo vio antes: tomala como orientación, con margen hacia arriba.</span>';
  } else if (P && P.record && P.record.supera_p50) {
   av.hidden = false;
   av.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#info"/></svg><span><b>La previsión supera el máximo de la serie</b> (' + G.m2(r.nivel_m) + ' m, ' + r.fecha.slice(0, 4) + '). En niveles nunca registrados el modelo extrapola.</span>';
  } else av.hidden = true;
 }

 /* ---------- previsión ---------- */
 function validar(p) {
  return p && p.version === 1 && Array.isArray(p.prevision) && p.prevision.length === 7 &&
   Array.isArray(p.observaciones) && p.observaciones.length === 31 && p.prevision.every(d => d.p10 <= d.p50 && d.p50 <= d.p90);
 }
 function tablas() {
  if (!P) return;
  const fila = d => '<tr><th scope="row">' + G.fecha(d.fecha) + '</th><td>' + G.m2(d.p10) + '</td><td class="p50">' + G.m2(d.p50) + '</td><td>' + G.m2(d.p90) + '</td></tr>';
  $('forecastShort').tBodies[0].innerHTML = P.prevision.slice(0, 3).map(fila).join('');
  $('forecastLong').tBodies[0].innerHTML = P.prevision.slice(3).map(fila).join('');
  const pv = P.prevision;
  $('forecastTitle').textContent = 'Previsión del ' + G.fecha(pv[0].fecha) + ' al ' + G.fecha(pv[2].fecha);
  $('forecastLongTitle').textContent = 'Proyección exploratoria del ' + G.fecha(pv[3].fecha) + ' al ' + G.fecha(pv[6].fecha);
  const base = P.observaciones[30];
  $('forecastIssue').innerHTML = 'Emitida el ' + G.fecha(P.emision || P.corte, true) + ' con la lectura del ' + G.fecha(P.corte) + ' (<b>' + G.m2(base) + ' m</b>).' +
   (P.rezago_estaciones_dias ? ' Asunción y Pilar se tomaron con un día de rezago porque faltaba su lectura.' : '');
  const fuera = [...new Set(pv.flatMap(d => d.fuera_del_ajuste || []))];
  const nota = $('forecastLongNote');
  nota.hidden = !fuera.length;
  if (fuera.length) nota.textContent = 'El cambio reciente de ' + fuera.join(', ') + ' queda fuera del rango que el modelo vio antes: la estimación extrapola.';
  $('archiveVerification').innerHTML = 'Al ' + G.fecha(pv[6].fecha) + ': entre <b>' + G.m2(pv[6].p10) + '</b> y <b>' + G.m2(pv[6].p90) + ' m</b>, con <b>' + G.m2(pv[6].p50) + ' m</b> como estimación central.';

 }
 /* ---------- seguimiento: previsto vs. medido ---------- */
 function leerArchivo(csv) {
  const l = (csv || '').trim().split(/\r?\n/), cab = (l.shift() || '').split(',');
  A = l.map(x => { const c = x.split(','), o = {}; cab.forEach((k, i) => o[k] = c[i]); return o; })
   .filter(r => r.fecha_prevista && r.p50).map(r => ({...r, plazo: +r.plazo_dias, p10: +r.p10, p50: +r.p50, p90: +r.p90}));
 }
 const cm = v => (v > 0 ? '+' : v < 0 ? '−' : '') + G.n1(Math.abs(v)) + ' cm';
 function verificacion() {
  const ref = ((P && P.referencia_historica) || {}).error_medio_cm || [];
  if (ref.length === 7) $('metodoErrores').textContent = G.n1(ref[0]) + ' cm a 1 día, ' + G.n1(ref[2]) + ' cm a 3 días y ' + G.n1(ref[6]) + ' cm a 7 días';
  const u = ultima();
  const filas = A.filter(r => r.plazo === plazo);
  const por = {}; filas.forEach(r => { por[r.fecha_prevista] = r; });
  const tb = $('verTabla').tBodies[0];
  $('verEmitido').textContent = plazo === 1 ? 'emitido el día anterior' : 'emitido ' + plazo + ' días antes';
  if (!filas.length || !u) {
   tb.innerHTML = '<tr><td colspan="6" class="al-gris2">El registro empieza a llenarse con la próxima previsión.</td></tr>';
   $('verResumen').innerHTML = ''; G.lienzo($('chartError')); return;
  }
  // fila pendiente: el próximo día que todavía no midió la DMH
  const prox = G.sumar(u, 1), pend = por[prox];
  let h = pend ? '<tr class="al-pend"><th scope="row">' + G.fecha(prox) + '</th><td class="p50">' + G.m2(pend.p50) + ' m</td><td>' + G.m2(pend.p10) + ' – ' + G.m2(pend.p90) + '</td><td colspan="3">Esperando la medición de la DMH</td></tr>' : '';
  const medidos = [];
  for (let d = u, k = 0; k < 60 && medidos.length < 30; d = G.sumar(d, -1), k++) {
   const r = por[d];
   if (r && NIV[d] != null) medidos.push({d, r, m: NIV[d], e: (NIV[d] - r.p50) * 100, ok: NIV[d] >= r.p10 - 1e-9 && NIV[d] <= r.p90 + 1e-9});
  }
  const ult7 = medidos.slice(0, 7);
  h += ult7.map(x => {
   const rec = x.r.origen === 'reconstruida';
   return '<tr><th scope="row">' + G.fecha(x.d) + (rec ? '<sup title="Recalculada">*</sup>' : '') + '</th><td class="p50">' + G.m2(x.r.p50) + ' m</td><td>' + G.m2(x.r.p10) + ' – ' + G.m2(x.r.p90) +
    '</td><td><b>' + G.m2(x.m) + ' m</b></td><td class="' + (Math.abs(x.e) > 1.5 * (ref[plazo - 1] || 99) ? 'al-malo' : '') + '">' + cm(x.e) + '</td><td>' + (x.ok ? '<span class="al-si">Sí</span>' : '<span class="al-no">No</span>') + '</td></tr>';
  }).join('');
  tb.innerHTML = h || '<tr><td colspan="6" class="al-gris2">Todavía no hay mediciones para comparar con este plazo.</td></tr>';
  $('verNotaRec').textContent = medidos.some(x => x.r.origen === 'reconstruida') ? '* Recalculada: el registro empezó el 29/12/2026; las previsiones anteriores se recalcularon con los mismos datos que había ese día. Las barras recalculadas se ven más claras.' : '';
  if (ult7.length) {
   const mae = ult7.reduce((a, x) => a + Math.abs(x.e), 0) / ult7.length;
   const ses = ult7.reduce((a, x) => a + x.e, 0) / ult7.length;
   const dentro = ult7.filter(x => x.ok).length, r0 = ref[plazo - 1];
   $('verResumen').innerHTML =
    '<div class="al-kpi"><span>Error medio · últimos ' + ult7.length + ' días</span><strong>' + G.n1(mae) + ' cm</strong><small>' + (r0 ? 'en crecidas anteriores: ' + G.n1(r0) + ' cm' : '') + '</small></div>' +
    '<div class="al-kpi"><span>Tendencia del error</span><strong>' + cm(ses) + '</strong><small>' + (Math.abs(ses) < 1 ? 'sin sesgo claro' : ses > 0 ? 'el río viene subiendo más de lo previsto' : 'el río viene subiendo menos de lo previsto') + '</small></div>' +
    '<div class="al-kpi"><span>Dentro del rango P10–P90</span><strong>' + dentro + ' de ' + ult7.length + '</strong><small>lo esperable es 8 de cada 10</small></div>';
  } else $('verResumen').innerHTML = '';
  graficoError(medidos.slice().reverse(), ref[plazo - 1]);
 }
 function graficoError(xs, r0) {
  const svg = $('chartError'), tip = $('tipError');
  const {w, h} = G.lienzo(svg);
  if (!xs.length) return;
  const m = {l: 50, r: 10, t: 10, b: 24};
  const lim = Math.max(5, Math.ceil(Math.max(r0 || 0, ...xs.map(x => Math.abs(x.e))) * 1.15 / 5) * 5);
  const y = G.escala(-lim, lim, h - m.b, m.t);
  const paso = (w - m.l - m.r) / xs.length, bw = Math.max(3, Math.min(22, paso * .62));
  const g = G.el('g', {}, svg);
  if (r0) G.el('rect', {x: m.l, y: y(r0), width: w - m.l - m.r, height: y(-r0) - y(r0), class: 'g-banda-ref'}, g);
  G.ticks(-lim, lim, 4).forEach(t => { G.el('line', {x1: m.l, x2: w - m.r, y1: y(t), y2: y(t), class: t === 0 ? 'g-cero2' : 'g-rej'}, g); G.el('text', {x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'g-et'}, g).textContent = (t > 0 ? '+' : '') + t + ' cm'; });
  const puntos = [];
  const cada = Math.ceil(xs.length / Math.max(3, Math.floor((w - m.l) / 60)));
  xs.forEach((x, i) => {
   const cx = m.l + paso * (i + .5), y0 = y(0), y1 = y(x.e);
   G.el('rect', {x: cx - bw / 2, y: Math.min(y0, y1), width: bw, height: Math.max(1, Math.abs(y1 - y0)), rx: 2, class: x.e >= 0 ? 'g-err-pos' : 'g-err-neg', opacity: x.r.origen === 'reconstruida' ? .55 : 1}, svg);
   if (i % cada === 0 || i === xs.length - 1) G.el('text', {x: cx, y: h - 6, 'text-anchor': 'middle', class: 'g-et'}, g).textContent = G.fecha(x.d);
   puntos.push({x: cx, y: y1, html: '<b>' + G.fecha(x.d, true) + '</b><span>Previsto ' + G.m2(x.r.p50) + ' m · medido ' + G.m2(x.m) + ' m</span><span>Diferencia ' + cm(x.e) + '</span>' + (x.r.origen === 'reconstruida' ? '<span>(recalculada)</span>' : '')});
  });
  G.tooltip(svg, tip, puntos);
 }

 /* ---------- gráfico de evolución ---------- */
 function evolucion() {
  const svg = $('chart'), tip = $('tip');
  const u = P ? P.corte : ultima();
  if (!u) return;
  const {w, h} = G.lienzo(svg);
  const dObs = periodo === 0 ? 7 : periodo;
  const ini = G.sumar(u, -dObs + 1), pv = P ? P.prevision : [];
  const fin = pv.length ? pv[pv.length - 1].fecha : u;
  const fechas = []; for (let d = ini; d <= fin; d = G.sumar(d, 1)) fechas.push(d);
  const obs = fechas.filter(d => d <= u && NIV[d] != null).map(d => [d, NIV[d]]);
  const rec = (P && P.record) ? P.record.nivel_m : RECORD_DEF.nivel_m;
  const vals = obs.map(o => o[1]).concat(pv.flatMap(d => [d.p10, d.p90]));
  let lo = Math.min(...vals), hi = Math.max(...vals, rec);
  const pad = (hi - lo) * .08 || .2; lo -= pad; hi += pad;
  const m = {l: 44, r: 58, t: 14, b: 26};
  const x = G.escala(G.iso2ms(ini), G.iso2ms(fin), m.l, w - m.r), y = G.escala(lo, hi, h - m.b, m.t);
  const X = d => x(G.iso2ms(d));
  const g = G.el('g', {class: 'g-ejes'}, svg);
  G.ticks(lo, hi, 5).forEach(t => {
   G.el('line', {x1: m.l, x2: w - m.r, y1: y(t), y2: y(t), class: 'g-rej'}, g);
   G.el('text', {x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'g-et'}, g).textContent = G.m2(t);
  });
  const cada = Math.ceil(fechas.length / Math.max(3, Math.floor((w - m.l - m.r) / 62)));
  fechas.forEach((d, i) => { if (i % cada === 0) G.el('text', {x: X(d), y: h - 6, 'text-anchor': 'middle', class: 'g-et'}, g).textContent = G.fecha(d); });
  // máximo previo
  G.el('line', {x1: m.l, x2: w - m.r, y1: y(rec), y2: y(rec), class: 'g-record'}, svg);
  G.el('text', {x: w - m.r + 4, y: y(rec) + 4, class: 'g-et g-record-t'}, svg).textContent = G.m2(rec) + ' (1992)';
  if (pv.length) {
   const base = [u, NIV[u]];
   const sup = [[X(u), y(base[1])], ...pv.map(d => [X(d.fecha), y(d.p90)])];
   const inf = [[X(u), y(base[1])], ...pv.map(d => [X(d.fecha), y(d.p10)])];
   G.el('path', {d: G.area(sup, inf), class: 'g-franja'}, svg);
   G.el('path', {d: G.linea([[X(u), y(base[1])], ...pv.slice(0, 3).map(d => [X(d.fecha), y(d.p50)])]), class: 'g-p50'}, svg);
   G.el('path', {d: G.linea(pv.slice(2).map(d => [X(d.fecha), y(d.p50)])), class: 'g-p50 g-p50-exp'}, svg);
   const z = pv[pv.length - 1];
   G.el('text', {x: X(z.fecha) + 5, y: y(z.p50) + 4, class: 'g-et g-fin'}, svg).textContent = G.m2(z.p50);
  }
  G.el('path', {d: G.linea(obs.map(o => [X(o[0]), y(o[1])])), class: 'g-obs'}, svg);
  obs.forEach(o => G.el('circle', {cx: X(o[0]), cy: y(o[1]), r: 2.6, class: 'g-obs-p'}, svg));
  const puntos = obs.map(o => ({x: X(o[0]), y: y(o[1]), html: '<b>' + G.fecha(o[0], true) + '</b><span>' + G.m2(o[1]) + ' m · observado</span>'}))
   .concat(pv.map(d => ({x: X(d.fecha), y: y(d.p50), html: '<b>' + G.fecha(d.fecha, true) + '</b><span>P50 ' + G.m2(d.p50) + ' m</span><span class="tip-percentiles">P10 ' + G.m2(d.p10) + ' · P90 ' + G.m2(d.p90) + '</span>'})));
  G.tooltip(svg, tip, puntos);
  $('dates').textContent = G.fecha(ini) + ' al ' + G.fecha(fin, true);
 }

 /* ---------- crecidas anteriores ---------- */
 const COLORES = {'1992': '#715191', '1998': '#3f8f6b', '2014': '#b07d1e', '2015–16': '#4d7fb3', '2019': '#a8506a'};
 function chips() {
  if (!C) return;
  $('crecidasChips').innerHTML = C.eventos.filter(e => !e.nombre.startsWith('2026')).map(e =>
   '<button type="button" data-ev="' + e.nombre + '" aria-pressed="' + !ocultos.has(e.nombre) + '" style="--c:' + COLORES[e.nombre] + '"><i></i>' + e.nombre + ' · pico ' + G.m2(e.pico_m) + ' m</button>').join('');
  $('crecidasChips').querySelectorAll('button').forEach(b => b.onclick = () => {
   const n = b.dataset.ev; ocultos.has(n) ? ocultos.delete(n) : ocultos.add(n); chips(); crecidas();
  });
 }
 function crecidas() {
  if (!C) return;
  const svg = $('chartCrecidas'), tip = $('tipCrecidas');
  const {w, h} = G.lienzo(svg);
  const act = C.eventos.find(e => e.nombre.startsWith('2026'));
  const series = C.eventos.filter(e => e !== act && !ocultos.has(e.nombre)).map(e => ({e, pts: e.niveles.map((v, i) => [i - 30, v])}));
  // crecida actual con las lecturas nuevas
  const u = ultima(), pa = [];
  if (act && u) for (let d = G.sumar(act.cruce, -30); d <= u; d = G.sumar(d, 1)) pa.push([Math.round((G.iso2ms(d) - G.iso2ms(act.cruce)) / 864e5), NIV[d] ?? null]);
  const diasAct = pa.length ? pa[pa.length - 1][0] : 0;
  const xmax = Math.max(90, diasAct + 20), xmin = -20;
  const todos = series.flatMap(s => s.pts.filter(p => p[0] >= xmin && p[0] <= xmax && p[1] != null).map(p => p[1])).concat(pa.filter(p => p[1] != null && p[0] >= xmin).map(p => p[1]));
  const lo = Math.floor(Math.min(...todos, 6)), hi = Math.ceil(Math.max(...todos) * 2 + .3) / 2;
  const m = {l: 40, r: 14, t: 12, b: 30};
  const x = G.escala(xmin, xmax, m.l, w - m.r), y = G.escala(lo, hi, h - m.b, m.t);
  const g = G.el('g', {}, svg);
  G.ticks(lo, hi, 5).forEach(t => { G.el('line', {x1: m.l, x2: w - m.r, y1: y(t), y2: y(t), class: 'g-rej'}, g); G.el('text', {x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'g-et'}, g).textContent = t.toFixed(t % 1 ? 1 : 0).replace('.', ','); });
  G.ticks(xmin, xmax, 7).forEach(t => G.el('text', {x: x(t), y: h - 12, 'text-anchor': 'middle', class: 'g-et'}, g).textContent = t === 0 ? 'día 0' : (t > 0 ? '+' : '') + t);
  G.el('text', {x: w - m.r, y: h - 1, 'text-anchor': 'end', class: 'g-et'}, g).textContent = 'días desde que pasó los 7 m';
  G.el('line', {x1: x(0), x2: x(0), y1: m.t, y2: h - m.b, class: 'g-cero'}, g);
  const puntos = [];
  series.forEach(s => {
   const pts = s.pts.filter(p => p[0] >= xmin && p[0] <= xmax);
   G.el('path', {d: G.linea(pts.map(p => [x(p[0]), p[1] == null ? NaN : y(p[1])])), class: 'g-ev', stroke: COLORES[s.e.nombre]}, svg);
  });
  if (pa.length) {
   G.el('path', {d: G.linea(pa.filter(p => p[0] >= xmin).map(p => [x(p[0]), p[1] == null ? NaN : y(p[1])])), class: 'g-ev g-ev-act'}, svg);
   const z = pa.filter(p => p[1] != null).pop();
   if (z) { G.el('circle', {cx: x(z[0]), cy: y(z[1]), r: 4.5, class: 'g-ev-fin'}, svg); G.el('text', {x: x(z[0]) + 7, y: y(z[1]) - 6, class: 'g-et g-ev-t'}, svg).textContent = '2026: ' + G.m2(z[1]) + ' m'; }
  }
  for (let d = xmin; d <= xmax; d++) {
   const filas = series.map(s => { const p = s.pts.find(q => q[0] === d); return p && p[1] != null ? '<span style="color:' + COLORES[s.e.nombre] + '">' + s.e.nombre + ': ' + G.m2(p[1]) + ' m</span>' : ''; }).join('');
   const a = pa.find(q => q[0] === d);
   const yy = a && a[1] != null ? y(a[1]) : y(lo + (hi - lo) / 2);
   puntos.push({x: x(d), y: yy, html: '<b>Día ' + (d > 0 ? '+' : '') + d + '</b>' + (a && a[1] != null ? '<span>2026: ' + G.m2(a[1]) + ' m</span>' : '') + filas});
  }
  G.tooltip(svg, tip, puntos);
  if (act && pa.length) {
   const z = pa.filter(p => p[1] != null).pop();
   const antes = series.map(s => { const p = s.pts.find(q => q[0] === z[0]); return p && p[1] != null ? p[1] : null; }).filter(v => v != null);
   $('crecidasTexto').innerHTML = z ? 'A los <b>' + z[0] + ' días</b> de pasar los 7 m, esta crecida está en <b>' + G.m2(z[1]) + ' m</b>' +
    (antes.length ? '; las anteriores, en el mismo momento, estaban entre ' + G.m2(Math.min(...antes)) + ' y ' + G.m2(Math.max(...antes)) + ' m.' : '.') : '';
  }
 }

 /* ---------- botones y carga ---------- */
 document.querySelectorAll('#verificacion [data-plazo]').forEach(b => b.onclick = () => {
  plazo = +b.dataset.plazo;
  document.querySelectorAll('#verificacion [data-plazo]').forEach(o => o.setAttribute('aria-pressed', o === b));
  verificacion();
 });
 document.querySelectorAll('#evolucion [data-period]').forEach(b => b.onclick = () => {
  periodo = +b.dataset.period;
  document.querySelectorAll('#evolucion [data-period]').forEach(o => o.setAttribute('aria-pressed', o === b));
  evolucion();
 });
 $('share').onclick = async () => {
  const datos = {title: 'Río Paraguay en Alberdi', text: 'Nivel, previsión e inundación en Alberdi', url: location.href.split('#')[0]};
  try { if (navigator.share) { await navigator.share(datos); return; } } catch (e) { return; }
  try { await navigator.clipboard.writeText(datos.url); avisar('Enlace copiado'); } catch (e) { avisar(datos.url); }
 };
 function avisar(t) { const n = $('notice'); n.textContent = t; n.hidden = false; clearTimeout(avisar.t); avisar.t = setTimeout(() => n.hidden = true, 2600); }

 function todo() { portada(); tablas(); verificacion(); evolucion(); crecidas(); }
 function cargar() {
  Promise.all([json('data/pronostico_alberdi.json'), json('data/niveles_dmh.json'), C ? Promise.resolve(C) : json('data/crecidas_alberdi.json'), texto('data/historial_dmh.csv'), texto('data/archivo_previsiones.csv')])
   .then(([p, n, c, csv, arch]) => {
    leerArchivo(arch);
    if (validar(p)) P = p;
    N = n || N; if (c && !C) { C = c; chips(); }
    armarNiveles(csv);
    todo();
   });
 }
 G.alCambiarTamano($('chart'), evolucion);
 G.alCambiarTamano($('chartCrecidas'), crecidas);
 G.alCambiarTamano($('chartError'), verificacion);
 addEventListener('vista', e => { if (e.detail === 'nivel') requestAnimationFrame(() => { evolucion(); crecidas(); verificacion(); }); });
 cargar();
 setInterval(cargar, REFRESCO_MS);
})();
