/* Datos automáticos: se leen directo del repositorio de GitHub.
   Los commits que hacen los workflows (con GITHUB_TOKEN) no vuelven a publicar GitHub Pages,
   así que la copia del sitio puede quedar vieja. raw.githubusercontent.com siempre tiene
   la última versión de la rama main (con unos minutos de caché).
   El usuario y el repositorio se deducen de la dirección (usuario.github.io/repositorio).
   Si la lectura directa falla, o si la página se abre en otro lugar, se usa el archivo del sitio. */
(() => {
 const RAMA = 'main';
 const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
 const repo = location.pathname.split('/').filter(Boolean)[0];
 let base = '';
 if (m && repo && !/\.html?$/i.test(repo)) {
  const usuario = m[1].toLowerCase() === 'tirsadelpy' ? 'TIRSAdelpy' : m[1];
  base = 'https://raw.githubusercontent.com/' + usuario + '/' + repo + '/' + RAMA + '/';
 }
 const limpia = p => String(p).replace(/^\.?\//, '');
 window.DATOS = {
  base,
  url: p => base ? base + limpia(p) : p,
  fetch(p, o) {
   const sitio = () => fetch(p, o);
   if (!base) return sitio();
   return fetch(base + limpia(p), o).then(r => r.ok ? r : sitio()).catch(sitio);
  },
  imagen(img, p, q = '') {
   if (!base) { img.src = p + q; return; }
   const mal = img.onerror;
   let otra = false;
   img.crossOrigin = 'anonymous';
   img.onerror = e => {
    if (otra) { if (mal) mal(e); return; }
    otra = true; img.removeAttribute('crossorigin'); img.src = p + q;
   };
   img.src = base + limpia(p) + q;
  }
 };
})();
