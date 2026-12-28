/* Pestañas principales: «Nivel del río», «Inundación (radar)» y «Pronóstico de lluvias».
   - El encabezado queda fijo arriba.
   - #radar y #lluvias en la dirección abren esas pestañas (sirven para compartir el enlace).
   - Un enlace interno a una sección de otra pestaña cambia de pestaña y baja hasta esa sección.
   - Al cambiar de pestaña se avisa con el evento «vista» (los mapas lo usan para redibujarse). */
(() => {
 const tabs = [...document.querySelectorAll('.maintab')];
 const vistas = {};
 tabs.forEach(t => { vistas[t.dataset.vista] = document.getElementById('vista-' + t.dataset.vista); });
 const HASH = {nivel: '', radar: 'radar', lluvia: 'lluvias'};
 const head = document.querySelector('.sitehead');
 if (!tabs.length || Object.values(vistas).some(v => !v)) return;
 let actual = 'nivel';

 const alto = () => document.documentElement.style.setProperty('--hh', head.offsetHeight + 'px');
 alto();
 if ('ResizeObserver' in window) new ResizeObserver(alto).observe(head); else addEventListener('resize', alto);

 function mostrar(id, avisar = true) {
  if (!vistas[id]) return;
  const cambia = id !== actual;
  actual = id;
  for (const [k, v] of Object.entries(vistas)) v.hidden = k !== id;
  tabs.forEach(t => { const on = t.dataset.vista === id; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
  document.body.dataset.vista = id;
  if (avisar && cambia) dispatchEvent(new CustomEvent('vista', {detail: id}));
 }
 const vistaDe = el => el && Object.keys(vistas).find(k => vistas[k].contains(el));

 function irAlDestino(hash, suave) {
  const id = decodeURIComponent((hash || '').replace(/^#/, ''));
  if (!id) return false;
  const directa = Object.keys(HASH).find(k => HASH[k] && HASH[k] === id);
  if (directa) { mostrar(directa); return true; }
  if (id === 'nivel-del-rio') { mostrar('nivel'); return true; }
  const el = document.getElementById(id), v = vistaDe(el);
  if (!v) return false;
  mostrar(v);
  requestAnimationFrame(() => el.scrollIntoView({behavior: suave ? 'smooth' : 'auto', block: 'start'}));
  return true;
 }

 tabs.forEach((t, i) => {
  t.addEventListener('click', () => {
   const v = t.dataset.vista;
   mostrar(v);
   history.replaceState(null, '', HASH[v] ? '#' + HASH[v] : location.pathname + location.search);
   scrollTo({top: 0, behavior: 'auto'});
  });
  t.addEventListener('keydown', e => {
   const j = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : null;
   if (j == null) return;
   e.preventDefault(); tabs[j].focus(); tabs[j].click();
  });
 });

 document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || a.getAttribute('href').length < 2) return;
  const id = decodeURIComponent(a.getAttribute('href').slice(1));
  if (id === 'inicio') { e.preventDefault(); scrollTo({top: 0, behavior: 'smooth'}); return; }
  const directa = Object.keys(HASH).find(k => HASH[k] && HASH[k] === id);
  if (directa && directa !== actual) { e.preventDefault(); history.pushState(null, '', '#' + id); mostrar(directa); scrollTo({top: 0}); return; }
  const el = document.getElementById(id), v = vistaDe(el);
  if (v && v !== actual) { e.preventDefault(); history.pushState(null, '', '#' + id); irAlDestino('#' + id, true); }
 });
 addEventListener('hashchange', () => irAlDestino(location.hash, true));

 mostrar('nivel', false);
 if (location.hash) irAlDestino(location.hash, false);
})();
