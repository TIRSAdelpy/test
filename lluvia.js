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

/* Comparador deslizante */
function swipe(root,right,rlabel){
 root.innerHTML=`<div class="swmap"><canvas></canvas><canvas class="top"></canvas>${places()}<div class="swline"><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l-6 6 6 6M15 6l6 6-6 6"/></svg></span></div><span class="swtag l"></span><span class="swtag r">${rlabel}</span><span class="swhint">Arrastrá para comparar</span><input type="range" min="0" max="100" value="50" aria-label="Comparar mapas: a la izquierda el año elegido, a la derecha 2026"></div>
 <div class="swbtns"><button data-go="100" class="gl"></button><button data-go="play" class="pp"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg><span>Barrido automático</span></button><button data-go="0">Solo 2026</button></div>`;
 const m=$('.swmap',root),[a,b]=$$('canvas',root),rg=$('input',root),pp=$('.pp',root);
 let pos=50,raf=0,left=null,play=false;
 const set=p=>{pos=Math.max(0,Math.min(100,p));m.style.setProperty('--p',pos+'%');rg.value=pos;$('.swtag.l',m).style.opacity=pos<14?0:1;$('.swtag.r',m).style.opacity=pos>86?0:1};
 const stop=()=>{cancelAnimationFrame(raf);play=false;pp.classList.remove('on');$('span',pp).textContent='Barrido automático'};
 const go=(to,ms=650,then)=>{const f=pos,t0=performance.now();if(calm){set(to);return}
  const st=t=>{const u=Math.min(1,Math.max(0,(t-t0)/ms)),e=u<.5?2*u*u:1-(2-2*u)**2/2;set(f+(to-f)*e);u<1?raf=requestAnimationFrame(st):then&&then()};raf=requestAnimationFrame(st)};
 const loop=to=>go(to,2600,()=>play&&loop(to>50?6:94));
 const draw=()=>{right.then(i=>paint(a,i,{bg:'#f1f5f7'}));left&&left.then(i=>paint(b,i,{bg:'#f1f5f7'}))};
 const used=()=>m.classList.add('used');
 let drag=false;
 m.addEventListener('pointerdown',e=>{if(e.button)return;stop();used();drag=true;m.setPointerCapture(e.pointerId);at(e,true)});
 const at=(e,first)=>{const r=m.getBoundingClientRect(),p=(e.clientX-r.left)/r.width*100;first&&Math.abs(p-pos)>6?go(p,180):(cancelAnimationFrame(raf),set(p))};
 m.addEventListener('pointermove',e=>drag&&at(e));
 ['pointerup','pointercancel'].forEach(n=>m.addEventListener(n,()=>drag=false));
 rg.addEventListener('input',()=>{stop();used();set(+rg.value)});
 $$('[data-go]',root).forEach(x=>x.addEventListener('click',()=>{used();const w=play;stop();if(x.dataset.go==='play'){if(w)return;if(calm){set(pos>50?10:90);return}play=true;pp.classList.add('on');$('span',pp).textContent='Detener';loop(94)}else go(+x.dataset.go)}));
 new ResizeObserver(draw).observe(m);set(50);
 seen(m,()=>{if(!calm&&!m.classList.contains('used'))go(82,900,()=>go(20,1300,()=>go(50,800)))});
 return{left(src,label,short){const n=load(src);left=n;$('.swtag.l',m).textContent=label;$('.gl',root).textContent='Solo '+short;n.then(i=>{if(left===n){paint(b,i,{bg:'#f1f5f7'});b.classList.remove('in');void b.offsetWidth;b.classList.add('in')}})}};
}

