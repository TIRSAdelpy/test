'use strict';
/* Comparación de lluvia, crecidas animadas y serie histórica diaria. */
(()=>{
const L=window.LLUVIA;if(!L)return;
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const COL=['#f2f0e4','#e2eced','#b3dddc','#73c3cc','#329daf','#16748e','#244e78','#233661','#461e5d','#2b123c'],LIM=[0,10,25,50,75,100,150,200,300,450];
const MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const day=s=>new Date(s+'T12:00:00Z'),DAY=864e5,add=(d,n)=>new Date(+d+n*DAY);
const fd=d=>d.getUTCDate()+' '+MES[d.getUTCMonth()];
const span=(a,b)=>a.getUTCMonth()===b.getUTCMonth()?a.getUTCDate()+'–'+fd(b)+' '+b.getUTCFullYear():fd(a)+' – '+fd(b)+' '+b.getUTCFullYear();
const num=(v,n=1)=>v.toFixed(n).replace('.',',');
const OUT=new Path2D(L.out),BOR=new Path2D(L.bor);
const cache={};
const load=src=>cache[src]||(cache[src]=new Promise((ok,no)=>{const i=new Image;i.onload=()=>ok(i);i.onerror=no;i.src=src}));
const seen=(el,fn,m='0px')=>{const o=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting)){o.disconnect();fn()}},{rootMargin:m,threshold:m==='0px'?.45:0});o.observe(el)};

/* Dibujo nítido: cada celda se pinta a la resolución real de la pantalla */
function paint(cv,src,opt={}){
 const w=cv.clientWidth;if(!w)return;
 const dpr=Math.min(devicePixelRatio||1,3),W=Math.round(w*dpr),H=Math.round(W*L.h/L.w),k=W/L.w;
 if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}
 const c=cv.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,W,H);
 if(opt.bg){c.fillStyle=opt.bg;c.fillRect(0,0,W,H)}
 c.setTransform(k,0,0,k,0,0);c.save();c.clip(OUT);c.imageSmoothingEnabled=!!opt.smooth;
 c.drawImage(src,0,0,L.w,L.h);c.restore();
 if(!opt.mini){c.lineWidth=1/k*dpr;c.strokeStyle=opt.line||'#5b72805e';c.stroke(BOR)}
 c.lineJoin='round';c.lineWidth=(opt.mini?.8:1.5)/k*dpr;c.strokeStyle=opt.edge||'#143044';c.stroke(OUT);
}
const PL={Pan:['Pantanal','c'],Bah:['Bahía Negra','c'],Con:['Concepción','r'],Asu:['Asunción','r'],Pilar:['Pilar','r']};
const places=()=>Object.entries(PL).map(([k,[n,a]])=>`<span class="pl ${a} ${k}" style="left:${L.pts[k][0]/L.w*100}%;top:${L.pts[k][1]/L.h*100}%">${a==='r'?'<i></i>':''}<b>${n}</b></span>`).join('');

