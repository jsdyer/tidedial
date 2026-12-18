import {checkPlan, iso, local, lookup, makePlan, midnight, program, readDial, sourceURL, span, station, turns, validCode} from './model.mjs';
import {printFace} from './paper.mjs';

const $=id=>document.getElementById(id);
const put=(id,value)=>{if ($(id).textContent!==value) $(id).textContent=value};
const now=()=>Math.floor(Date.now()/1000);
const date=t=>iso(t).slice(0,10);
const short=t=>new Date(t*1000).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})+' · '+iso(t).slice(11,16);
const utc=t=>iso(t).replace('T',' ').replace('Z',' UTC');
const formatDegrees=a=>a.toFixed(1)+'°';
const address=new URL(location.href);
let plan, points, time, mode, timer, current, config, plans;
let lastRequest=0;

for (let i=0;i<72;i++) {
  const line=document.createElementNS('http://www.w3.org/2000/svg','line');
  line.setAttribute('y1',-156);
  line.setAttribute('y2',i%6===0?-134:i%3===0?-141:-149);
  line.setAttribute('transform','rotate('+i*5+')');
  line.setAttribute('stroke-width',i%6===0?3:1.2);
  $('marks').append(line);
}

function table(index) {
  const body=$('rows');
  body.replaceChildren();
  for (let j=Math.max(0,index-2);j<Math.min(points.length,index+5);j++) {
    const x=points[j], y=points[j+1], row=body.insertRow();
    if (j===index-1) row.setAttribute('aria-current','true');
    const cell=row.insertCell();
    if (y) {
      const pick=document.createElement('button');
      pick.textContent=x.type;
      pick.setAttribute('aria-label','Jump to '+x.type+' at '+utc(x.t));
      pick.onclick=()=>{setTime(x.t);$('clock').scrollIntoView()};
      cell.append(pick);
    } else cell.textContent=x.type;
    row.insertCell().textContent=utc(x.t).slice(0,-4);
    row.insertCell().textContent=y?span(y.t-x.t):'End of plan';
  }
}

function draw() {
  const previous=current;
  current=readDial(points,time);
  const old=time<points[0].t;
  const stale=!current;
  const moving=mode==='play';
  const title=stale?(old?'Before plan · stopped':'Stale plan · stopped'):mode==='now'?'Clock · now':moving?'Playback · 600×':'Simulator · paused';
  put('mode',title);
  $('hand').setAttribute('visibility',stale?'hidden':'visible');
  put('local',plan.name+' · '+local(time,plan.zone));
  put('localturn',stale?'':current.b.type+' · '+local(current.b.t,plan.zone));
  $('recover').hidden=!stale;
  put('play',moving?'Pause':'Play 600×');
  $('play').disabled=stale;
  $('seek').disabled=stale;
  $('back').disabled=stale?old:current.i===1;
  $('forward').disabled=stale?!old:current.i===points.length-1;
  if (document.activeElement!==$('when')) $('when').value=iso(time).slice(0,16);
  const url=new URL(location.pathname,location.href);
  url.searchParams.set('station',plan.code);
  url.searchParams.set('at',iso(time));
  if (plan.bundled) url.searchParams.set('edition',plan.edition);
  $('permalink').hidden=!plan.bundled;
  if (plan.bundled) $('permalink').href=url.href;
  if (stale) {
    put('status',old?'Choose a later time':'Get new predictions');
    put('angle','—');
    put('prev-label','First turn (UTC)');
    put('next-label','Last turn (UTC)');
    put('prev-time',short(points[0].t));
    put('next-time',short(points.at(-1).t));
    put('percent','Outside plan');
    $('seek').setAttribute('aria-valuetext','Outside plan');
    $('seek').value=0;
    put('duration','—');
    put('following','—');
    put('formula','The clock needs a predicted turn on each side of the selected time. Use the date controls to return to the saved range or load predictions below.');
    table(old?1:points.length);
    return;
  }
  const {a,b,i,rising,angle,fraction}=current;
  const progress=Math.floor(fraction*100);
  $('hand').setAttribute('transform','rotate('+angle+')');
  put('angle',formatDegrees(angle)+' clockwise');
  put('status',b.type+' in '+span(b.t-time));
  put('prev-label',a.type+' · UTC');
  put('next-label',b.type+' · UTC');
  put('prev-time',short(a.t));
  put('next-time',short(b.t));
  put('percent',(rising?'Rising':'Falling')+' · '+progress+'%');
  $('seek').value=Math.floor(fraction*1000);
  $('seek').setAttribute('aria-valuetext',progress+'% of '+(rising?'rising':'falling')+' interval');
  put('duration',span(b.t-a.t));
  put('following',points[i+1]?span(points[i+1].t-b.t):'Plan ends');
  put('formula','At '+new Date(time*1000).toISOString().slice(0,19).replace('T',' ')+' UTC, '+(time-a.t)+' of '+(b.t-a.t)+' seconds have elapsed. '+(rising?'180':'0')+'° + 180° × '+(time-a.t)+' ÷ '+(b.t-a.t)+' = '+formatDegrees(angle)+'. Each small mark spans 5°. High is 0° and low is 180°.');
  if (!previous || previous.i!==i) table(i);
}

