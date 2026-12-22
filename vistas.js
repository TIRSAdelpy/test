/* Dos pestañas principales: «Nivel del río» y «Pronóstico de lluvias».
   - El encabezado queda fijo arriba.
   - #lluvias en la dirección abre la segunda pestaña (sirve para compartir el enlace).
   - Un enlace interno a una sección de la otra pestaña cambia de pestaña y baja hasta esa sección. */
(() => {
 const tabs = [...document.querySelectorAll('.maintab')];
 const vistas = {nivel: document.getElementById('vista-nivel'), lluvia: document.getElementById('vista-lluvia')};
 const head = document.querySelector('.sitehead');
 if (!tabs.length || !vistas.nivel || !vistas.lluvia) return;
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
  if (id === 'lluvias') { mostrar('lluvia'); return true; }
  if (id === 'nivel-del-rio') { mostrar('nivel'); return true; }
  const el = document.getElementById(id), v = vistaDe(el);
  if (!v) return false;
  mostrar(v);
  requestAnimationFrame(() => el.scrollIntoView({behavior: suave ? 'smooth' : 'auto', block: 'start'}));
  return true;
 }

 tabs.forEach((t, i) => {
  t.addEventListener('click', () => {
   mostrar(t.dataset.vista);
   history.replaceState(null, '', t.dataset.vista === 'lluvia' ? '#lluvias' : location.pathname + location.search);
   scrollTo({top: 0, behavior: 'auto'});
  });
  t.addEventListener('keydown', e => {
   const j = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : null;
   if (j == null) return;
   e.preventDefault(); tabs[j].focus(); tabs[j].click();
  });
 });

 // Enlaces internos: si apuntan a la otra pestaña, primero la abre
 document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || a.getAttribute('href').length < 2) return;
  const id = decodeURIComponent(a.getAttribute('href').slice(1));
  if (id === 'inicio') { e.preventDefault(); scrollTo({top: 0, behavior: 'smooth'}); return; }
  const el = document.getElementById(id), v = vistaDe(el);
  if (v && v !== actual) { e.preventDefault(); history.pushState(null, '', '#' + id); irAlDestino('#' + id, true); }
 });
 addEventListener('hashchange', () => irAlDestino(location.hash, true));

 mostrar('nivel', false);
 if (location.hash) irAlDestino(location.hash, false);
})();