/* 1. La quincena */
const Q=$('#lluvia');
if(Q){
 const D={cuenca:{name:'En la cuenca hasta Pilar',text:'Promedio de todas las celdas de 5 km de la cuenca del río Paraguay hasta Pilar.',v:{2026:128.7,2015:72.1,1983:57.4,1992:42.1}},
 tramo:{name:'Entre Asunción y Pilar',text:'Promedio de las celdas del área que drena al río entre Asunción y Pilar.',v:{2026:131.6,2015:64,1983:42.1,1992:25.5}},
 celda:{name:'En la celda de Pilar',text:'Una sola celda de 5 × 5 km, la que contiene a la ciudad de Pilar.',v:{2026:262.3,2015:179.3,1983:26.7,1992:0}}};
 const Y={2015:['2015–16','11–25 dic 2015'],1983:['1982–83','11–25 may 1983'],1992:['1992','11–25 may 1992']};
 let zona='cuenca',year='1983';
 const sw=swipe($('.sw',Q),load(L.q[2026]),'1–15 dic 2026');
 const inset=(cv,k)=>{const n=17,r=12,s=40;cv.width=n*s;cv.height=r*s;const c=cv.getContext('2d');L.ins[k].forEach((v,i)=>{c.fillStyle=COL[v];c.fillRect(i%n*s,(i/n|0)*s,s,s)});c.strokeStyle='#14304426';c.lineWidth=1.5;for(let i=1;i<n;i++){c.beginPath();c.moveTo(i*s,0);c.lineTo(i*s,r*s);c.stroke()}for(let i=1;i<r;i++){c.beginPath();c.moveTo(0,i*s);c.lineTo(n*s,i*s);c.stroke()}c.beginPath();c.arc(8.77*s,6.1*s,11,0,7);c.fillStyle='#d9553a';c.fill();c.lineWidth=4;c.strokeStyle='#fff';c.stroke()};
 const row=()=>{const d=D[zona],mx=Math.max(...Object.values(d.v)),now=d.v[2026];
  $('#zoneText').textContent=d.text;
  $$('.rainrow',Q).forEach(r=>{const o=$('.rval',r),y=o.dataset.year,v=d.v[y];$('.rbar i',r).style.width=v/mx*100+'%';
   if(y==='2026'){o.innerHTML='<b>'+num(v)+' mm</b>';return}
   o.innerHTML=num(v)+' mm<small>'+(v>0?'2026 = '+num(now/v,2)+'×':'sin lluvia')+'</small>';r.setAttribute('aria-pressed',y===year)});
  $$('[data-zona]',Q).forEach(b=>b.setAttribute('aria-pressed',b.dataset.zona===zona));
  const p=d.v[year],lab=Y[year][1];
  $('#rainSum').innerHTML=d.name+', la quincena del 1 al 15 de diciembre de 2026 acumuló <b>'+num(now)+' mm</b>'+(p>0?': <b>'+num(now/p,2)+' veces</b> la del '+lab+' ('+num(p)+' mm).':'. En la del '+lab+' no se registró lluvia.')};
 const pick=y=>{year=y;row();sw.left(L.q[y],Y[y][1],Y[y][0]);inset($('#insetPast'),y);$('#insetPastCap').textContent='Entorno de Pilar · '+Y[y][0]};
 $$('[data-zona]',Q).forEach(b=>b.addEventListener('click',()=>{zona=b.dataset.zona;row()}));
 $$('button.rainrow',Q).forEach(b=>b.addEventListener('click',()=>pick(b.dataset.year)));
 inset($('#insetNow'),2026);pick(year);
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
 const ready={};let E=null,t=0,on=false,raf=0,last=0,cur='';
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
  $('#peliFecha').textContent=span(add(e,-14),e);const source=e>=day(E.imergDesde)?(add(e,-14)<day(E.imergDesde)?'CHIRPS v3 + IMERG':'IMERG'):'CHIRPS v3';$('#peliFuente').textContent=source;$('#peliMm').innerHTML=num(E.mm[w])+' <small>mm</small>';$('#peliM').innerHTML=(q==null?'–':num(q,2))+' <small>m</small>';
  $('#pcr').setAttribute('width',Math.max(0,x));const l=$('#pcl');l.setAttribute('x1',x);l.setAttribute('x2',x);const c=$('#pcd');c.setAttribute('cx',x);c.setAttribute('cy',q==null?-20:YY(q));
  rg.value=t/n*1000;rg.style.setProperty('--f',t/n*100+'%');rg.setAttribute('aria-valuetext',span(add(e,-14),e))}
 const state=v=>{on=v;pb.classList.toggle('on',v);$('span',pb).textContent=v?'Pausa':'Reproducir';if(v){last=0;raf=requestAnimationFrame(tick)}else cancelAnimationFrame(raf)};
 function tick(ts){if(!on)return;if(last)t+=Math.min(80,ts-last)/430;last=ts;const n=E.f.length-1;if(t>=n){t=n;show();state(false);return}show();raf=requestAnimationFrame(tick)}
 const pick=(k,auto)=>{cur=k;state(false);$$('[data-crecida]',P).forEach(b=>b.setAttribute('aria-pressed',b.dataset.crecida===k));P.classList.add('wait');
  return get(k).then(e=>{if(cur!==k)return;P.classList.remove('wait');E=e;t=E.focus?Math.max(0,E.f.indexOf(E.focus)):0;chart();show();if(auto&&!calm&&!E.focus)state(true)},()=>{if(cur===k){P.classList.remove('wait');$('#peliFecha').textContent='No se pudo cargar esta crecida'}})};
 $$('[data-crecida]',P).forEach(b=>b.addEventListener('click',()=>pick(b.dataset.crecida,true)));
 pb.addEventListener('click',()=>{if(!E)return;if(!on&&t>=E.f.length-1)t=0;state(!on)});
 rg.addEventListener('input',()=>{if(!E)return;state(false);t=rg.value/1000*(E.f.length-1);show()});
 const scrub=e=>{if(!E)return;const r=svg.getBoundingClientRect(),ms=E.t0+Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*(E.t1-E.t0);state(false);let i=0;while(i<E.d.length-2&&+E.d[i+1]<=ms)i++;t=Math.min(E.d.length-1,i+(ms-E.d[i])/(E.d[i+1]-E.d[i]));show()};
 let sd=false;svg.addEventListener('pointerdown',e=>{sd=true;svg.setPointerCapture(e.pointerId);scrub(e)});svg.addEventListener('pointermove',e=>sd&&scrub(e));['pointerup','pointercancel'].forEach(n=>svg.addEventListener(n,()=>sd=false));
 new ResizeObserver(show).observe(cv);
 seen(P,()=>{if(!cur)pick('1983')},'500px');
}