function setTime(t,action='paused') {
  clearInterval(timer);
  mode=action;
  time=t;
  draw();
  if (mode==='now' && t<points.at(-1).t) {
    timer=setInterval(()=>{
      time=now();
      draw();
      if (time>=points.at(-1).t) clearInterval(timer);
    },time<points[0].t?30000:1000);
  } else if (mode==='play') {
    timer=setInterval(()=>{
      time=Math.min(time+60,points.at(-1).t);
      if (time>=points.at(-1).t) setTime(time);
      else draw();
    },100);
  }
}

function activate(p,t,action) {
  plan=checkPlan(p);
  points=turns(plan);
  current=undefined;
  $('station').replaceChildren(...plans.map(x=>new Option(x.name+' · '+x.code+(x.bundled?'':x.imported?' · imported':' · fetched'),x.bundled?x.code:x.code+'-fetched')));
  $('station').selectedIndex=plans.indexOf(plan);
  $('code').value=plan.code;
  prepareImport();
  put('number',plan.code);
  const label=plan.bundled?'Saved plan':plan.imported?'Imported plan':'Fetched plan';
  const range=utc(points[0].t)+' to '+utc(points.at(-1).t);
  put('coverage',label+' · '+range+' · Checked '+plan.saved.slice(0,10));
  put('kit',plan.name+' · '+plan.code+' · '+plan.minutes.length+' half-turns. Runs from '+range+'.');
  put('origin',label+' for '+plan.name+' ('+plan.code+'). Checked '+plan.saved.replace('T',' ').replace('Z',' UTC')+'. '+points.length+' turns from '+range+'.');
  $('raw').href=sourceURL(plan);
  $('official').href='https://tides.gc.ca/en/stations/'+plan.code;
  $('receipt').hidden=!['00490','07735'].includes(plan.code);
  put('receipt','Check '+plan.name+' in Tide Receipt');
  $('receipt').href='/tidereceipt/?station='+plan.code;
  put('download-status','');
  setTime(t,action);
}

$('station').onchange=()=>{
  const p=plans[$('station').selectedIndex];
  const t=readDial(turns(p),time)?time:readDial(turns(p),now())?now():p.start;
  activate(p,t,mode==='now'&&Math.abs(t-now())<2?'now':'paused');
  put('feedback','');
};
$('seek').oninput=()=>{
  if (!current) return;
  const {a,b}=current;
  setTime(a.t+Math.round((b.t-a.t)*Number($('seek').value)/1000));
};
$('when').onchange=()=>{
  const t=Date.parse($('when').value+'Z')/1000;
  if (Number.isFinite(t) && t>=Date.parse('1900-01-01')/1000 && t<Date.parse('2101-01-01')/1000) setTime(t);
  else $('when').value=iso(time).slice(0,16);
};
$('play').onclick=()=>setTime(time,mode==='play'?'paused':'play');
$('now').onclick=()=>setTime(now(),'now');
$('back').onclick=()=>setTime(points[current?current.i-2:points.length-2].t);
$('forward').onclick=()=>setTime(points[current?current.i:0].t);

async function request(url) {
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw Error('The station service returned '+response.status+'. Try again later.');
  const body=await response.text();
  if (body.length>2000000) throw Error('Unexpected response size.');
  return JSON.parse(body);
}

function addPlan(p) {
  plans=plans.filter(s=>s.bundled || s.code!==p.code);
  plans.push(p);
  const running=readDial(turns(p),now());
  activate(p,running?now():p.start,running?'now':'paused');
  $('clock').scrollIntoView();
}

