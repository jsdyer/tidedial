// Times in the controller and simulator are UTC seconds. A plan records motion,
// leaving the publisher's level series and raw observations out of downloads.
const api = 'https://api-iwls.dfo-mpo.gc.ca/api/v1/stations';
const validId = s => typeof s==='string' && /^[a-f0-9]{24}$/.test(s);
export const validCode = s => typeof s==='string' && /^\d{5}$/.test(s);
export const iso = t => new Date(t*1000).toISOString().slice(0,16)+'Z';
export const stamp = t => iso(t).slice(0,-1)+':00Z';
export const midnight = t => Math.floor(t/86400)*86400;
export const lookup = code => api+'?code='+code;
export const sourceURL = p => api+'/'+p.id+'/data?time-series-code=wlp-hilo&from='+stamp(p.from)+'&to='+stamp(p.to);
const fail = msg => { throw new Error(msg) };

export function station(records, code, zones=[]) {
  const site = Array.isArray(records) && records.find(s => s.code===code);
  const series = site && site.timeSeries?.find(s=>s.code==='wlp-hilo');
  if (!validCode(code) || !site || !validId(site.id) || !validId(series?.id) ||
      typeof site.officialName!=='string' || !site.officialName.trim()) {
    fail('No CHS high and low predictions found for that station.');
  }
  return {code, name:site.officialName, id:site.id, series:series.id,
    zone:zones.find(s=>s.code===code)?.zone || 'UTC'};
}

export function checkPlan(p) {
  if (!validCode(p.code) || !validId(p.id) || !validId(p.series) ||
      !p.name || !p.zone || !Number.isFinite(Date.parse(p.saved)) ||
      ![p.start,p.from,p.to].every(Number.isSafeInteger) || p.to-p.from>28*86400 ||
      !['High','Low'].includes(p.first) || !Array.isArray(p.minutes) || p.minutes.length<2 ||
      p.minutes.length>672 || p.minutes.some(n=>!Number.isInteger(n)||n<60||n>600)) {
    fail('Cannot verify a continuous tide clock plan for this station.');
  }
  new Intl.DateTimeFormat('en-CA',{timeZone:p.zone});
  const end = p.start + 60*p.minutes.reduce((a,b)=>a+b,0);
  if (p.start<p.from || p.start-p.from>36000 || end>p.to || p.to-end>36000) {
    fail('The service returned an incomplete date range. Try another start date.');
  }
  return p;
}

export function makePlan(site, from, to, rows, saved) {
  if (!Array.isArray(rows) || rows.length<3 || rows.length>673) fail('No complete high and low predictions for those dates.');
  let last, first, priorDirection;
  const minutes=[];
  for (const row of rows) {
    const t = Date.parse(row.eventDate)/1000;
    if (row.timeSeriesId!==site.series || row.qcFlagCode!=='1' || !Number.isFinite(row.value) ||
        !Number.isInteger(t/60) || row.eventDate!==stamp(t)) fail('Unexpected tide series, time or quality flag.');
    if (last) {
      const direction = Math.sign(row.value-last.value);
      if (!direction || direction===priorDirection) fail('The tide turns are ambiguous or incomplete.');
      if (!first) first=direction>0?'Low':'High';
      priorDirection=direction;
      minutes.push((t-last.t)/60);
    }
    last={t,value:row.value};
  }
  return checkPlan({...site, from, to, saved, start:Date.parse(rows[0].eventDate)/1000, first, minutes});
}

export function turns(plan) {
  checkPlan(plan);
  let t=plan.start, type=plan.first;
  const rows=[{t,type}];
  for (const minutes of plan.minutes) {
    t+=minutes*60;
    type=type==='High'?'Low':'High';
    rows.push({t,type});
  }
  return rows;
}

export function readDial(rows,t) {
  const i=rows.findIndex(r=>r.t>t);
  if (i<=0 || !Number.isFinite(t)) return null;
  const a=rows[i-1], b=rows[i];
  const fraction=(t-a.t)/(b.t-a.t), rising=a.type==='Low';
  return {a,b,i,fraction,angle:(rising?180:0)+180*fraction,rising};
}

export const span = seconds => {
  const minutes=Math.ceil(seconds/60), h=Math.floor(minutes/60), m=minutes%60;
  return ((h?h+' h ':'')+(m||!h?m+' min':'')).trim();
};

export function local(t,zone) {
  // B.C. adopted UTC−7 year-round in March 2026, including on old browser tzdata.
  if (zone==='America/Vancouver' && t>=Date.parse('2026-03-08T10:00Z')/1000) zone='Etc/GMT+7';
  return new Intl.DateTimeFormat('en-CA',{timeZone:zone,day:'numeric',month:'short',year:'numeric',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'shortOffset'}).format(t*1000);
}

export function program(template,p) {
  checkPlan(p);
  // Only constrained fields and integers can enter this Python source.
  if (!template.includes('__PLAN__')) fail('Missing controller template.');
  const payload=JSON.stringify({station:p.code, start:p.start, high:Number(p.first==='High'), minutes:p.minutes});
  return template.replace('__PLAN__',payload);
}
