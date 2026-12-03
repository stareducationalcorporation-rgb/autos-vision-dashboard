/* Análisis del dashboard (lógica original adaptada a Supabase) */
const $=id=>document.getElementById(id),fmt=n=>Math.round(n).toLocaleString('es-PE'),pct=(x,d=0)=>(x*100).toFixed(d)+'%';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const med=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),h=s.length>>1;return s.length%2?s[h]:(s[h-1]+s[h])/2};
const mean=a=>a.reduce((x,y)=>x+y,0)/(a.length||1);
const toast=(m,err)=>{const t=$('toast');t.textContent=m;t.className='toast on'+(err?' err':'');clearTimeout(t._h);t._h=setTimeout(()=>t.className='toast',6000)};
let CUR='S/ ',DU='km',REF=new Date().getFullYear(),SRC='Base de datos';
const money=n=>n==null||isNaN(n)?'—':(Math.abs(n)>=1e6?CUR+(n/1e6).toFixed(1)+' M':CUR+fmt(n));
const FL={Diesel:'Diésel',Petrol:'Gasolina',Hybrid:'Híbrido',Electric:'Eléctrico',Other:'Otro'},TL={Automatic:'Automática','Semi-Auto':'Semiautomática',Manual:'Manual'};
const SEGS=['Sedán/hatch','SUV','Lujo/deportivo','Eléctrico','Otro'],SC={'Sedán/hatch':'rgba(255,255,255,.55)','SUV':'#c58bff','Lujo/deportivo':'#5ad1ff','Eléctrico':'#3fd68a','Otro':'#ffb054'};
function segOf(m){const s=m.trim();if(/^(X\d|iX)/i.test(s)||/\b(suv|crossover|4x4)\b/i.test(s))return 'SUV';if(/^i3|^i4|^iX|electr/i.test(s))return 'Eléctrico';if(/^(M\d|Z\d|i8)|^[678] ?Series/i.test(s))return 'Lujo/deportivo';return 'Sedán/hatch'}
function normSeg(v,m){const s=String(v||'').toLowerCase();if(!s)return segOf(m);if(/suv|todoterreno|crossover|camioneta/.test(s))return 'SUV';if(/lujo|deport|coup|convert|roadster|sport/.test(s))return 'Lujo/deportivo';if(/electr/.test(s))return 'Eléctrico';if(/sed|hatch|compact|familiar|berlina|touring|wagon/.test(s))return 'Sedán/hatch';return 'Otro'}
const normFuel=v=>{const s=String(v||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');if(!s.trim())return null;if(/diesel|dsl|gasoil|petroleo/.test(s))return 'Diesel';if(/hibr|hybr|phev|hev/.test(s))return 'Hybrid';if(/electr|bev|\bev\b/.test(s))return 'Electric';if(/petrol|gasol|nafta|benc|gas\b|gnv|glp/.test(s))return /gnv|glp/.test(s)?'Other':'Petrol';return 'Other'};
const normTr=v=>{const s=String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');if(!s.trim())return null;if(/semi|tiptronic|secuencial|dual|dct|dsg/.test(s))return 'Semi-Auto';if(/manual|mecan|mt\b|standard|estandar/.test(s))return 'Manual';if(/auto|cvt|at\b/.test(s))return 'Automatic';return null};

/* ---------- import ---------- */
function parseCSV(text){text=text.replace(/^﻿/,'');const first=text.split(/\r?\n/,1)[0];let dl=',',best=-1;for(const c of [';',',','\t','|']){const n=first.split(c).length;if(n>best){best=n;dl=c}}
 const rows=[];let row=[],f='',q=false;for(let i=0;i<text.length;i++){const ch=text[i];if(q){if(ch==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}else if(ch==='"'&&f==='')q=true;else if(ch===dl){row.push(f);f=''}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}else f+=ch}
 if(f!==''||row.length){row.push(f);rows.push(row)}const H=(rows.shift()||[]).map(h=>h.trim());return rows.filter(r=>r.some(c=>String(c).trim()!=='')).map(r=>Object.fromEntries(H.map((h,i)=>[h,r[i]??''])))}
const norm=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const COLS={m:['model','modelo','version','vehiculo','auto'],y:['year','ano','anio','anomodelo','aniomodelo','yearmodel','modelyear','anodefabricacion','fabricacion'],p:['price','precio','preciodeventa','precioventa','valor','importe','monto','venta'],t:['transmission','transmision','caja','cajadecambios','tipodecaja'],km:['mileage','kilometraje','km','kms','millas','recorrido','odometro'],f:['fueltype','fuel','combustible','tipodecombustible','motorizacion'],e:['enginesize','motor','cilindrada','litros','engine'],seg:['segmento','segment','carroceria','tipo','bodytype','categoria'],fv:['fechaventa','fechadeventa','fecha','date','saledate','fechaemision'],mk:['marca','brand','make','fabricante']};
function mapCols(H){const N=H.map(norm),m={};for(const [k,c] of Object.entries(COLS)){let i=-1;for(const x of c){i=N.indexOf(x);if(i>=0)break}if(i<0)for(const x of c){i=N.findIndex(h=>h.startsWith(x)&&!Object.values(m).includes(H[N.indexOf(h)]));if(i>=0)break}if(i>=0)m[k]=H[i]}return m}
const num=v=>{if(typeof v==='number')return v;let s=String(v??'').trim().replace(/[^\d.,-]/g,'');if(!s)return null;if(s.includes(',')&&s.includes('.'))s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');else if(s.includes(','))s=/,\d{3}$/.test(s)?s.replace(/,/g,''):s.replace(',','.');else if(/^\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,'');const n=parseFloat(s);return isNaN(n)?null:n};
function rowsToCars(rows){if(!rows.length)throw new Error('El archivo no tiene filas de datos.');const H=Object.keys(rows[0]),C=mapCols(H);
 const miss=['m','y','p'].filter(k=>!C[k]);if(miss.length)throw new Error('Faltan columnas obligatorias: '+miss.map(k=>({m:'modelo',y:'año del modelo',p:'precio'})[k]).join(', ')+'.');
 const out=[];let bad=0;for(const r of rows){let y=r[C.y];y=y instanceof Date?y.getFullYear():num(y);const p=num(r[C.p]),m=String(r[C.m]??'').trim();if(!m||!y||y<1950||y>2100||!p||p<=0){bad++;continue}
  out.push({m,y:Math.round(y),p,t:C.t?normTr(r[C.t]):null,km:C.km?num(r[C.km]):null,f:C.f?normFuel(r[C.f]):null,e:C.e?num(r[C.e]):null,seg:C.seg?normSeg(r[C.seg],m):segOf(m),fv:C.fv?parseFecha(r[C.fv]):null,mk:C.mk?String(r[C.mk]??'').trim()||null:null})}
 if(!out.length)throw new Error('No hay filas válidas. Revisa las columnas de modelo, año y precio.');
 const sample=C.p+' '+rows.slice(0,80).map(r=>String(r[C.p])).join(' '),Hn=H.map(norm);
 const cur=/S\/|PEN|soles/i.test(sample)?'S/':/US\$|USD|\$/.test(sample)?'$':/€/.test(sample)?'€':/£|GBP/.test(sample)?'£':(Hn.includes('mpg')||Hn.includes('tax'))?'£':'S/';
 const du=C.km?(/mile|milla/i.test(C.km)?'millas':'km'):'km';return {cars:out,bad,cols:C,cur,du}}

/* ---------- regression ---------- */
function solve(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];const d=A[i][i]||1e-12;for(let r=i+1;r<n;r++){const f=A[r][i]/d;if(!f)continue;for(let c=i;c<n;c++)A[r][c]-=f*A[i][c];b[r]-=f*b[i]}}
 const x=new Array(n).fill(0);for(let i=n-1;i>=0;i--){let s=b[i];for(let c=i+1;c<n;c++)s-=A[i][c]*x[c];x[i]=s/(A[i][i]||1e-12)}return x}
function fit(D,opt){const has={km:opt.km&&D.some(r=>r.km!=null),e:opt.e&&D.some(r=>r.e!=null),f:opt.f&&D.some(r=>r.f),t:opt.t&&D.some(r=>r.t)};
 const kmM=med(D.filter(r=>r.km!=null).map(r=>r.km)),eM=med(D.filter(r=>r.e!=null).map(r=>r.e));
 const cnt=k=>{const m=new Map();D.forEach(r=>{const v=r[k];if(v!=null)m.set(v,(m.get(v)||0)+1)});return [...m.entries()].sort((a,b)=>b[1]-a[1])};
 const lev=(k,min,base)=>{const c=cnt(k).filter(x=>x[1]>=min).map(x=>x[0]);const b=base&&c.includes(base)?base:c[0];return {base:b,lv:c.filter(x=>x!==b)}};
 const L={m:lev('m',5),f:has.f?lev('f',5,'Diesel'):{lv:[]},t:has.t?lev('t',5,'Automatic'):{lv:[]}};
 const names=['b0','age'];if(has.km)names.push('km');if(has.e)names.push('eng');L.m.lv.forEach(v=>names.push('m:'+v));L.f.lv.forEach(v=>names.push('f:'+v));L.t.lv.forEach(v=>names.push('t:'+v));
 const row=(r,ageAdd=0,kmAdd=0)=>{const x=[1,(r.a??REF-r.y)+ageAdd];if(has.km)x.push(((r.km??kmM)+kmAdd)/1e4);if(has.e)x.push(r.e??eM);L.m.lv.forEach(v=>x.push(r.m===v?1:0));L.f.lv.forEach(v=>x.push(r.f===v?1:0));L.t.lv.forEach(v=>x.push(r.t===v?1:0));return x};
 const run=rows=>{const k=names.length,A=Array.from({length:k},()=>new Array(k).fill(0)),b=new Array(k).fill(0);for(const r of rows){const x=row(r),y=Math.log(r.p);for(let i=0;i<k;i++){if(!x[i])continue;b[i]+=x[i]*y;for(let j=0;j<k;j++)A[i][j]+=x[i]*x[j]}}for(let i=1;i<k;i++)A[i][i]+=1e-6*rows.length;return solve(A,b)};
 let rows=D,beta=run(rows);const pred=(r,bt=beta,a=0,km=0)=>row(r,a,km).reduce((s,v,i)=>s+v*bt[i],0);
 let res=rows.map(r=>Math.log(r.p)-pred(r)),sd=Math.sqrt(mean(res.map(x=>x*x)));const keep=rows.filter((r,i)=>Math.abs(res[i])<=8*sd);
 if(keep.length<rows.length&&keep.length>names.length*3){rows=keep;beta=run(rows);res=rows.map(r=>Math.log(r.p)-pred(r))}
 const ly=rows.map(r=>Math.log(r.p)),my=mean(ly),sst=ly.reduce((s,v)=>s+(v-my)**2,0),sse=res.reduce((s,v)=>s+v*v,0);
 const B=Object.fromEntries(names.map((n,i)=>[n,beta[i]]));
 return {B,has,L,kmM,eM,r2:1-sse/sst,smear:mean(res.map(Math.exp)),dropped:D.length-rows.length,n:rows.length,
  price:(r,ageAdd=0,kmAdd=0)=>Math.exp(pred(r,beta,ageAdd,kmAdd))*mean(res.map(Math.exp))}}

/* ---------- model ---------- */
function compute(cars){const M={cars,N:cars.length};const seen=new Set();M.dups=0;cars.forEach(r=>{const k=[r.m,r.y,r.p,r.t,r.km,r.f,r.e].join('|');if(seen.has(k))M.dups++;else seen.add(k)});
 const uniq=[];const s2=new Set();cars.forEach(r=>{const k=[r.m,r.y,r.p,r.t,r.km,r.f,r.e].join('|');if(!s2.has(k)){s2.add(k);uniq.push(r)}});
 M.hasF=cars.some(r=>r.f);M.hasT=cars.some(r=>r.t);M.hasKm=cars.some(r=>r.km!=null);M.hasE=cars.some(r=>r.e!=null);
 M.fit=fit(uniq,{km:1,e:1,f:1,t:1});const B=M.fit.B;M.dep=Math.exp(B.age)-1;M.kmEff=B.km!=null?Math.exp(B.km)-1:null;
 M.loss1=Math.exp(B.age+(B.km!=null?.8*B.km:0))-1;M.hyb=B['f:Hybrid']!=null?Math.exp(B['f:Hybrid'])-1:null;M.man=B['t:Manual']!=null?Math.exp(B['t:Manual'])-1:null;M.fBase=M.fit.L.f.base;M.tBase=M.fit.L.t.base;
 M.segDep={};['SUV','Sedán/hatch','Lujo/deportivo','Eléctrico'].forEach(s=>{const g=uniq.filter(r=>r.seg===s);if(g.length>=40){const f=fit(g,{km:1});M.segDep[s]=Math.exp(f.B.age)-1}});
 const yc=new Map();cars.forEach(r=>yc.set(r.y,(yc.get(r.y)||0)+1));M.years=[...yc.keys()].sort((a,b)=>a-b);M.ymax=M.years.at(-1);
 M.pk=[...yc.entries()].sort((a,b)=>b[1]-a[1])[0][0];M.pkN=yc.get(M.pk);M.nxN=yc.get(M.pk+1)||0;M.pkRev=cars.filter(r=>r.y===M.pk).reduce((s,r)=>s+r.p,0);M.rev=cars.reduce((s,r)=>s+r.p,0);M.cliff=M.pk<M.ymax?M.nxN/M.pkN-1:null;
 const cy=[];for(let y=Math.max(M.years[0],M.ymax-7);y<=M.ymax;y++)cy.push(y);M.cy=cy;
 const coh=y=>cars.filter(r=>r.y===y);const okY=cy.filter(y=>coh(y).length>=20);M.y0=okY[0];M.y1=okY.at(-1);
 const sh=(y,fn,base)=>{const a=coh(y).filter(base||(()=>true));return a.length?a.filter(fn).length/a.length:null};
 if(M.hasF&&M.y0!=null){M.d0=sh(M.y0,r=>r.f==='Diesel',r=>r.f);M.d1=sh(M.y1,r=>r.f==='Diesel',r=>r.f);M.pe1=sh(M.y1,r=>r.f==='Petrol',r=>r.f);M.h1=1-M.d1-M.pe1}
 if(M.hasT&&M.y0!=null){M.m0=sh(M.y0,r=>r.t==='Manual',r=>r.t);M.m1=sh(M.y1,r=>r.t==='Manual',r=>r.t)}
 const suv=cars.filter(r=>r.seg==='SUV');M.suvN=suv.length/M.N;M.suvR=suv.reduce((s,r)=>s+r.p,0)/M.rev;
 const recent=cars.filter(r=>r.y>=M.ymax-1),old=cars.filter(r=>r.y<M.ymax-1&&r.y>=M.ymax-7);M.suvRecent=recent.length?recent.filter(r=>r.seg==='SUV').length/recent.length:0;M.suvOld=old.length?old.filter(r=>r.seg==='SUV').length/old.length:0;
 const bm=new Map();suv.forEach(r=>{const o=bm.get(r.m)||{n:0,r:0};o.n++;o.r+=r.p;bm.set(r.m,o)});const tsv=[...bm.entries()].sort((a,b)=>b[1].r-a[1].r);M.topSuv=tsv.slice(0,3).map(x=>x[0]);M.suv1=tsv[0]?{m:tsv[0][0],sr:tsv[0][1].r/M.rev,sn:tsv[0][1].n/M.N}:null;
 return M}

/* ---------- render ---------- */
let M,st={seg:'',fuel:'',tr:'',sede:'',of:'n',mx:'r',mes:'n'};
const F=()=>M.cars.filter(r=>(!st.seg||r.seg===st.seg)&&(!st.sede||r.sede===st.sede)&&(!st.fuel||r.f===st.fuel)&&(!st.tr||r.t===st.tr));
function showTip(tip,box,x,y,html){tip.innerHTML=html;tip.style.opacity=1;const w=tip.offsetWidth,W=box.clientWidth;tip.style.left=Math.max(0,Math.min(W-w,x-w/2))+'px';tip.style.top=Math.max(-10,y-tip.offsetHeight-14)+'px'}
function filters(){const opt=(id,all,list,lab)=>{$(id).innerHTML=`<option value="">${all}</option>`+list.map(v=>`<option value="${esc(v)}">${esc(lab(v))}</option>`).join('');$(id).value=''};
 opt('fSeg','Segmentos',SEGS.filter(s=>M.cars.some(r=>r.seg===s)),x=>x);opt('fFuel','Combustibles',Object.keys(FL).filter(f=>M.cars.some(r=>r.f===f)),x=>FL[x]);opt('fTr','Cajas',Object.keys(TL).filter(t=>M.cars.some(r=>r.t===t)),x=>TL[x]);
 opt('fSede','Sedes',[...new Set(M.cars.map(r=>r.sede).filter(Boolean))].sort(),x=>x);$('fFuel').hidden=!M.hasF;$('fTr').hidden=!M.hasT;st.seg=st.fuel=st.tr=st.sede=''}
function header(){const n=REF+1,parts=[];if(M.cliff!=null&&M.cliff<-.3)parts.push('menos autos jóvenes');if(M.d1!=null&&M.d0-M.d1>.08)parts.push('menos diésel');if(M.suvR>M.suvN+.03)parts.push('más SUV');
 $('h1').textContent=parts.length?`${n} traerá ${parts.length>1?parts.slice(0,-1).join(', ')+' y '+parts.at(-1):parts[0]}: el inventario tendrá que rotar más rápido`:`${n}: el inventario pierde ${pct(-M.dep,1)} de valor por año y tendrá que rotar más rápido`;
 $('meta').textContent=`Insumos para el plan comercial y de operaciones ${n} · ${fmt(M.N)} autos vendidos · último año con ventas: ${REF} · modelos ${M.years[0]}–${M.ymax}`;$('pyr').textContent=n;$('src').textContent=SRC;$('prT').textContent=`Predicciones para ${n} y qué hacer con cada una`}
function kpis(D){const rev=D.reduce((a,r)=>a+r.p,0),pk=D.filter(r=>r.y===M.pk),nx=D.filter(r=>r.y===M.pk+1).length;const filt=st.seg||st.fuel||st.tr||st.sede;const sd=st.seg&&M.segDep[st.seg]!=null?M.segDep[st.seg]:M.dep;
 const k=[['var(--g)','Autos vendidos',fmt(D.length),filt?'con el filtro actual':'en '+REF,''],['var(--c)','Ingresos',money(rev),'ticket mediano '+money(med(D.map(r=>r.p))),''],['var(--v)','Pérdida de valor por año',pct(-sd,1),st.seg&&M.segDep[st.seg]!=null?'segmento '+st.seg:'a igual modelo y '+DU,'dn'],['var(--m)','Ingresos de modelos '+M.pk,rev?pct(pk.reduce((s,r)=>s+r.p,0)/rev):'—',M.pk<M.ymax?`modelos ${M.pk+1}: ${pk.length?pct(nx/pk.length):'—'} de esas unidades`:'año de modelo más reciente',M.pk<M.ymax&&pk.length&&nx/pk.length<.6?'dn':'']];
 kExtra(D,k);$('kpis').innerHTML=k.map(x=>`<div class="pane kpi"><span class="dot" style="background:${x[0]};box-shadow:0 0 12px ${x[0]}"></span><span class="l">${esc(x[1])}</span><b>${esc(x[2])}</b><small class="${x[4]}">${esc(x[3])}</small></div>`).join('')}
function bars(svg,tipEl,vals,labels,kind,tipf,valf,labOk){const W=svg.clientWidth,H=svg.clientHeight;if(!W)return;const p={l:4,r:4,t:26,b:24},mx=Math.max(...vals,1e-9),bw=(W-p.l-p.r)/vals.length,w=Math.min(40,Math.max(7,bw*.55)),id=svg.id,sm=W<520;
 const fill=k=>k==='hl'?`url(#${id}g)`:k==='risk'?`url(#${id}r)`:`url(#${id}n)`,glow=k=>k==='hl'?'filter:drop-shadow(0 0 12px rgba(255,95,210,.55))':k==='risk'?'filter:drop-shadow(0 0 12px rgba(255,176,84,.55))':'';
 svg.innerHTML=`<defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5fd2"/><stop offset="1" stop-color="#b46cff"/></linearGradient><linearGradient id="${id}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd27a"/><stop offset="1" stop-color="#ff8a4d"/></linearGradient><linearGradient id="${id}n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(255,255,255,.36)"/><stop offset="1" stop-color="rgba(255,255,255,.08)"/></linearGradient></defs>`+
 vals.map((v,i)=>{const h=v>0?Math.max(w,(H-p.t-p.b)*v/mx):0,cx=p.l+i*bw+bw/2,Y=H-p.b-h,k=kind(i);return `<g data-i="${i}"><rect x="${p.l+i*bw}" y="0" width="${bw}" height="${H}" fill="transparent"/><rect x="${cx-w/2}" y="${p.t}" width="${w}" height="${H-p.t-p.b}" rx="${w/2}" fill="rgba(255,255,255,.04)"/>${h?`<rect x="${cx-w/2}" y="${Y}" width="${w}" height="${h}" rx="${w/2}" fill="${fill(k)}" style="${glow(k)}"/>`:''}${(!sm||i%2===vals.length%2^1||k!=='n')?`<text x="${cx}" y="${H-6}" text-anchor="middle" font-size="11.5" fill="rgba(235,238,255,.5)">${labels[i]}</text>`:''}${valf&&v>0&&(labOk?labOk(i):true)?`<text x="${cx}" y="${Y-8}" text-anchor="middle" font-size="11.5" font-weight="${k!=='n'?600:400}" fill="${k!=='n'?'#fff':'rgba(235,238,255,.7)'}">${valf(v)}</text>`:''}</g>`}).join('');
 svg.onpointermove=e=>{const g=e.target.closest('g[data-i]');if(!g)return;const i=+g.dataset.i;showTip(tipEl,svg,p.l+i*bw+bw/2,H-p.b-(vals[i]>0?Math.max(w,(H-p.t-p.b)*vals[i]/mx):0),tipf(i))};svg.onpointerleave=()=>tipEl.style.opacity=0}
function oferta(D){const ys=[];for(let y=Math.max(M.years[0],M.ymax-10);y<=M.ymax;y++)ys.push(y);const g=ys.map(y=>D.filter(r=>r.y===y)),v=g.map(a=>st.of==='n'?a.length:a.reduce((s,r)=>s+r.p,0));
 bars($('cYear'),$('t1'),v,ys.map(String),i=>ys[i]===M.pk?'hl':ys[i]===M.pk+1&&M.cliff!=null&&M.cliff<-.3?'risk':'n',i=>`<b>Modelos ${ys[i]}</b><br>${fmt(g[i].length)} autos · ${money(g[i].reduce((s,r)=>s+r.p,0))}<br>Precio mediano ${money(med(g[i].map(r=>r.p)))}`,x=>st.of==='n'?fmt(x):money(x),i=>i>=ys.length-6);
 const cl=M.cliff;$('ofT').textContent=cl!=null&&cl<-.3?'El año de modelo que más vendemos no tiene reemplazo':'Ventas por año de modelo';
 const pkD=D.filter(r=>r.y===M.pk),nxD=D.filter(r=>r.y===M.pk+1),rev=D.reduce((s,r)=>s+r.p,0);
 $('ofSub').textContent=pkD.length?`Los modelos ${M.pk} son ${pct(pkD.length/D.length)} de las unidades y ${pct(pkD.reduce((s,r)=>s+r.p,0)/rev)} de los ingresos.`+(M.pk<M.ymax?` Los ${M.pk+1}, que los reemplazan en ${REF+1}, son ${fmt(nxD.length)}: ${pct(Math.abs(nxD.length/pkD.length-1))} ${nxD.length<pkD.length?'menos':'más'}.`:'')+(M.pk+1===2020&&cl<-.3?' En 2020 se vendieron muy pocos autos nuevos por la pandemia.':''):'No hay autos del año pico en el filtro actual.';
 const s=pkD.length&&rev?pkD.reduce((t,r)=>t+r.p,0)/rev:0,R=56,C=2*Math.PI*R;
 $('donut').innerHTML=`<svg width="140" height="140" viewBox="0 0 140 140" aria-hidden="true"><defs><linearGradient id="dg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5ad1ff"/><stop offset=".5" stop-color="#b46cff"/><stop offset="1" stop-color="#ff5fd2"/></linearGradient></defs><circle cx="70" cy="70" r="${R}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="13"/><circle cx="70" cy="70" r="${R}" fill="none" stroke="url(#dg)" stroke-width="13" stroke-linecap="round" stroke-dasharray="${C*Math.max(s,.01)} ${C}" transform="rotate(-90 70 70)" style="filter:drop-shadow(0 0 8px rgba(180,108,255,.6))"/><text x="70" y="72" text-anchor="middle" font-size="25" font-weight="600" fill="#fff">${pct(s)}</text><text x="70" y="92" text-anchor="middle" font-size="11" fill="rgba(235,238,255,.6)">de los ingresos</text></svg><div><b>Modelos ${M.pk}</b><span>El año de modelo con más ventas${st.seg||st.fuel||st.tr||st.sede?' (filtro actual)':''}.</span></div>`;
 const sideRows=[[`Modelos ${M.pk}`,fmt(pkD.length),'unidades vendidas']];if(M.pk<M.ymax)sideRows.push([`Modelos ${M.pk+1}`,fmt(nxD.length),`${pkD.length?pct(nxD.length/pkD.length):'—'} del año pico`]);sideRows.push(['Precio mediano año pico',money(med(pkD.map(r=>r.p))),'ticket de referencia']);
 $('side').innerHTML=sideRows.map(r=>`<div class="mrow"><span class="a">${esc(r[0])}</span><span class="b">${esc(r[1])}</span><span class="c">${esc(r[2])}</span></div>`).join('')}
function cFuel(D){const svg=$('cFuel');if(!M.hasF){svg.innerHTML='';$('enT').textContent='Combustible';$('enSub').textContent='El archivo no tiene columna de combustible.';return}const W=svg.clientWidth,H=svg.clientHeight;if(!W)return;const CY=M.cy,p={l:38,r:6,t:8,b:24},bw=(W-p.l-p.r)/CY.length,g=Math.max(5,bw*.3),y=v=>p.t+(H-p.t-p.b)*(1-v);
 const sh=CY.map(yr=>{const a=D.filter(r=>r.y===yr&&r.f),n=a.length;const d=n?a.filter(r=>r.f==='Diesel').length/n:0,pe=n?a.filter(r=>r.f==='Petrol').length/n:0;return {y:yr,n,v:[d,pe,n?1-d-pe:0]}});const C=['#ff9a4d','#5aa8ff','#3fd68a'],N=['Diésel','Gasolina','Híbrido/otros'];let s='';
 [0,.25,.5,.75,1].forEach(v=>s+=`<line x1="${p.l}" x2="${W-p.r}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.07)"/><text x="${p.l-6}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="rgba(235,238,255,.45)">${v*100}%</text>`);
 sh.forEach((c,i)=>{const X=p.l+i*bw+g/2,w=bw-g;let acc=0;s+=`<g data-i="${i}"><rect x="${p.l+i*bw}" y="0" width="${bw}" height="${H}" fill="transparent"/>`;if(c.n)c.v.forEach((v,k)=>{if(v<=0.001)return;const y0=y(acc),y1=y(acc+v),hh=Math.max(0,y0-y1-3);s+=`<rect x="${X}" y="${y1+1.5}" width="${w}" height="${hh}" rx="${Math.min(8,w/2,hh/2)}" fill="${C[k]}" opacity=".92"/>`;if(v>.12&&w>24)s+=`<text x="${X+w/2}" y="${(y0+y1)/2+4}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#0a0b16">${Math.round(v*100)}</text>`;acc+=v});
  s+=`<text x="${X+w/2}" y="${H-6}" text-anchor="middle" font-size="11.5" fill="rgba(235,238,255,.5)">${W<520?String(c.y).slice(2):c.y}</text></g>`});svg.innerHTML=s;
 svg.onpointermove=e=>{const gEl=e.target.closest('g[data-i]');if(!gEl)return;const i=+gEl.dataset.i,c=sh[i];showTip($('t2'),svg,p.l+i*bw+bw/2,20,`<b>Modelos ${c.y}</b> · ${fmt(c.n)} autos<br>${c.v.map((v,k)=>N[k]+': '+pct(v)).join('<br>')}`)};svg.onpointerleave=()=>$('t2').style.opacity=0;
 const ok=sh.filter(c=>c.n>=10),a=ok[0],b=ok.at(-1);const down=a&&b&&a.v[0]-b.v[0]>.08;$('enT').textContent=down?'El diésel pierde terreno en cada generación':'Mezcla de combustible por generación';
 $('enSub').textContent=a&&b&&a!==b?`El diésel pasa de ${pct(a.v[0])} en los modelos ${a.y} a ${pct(b.v[0])} en los ${b.y}.`+(M.hyb!=null?` Un híbrido se vende ${pct(Math.abs(M.hyb))} ${M.hyb>=0?'más caro':'más barato'} que un ${(FL[M.fBase]||'').toLowerCase()} equivalente.`:''):'No hay suficientes autos en el filtro para comparar generaciones.'}
function cMan(D){const svg=$('cMan');if(!M.hasT){svg.innerHTML='';$('trT').textContent='Caja';$('trSub').textContent='El archivo no tiene columna de transmisión.';return}const W=svg.clientWidth,H=svg.clientHeight;if(!W)return;const CY=M.cy,p={l:38,r:18,t:22,b:24};
 const v=CY.map(yr=>{const a=D.filter(r=>r.y===yr&&r.t);return a.length>=5?a.filter(r=>r.t==='Manual').length/a.length:null});const vv=v.filter(x=>x!=null);const mx=Math.max(.2,...vv)*1.15,x=i=>p.l+(W-p.l-p.r)*i/(CY.length-1),y=t=>p.t+(H-p.t-p.b)*(1-t/mx);
 let s=`<defs><linearGradient id="mg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ad1ff" stop-opacity=".35"/><stop offset="1" stop-color="#5ad1ff" stop-opacity="0"/></linearGradient></defs>`;const step=mx>.5?.2:.1;
 for(let t=0;t<=mx;t+=step)s+=`<line x1="${p.l}" x2="${W-p.r}" y1="${y(t)}" y2="${y(t)}" stroke="rgba(255,255,255,.07)"/><text x="${p.l-6}" y="${y(t)+4}" text-anchor="end" font-size="11" fill="rgba(235,238,255,.45)">${Math.round(t*100)}%</text>`;
 const pts=v.map((t,i)=>t==null?null:[x(i),y(t)]).filter(Boolean);if(pts.length>1){const d='M'+pts.map(q=>q.join(',')).join(' L');s+=`<path d="${d} L${pts.at(-1)[0]},${y(0)} L${pts[0][0]},${y(0)} Z" fill="url(#mg)"/><path d="${d}" fill="none" stroke="#5ad1ff" stroke-width="6" opacity=".35" style="filter:blur(4px)"/><path d="${d}" fill="none" stroke="#5ad1ff" stroke-width="2.5" stroke-linejoin="round"/>`}
 v.forEach((t,i)=>{if(t==null)return;s+=`<circle cx="${x(i)}" cy="${y(t)}" r="5" fill="#0a0b16" stroke="#5ad1ff" stroke-width="2.5"/>`});
 const fi=v.findIndex(t=>t!=null),li=v.length-1-[...v].reverse().findIndex(t=>t!=null);if(fi>=0){s+=`<text x="${x(fi)+8}" y="${y(v[fi])-12}" font-size="13" font-weight="600" fill="#fff">${pct(v[fi])}</text>`;if(li!==fi)s+=`<text x="${x(li)-8}" y="${y(v[li])-12}" text-anchor="end" font-size="13" font-weight="600" fill="#fff">${pct(v[li])}</text>`}
 CY.forEach((c,i)=>{if(W>=520||i%2===0)s+=`<text x="${x(i)}" y="${H-6}" text-anchor="middle" font-size="11.5" fill="rgba(235,238,255,.5)">${c}</text>`});svg.innerHTML=s;
 svg.onpointermove=e=>{const mxp=e.clientX-svg.getBoundingClientRect().left;let b=0;CY.forEach((_,i)=>{if(Math.abs(x(i)-mxp)<Math.abs(x(b)-mxp))b=i});if(v[b]==null)return;showTip($('t3'),svg,x(b),y(v[b]),`<b>Modelos ${CY[b]}</b><br>${pct(v[b],1)} con caja manual`)};svg.onpointerleave=()=>$('t3').style.opacity=0;
 const down=fi>=0&&v[fi]-v[li]>.08;$('trT').textContent=down?'La caja manual casi desaparece':'Peso de la caja manual por generación';
 $('trSub').textContent=fi>=0&&li!==fi?`Los autos con caja manual pasan de ${pct(v[fi])} en los modelos ${CY[fi]} a ${pct(v[li])} en los ${CY[li]}.`+(M.man!=null?` A igualdad de condiciones se venden ${pct(Math.abs(M.man))} ${M.man<0?'más baratos':'más caros'}.`:''):'No hay suficientes autos en el filtro para comparar generaciones.'}
function cAge(D){const ages=[];const a0=Math.max(0,REF-M.ymax);for(let a=a0;a<=a0+10;a++)ages.push(a);const g=ages.map(a=>D.filter(r=>(r.a??REF-r.y)===a)),v=g.map(x=>med(x.map(r=>r.p)));
 bars($('cAge'),$('t4'),v,ages.map(a=>a+' a'),i=>i===0?'hl':'n',i=>`<b>${ages[i]} años (modelo ${REF-ages[i]})</b><br>Precio mediano ${money(v[i])}<br>${fmt(g[i].length)} autos`,x=>x>=1000?CUR+(x/1000).toFixed(x<10000?1:0)+'k':CUR+fmt(x),i=>i%2===0);
 $('dpT').textContent=`Cada año en inventario le quita ${pct(-M.dep,1)} al valor`;$('dpSub').textContent=`Precio mediano según antigüedad. A igual modelo, ${DU} y equipamiento, cada año resta ${pct(-M.dep,1)}`+(M.kmEff!=null?` y cada 10,000 ${DU} otro ${pct(-M.kmEff,1)}.`:'.')}
function rows(el,items,hl,fv){if(!items.length){$(el).innerHTML='<div class="empty">Sin datos para esta sección</div>';return}const mx=Math.max(...items.map(i=>i[1]));$(el).innerHTML=items.map((it,i)=>`<div class="row${hl(it,i)?' hl':''}"><span class="nm" title="${esc(it[0])}">${esc(it[0])}</span><span class="tr"><span class="br" style="width:${mx>0?it[1]/mx*100:0}%"></span></span><span class="v">${fv(it[1])}</span></div>`).join('')}
function mix(D){const by=new Map();D.forEach(r=>{const o=by.get(r.m)||{n:0,r:0,seg:r.seg};o.n++;o.r+=r.p;by.set(r.m,o)});const a=[...by.entries()].sort((x,y)=>y[1][st.mx]-x[1][st.mx]).slice(0,12);
 rows('models',a.map(([m,o])=>[m,o[st.mx]]),it=>by.get(it[0]).seg==='SUV',st.mx==='r'?money:fmt);
 const tot={n:D.length,r:D.reduce((s,r)=>s+r.p,0)},sg=SEGS.map(s=>{const x=D.filter(r=>r.seg===s);return {s,n:x.length,r:x.reduce((t,r)=>t+r.p,0)}}).filter(x=>x.n);
 ['n','r'].forEach(k=>$(k==='n'?'sbN':'sbR').innerHTML=tot.n?sg.map(x=>{const f=x[k]/tot[k];return `<span style="flex:${f} 1 0;background:${SC[x.s]}" title="${esc(x.s)}: ${pct(f,1)}">${f>.08?pct(f):''}</span>`}).join(''):'');
 $('sgLeg').innerHTML=sg.map(x=>`<span><i style="background:${SC[x.s]}"></i>${esc(x.s)}</span>`).join('');
 const su=sg.find(x=>x.s==='SUV');$('sgT').textContent=su&&su.r/tot.r>su.n/tot.n?'Los SUV pesan más en dinero que en unidades':'Peso de cada segmento';
 $('sgSub').textContent=su&&tot.n?`Los SUV son ${pct(su.n/tot.n)} de las unidades y ${pct(su.r/tot.r)} de los ingresos.`:'No hay SUV en el filtro actual.';
 const B=[[0,1e4,'Menos de 10k'],[1e4,15e3,'10k – 15k'],[15e3,2e4,'15k – 20k'],[2e4,3e4,'20k – 30k'],[3e4,4e4,'30k – 40k'],[4e4,1e12,'40k o más']];const mxP=med(D.map(r=>r.p));const sc=mxP>200000?100:mxP>60000?3:1;
 const bv=B.map(b=>[b[2].replace(/(\d+)k/g,(_,n)=>fmt(n*sc)+'k'),D.filter(r=>r.p>b[0]*sc&&r.p<=b[1]*sc).reduce((s,r)=>s+r.p,0)]),mxb=Math.max(...bv.map(x=>x[1]));rows('bands',bv,it=>it[1]===mxb&&mxb>0,x=>tot.r?pct(x/tot.r):'—')}
function segDep(){const it=Object.entries(M.segDep).map(([s,v])=>[s,-v]).sort((a,b)=>b[1]-a[1]);rows('segDep',it,(x,i)=>i===0,x=>'−'+pct(x,1)+'/año')}
function calcInit(){const f=M.fit,ms=[...new Set(M.cars.map(r=>r.m))].sort((a,b)=>M.cars.filter(r=>r.m===b).length-M.cars.filter(r=>r.m===a).length);
 $('kModel').innerHTML=ms.map(m=>`<option>${esc(m)}</option>`).join('');const y0=Math.max(M.years[0],M.ymax-10);let yo='';for(let y=M.ymax;y>=y0;y--)yo+=`<option>${y}</option>`;$('kYear').innerHTML=yo;
 $('kFuel').innerHTML=Object.keys(FL).filter(x=>M.cars.some(r=>r.f===x)).map(x=>`<option value="${x}">${FL[x]}</option>`).join('');$('kTr').innerHTML=Object.keys(TL).filter(x=>M.cars.some(r=>r.t===x)).map(x=>`<option value="${x}">${TL[x]}</option>`).join('');
 $('kFuel').closest('label').hidden=!f.has.f;$('kTr').closest('label').hidden=!f.has.t;$('kKm').closest('label').hidden=!f.has.km;$('kEng').closest('label').hidden=!f.has.e;$('kKmL').firstChild.textContent=DU==='millas'?'Millas':'Kilometraje';
 $('kSub').textContent=`Estima el precio de un auto hoy y cuánto vale si tarda más en venderse. El modelo explica el ${pct(f.r2)} de la variación de precios.`;$('kModel').value=ms[0];calcDefaults()}
function calcDefaults(){const m=$('kModel').value,a=M.cars.filter(r=>r.m===m);const mode=k=>{const c=new Map();a.forEach(r=>{if(r[k]!=null)c.set(r[k],(c.get(r[k])||0)+1)});return [...c.entries()].sort((x,y)=>y[1]-x[1])[0]?.[0]};
 const y=Math.min(M.ymax,Math.max(+$('kYear').options[$('kYear').options.length-1].value,Math.round(med(a.map(r=>r.y)))));$('kYear').value=String(y);if(mode('f'))$('kFuel').value=mode('f');if(mode('t'))$('kTr').value=mode('t');$('kEng').value=mode('e')??2;
 $('kKm').value=Math.round(med(a.filter(r=>r.y===y&&r.km!=null).map(r=>r.km))/1000)*1000||20000;calc()}
function calc(){const r={m:$('kModel').value,y:+$('kYear').value,km:+$('kKm').value||0,f:$('kFuel').value||null,t:$('kTr').value||null,e:+$('kEng').value||null};const f=M.fit;
 const now=f.price(r),q3=f.price(r,.25,2000),l12=f.price(r,1,8000),n=M.cars.filter(x=>x.m===r.m).length;
 $('kRes').innerHTML=`<span class="note">Precio estimado hoy</span><div class="big">${money(now)}</div><div class="line"><span>En 3 meses (+2,000 ${DU})</span><b>${money(q3)} <span class="neg">(−${money(now-q3)})</span></b></div><div class="line"><span>En 12 meses (+8,000 ${DU})</span><b>${money(l12)} <span class="neg">(−${pct((now-l12)/now,1)})</span></b></div><div class="line"><span>Costo de tenerlo un mes más</span><b class="neg">≈ ${money((now-l12)/12)}</b></div><p class="note" style="margin:8px 0 0">${fmt(n)} ventas de ${esc(r.m)} en los datos.${n<30?' Con tan pocos casos, la estimación es menos confiable.':''}</p>`}
function preds(){const P=[],n=REF+1;
 if(M.cliff!=null)P.push([M.cliff<-.3?'Escaseará la generación de autos que más vendemos':'La oferta de autos jóvenes se mantiene',(M.cliff<0?'−':'+')+pct(Math.abs(M.cliff)),M.cliff<-.3,`Los modelos ${M.pk+1} son ${fmt(M.nxN)} unidades, frente a ${fmt(M.pkN)} de los ${M.pk}. Los ${M.pk} aportaron el ${pct(M.pkRev/M.rev)} de los ingresos de ${REF}.`,M.cliff<-.3?'Preparar una oferta fuerte de autos de 1–2 años más de antigüedad para cubrir el hueco, con precios que soporten márgenes más ajustados.':'Mantener la oferta actual y vigilar el precio de compra de los autos más jóvenes.',M.cliff<-.3?'Asegurar abastecimiento desde ahora: permutas, recompra a clientes, fin de leasing y flotas corporativas.':'Sostener los canales de abastecimiento actuales.']);
 if(M.d1!=null){const down=M.d0-M.d1>.08;P.push([down?(M.d1<.5?'La gasolina y los híbridos serán mayoría':'El diésel seguirá perdiendo terreno'):'El diésel mantiene su peso',pct(M.d1),down,`El diésel pasó de ${pct(M.d0)} en los modelos ${M.y0} a ${pct(M.d1)} en los ${M.y1}.`+(M.hyb!=null?` Un híbrido se vende ${pct(Math.abs(M.hyb))} ${M.hyb>=0?'más caro':'más barato'} que un diésel equivalente.`:''),down?'Dar más vitrina y pauta a los híbridos y pagar menos por los diésel al comprarlos.':'Mantener el surtido de diésel y seguir de cerca la demanda de híbridos.',down?'Capacitar al taller en sistemas híbridos, tener al menos un punto de carga y conseguir equipo de diagnóstico de baterías.':'Preparar al taller para la llegada gradual de híbridos.'])}
 if(M.m1!=null){const down=M.m0-M.m1>.08;P.push([M.m1<.15&&down?'La caja manual queda como nicho':down?'La caja manual sigue perdiendo peso':'La caja manual mantiene su peso',pct(M.m1),false,`Los manuales pasaron de ${pct(M.m0)} en los modelos ${M.y0} a ${pct(M.m1)} en los ${M.y1}.`+(M.man!=null?` Se venden ${pct(Math.abs(M.man))} ${M.man<0?'más baratos':'más caros'} a igualdad de condiciones.`:''),down?'Ofrecerlos solo en el segmento de entrada, con precio bajo.':'Mantenerlos en el surtido según la demanda.',down?'Comprar manuales solo con descuento; el inventario debe ser casi todo automático o semiautomático.':'Sin cambios en la política de compra de manuales.'])}
 P.push(['Cada mes en inventario cuesta dinero','−'+pct(-M.loss1),true,`Cada año de antigüedad resta ${pct(-M.dep,1)} al valor`+(M.kmEff!=null?` y cada 10,000 ${DU} otro ${pct(-M.kmEff,1)}`:'')+`. Un auto que pasa un año sin venderse pierde cerca del ${pct(-M.loss1)}.`,'Fijar precios según edad y '+DU+', con reglas claras en lugar de negociar caso por caso.','Poner un tope de 60–90 días en inventario, con rebajas automáticas a partir de ahí.']);
 if(M.suvN>0){const up=M.suvR>M.suvN+.02;const sd=M.segDep.SUV;P.push([up?'Los SUV ganarán peso en los ingresos':'Peso de los SUV en el negocio',pct(M.suvR),false,`Los SUV son el ${pct(M.suvN)} de las unidades y el ${pct(M.suvR)} de los ingresos. Entre los modelos ${M.ymax-1}–${M.ymax} son el ${pct(M.suvRecent)}.`+(M.suv1?` El ${M.suv1.m} aporta el ${pct(M.suv1.sr,1)} de los ingresos con el ${pct(M.suv1.sn,1)} de las unidades.`:''),`Reservar presupuesto de compra para ${M.topSuv.join(', ').replace(/, ([^,]*)$/,' y $1')} y destacarlos en la comunicación.`,sd!=null&&sd<M.dep?`Rotarlos más rápido que el resto: pierden ${pct(-sd,1)} de valor por año.`:'Rotarlos al mismo ritmo que el resto del inventario.'])}
 $('preds').innerHTML=P.map(p=>`<article class="pane card"><span class="num${p[2]?' r':''}">${esc(p[1])}</span><h2>${esc(p[0])}</h2><p class="ev">${esc(p[3])}</p><dl><dt>Plan comercial</dt><dd>${esc(p[4])}</dd><dt>Plan de operaciones</dt><dd>${esc(p[5])}</dd></dl></article>`).join('')}
function method(){const f=M.fit;$('method').textContent=`Se analizaron ${fmt(M.N)} ventas. Antigüedad de cada auto = año de su venta menos año del modelo. Las predicciones salen de la composición de lo vendido. Modelo de precio: regresión del logaritmo del precio sobre antigüedad`+(f.has.km?', '+DU:'')+(f.has.e?', motor':'')+', modelo'+(f.has.f?', combustible':'')+(f.has.t?', caja':'')+` (R² ${f.r2.toFixed(2)}). Para ajustarlo se quitaron ${fmt(M.dups)} filas duplicadas y ${fmt(f.dropped)} precios atípicos. La calculadora suma 2,000 ${DU} en 3 meses y 8,000 en 12. Moneda: soles. Los datos marcados como demo tienen fechas, clientes, vendedores, sedes y costos ficticios. Las cifras de las predicciones usan el total del archivo, sin filtros.`}
function draw(){const D=F();kpis(D);oferta(D);cFuel(D);cMan(D);cAge(D);mix(D);extra(D)}
function renderAll(){header();filters();draw();segDep();calcInit();preds();method()}
[['fSeg','seg'],['fFuel','fuel'],['fTr','tr'],['fSede','sede']].forEach(([i,k])=>$(i).addEventListener('change',e=>{st[k]=e.target.value;draw()}));
$('fReset').onclick=()=>{st.seg=st.fuel=st.tr=st.sede='';['fSeg','fFuel','fTr','fSede'].forEach(i=>$(i).value='');draw()};
[['ofMet','of'],['mxMet','mx'],['mesMet','mes']].forEach(([id,k])=>{const el=$(id);el.onclick=e=>{const b=e.target.closest('button');if(!b)return;st[k]=b.dataset.v;el.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));draw()}});
['kYear','kKm','kFuel','kTr','kEng'].forEach(i=>$(i).addEventListener('input',calc));$('kModel').addEventListener('change',calcDefaults);
const ro=new ResizeObserver(()=>{if(M){const D=F();oferta(D);cFuel(D);cMan(D);cAge(D);extra(D)}});['cYear','cFuel','cMan','cAge','cMes'].forEach(i=>ro.observe($(i)));
/* ---------- agregados: margen, inventario, meses, vendedores y sedes ---------- */
function parseFecha(v){if(v==null||v==='')return null;if(v instanceof Date&&!isNaN(v))return v.toISOString().slice(0,10);
 if(typeof v==='number'&&v>20000&&v<80000){const d=new Date(Math.round((v-25569)*864e5));return d.toISOString().slice(0,10)}
 const s=String(v).trim();let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
 m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);if(m){const y=m[3].length===2?'20'+m[3]:m[3];return `${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`}return null}