/* 1. La quincena — fuente única: archivo diario */
function archivo(fecha){
 const d=day(fecha), y=d.getUTCFullYear(), i=Math.round((Date.UTC(y,d.getUTCMonth(),d.getUTCDate())-Date.UTC(y,0,1))/DAY);
 const v=L.daily?.[y]?.[i];return Number.isFinite(v)?v:null;
}
const Q=$('#lluvia');
if(Q){
 const Y={2026:['2026','1–15 dic 2026','2026-12-15'],2015:['2015–16','11–25 dic 2015','2015-12-25'],1983:['1982–83','11–25 may 1983','1983-05-25'],1992:['1992','11–25 may 1992','1992-05-25']};
 const v=Object.fromEntries(Object.entries(Y).map(([y,k])=>[y,archivo(k[2])]));
 const now=v[2026], mx=Math.max(...Object.values(v).filter(Number.isFinite),1);
 let year='1983';
 const maps=window.MAPAS_QUINCENAS||{}, panel=$('#comparisonMap'), note=$('#mapNote'), images=$('#comparisonImages'), slider=$('#mapSlider');
 const playBtn=$('#mapPlay'),line=$('.swline',images),pastTag=$('#comparisonPastDate'),nowTag=$('#comparisonNowDate');
 const pts=window.PUNTOS_COMPARADOR||{};
 images.insertAdjacentHTML('beforeend',Object.entries(PL).filter(([k])=>pts[k]).map(([k,[n,a]])=>`<span class="pl ${a} ${k}" style="left:${pts[k][0]}%;top:${pts[k][1]}%">${a==='r'?'<i></i>':''}<b>${n}</b></span>`).join(''));
 let pos=50,raf=0,playing=false,drag=false;
 const set=p=>{pos=Math.max(0,Math.min(100,p));images.style.setProperty('--p',pos+'%');slider.value=pos;
  pastTag.style.opacity=pos<14?0:1;nowTag.style.opacity=pos>86?0:1;line.classList.toggle('edge',pos<1||pos>99);
  slider.setAttribute('aria-valuetext',Math.round(pos)+'% mapa histórico, '+Math.round(100-pos)+'% mapa 2026');};
 const stop=()=>{cancelAnimationFrame(raf);playing=false;playBtn.classList.remove('on');playBtn.setAttribute('aria-pressed','false');$('span',playBtn).textContent='Barrido automático'};
 const go=(to,ms=650,then)=>{const f=pos,t0=performance.now();if(calm){set(to);return}
  const st=t=>{const u=Math.min(1,Math.max(0,(t-t0)/ms)),e=u<.5?2*u*u:1-(2-2*u)**2/2;set(f+(to-f)*e);u<1?raf=requestAnimationFrame(st):then&&then()};raf=requestAnimationFrame(st)};
 const loop=to=>go(to,2600,()=>playing&&loop(to>50?6:94));
 const used=()=>images.classList.add('used');
 const at=e=>{const r=images.getBoundingClientRect();set((e.clientX-r.left)/r.width*100)};
 images.addEventListener('pointerdown',e=>{if(e.button)return;stop();used();drag=true;images.setPointerCapture(e.pointerId);at(e)});
 images.addEventListener('pointermove',e=>{if(drag)at(e)});
 ['pointerup','pointercancel','lostpointercapture'].forEach(n=>images.addEventListener(n,()=>drag=false));
 slider.addEventListener('input',()=>{stop();used();set(+slider.value)});
 $('#mapPastOnly').addEventListener('click',()=>{stop();used();go(100)});
 $('#mapNowOnly').addEventListener('click',()=>{stop();used();go(0)});
 playBtn.addEventListener('click',()=>{const was=playing;stop();used();if(was)return;if(calm){set(pos>50?10:90);return}
  playing=true;playBtn.classList.add('on');playBtn.setAttribute('aria-pressed','true');$('span',playBtn).textContent='Detener';loop(94)});
 seen(images,()=>{if(!calm&&!images.classList.contains('used'))go(82,900,()=>go(20,1300,()=>go(50,800)))});
 const renderMap=()=>{
  const a=maps[year],b=maps[2026];
  stop();
  if(!a||!b){panel.hidden=true;note.textContent='El archivo diario dispone del acumulado de esta quincena. Consultá los mapas disponibles en Archivo de lluvias.';return}
  panel.hidden=false;$('#rainMapPast').src=a.src;$('#rainMapNow').src=b.src;
  $('#rainMapPast').alt='Distribución de lluvia acumulada: '+Y[year][1];
  pastTag.textContent=Y[year][1];$('#mapPastOnly').textContent='Solo '+Y[year][0];set(50);
  note.textContent=a.source+' '+b.source+' Límites de origen ligeramente distintos.';
 };
 const row=()=>{
  $('#zoneText').textContent='Promedio ponderado por superficie de la cuenca hasta Pilar · 15 días.';
  $$('.rainrow',Q).forEach(r=>{const o=$('.rval',r),y=o.dataset.year,p=v[y];
    $('.rbar i',r).style.width=Number.isFinite(p)?p/mx*100+'%':'0%';
    o.textContent=p==null?'Sin datos':num(p)+' mm';
    if(y==='2026')return;
    if(p>0&&now!=null){const x=document.createElement('small');x.textContent='2026 = '+num(now/p,2)+'×';o.append(x);}
    r.setAttribute('aria-pressed',y===year);
  });
  const p=v[year];$('#rainSum').textContent=now!=null&&p>0?'En la cuenca hasta Pilar, los '+num(now)+' mm del 1–15 de diciembre de 2026 equivalen a '+num(now/p,2)+' veces la precipitación del '+Y[year][1]+' ('+num(p)+' mm).':'No hay datos completos para comparar esta quincena.';
  const prev=archivo('2016-01-09');if(prev!=null)$('#rainBeforePeak').textContent=num(prev)+' mm';
  renderMap();
 };
 $$('button.rainrow',Q).forEach(b=>b.addEventListener('click',()=>{year=b.dataset.year;row()}));
 row();
}
$$('[data-legend]').forEach(e=>e.innerHTML='<div class="rlbar">'+COL.slice(0,9).map(c=>`<i style="background:${c}"></i>`).join('')+'</div><div class="rlticks">'+LIM.map(v=>`<span>${v}</span>`).join('')+'</div><small>mm en 15 días</small>');

