'use strict';
const el=id=>document.getElementById(id);
const all=q=>[...document.querySelectorAll(q)];
const num=v=>v.toFixed(2).replace('.',',');
const dateAt=i=>i<9?(22+i)+' nov':(i-8)+' dic';
const labelAt=i=>i<30?'Observado':'Estimado';
const chart=el('chart'), box=el('plot'),tip=el('tip');
let period=7, start=30-period, active=29, coord;
if(Date.now()>=Date.parse('2026-12-22T00:00:00-03:00')){el('past').hidden=false;document.querySelector('.forecasthead h2').textContent='Previsión del 22 al 24 dic';}
function draw(){
 const w=box.clientWidth,h=box.clientHeight;
 if(w<=0||h<=0)return;
 const left=w<430?38:48,right=w<430?19:25,top=28,bottom=h-30;
 const low=period===1?8.2:Math.floor((Math.min(...levels.slice(start),...(el('compare').checked?hydro.previous.slice(start):[]))-.04)*2)/2, high=period===1?9.4:9.5;
 const step=period===1 ? 0.2 : (high-low)>3?1:0.5;
 const x=i=>left+(w-right-left)*(i-start)/(32-start),y=v=>bottom-(bottom-top)*(v-low)/(high-low);
 coord={x,y,w,h,top,bottom};
 const color='#0478a6',amber='#983d02';
 const line=(a,b)=>levels.map((n,i)=>(i<a||i>b)?'':(i===a?'M':'L')+x(i)+' '+y(n)).join('');
 const mark=(a,b,t,anchor='middle',fill='#486577',sz=13,wt=400)=>'<text x="'+a+'" y="'+b+'" fill="'+fill+'" font-size="'+sz+'" font-weight="'+wt+'" text-anchor="'+anchor+'">'+t+'</text>';
 let svg='<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3ca9d1" stop-opacity=".28"/><stop offset="100%" stop-color="#3ca9d1" stop-opacity=".025"/></linearGradient></defs>';
 svg+='<rect x="'+x(29)+'" y="'+top+'" width="'+(x(32)-x(29))+'" height="'+(bottom-top)+'" fill="#fff7eb"/>';
 for(let v=low;v<=high+.001;v+=step){
  svg+='<path d="M'+left+' '+y(v)+'H'+(w-right)+'" stroke="#d3e2e9" stroke-dasharray="3 4"/>';
  svg+=mark(left-9,y(v)+4,v.toFixed(1).replace('.',','),'end');
 }
 svg+=mark(left-9,13,'m','end','#365568',14,700);
 const tickCount=period===1?4:w>710&&period===7?10:w>610?7:w>440?5:w>315?4:3;
 for(let j=0;j<tickCount;j++){
  let i=start+Math.round(j*(32-start)/(tickCount-1));
  svg+=mark(x(i),h-6,dateAt(i),j===tickCount-1?'end':j===0?'start':'middle');
 }
 svg+='<path fill="url(#sky)" d="'+line(start,29)+'L'+x(29)+' '+bottom+'H'+left+'Z"/><path d="M'+x(29)+' '+top+'V'+bottom+'" stroke="#90abb8" stroke-dasharray="4 4"/>';
 const point=(t,v)=>x(t)+','+y(v);
 // Draw the outer intervals first so that their nested proportions remain visible.
 for(const pct of [95,80,50]){
  const edge=k=>hydro.bands[pct].map((b,j)=>point(30+j,b[k]));
  const closed=[point(29,levels[29]),...edge(1),...edge(0).reverse()].join(' ');
  svg+='<polygon class="ci'+pct+'" points="'+closed+'"/>';
 }
 if(el('compare').checked){
  const pts=hydro.previous.map((z,j)=>j<start?'':point(j,z)).join(' ');
  svg+='<polyline points="'+pts+'" fill="none" stroke="#765a98" stroke-width="2.3" stroke-dasharray="5 5"/>';
 }
 svg+='<path d="'+line(start,29)+'" fill="none" stroke="'+color+'" stroke-width="3.3"/><path d="'+line(29,32)+'" fill="none" stroke="'+amber+'" stroke-width="2.5" stroke-dasharray="6 6"/>';
 for(let i=start;i<33;i++){
  if(period===30&&i!==start&&i<29)continue;
  const c=i>29?amber:color;
  if(i===29)svg+='<circle cx="'+x(i)+'" cy="'+y(levels[i])+'" r="11" fill="#0376a624"/>';
  svg+='<circle cx="'+x(i)+'" cy="'+y(levels[i])+'" r="'+(i===29?5.6:i>29?4:3.55)+'" fill="'+(i<=29?c:'white')+'" stroke="'+(i<=29?'white':c)+'" stroke-width="2"/>';
 }
 svg+=mark(x(29)+(period===1?1:-10),y(levels[29])-(el('compare').checked?21:14),'8,47',period===1?'start':'end','#005c82',15,700);
 svg+=mark(x(32)+2,y(hydro.bands[95][2][1])-10,'9,15','end','#a04907',15,700);
 if(period!==1&&(period<30||w>460))svg+=mark(x(start)+1,y(levels[start])-14,num(levels[start]),'start','#075f83',14,700);
 svg+='<g id="focusPt" visibility="hidden"><path stroke="#386076" stroke-dasharray="3 4" d="M0 '+top+'V'+bottom+'"/><circle id="focusDot" r="5.5" fill="white" stroke-width="3"/></g>';
 chart.innerHTML=svg;
 chart.setAttribute('aria-valuemax',32-start);
 tick(29,false);el('dates').textContent=dateAt(start)+' al 24 dic de 2026';
}
function tick(i,visible){
 if(!coord)return;
 const {x,y,w,h}=coord;active=Math.max(start,Math.min(32,i));
 chart.setAttribute('aria-valuenow',active-start);
 const ranges=active<30?[]:[50,80,95].map(pct=>{
  const [lo,hi]=hydro.bands[pct][active-30];
  return 'IC '+pct+' % · '+num(lo)+'–'+num(hi)+' m';
 });
 chart.setAttribute('aria-valuetext',[dateAt(active),labelAt(active),num(levels[active])+' metros',...ranges].join(' · '));
 tip.hidden=!visible;const g=el('focusPt');if(!g)return;
 g.setAttribute('visibility',visible?'visible':'hidden');
 if(!visible)return;
 g.setAttribute('transform','translate('+x(active)+' 0)');
 el('focusDot').setAttribute('cy',y(levels[active]));el('focusDot').setAttribute('stroke',active>29?'#bd5807':'#0478a6');
 tip.innerHTML=dateAt(active)+' · '+labelAt(active)+'<b>'+num(levels[active])+' m</b>';
 tip.innerHTML+=ranges.map(row=>'<div>'+row+'</div>').join('');
 if(el('compare').checked)tip.innerHTML+='<span>1982 · '+num(hydro.previous[active])+' m</span>';
 const tw=tip.offsetWidth,th=tip.offsetHeight,xx=x(active),yy=y(levels[active]);
 const side=active>=30&&(xx>=tw+16||w-xx>=tw+16);
 const tx=side?(xx>=tw+16?xx-tw-16:xx+16):xx-tw/2;
 const ty=side?yy-th/2:yy<th+14?yy+12:yy-th-12;
 tip.style.left=Math.max(0,Math.min(w-tw,tx))+'px';
 tip.style.top=Math.max(0,Math.min(h-th,ty))+'px';
}
function pointer(e){
 const {x}=coord,px=e.clientX-box.getBoundingClientRect().left;
 tick(Math.round(start+(px-x(start))*(32-start)/(x(32)-x(start))),true);
}
chart.onpointerdown=pointer;
chart.onpointermove=e=>{if(e.pointerType==='mouse'||e.buttons)pointer(e)};
chart.onpointerleave=e=>{if(e.pointerType==='mouse')tick(active,false)};
chart.onblur=()=>tick(active,false);
chart.onfocus=()=>tick(active,true);
chart.onkeydown=e=>{
 const a={ArrowLeft:active-1,ArrowDown:active-1,ArrowRight:active+1,ArrowUp:active+1,Home:start,End:32,Escape:active};
 if(e.key in a){e.preventDefault();tick(a[e.key],e.key!=='Escape')}
};
document.addEventListener('pointerdown',e=>{if(!box.contains(e.target))tick(active,false)});
const pressed=(q,btn)=>all(q).forEach(n=>n.setAttribute('aria-pressed',String(n===btn)));
all('[data-period]').forEach(b=>b.onclick=()=>{period=+b.dataset.period;start=30-period;pressed('[data-period]',b);draw()});
el('compare').onchange=()=>{el('vs').hidden=!el('compare').checked;draw()};
draw();if('ResizeObserver' in window)new ResizeObserver(draw).observe(box);else window.addEventListener('resize',draw);
el('viewTable').onclick=()=>{
 el('periodText').textContent=el('dates').textContent;
 const compare=el('compare').checked;
 el('thPast').hidden=!compare;
 el('leveltable').innerHTML=levels.slice(start).map((v,j)=>'<tr><td>'+dateAt(j+start)+'</td><td>'+num(v)+' m</td><td>'+labelAt(j+start)+'</td>'+(compare?'<td>'+num(hydro.previous[start+j])+' m</td>':'')+'</tr>').join('');
 el('tableDialog').showModal();el('tableDialog').scrollTop=0
};
const menu=el('menu'),nav=el('nav');
function setMenu(open){nav.classList.toggle('open',open);menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'Cerrar menú':'Abrir menú')}
menu.onclick=()=>setMenu(!nav.classList.contains('open'));
document.addEventListener('click',e=>{if(!menu.contains(e.target))setMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('open')){setMenu(false);menu.focus()}});
all('dialog').forEach(d=>{d.querySelector('.close').onclick=()=>d.close();d.onclick=e=>{if(e.target===d&&e.clientX!==0){const b=d.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)d.close()}}});
el('share').onclick=()=>{el('notice').textContent='';el('shareurl').hidden=true;el('shareDialog').showModal()};
el('copyurl').onclick=async()=>{
 const page=location.origin+location.pathname;
 try{await navigator.clipboard.writeText(page);el('notice').textContent='Enlace copiado.'}
 catch{const f=el('shareurl');f.hidden=false;f.value=page;f.focus();f.select();el('notice').textContent='Copiá el enlace seleccionado.'}
};
el('picture').onclick=async()=>{
 const status=el('notice');status.textContent='Preparando imagen…';
 try{
  const image=el('landscape'),logo=el('logo');
  await Promise.all([document.fonts.ready,image.decode(),logo.decode(),el('cpi').decode(),el('ctc').decode()]);
  const c=document.createElement('canvas');c.width=1080;c.height=1350;
  const ctx=c.getContext('2d');
  function text(t,x,y,size,color='#123c56',bold=true,align='left'){
   ctx.font=(bold?'700 ':'400 ')+size+'px DM, sans-serif';ctx.fillStyle=color;ctx.textAlign=align;
   ctx.fillText(t,x,y,945)
  }
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,1080,1350);
  ctx.drawImage(el('cpi'),51,13,120,120);
  ctx.drawImage(el('ctc'),50,190,400,120,189,43,202,60.6);
  ctx.drawImage(logo,389,39,264,69.5);
  text('21 de diciembre de 2026',1012,82,26,'#28617a',true,'right');
  ctx.drawImage(image,0,80,770,257,0,147,1080,360);
  text('Río Paraguay en Pilar',65,619,74);
  text('Nivel observado en el puerto',67,688,39,'#395e74',false);
  text('8,47 m',62,894,190,'#03648d');
  text('+19 cm en 24 h',68,989,43,'#006f77');text('+1,44 m en 7 días',1012,989,43,'#006f77',true,'right');
  ctx.fillStyle='#d9e9ef';ctx.fillRect(68,1053,944,3);
  text('El río subió 29, 24 y 19 cm en los últimos tres',68,1133,40);
  text('días. El ascenso perdió velocidad.',68,1187,40);
  text('Fuente de los niveles · DMH',68,1284,28,'#395e74',false);
  text('CPI-CTC-TIRSA S.A.',1012,1284,28,'#395e74',true,'right');
  const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='CPI-CTC-TIRSA-Pilar-21-dic-2026.png';
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  status.textContent='Imagen lista · 1080 × 1350 px. Incluye solo las mediciones confirmadas.'
 }catch{status.textContent='No se pudo preparar la imagen. Volvé a intentar cuando se haya cargado la ilustración.'}
};
const hchart=el('historyChart'),htip=el('htip'),hbox=hchart.parentElement;
let peakView=false, hfocus=148, hc;
const months=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function hdate(i){
 const d=new Date(Date.UTC(1983,0,i+1));
 return d.getUTCDate()+' '+months[d.getUTCMonth()]+' 1983'
}
const vio='#715191';
function renderHistory(){
 const w=hbox.clientWidth,h=hbox.clientHeight;
 if(w<=0||h<=0)return;
 const a=peakView?120:0,b=peakView?180:364,base=peakView?8:4;
 const left=39,right=w<460?17:26,top=35,bot=h-31;
 const x=i=>left+(i-a)*(w-right-left)/(b-a),y=v=>bot-(bot-top)*(v-base)/(10.5-base);
 hc={w,h,a,b,x,y};
 const label=(i,j,str,color='#486577',anchor='middle',size=13,bold=400)=>'<text x="'+i+'" y="'+j+'" text-anchor="'+anchor+'" fill="'+color+'" font-weight="'+bold+'" font-size="'+size+'">'+str+'</text>';
 let svg='<defs><linearGradient id="lav" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#9176b9" stop-opacity=".22"/><stop offset="100%" stop-color="#9176b9" stop-opacity=".015"/></linearGradient></defs>';
 for(let z=base;z<=10;z+=peakView?.5:1){
  svg+='<path d="M'+left+' '+y(z)+'H'+(w-right)+'" stroke="#d6e2e8" stroke-dasharray="3 4"/>';
  svg+=label(left-9,y(z)+4,String(z).replace('.',','),'#486577','end')
 }
 svg+=label(left-9,16,'m','#365568','end',14,700);
 const ticks=peakView?(w<550?[120,135,151,165,180]:[120,130,140,151,161,171,180]):(w<550?[0,59,120,181,243,304]:[0,31,59,90,120,151,181,212,243,273,304,334]);
 ticks.forEach(i=>{
  const d=new Date(Date.UTC(1983,0,i+1));
  svg+=label(x(i),h-6,(peakView?d.getUTCDate()+' ':'')+months[d.getUTCMonth()],'#486577',i===a?'start':i===b?'end':'middle')
 });
 const curve=hydro.year83.slice(a,b+1).map((z,j)=>(j===0?'M':'L')+x(j+a)+' '+y(z)).join('');
 svg+='<path d="'+curve+'L'+x(b)+' '+bot+'H'+left+'Z" fill="url(#lav)"/><path d="'+curve+'" fill="none" stroke="'+vio+'" stroke-width="2.7"/>';
 svg+='<circle cx="'+x(148)+'" cy="'+y(10.05)+'" r="5.5" fill="'+vio+'" stroke="white" stroke-width="2"/>';
 svg+=label(x(148),y(10.05)-18,'10,05 m · 29–30 may',vio,'middle',14,700);
 svg+='<g visibility="hidden" id="hp"><path d="M0 '+top+'V'+bot+'" stroke="'+vio+'" stroke-dasharray="4 4"/><circle r="4.8" id="hd" stroke="'+vio+'" stroke-width="3" fill="#fff"/></g>';
 hchart.innerHTML=svg;
 hchart.setAttribute('aria-valuemin',a+1);hchart.setAttribute('aria-valuemax',b+1);
 el('histText').textContent=peakView?'61 lecturas diarias · mayo y junio de 1983':'365 lecturas diarias · enero a diciembre de 1983';
 htick(148,false)
}
function htick(i,visible){
 if(!hc)return;
 const {w,x,y,a,b}=hc;
 hfocus=Math.max(a,Math.min(b,i));let val=hydro.year83[hfocus];
 hchart.setAttribute('aria-valuenow',hfocus+1);hchart.setAttribute('aria-valuetext',hdate(hfocus)+' · '+num(val)+' m');
 htip.hidden=!visible;
 el('hp').setAttribute('visibility',visible?'visible':'hidden');if(!visible)return;
 el('hp').setAttribute('transform','translate('+x(hfocus)+' 0)');el('hd').setAttribute('cy',y(val));
 htip.innerHTML=hdate(hfocus)+'<b>'+num(val)+' m</b>';
 htip.style.left=Math.max(0,Math.min(w-htip.offsetWidth,x(hfocus)-htip.offsetWidth/2))+'px';
 htip.style.top=(y(val)<86?y(val)+14:y(val)-htip.offsetHeight-12)+'px'
}
function hpoint(e){
 const {a,b,x}=hc;
 htick(Math.round(a+(e.clientX-hbox.getBoundingClientRect().left-x(a))*(b-a)/(x(b)-x(a))),true)
}
hchart.onpointerdown=hpoint;
hchart.onpointermove=e=>{if(e.pointerType==='mouse'||e.buttons)hpoint(e)};
hchart.onpointerleave=e=>{if(e.pointerType==='mouse')htick(hfocus,false)};
hchart.onfocus=()=>htick(hfocus,true);hchart.onblur=()=>htick(hfocus,false);
hchart.onkeydown=e=>{
 const keys={ArrowLeft:hfocus-1,ArrowRight:hfocus+1,ArrowUp:hfocus+1,ArrowDown:hfocus-1,Home:hc.a,End:hc.b,Escape:hfocus};
 if(e.key in keys){e.preventDefault();htick(keys[e.key],e.key!=='Escape')}
};
document.addEventListener('pointerdown',e=>{if(!hbox.contains(e.target))htick(hfocus,false)});
all('[data-history]').forEach(btn=>btn.onclick=()=>{peakView=btn.dataset.history==='peak';pressed('[data-history]',btn);renderHistory()});
renderHistory();if('ResizeObserver' in window)new ResizeObserver(renderHistory).observe(hbox);else window.addEventListener('resize',renderHistory);