function kExtra(D,k){const c=D.filter(r=>r.cost!=null),pr=c.reduce((s,r)=>s+r.p,0),mg=c.reduce((s,r)=>s+r.p-r.cost,0),dd=D.filter(r=>r.dias!=null).map(r=>r.dias);
 if(c.length&&pr)k.push(['var(--g)','Margen bruto',pct(mg/pr,1),money(mg)+' en total','']);
 if(dd.length){const md=med(dd);k.push(['var(--amb)','Días en inventario',fmt(md),'mediana hasta venderse',md>90?'dn':''])}}
const MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function extra(D){const mm=new Map();D.forEach(r=>{if(!r.fv)return;const k=r.fv.slice(0,7),o=mm.get(k)||{n:0,r:0,g:0};o.n++;o.r+=r.p;if(r.cost!=null)o.g+=r.p-r.cost;mm.set(k,o)});
 const ks=[...mm.keys()].sort().slice(-12),multi=new Set(ks.map(x=>x.slice(0,4))).size>1,lab=k=>MES[+k.slice(5,7)-1]+(multi?' '+k.slice(2,4):'');
 const v=ks.map(k=>mm.get(k)[st.mes]),mxv=Math.max(0,...v);
 if(ks.length)bars($('cMes'),$('t5'),v,ks.map(lab),i=>v[i]===mxv?'hl':'n',i=>{const o=mm.get(ks[i]);return `<b>${lab(ks[i])}</b><br>${fmt(o.n)} autos · ${money(o.r)}<br>Margen ${money(o.g)}`},x=>st.mes==='n'?fmt(x):money(x),()=>true);else $('cMes').innerHTML='';
 $('mesSub').textContent=ks.length?`Últimos ${ks.length} meses con ventas. El mejor fue ${lab(ks[v.indexOf(mxv)])}.`:'No hay fechas de venta en el filtro actual.';
 const by=key=>{const m=new Map();D.forEach(r=>{const k=r[key];if(!k)return;const o=m.get(k)||{n:0,r:0,c:0,g:0};o.n++;o.r+=r.p;if(r.cost!=null){o.c+=r.p;o.g+=r.p-r.cost}m.set(k,o)});return [...m.entries()].sort((a,b)=>b[1].r-a[1].r)};
 const vs=by('vend');rows('vendRows',vs.slice(0,12).map(([k,o])=>[k,o.r]),(it,i)=>i===0,money);
 const bm=vs.filter(([,o])=>o.c).sort((a,b)=>b[1].g/b[1].c-a[1].g/a[1].c)[0];$('vendNote').textContent=vs.length?`${fmt(vs.length)} vendedores. Mejor margen: ${bm?bm[0]+' ('+pct(bm[1].g/bm[1].c,1)+')':'—'}.`:'';
 const ss=by('sede');rows('sedeRows',ss.map(([k,o])=>[k,o.r]),(it,i)=>i===0,money);
 $('sedeNote').textContent=ss.length?ss.map(([k,o])=>`${k}: ${fmt(o.n)} autos${o.c?', margen '+pct(o.g/o.c,1):''}`).join(' · '):''}