/* 2. Crecidas animadas */
const P=$('#pelicula');
if(P){
 const cv=$('canvas',P),svg=$('#peliNivel'),rg=$('#peliRango'),pb=$('#peliPlay'),off=document.createElement('canvas');off.width=L.cols;off.height=L.rows;
 $('.pmap',P).insertAdjacentHTML('beforeend',places());
 const octx=off.getContext('2d'),im=octx.createImageData(L.cols,L.rows),N=L.cols*L.rows;
 const lut=new Uint32Array(1024),buf=new Uint32Array(im.data.buffer);
 for(let i=0;i<1024;i++){const mm=(i/8/3)**2;let c=0;while(c<9&&mm>=LIM[c+1])c++;const h=COL[c];lut[i]=(255<<24|parseInt(h.slice(5,7),16)<<16|parseInt(h.slice(3,5),16)<<8|parseInt(h.slice(1,3),16))>>>0}
 const ready={};let E=null,t=0,on=false,raf=0,last=0,cur='',auto=!calm,vis=false,hold=0;const orden=$$('[data-crecida]',P).map(b=>b.dataset.crecida);
 const get=k=>ready[k]||(ready[k]=new Promise((ok,no)=>{const s=document.createElement('script');s.src='crecida-'+k+'.js';s.onerror=()=>{delete ready[k];no()};s.onload=()=>{const e=window.CRECIDAS[k];load(e.img).then(i=>{const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);
  e.fr=e.f.map((_,n)=>{const d=x.getImageData(n%e.nc*L.cols,(n/e.nc|0)*L.rows,L.cols,L.rows).data,u=new Uint8Array(N);for(let j=0;j<N;j++)u[j]=d[j*4];return u});
  e.d=e.f.map(day);e.t0=+day(e.l0);e.t1=e.t0+(e.l.length-1)*DAY;ok(e)},no)};document.head.append(s)}));
 const X=ms=>(ms-E.t0)/(E.t1-E.t0)*600,YY=v=>190-(v-2)/8.6*170;
 function chart(){
  let p='',mx=-1,mi=0;E.l.forEach((v,i)=>{if(v==null)return;p+=(p?'L':'M')+X(E.t0+i*DAY).toFixed(1)+' '+YY(v).toFixed(1);if(v>mx){mx=v;mi=i}});
  let g='';for(const v of [4,6,8,10])g+=`<line x1="0" x2="600" y1="${YY(v)}" y2="${YY(v)}"/><text x="2" y="${YY(v)-5}">${v} m</text>`;
  let ms='';for(let d=new Date(E.t0);+d<=E.t1;d=add(d,1))if(d.getUTCDate()===1)ms+=`<text x="${X(+d)+3}" y="212">${MES[d.getUTCMonth()]}</text><line x1="${X(+d)}" x2="${X(+d)}" y1="20" y2="198"/>`;
  const px=X(E.t0+mi*DAY),end=mi>E.l.length-3;
  svg.innerHTML=`<defs><clipPath id="pc"><rect id="pcr" x="0" y="0" width="0" height="220"/></clipPath><linearGradient id="pg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#6fd0e6" stop-opacity=".55"/><stop offset="1" stop-color="#6fd0e6" stop-opacity="0"/></linearGradient></defs><g class="grid">${g}${ms}</g><path class="ghost" d="${p}"/><g clip-path="url(#pc)"><path fill="url(#pg)" d="${p}L${X(E.t0+(E.l.length-1)*DAY)} 198L0 198Z"/><path class="lin" d="${p}"/></g><circle class="pk" cx="${px}" cy="${YY(mx)}" r="4"/><text class="pkt" x="${px>380?px-8:px+8}" y="${YY(mx)-9}" text-anchor="${px>380?'end':'start'}">${end?'':'Pico '}${num(mx,2)} m · ${fd(new Date(E.t0+mi*DAY))}</text><line id="pcl" y1="20" y2="198"/><circle id="pcd" r="6"/>`}
 function show(){
  if(!E)return;const n=E.f.length-1,i=Math.min(n,Math.floor(t)),j=Math.min(n,i+1);let u=t-i;
  const gap=E.d[j]-E.d[i]>6*DAY;if(gap)u=0;
  const a=E.fr[i],b=E.fr[j];for(let k=0;k<N;k++)buf[k]=lut[((a[k]+(b[k]-a[k])*u)*8)|0];
  octx.putImageData(im,0,0);paint(cv,off,{line:'#9fc3d03d',edge:'#d7edf4'});
  const w=i+Math.round(u),e=E.d[w],now=+E.d[i]+(E.d[j]-E.d[i])*(t-i),q=E.l[Math.min(E.l.length-1,Math.round((now-E.t0)/DAY))],x=X(now);
  $('#peliFecha').textContent=span(add(e,-14),e);const source=e>=day(E.imergDesde)?(add(e,-14)<day(E.imergDesde)?'CHIRPS v3 + IMERG':'IMERG'):'CHIRPS v3';$('#peliFuente').textContent=source;const archived=archivo(E.f[w]);$('#peliMm').innerHTML=(archived==null?'–':num(archived))+' <small>mm</small>';$('#peliM').innerHTML=(q==null?'–':num(q,2))+' <small>m</small>';
  $('#pcr').setAttribute('width',Math.max(0,x));const l=$('#pcl');l.setAttribute('x1',x);l.setAttribute('x2',x);const c=$('#pcd');c.setAttribute('cx',x);c.setAttribute('cy',q==null?-20:YY(q));
  rg.value=t/n*1000;rg.style.setProperty('--f',t/n*100+'%');rg.setAttribute('aria-valuetext',span(add(e,-14),e))}
 const state=v=>{on=v;pb.classList.toggle('on',v);$('span',pb).textContent=v?'Pausa':'Reproducir';if(v){last=0;raf=requestAnimationFrame(tick)}else cancelAnimationFrame(raf)};
 function tick(ts){if(!on)return;if(last)t+=Math.min(80,ts-last)/430;last=ts;const n=E.f.length-1;if(t>=n){t=n;show();state(false);if(auto){clearTimeout(hold);hold=setTimeout(()=>{if(auto&&vis&&!on)pick(orden[(orden.indexOf(cur)+1)%orden.length],true)},1400)}return}show();raf=requestAnimationFrame(tick)}
 const pick=(k,auto)=>{cur=k;state(false);$$('[data-crecida]',P).forEach(b=>b.setAttribute('aria-pressed',b.dataset.crecida===k));P.classList.add('wait');
  return get(k).then(e=>{if(cur!==k)return;P.classList.remove('wait');E=e;t=0;chart();show();if(auto&&!calm&&vis)state(true)},()=>{if(cur===k){P.classList.remove('wait');$('#peliFecha').textContent='No se pudo cargar esta crecida'}})};
 $$('[data-crecida]',P).forEach(b=>b.addEventListener('click',()=>{clearTimeout(hold);auto=!calm;pick(b.dataset.crecida,true)}));
 pb.addEventListener('click',()=>{if(!E)return;clearTimeout(hold);if(!on&&t>=E.f.length-1)t=0;auto=!on&&!calm;state(!on)});
 rg.addEventListener('input',()=>{if(!E)return;auto=false;clearTimeout(hold);state(false);t=rg.value/1000*(E.f.length-1);show()});
 const scrub=e=>{if(!E)return;auto=false;clearTimeout(hold);const r=svg.getBoundingClientRect(),ms=E.t0+Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*(E.t1-E.t0);state(false);let i=0;while(i<E.d.length-2&&+E.d[i+1]<=ms)i++;t=Math.min(E.d.length-1,i+(ms-E.d[i])/(E.d[i+1]-E.d[i]));show()};
 let sd=false;svg.addEventListener('pointerdown',e=>{sd=true;svg.setPointerCapture(e.pointerId);scrub(e)});svg.addEventListener('pointermove',e=>sd&&scrub(e));['pointerup','pointercancel'].forEach(n=>svg.addEventListener(n,()=>sd=false));
 new ResizeObserver(show).observe(cv);
 seen(P,()=>{if(!cur)pick(orden[0]||'1983',true)},'500px');
 new IntersectionObserver(es=>{const v=es.some(x=>x.isIntersecting);if(v===vis)return;vis=v;if(!E)return;if(v){if(auto&&!on){if(t>=E.f.length-1)pick(orden[(orden.indexOf(cur)+1)%orden.length],true);else state(true)}}else if(on)state(false)},{threshold:.35}).observe(P);
}

