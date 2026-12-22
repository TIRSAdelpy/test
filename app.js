'use strict';
const el=id=>document.getElementById(id);
const all=q=>[...document.querySelectorAll(q)];
const num=v=>v.toFixed(2).replace('.',',');
let chartLevels=levels, historical=hydro.previous;
let startDate='2026-11-22', forecastCutoff='2026-12-22', issuedOn=forecastCutoff;
const shortDate=new Intl.DateTimeFormat('es-PY',{day:'numeric',month:'short',timeZone:'UTC'});
const dateOffset=(iso,days)=>new Date(Date.parse(iso+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const displayDay=iso=>shortDate.format(new Date(iso+'T00:00:00Z')).replace(/\.$/,'');
const dateAt=i=>displayDay(dateOffset(startDate,i));
let lastObserved=30, firstForecast=lastObserved+1, lastIndex=chartLevels.length-1;
let lastShortForecast=lastObserved+3;
let percentileBounds=[[8.80713,8.87046],[8.96777,9.08709],[9.14771,9.32521],[9.31179,9.55475],[9.44743,9.72848],[9.57945,9.9185],[9.70341,10.09444]];
const labelAt=i=>i<=lastObserved?'Observado':i<=lastShortForecast?'Estimado el '+displayDay(issuedOn):'Proyección exploratoria del '+displayDay(issuedOn);
const chart=el('chart'), box=el('plot'),tip=el('tip');
let period=7, start=firstForecast-period, active=lastObserved, coord;
const readingDate=el('readingDate');
const editionDate=readingDate.dateTime;
const dateLabel=new Intl.DateTimeFormat('es-PY',{dateStyle:'long',timeZone:'UTC'});
const paraguayDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Asuncion'});
const sourceFile='https://raw.githubusercontent.com/TIRSAdelpy/Niveles_Pilar/main/data/niveles_dmh.json';
const dayMs=86400000;
let currentReading={date:editionDate,level:chartLevels[lastObserved],dayChange:18,weekChange:1.38};
const asDate=iso=>new Date(iso+'T00:00:00Z');
const changeText=(change,days)=>(change>0?'+':'')+(days===1?change+' cm':num(change)+' m');

function renderReading(today){
 const {date,level,dayChange,weekChange}=currentReading;
 readingDate.dateTime=date;
 readingDate.textContent=dateLabel.format(asDate(date));
 el('readingLevel').firstChild.nodeValue=num(level)+' ';
 el('readingChanges').hidden=dayChange==null&&weekChange==null;
 for(const [id,change,days] of [['readingDayChange',dayChange,1],['readingWeekChange',weekChange,7]]){
  const label=el(id);
  label.parentElement.hidden=change==null;
  if(change!=null)label.textContent=changeText(change,days);
 }
 const notice=el('readingStatus');
 notice.hidden=date===today;
 notice.textContent=date<today?'La DMH todavía no figura con una lectura para hoy en esta página. Se muestra la última disponible.':'';
}

async function updateReading(){
 const today=paraguayDay.format(new Date());
 try{
  const response=await fetch(sourceFile,{cache:'no-cache',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Lectura de la DMH no disponible');
  const data=await response.json();
  const pilar=data.estaciones?.find(station=>station.id==='pilar'&&station.codigo==='2000086255');
  const valid=(pilar?.mediciones||[]).filter(({fecha,nivel_m})=>
   typeof fecha==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(fecha)&&
   Number.isFinite(+asDate(fecha))&&asDate(fecha).toISOString().slice(0,10)===fecha&&fecha<=today&&
   Number.isFinite(nivel_m)&&nivel_m>=-5&&nivel_m<=25);
  const sorted=valid.sort((a,b)=>b.fecha.localeCompare(a.fecha));
  const latest=sorted[0];
  if(latest&&latest.fecha>=currentReading.date){
   const level=latest.nivel_m;
   const previous=days=>{
    const iso=new Date(+asDate(latest.fecha)-days*dayMs).toISOString().slice(0,10);
    return sorted.find(item=>item.fecha===iso)?.nivel_m;
   };
   const day=previous(1),week=previous(7),sameReading=latest.fecha===currentReading.date&&level===currentReading.level;
   currentReading={
    date:latest.fecha,level,
    dayChange:day==null?(sameReading?currentReading.dayChange:null):Math.round((level-day)*100),
    weekChange:week==null?(sameReading?currentReading.weekChange:null):Math.round((level-week)*100)/100
   };
  }
 }catch{
  // The date on the retained reading makes a missing or delayed refresh visible.
 }
 renderReading(today);
}
el('past').hidden=paraguayDay.format(new Date())<=editionDate;
function forecastTable(id, days){
 const body=el(id).querySelector('tbody');
 body.innerHTML=days.map(({fecha,p10,p50,p90})=>'<tr><th scope="row">'+displayDay(fecha)+'</th><td>'+num(p10)+'</td><td class="p50">'+num(p50)+'</td><td>'+num(p90)+'</td></tr>').join('');
}

function historicLevel(iso){
 const monthDay=iso.slice(5);
 if(monthDay>='11-22')return hydro.previous[(Date.parse('1982-'+monthDay)-Date.parse('1982-11-22'))/dayMs];
 if(monthDay==='02-29')return null;
 return hydro.year83[(Date.parse('1983-'+monthDay)-Date.parse('1983-01-01'))/dayMs];
}

function applyForecast(report,today){
 const {version,corte,emision,inicio_observaciones:inicio,observaciones,prevision,rezago_estaciones_dias:lag}=report;
 const isDate=iso=>typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(iso)&&Number.isFinite(+asDate(iso))&&asDate(iso).toISOString().slice(0,10)===iso;
 if(version!==1||!isDate(emision)||!isDate(corte)||!isDate(inicio)||emision<corte||emision>today||corte<forecastCutoff||emision<issuedOn||
    !Array.isArray(observaciones)||observaciones.length!==31||dateOffset(inicio,30)!==corte||
    !observaciones.every(v=>v===null||(Number.isFinite(v)&&v>=-5&&v<=25))||observaciones.at(-1)===null||
    ![0,1].includes(lag)||!Array.isArray(prevision)||prevision.length!==7||
    !prevision.every((p,i)=>p&&p.fecha===dateOffset(corte,i+1)&&[p.p10,p.p50,p.p90].every(Number.isFinite)&&p.p10<=p.p50&&p.p50<=p.p90))return;
 startDate=inicio;forecastCutoff=corte;issuedOn=emision;
 chartLevels=[...observaciones,...prevision.map(p=>p.p50)];
 historical=chartLevels.map((_,i)=>historicLevel(dateOffset(startDate,i)));
 lastObserved=observaciones.length-1;firstForecast=lastObserved+1;lastIndex=chartLevels.length-1;lastShortForecast=lastObserved+3;
 percentileBounds=prevision.map(p=>[p.p10,p.p90]);
 const summary=(from,to)=>displayDay(prevision[from].fecha)+' al '+displayDay(prevision[to].fecha);
 el('forecastTitle').textContent='Previsión del '+summary(0,2);
 el('forecastIssue').textContent='Emisión del '+dateLabel.format(asDate(emision))+' · base observada del '+displayDay(corte)+'.'+(lag?' Otras estaciones con un día de rezago.':'');
 el('forecastLongTitle').textContent='Proyección exploratoria del '+summary(3,6);
 el('forecastDialogTitle').textContent='Percentiles del '+summary(0,6);
 forecastTable('forecastShort',prevision.slice(0,3));
 forecastTable('forecastLong',prevision.slice(3));
 forecastTable('forecastDialog',prevision);
 const outside=prevision.filter(p=>Array.isArray(p.fuera_del_ajuste)&&p.fuera_del_ajuste.length).map(p=>displayDay(p.fecha));
 el('forecastLongNote').hidden=!outside.length;
 el('forecastLongNote').textContent=outside.length?'El ascenso reciente queda fuera del rango del ajuste en estas estimaciones: '+outside.join(', ')+'.':'';
 el('archiveVerification').hidden=corte!==editionDate;
 el('vs').textContent='Comparación por fecha con la crecida de 1982–83.';
 el('editionNotice').textContent='La última previsión disponible se emitió el '+dateLabel.format(asDate(emision))+'.';
 el('past').hidden=emision===today;
 draw();
}

async function updateForecast(){
 const today=paraguayDay.format(new Date());
 try{
  const response=await fetch(sourceFile.replace('niveles_dmh.json','pronostico_pilar.json'),{cache:'no-cache',signal:AbortSignal.timeout(8000)});
  if(response.ok)applyForecast(await response.json(),today);
 }catch{
  // Keep the previous forecast and its true issue date if the update is unavailable.
 }
 el('past').hidden=issuedOn===today;
}
function draw(){
 const w=box.clientWidth,h=box.clientHeight;
 if(w<=0||h<=0)return;
 const left=w<430?38:48,right=w<430?79:89,top=28,bottom=h-30;
 const current=chartLevels.slice(start).filter(Number.isFinite);
 const compare=el('compare').checked?historical.slice(start).filter(Number.isFinite):[];
 const low=Math.floor((Math.min(...current,...compare,...percentileBounds.map(range=>range[0]))-.04)*2)/2;
 const high=Math.ceil((Math.max(...current,...compare,...percentileBounds.map(range=>range[1]))+.1)*2)/2;
 const step=high-low>3?1:.5;
 const x=i=>left+(w-right-left)*(i-start)/(lastIndex-start),y=v=>bottom-(bottom-top)*(v-low)/(high-low);
 coord={x,y,w,h,top,bottom};
 const color='#0478a6',amber='#983d02';
 const line=(a,b,series=chartLevels)=>series.map((n,i)=>i<a||i>b||!Number.isFinite(n)?'':(i===a||!Number.isFinite(series[i-1])?'M':'L')+x(i)+' '+y(n)).join('');
 const mark=(a,b,t,anchor='middle',fill='#486577',sz=13,wt=400)=>'<text x="'+a+'" y="'+b+'" fill="'+fill+'" font-size="'+sz+'" font-weight="'+wt+'" text-anchor="'+anchor+'">'+t+'</text>';
 let svg='<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3ca9d1" stop-opacity=".28"/><stop offset="100%" stop-color="#3ca9d1" stop-opacity=".025"/></linearGradient></defs>';
 svg+='<rect x="'+x(lastObserved)+'" y="'+top+'" width="'+(x(lastIndex)-x(lastObserved))+'" height="'+(bottom-top)+'" fill="#fff7eb"/>';
 for(let v=low;v<=high+.001;v+=step){
  svg+='<path d="M'+left+' '+y(v)+'H'+(w-right)+'" stroke="#d3e2e9" stroke-dasharray="3 4"/>';
  svg+=mark(left-9,y(v)+4,v.toFixed(1).replace('.',','),'end');
 }
 svg+=mark(left-9,13,'m','end','#365568',14,700);
 const tickCount=Math.min(lastIndex-start+1,w>710&&period===7?10:w>610?7:w>440?5:w>315?4:3);
 for(let j=0;j<tickCount;j++){
  let i=start+Math.round(j*(lastIndex-start)/(tickCount-1));
  svg+=mark(x(i),h-6,dateAt(i),j===tickCount-1?'end':j===0?'start':'middle');
 }
 if(chartLevels.slice(start,lastObserved+1).every(Number.isFinite))svg+='<path fill="url(#sky)" d="'+line(start,lastObserved)+'L'+x(lastObserved)+' '+bottom+'H'+left+'Z"/>';
 svg+='<path d="M'+x(lastObserved)+' '+top+'V'+bottom+'" stroke="#90abb8" stroke-dasharray="4 4"/>';
 const point=(t,v)=>x(t)+','+y(v);
 const upper=percentileBounds.map((range,j)=>point(firstForecast+j,range[1]));
 const lower=percentileBounds.map((range,j)=>point(firstForecast+j,range[0])).reverse();
 svg+='<polygon class="percentile-band" points="'+[point(lastObserved,chartLevels[lastObserved]),...upper,...lower].join(' ')+'"/>';
 if(el('compare').checked){
  svg+='<path d="'+line(start,lastIndex,historical)+'" fill="none" stroke="#765a98" stroke-width="2.3" stroke-dasharray="5 5"/>';
 }
 svg+='<path d="'+line(start,lastObserved)+'" fill="none" stroke="'+color+'" stroke-width="3.3"/><path d="'+line(lastObserved,lastShortForecast)+'" fill="none" stroke="'+amber+'" stroke-width="2.5" stroke-dasharray="6 6"/>';
 svg+='<path d="'+line(lastShortForecast,lastIndex)+'" fill="none" stroke="'+amber+'" stroke-width="2.5" stroke-dasharray="2 5"/>';
 for(let i=start;i<=lastIndex;i++){
  if(!Number.isFinite(chartLevels[i])||(period===30&&i!==start&&i<lastObserved))continue;
  const c=i>lastObserved?amber:color;
  if(i===lastObserved)svg+='<circle cx="'+x(i)+'" cy="'+y(chartLevels[i])+'" r="11" fill="#0376a624"/>';
  svg+='<circle cx="'+x(i)+'" cy="'+y(chartLevels[i])+'" r="'+(i===lastObserved?5.6:i>lastObserved?4:3.55)+'" fill="'+(i<=lastObserved?c:'white')+'" stroke="'+(i<=lastObserved?'white':c)+'" stroke-width="2"/>';
 }
 svg+=mark(x(lastObserved)+(period===1?1:-10),y(chartLevels[lastObserved])-(el('compare').checked?21:14),num(chartLevels[lastObserved]),period===1?'start':'end','#005c82',15,700);
 const [p10,p90]=percentileBounds.at(-1);
 const endLabels=[['P90',p90],['P50',chartLevels[lastIndex]],['P10',p10]];
 const labelPositions=endLabels.map((row,j)=>j?0:Math.max(top+8,y(row[1])));
 for(let j=1;j<labelPositions.length;j++)labelPositions[j]=Math.max(y(endLabels[j][1]),labelPositions[j-1]+17);
 const moveUp=Math.max(0,labelPositions.at(-1)-(bottom-7));
 endLabels.forEach(([label,value],j)=>{
  const edge=x(lastIndex),labelY=labelPositions[j]-moveUp;
  const ink=label==='P50'?'#823905':'#435268';
  svg+='<path class="percentile-guide" d="M'+(edge+4)+' '+y(value)+'L'+(edge+12)+' '+labelY+'"/>';
  svg+=mark(w-3,labelY+4,label+' '+num(value),'end',ink,w<430?11:12,label==='P50'?700:600);
 });
 if(period!==1&&Number.isFinite(chartLevels[start])&&(period<30||w>460))svg+=mark(x(start)+1,y(chartLevels[start])-14,num(chartLevels[start]),'start','#075f83',14,700);
 svg+='<g id="focusPt" visibility="hidden"><path stroke="#386076" stroke-dasharray="3 4" d="M0 '+top+'V'+bottom+'"/><circle id="focusDot" r="5.5" fill="white" stroke-width="3"/></g>';
 chart.innerHTML=svg;
 chart.setAttribute('aria-valuemax',lastIndex-start);
 tick(lastObserved,false);el('dates').textContent=dateAt(start)+' al '+dateAt(lastIndex)+' de '+dateOffset(startDate,lastIndex).slice(0,4);
}
function tick(i,visible){
 if(!coord)return;
 const {x,y,w,h}=coord;active=Math.max(start,Math.min(lastIndex,i));
 chart.setAttribute('aria-valuenow',active-start);
 const bounds=percentileBounds[active-firstForecast];
 const value=Number.isFinite(chartLevels[active])?num(chartLevels[active]):null;
 const percentiles=bounds?['P10 '+num(bounds[0])+' m','P50 '+value+' m','P90 '+num(bounds[1])+' m']:[];
 chart.setAttribute('aria-valuetext',[dateAt(active),labelAt(active),...(bounds?percentiles:[value===null?'Sin lectura':value+' metros'])].join(' · '));
 tip.hidden=!visible;const g=el('focusPt');if(!g)return;
 g.setAttribute('visibility',visible?'visible':'hidden');
 if(!visible)return;
 g.setAttribute('transform','translate('+x(active)+' 0)');
 el('focusDot').setAttribute('cy',value===null?-30:y(chartLevels[active]));el('focusDot').setAttribute('stroke',active>lastObserved?'#bd5807':'#0478a6');
 tip.innerHTML=dateAt(active)+' · '+labelAt(active)+'<b>'+(bounds?'P50 · ':'')+(value===null?'Sin lectura':value+' m')+'</b>';
 if(bounds)tip.innerHTML+='<span class="tip-percentiles">'+percentiles[0]+' · '+percentiles[2]+'</span>';
 if(el('compare').checked&&Number.isFinite(historical[active]))tip.innerHTML+='<span>1982–83 · '+num(historical[active])+' m</span>';
 const tw=tip.offsetWidth,th=tip.offsetHeight,xx=x(active),yy=value===null?coord.top:y(chartLevels[active]);
 const side=active>=firstForecast&&(xx>=tw+16||w-xx>=tw+16);
 const tx=side?(xx>=tw+16?xx-tw-16:xx+16):xx-tw/2;
 const ty=side?yy-th/2:yy<th+14?yy+12:yy-th-12;
 tip.style.left=Math.max(0,Math.min(w-tw,tx))+'px';
 tip.style.top=Math.max(0,Math.min(h-th,ty))+'px';
}
function pointer(e){
 if(!coord)return;
 const {x}=coord,px=e.clientX-box.getBoundingClientRect().left;
 tick(Math.round(start+(px-x(start))*(lastIndex-start)/(x(lastIndex)-x(start))),true);
}
chart.onpointerdown=pointer;
chart.onpointermove=e=>{if(e.pointerType==='mouse'||e.buttons)pointer(e)};
chart.onpointerleave=e=>{if(e.pointerType==='mouse')tick(active,false)};
chart.onblur=()=>tick(active,false);
chart.onfocus=()=>tick(active,true);
chart.onkeydown=e=>{
 const a={ArrowLeft:active-1,ArrowDown:active-1,ArrowRight:active+1,ArrowUp:active+1,Home:start,End:lastIndex,Escape:active};
 if(e.key in a){e.preventDefault();tick(a[e.key],e.key!=='Escape')}
};
document.addEventListener('pointerdown',e=>{if(!box.contains(e.target))tick(active,false)});
const pressed=(q,btn)=>all(q).forEach(n=>n.setAttribute('aria-pressed',String(n===btn)));
all('[data-period]').forEach(b=>b.onclick=()=>{period=+b.dataset.period;start=firstForecast-period;pressed('[data-period]',b);draw()});
el('compare').onchange=()=>{el('vs').hidden=!el('compare').checked;draw()};
draw();if('ResizeObserver' in window)new ResizeObserver(draw).observe(box);else window.addEventListener('resize',draw);
el('viewTable').onclick=()=>{
 el('periodText').textContent=el('dates').textContent;
 const compare=el('compare').checked;
 el('thPast').hidden=!compare;
 el('leveltable').innerHTML=chartLevels.slice(start).map((v,j)=>'<tr><td>'+dateAt(j+start)+'</td><td>'+(v===null?'—':num(v)+' m')+'</td><td>'+labelAt(j+start)+'</td>'+(compare?'<td>'+(Number.isFinite(historical[start+j])?num(historical[start+j])+' m':'—')+'</td>':'')+'</tr>').join('');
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
  const snapshot=currentReading;
  text(dateLabel.format(asDate(snapshot.date)),1012,82,26,'#28617a',true,'right');
  ctx.drawImage(image,0,80,770,257,0,147,1080,360);
  text('Río Paraguay en Pilar',65,619,74);
  text('Nivel observado en el puerto',67,688,39,'#395e74',false);
  text(num(snapshot.level)+' m',62,894,190,'#03648d');
  if(snapshot.dayChange!=null)text(changeText(snapshot.dayChange,1)+' en 24 h',68,989,43,'#006f77');
  if(snapshot.weekChange!=null)text(changeText(snapshot.weekChange,7)+' en 7 días',1012,989,43,'#006f77',true,'right');
  ctx.fillStyle='#d9e9ef';ctx.fillRect(68,1053,944,3);
  text('Escala hidrométrica del puerto de Pilar',68,1133,40);
  text('Fuente de los niveles · DMH',68,1284,28,'#395e74',false);
  text('CPI-CTC-TIRSA S.A.',1012,1284,28,'#395e74',true,'right');
  const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='CPI-CTC-TIRSA-Pilar-'+snapshot.date+'.png';
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  status.textContent='Imagen lista · 1080 × 1350 px. Incluye solo las mediciones confirmadas.'
 }catch{status.textContent='No se pudo preparar la imagen. Volvé a intentar cuando se haya cargado la ilustración.'}
};
function refreshReports(){updateReading();updateForecast();}
refreshReports();
window.setInterval(refreshReports,15*60*1000);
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