/* ---------- carga desde Supabase ---------- */
export async function cargarDashboard(sb){$('app').classList.add('loading');
 try{const {data,error}=await sb.rpc('datos_dashboard');if(error)throw error;
  const brands=new Set(data.map(r=>r[13]));
  const cars=data.map(r=>{const y=+r[1],fv=r[8];return {m:brands.size>1?r[13]+' '+r[0]:r[0],y,p:+r[2],t:r[3],km:r[4]==null?null:+r[4],f:r[5],e:r[6]==null?null:+r[6],seg:SEGS.includes(r[7])?r[7]:'Otro',fv,a:fv?(+fv.slice(0,4))-y:null,sede:r[9],vend:r[10],cost:r[11]==null?null:+r[11],dias:r[12]==null?null:+r[12]}});
  $('dashEmpty').hidden=cars.length>=30;$('dashBody').hidden=cars.length<30;$('dashFilters').hidden=cars.length<30;
  if(cars.length<30){$('dashEmpty').querySelector('b').textContent=fmt(cars.length);return}
  REF=Math.max(...cars.map(c=>c.fv?+c.fv.slice(0,4):0))||new Date().getFullYear();SRC=`Base de datos · ${fmt(cars.length)} ventas`;
  M=compute(cars);renderAll()}
 catch(e){toast('No se pudo cargar el dashboard: '+(e.message||e),true)}
 finally{$('app').classList.remove('loading')}}

