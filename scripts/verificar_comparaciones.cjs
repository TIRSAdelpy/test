const fs=require('fs'),vm=require('vm'),assert=require('assert');
const CTX={window:{},console};
vm.createContext(CTX);vm.runInContext(fs.readFileSync('lluvia-datos.js','utf8'),CTX);
const L=CTX.window.LLUVIA;
const periods={'1983':'1983-05-25','1992':'1992-05-25','2015':'2015-12-25','2026':'2026-12-15','2016':'2016-01-09'};
const got={};
for(const [key,ds] of Object.entries(periods)){
const d=new Date(ds+'T00:00:00Z');got[key]=L.daily[key][(d-Date.UTC(Number(key),0,1))/86400000]
}
assert.deepStrictEqual(got,{1983:57.6,1992:43.1,2015:72,2026:141.6,2016:124.6});
for(const y of ['1983','1992','2015'])console.log(y,got[y],(got[2026]/got[y]).toFixed(2)+'×');
const h=fs.readFileSync('index.html','utf8'),j=fs.readFileSync('lluvia.js','utf8');assert(!h.includes('lluvia-estimada-titulo'));assert(!h.includes('8,80 y 9,20'));assert(!h.includes('128 mm'));assert(h.includes('124,6 mm'));assert(j.includes('archivo(E.f[w])'));assert(j.includes('archivo(k[2])'));assert(!j.includes('L.q['));assert(!j.includes('L.ins['));assert(!L.q&&!L.ins);
vm.runInContext(fs.readFileSync('mapas-quincenas.js','utf8'),CTX);
for(const m of Object.values(CTX.window.MAPAS_QUINCENAS))assert(fs.existsSync(m.src));
for(const y of ['1983','1992','2015','2026'])assert(CTX.window.MAPAS_QUINCENAS[y].src.endsWith('comparador-'+y+'.png'));
console.log('Coherencia numérica y referencias OK');
// DOM mínimo y reloj simulado: selección histórica, arrastre, extremos y barrido.
const els={};
const make=()=>({classList:{toggle(k,v){this[k]=v},add(k){this[k]=true},remove(k){this[k]=false},contains(k){return !!this[k]}},
 value:'50',hidden:false,textContent:'',style:{setProperty(k,v){this[k]=v}},
 addEventListener(k,f){this[k]=f},setAttribute(k,v){this[k]=v},append(n){this.textContent+=n.textContent},insertAdjacentHTML(){},setPointerCapture(){},getBoundingClientRect(){return {left:0,width:500}}});
for(const id of ['#lluvia','#zoneText','#rainSum','#rainBeforePeak','#comparisonMap','#mapNote','#comparisonImages','#mapSlider','#rainMapPast','#rainMapNow','#comparisonPastDate','#comparisonNowDate','#mapPastOnly','#mapNowOnly','#mapPlay','.swline','span'])els[id]=make();
els['#comparisonImages'].querySelector=k=>els[k];els['#mapPlay'].querySelector=k=>els[k];
const rows=['2026','2015','1983','1992'].map(y=>{const r=make(),o=make(),bar=make();r.dataset={year:y};o.dataset={year:y};r.querySelector=k=>k==='.rval'?o:bar;return r});
let now=0,next=0,frames=new Map();
const step=t=>{now+=t;const tasks=[...frames.values()];frames.clear();tasks.forEach(f=>f(now));};
const context={L,window:CTX.window,PL:{Pilar:['Pilar','r']},calm:false,seen(){},document:{createElement:make},DAY:864e5,day:s=>new Date(s+'T12:00:00Z'),num:(v,n=1)=>v.toFixed(n).replace('.',','),$: (s,r)=>r?r.querySelector(s):els[s],$$:(s)=>s==='button.rainrow'?rows.slice(1):rows,
 performance:{now:()=>now},requestAnimationFrame:f=>{frames.set(++next,f);return next},cancelAnimationFrame:i=>frames.delete(i)};
vm.createContext(context);
vm.runInContext(j.slice(j.indexOf('/* 1. La quincena'),j.indexOf("$$('[data-legend]')")),context);
assert(els['#rainSum'].textContent.includes('2,46'));assert(!els['#comparisonMap'].hidden);
rows[3].click();assert(els['#rainSum'].textContent.includes('3,29'));assert(els['#rainMapPast'].src.endsWith('comparador-1992.png'));
rows[1].click();assert(els['#rainSum'].textContent.includes('1,97'));assert(els['#rainMapPast'].src.endsWith('comparador-2015.png'));
rows[2].click();assert(els['#rainMapPast'].src.endsWith('comparador-1983.png'));assert(els['#rainBeforePeak'].textContent==='124,6 mm');
els['#mapSlider'].value=26;els['#mapSlider'].input();assert.equal(els['#comparisonImages'].style['--p'],'26%');
els['#comparisonImages'].pointerdown({button:0,pointerId:1,clientX:150});els['#comparisonImages'].pointermove({clientX:400});els['#comparisonImages'].pointerup();assert.equal(els['#comparisonImages'].style['--p'],'80%');
els['#mapPastOnly'].click();step(650);assert.equal(els['#mapSlider'].value,100);
els['#mapNowOnly'].click();step(650);assert.equal(els['#mapSlider'].value,0);
els['#mapPlay'].click();step(1300);assert(els['#mapSlider'].value>0);assert.equal(els['#mapPlay']['aria-pressed'],'true');
els['#mapPlay'].click();assert.equal(els['#mapPlay']['aria-pressed'],'false');assert.equal(frames.size,0);
console.log('Selección histórica, arrastre, extremos y barrido verificados');