/* 3. Serie diaria en toda la cuenca */
const R=$('#lluvia-diaria');
if(R&&L.daily){
 const year=$('#rainArchiveYear',R),date=$('#rainArchiveDay',R),out=$('#rainArchiveValue',R),svg=$('#rainArchiveChart',R);
 for(const y of Object.keys(L.daily))year.add(new Option(y,y,y==='1983',y==='1983'));
 let values=[], coord;
 const utc=i=>new Date(Date.UTC(Number(year.value),0,1+i));
 const x=i=>48+i*728/(values.length-1);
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
  date.max=values.length-1;
  date.value=year.value==='1983'?148:values.lastIndexOf(Math.max(...values));
  const ymax=Math.ceil(Math.max(...values)/25)*25;
  coord=v=>200-176*v/ymax;
  const svgText=(a,b,t,anchor)=>'<text x="'+a+'" y="'+b+'" text-anchor="'+anchor+'">'+t+'</text>';
  let plot=svgText(48,15,'mm','start');
  for(let v=0;v<=ymax;v+=25){const y=coord(v);plot+='<path d="M48 '+y+'H776"/>'+svgText(42,y+4,v,'end');}
  for(const m of [0,2,4,6,8,10]){
   const i=(Date.UTC(Number(year.value),m,1)-Date.UTC(Number(year.value),0,1))/DAY;
   if(i<values.length)plot+=svgText(x(i),222,MES[m],m===0?'start':'middle');
  }
  let trace='', open=false;
  values.forEach((v,i)=>{if(v==null){open=false;return;}trace+=(open?'L':'M')+x(i).toFixed(1)+' '+coord(v).toFixed(1);open=true;});
  svg.innerHTML=plot+'<path class="daily-rain-trace" d="'+trace+'"/><circle id="rainArchivePoint" r="5"/>';
  active();
 }
 year.addEventListener('change',draw);date.addEventListener('input',active);draw();
}
})();