/* ---------- importación a la base de datos ---------- */
let PEND=null;
export function setupImport(sb,{lookup,opciones,msgError,onDone}){
 const modal=$('modal'),openM=async()=>{PEND=null;$('impPrev').innerHTML='';$('impStep2').hidden=true;modal.classList.add('on');$('darea').focus();
  const [sedes,vends]=await Promise.all([opciones({tabla:'sedes',select:'id,nombre',etiqueta:r=>r.nombre,filtro:q=>q.eq('activo',true)}),opciones({tabla:'v_vendedores',select:'id,nombre_completo,sede',etiqueta:r=>r.nombre_completo+' · '+r.sede,filtro:q=>q.eq('activo',true)})]);
  $('iSede').innerHTML='<option value="">Elegir sede…</option>'+sedes.map(o=>`<option value="${o.v}">${esc(o.l)}</option>`).join('');
  $('iVend').innerHTML='<option value="">Elegir vendedor…</option>'+vends.map(o=>`<option value="${o.v}">${esc(o.l)}</option>`).join('');
  $('iFecha').value=new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);$('iFecha').max=$('iFecha').value},closeM=()=>{modal.classList.remove('on');$('imp').focus()};
 const cli=lookup($('iCli'),{tabla:'v_clientes',select:'id,nombre_completo,tipo_documento,numero_documento',etiqueta:r=>`${r.nombre_completo} · ${r.tipo_documento} ${r.numero_documento}`,buscar:['nombre_completo','numero_documento']});
 $('imp').onclick=openM;$('mclose').onclick=closeM;modal.onclick=e=>{if(e.target===modal)closeM()};document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal.classList.contains('on'))closeM()});
 $('darea').onclick=()=>$('file').click();$('darea').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('file').click()}};$('file').onchange=e=>{const f=e.target.files[0];if(f)leer(f);e.target.value=''};
 async function leer(f){try{let rows;const ext=f.name.split('.').pop().toLowerCase();
   if(ext==='xlsx'||ext==='xls'){if(typeof XLSX==='undefined')throw new Error('Para leer Excel se necesita conexión a internet. Guarda el archivo como CSV.');const wb=XLSX.read(await f.arrayBuffer(),{type:'array',cellDates:true});rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:'',raw:true})}
   else rows=parseCSV(await f.text());
   const r=rowsToCars(rows),hoy=new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);const fut=r.cars.filter(c=>c.fv&&c.fv>hoy).length;PEND=r.cars.filter(c=>!(c.fv&&c.fv>hoy));
   const miss=['km','f','t','e','fv'].filter(k=>!r.cols[k]).map(k=>({km:'kilometraje',f:'combustible',t:'caja',e:'motor',fv:'fecha de venta'})[k]);
   $('impPrev').innerHTML=`<p><b>${esc(f.name)}</b>: ${fmt(PEND.length)} ventas válidas`+(r.bad?`, ${fmt(r.bad)} filas incompletas omitidas`:'')+(fut?`, ${fmt(fut)} con fecha futura omitidas`:'')+`.</p>`+(miss.length?`<p class="note">Sin columna de ${esc(miss.join(', '))}: se usarán valores por defecto.</p>`:'')+
    `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Modelo</th><th>Año</th><th>Precio</th><th>Km</th><th>Fecha</th></tr></thead><tbody>${PEND.slice(0,5).map(c=>`<tr><td>${esc(c.m)}</td><td>${c.y}</td><td>${money(c.p)}</td><td>${c.km==null?'—':fmt(c.km)}</td><td>${c.fv||'(por defecto)'}</td></tr>`).join('')}</tbody></table></div>`;
   $('impStep2').hidden=!PEND.length}
  catch(err){$('impPrev').innerHTML=`<p class="err-text">${esc(err.message||'No se pudo leer el archivo.')}</p>`;$('impStep2').hidden=true}}
 $('iGo').onclick=async()=>{const sede=+$('iSede').value,vend=+$('iVend').value,cl=+cli.value(),fd=$('iFecha').value;
  const faltan=[!sede&&'sede',!vend&&'vendedor',!cl&&'cliente',!fd&&'fecha por defecto'].filter(Boolean);if(faltan.length){toast('Falta elegir: '+faltan.join(', ')+'.',true);return}
  if(!PEND?.length)return;const btn=$('iGo');btn.disabled=true;let ok=0;
  try{for(let i=0;i<PEND.length;i+=2000){const lote=PEND.slice(i,i+2000).map(c=>({marca:c.mk||'BMW',modelo:c.m,segmento:c.seg,anio:c.y,precio:c.p,km:c.km,combustible:c.f,transmision:c.t,motor:c.e,fecha_venta:c.fv||fd}));
    btn.textContent=`Importando ${fmt(i)} de ${fmt(PEND.length)}…`;const {data,error}=await sb.rpc('importar_ventas',{filas:lote,p_sede_id:sede,p_vendedor_id:vend,p_cliente_id:cl});
    if(error)throw Object.assign(error,{lote:i});ok+=data}
   toast(`Listo: se importaron ${fmt(ok)} ventas.`);closeM();onDone&&onDone()}
  catch(e){toast((ok?`Se importaron ${fmt(ok)} ventas, pero el lote que empieza en la fila ${fmt(e.lote+1)} falló y no se guardó: `:'No se importó nada: ')+msgError(e),true);if(ok)onDone&&onDone()}
  finally{btn.disabled=false;btn.textContent='Importar a la base de datos'}}}

export {toast,esc,fmt,money,pct,$};