/* 3. Serie diaria en toda la cuenca */
const R=$('#lluvia-diaria');
if(R&&L.daily){
 const year=$('#rainArchiveYear',R),date=$('#rainArchiveDay',R),out=$('#rainArchiveValue',R),svg=$('#rainArchiveChart',R);
 for(const y of Object.keys(L.daily))year.add(new Option(y,y,y==='1983',y==='1983'));
 let values=[], coord;
 const utc=i=>new Date(Date.UTC(Number(year.value),0,1+i));
 let VW=800;const x=i=>48+i*(VW-72)/(values.length-1);
 function active(){
  const i=Number(date.value),mm=values[i],d=utc(i),label=fd(d)+' '+d.getUTCFullYear();
  const point=$('#rainArchivePoint',svg);
  point.setAttribute('visibility',mm==null?'hidden':'visible');
  if(mm!=null){point.setAttribute('cx',x(i));point.setAttribute('cy',coord(mm));}
  out.textContent=label+' · '+(mm==null?'sin 15 días completos':num(mm)+' mm');
  date.setAttribute('aria-valuetext',out.textContent);
 }
 function draw(){
  values=L.daily[year.value];
  VW=svg.clientWidth&&svg.clientWidth<560?440:800;svg.setAttribute('viewBox','0 0 '+VW+' 235');
  date.max=values.length-1;
  date.value=year.value==='1983'?148:values.lastIndexOf(Math.max(...values));
  const ymax=Math.ceil(Math.max(...values)/25)*25;
  coord=v=>200-176*v/ymax;
  const svgText=(a,b,t,anchor)=>'<text x="'+a+'" y="'+b+'" text-anchor="'+anchor+'">'+t+'</text>';
  let plot=svgText(48,15,'mm','start');
  for(let v=0;v<=ymax;v+=(VW<800&&ymax>100?50:25)){const y=coord(v);plot+='<path d="M48 '+y+'H'+(VW-24)+'"/>'+svgText(42,y+4,v,'end');}
  for(const m of [0,2,4,6,8,10]){
   const i=(Date.UTC(Number(year.value),m,1)-Date.UTC(Number(year.value),0,1))/DAY;
   if(i<values.length)plot+=svgText(x(i),222,MES[m],m===0?'start':'middle');
  }
  let trace='', open=false;
  values.forEach((v,i)=>{if(v==null){open=false;return;}trace+=(open?'L':'M')+x(i).toFixed(1)+' '+coord(v).toFixed(1);open=true;});
  svg.innerHTML=plot+'<path class="daily-rain-trace" d="'+trace+'"/><circle id="rainArchivePoint" r="5"/>';
  active();
 }
 const keep=()=>{const i=date.value;draw();date.value=i;active()};
 year.addEventListener('change',draw);date.addEventListener('input',active);draw();
 let lastW=0;if('ResizeObserver' in window)new ResizeObserver(()=>{const w=svg.clientWidth;if(!w||(w<560)===(lastW<560)&&lastW){lastW=w||lastW;return}lastW=w;keep()}).observe(svg);
}
})();