let importSite;
function prepareImport(site) {
  const code=$('code').value;
  const from=Date.parse($('start').value+'T00:00Z')/1000;
  const known=plans.find(s=>s.bundled && s.code===code);
  importSite=site || known;
  const valid=validCode(code) && Number.isFinite(from) && $('start').validity.valid;
  $('metadata').hidden=!valid || !!known;
  $('predictions').hidden=!valid || !importSite;
  $('stationurl').href=valid?lookup(code):'#manual';
  $('stationfile').value='';
  $('datafile').value='';
  put('filemsg',valid?'':'Enter a date and a five-digit station number above.');
  if (valid && importSite) {
    $('dataurl').href=sourceURL({...importSite,from,to:from+config.days*86400});
    put('dataurl','Open '+importSite.name+' predictions from '+date(from));
  }
}
$('start').oninput=$('code').oninput=()=>prepareImport();
async function importFile(event) {
  const input=event.target, file=input.files[0];
  if (!file) return;
  try {
    if (file.size>2000000) throw Error('File too large.');
    const records=JSON.parse(await file.text());
    if (file!==input.files[0]) return;
    const code=$('code').value;
    if (input.id==='stationfile') {
      prepareImport(station(records,code,config.stations));
      put('filemsg','Station checked. Open and save the prediction file.');
      return;
    }
    const from=Date.parse($('start').value+'T00:00Z')/1000;
    const {id,name,series,zone}=importSite;
    const p=makePlan({id,name,series,zone,code},from,from+config.days*86400,records,new Date().toISOString());
    addPlan({...p,imported:true});
    put('feedback','Imported '+p.name+' locally. Check time is when you selected the file.');
  } catch {
    input.value='';
    put('filemsg','Could not verify this JSON file. Check the station, dates and series. Maximum file size is 2 MB.');
  }
}
$('stationfile').onchange=$('datafile').onchange=importFile;

$('fetch').onsubmit=async event=>{
  event.preventDefault();
  const code=$('code').value, from=Date.parse($('start').value+'T00:00Z')/1000;
  if (!validCode(code)||!Number.isFinite(from)) return;
  if (Date.now()-lastRequest<5000) {put('feedback','Please leave five seconds between requests.');return}
  lastRequest=Date.now();
  const to=from+config.days*86400;
  $('get').disabled=true;
  $('station').disabled=true;
  put('feedback','Checking '+code+' with CHS…');
  try {
    const known=plans.find(p=>p.bundled && p.code===code);
    const {id,name,zone,series}=known || station(await request(lookup(code)),code,config.stations);
    const site={code,id,name,zone,series};
    const rows=await request(sourceURL({...site,from,to}));
    const p=makePlan(site,from,to,rows,new Date().toISOString());
    addPlan(p);
    put('feedback','Loaded '+p.name+' · '+p.code+'.');
  } catch (e) {
    const message=e.constructor===Error?e.message:'Could not reach or read CHS. Try a different station or date.';
    put('feedback',message+' Your previous plan is still selected. You can also import files below.');
    $('manual').open=true;
  } finally {
    $('get').disabled=false;
    $('station').disabled=false;
  }
};

function download(text,name,type) {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
$('face').onclick=()=>download(printFace(plan.code),'tide-dial-'+plan.code+'.svg','image/svg+xml');
$('controller').onclick=async()=>{
  const p=plan;
  try {
    const response=await fetch('./controller.txt');
    if (!response.ok) throw Error();
    download(program(await response.text(),p),'dial.py','text/plain');
    put('download-status','Controller prepared for '+p.name+' · '+p.code+'. Check the range before starting it.');
  } catch {
    put('download-status','Could not prepare the controller. Reload the page and try again.');
  }
};

async function init() {
  const [cfg,latest]=await Promise.all(['./config.json','./current.json'].map(request));
  config=cfg;
  const requested=address.searchParams.get('edition');
  const example=address.searchParams.get('at')?.startsWith('2026-12-18T');
  const edition=/^\d{4}-\d{2}-\d{2}$/.test(requested)?requested:example?'2026-12-14':latest.edition;
  const saved=await request('./plans/'+edition+'.json');
  plans=saved.map(p=>({...checkPlan(p),bundled:true,edition}));
  const code=address.searchParams.get('station'), selected=plans.find(p=>p.code===code)||plans[0];
  const at=address.searchParams.get('at');
  const t=/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(at)?Date.parse(at)/1000:NaN;
  const fixed=Number.isFinite(t) && iso(t)===at && t>=Date.parse('1900-01-01')/1000 && t<Date.parse('2101-01-01')/1000;
  $('start').value=date(midnight(now())-86400);
  put('days',config.days);
  $('example').href='?station=07735&at='+config.example;
  activate(selected,fixed?t:now(),fixed?'paused':'now');
  if (code && code!==selected.code) {
    if (validCode(code)) { $('code').value=code; prepareImport(); }
    put('feedback','The requested station has no saved plan. Choose Load predictions to check it.');
  }
}
init().catch(()=>{
  put('status','Could not load the clock plan');
  put('mode','Stopped');
  put('coverage','Reload to try again. No predictions have been extrapolated.');
  document.querySelectorAll('input,select,button').forEach(n=>n.disabled=true);
});
