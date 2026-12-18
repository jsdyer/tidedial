import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {makePlan,readDial,turns,station,span,checkPlan,local,sourceURL,stamp,program} from '../web/model.mjs';
import {printFace} from '../web/paper.mjs';

const [halifax,vancouver]=JSON.parse(fs.readFileSync('web/plans/2026-12-14.json'));
const at=s=>Date.parse('2026-12-18T'+s+'Z')/1000;
const plan=turns(vancouver);
const series='5'.repeat(24);
const code='08000';
const records=[{code,officialName:'Extra',id:'a'.repeat(24),timeSeries:[{code:'wlp-hilo',id:series}]}];
const third=station(records,code);
const sample=[1,3,1,2,1].map((value,i)=>({eventDate:stamp(at('00:00')+i*21600),value,qcFlagCode:'1',timeSeriesId:series}));
const create=rows=>makePlan(third,at('00:00'),at('00:00')+86400,rows,'2026-12-18T06:30:00Z');

test('Vancouver calculation against the December 18 CHS rows',()=>{
  const x=readDial(plan,at('10:00'));
  assert.equal(x.a.t,at('08:33'));
  assert.equal(x.b.t,at('13:06'));
  assert.equal(x.rising,false);
  assert.equal(x.angle.toFixed(1),'57.4');
  assert.equal(span(x.b.t-x.a.t),'4 h 33 min');
  assert.equal(span(plan[x.i+1].t-x.b.t),'6 h 46 min');
  assert.equal(plan[x.i+1].t,at('19:52'));
  assert.equal(readDial(plan,at('13:06')).angle,180);
  assert.equal(readDial(plan,at('19:52')).angle,0);
  assert.equal(readDial(plan,(at('13:06')+at('19:52'))/2).angle,270);
  assert.equal(readDial(plan,at('13:06')).rising,true);
  assert.match(sourceURL(vancouver),/5cebf1de3d0f4a073c4bb943\/data\?time-series-code=wlp-hilo&from=2026-12-14T00:00:00Z&to=2027-01-10T00:00:00Z$/);
});

test('Halifax sample has its own interval and offset',()=>{
  const x=readDial(turns(halifax),at('10:00'));
  assert.equal(x.a.t,at('05:57'));
  assert.equal(x.b.t,at('12:51'));
  assert.match(local(at('10:00'),halifax.zone),/06:00 GMT-4/);
  assert.match(local(at('10:00'),vancouver.zone),/03:00 GMT-7/);
  assert.match(local(Date.parse('2026-01-15T12:00:00Z')/1000,vancouver.zone),/04:00 GMT-8/);
});

test('no extrapolation, inclusive first turn, exclusive last turn',()=>{
  assert.equal(readDial(plan,plan[0].t-1),null);
  assert.equal(readDial(plan,NaN),null);
  assert.equal(readDial(plan,plan[0].t).fraction,0);
  assert.equal(readDial(plan,plan.at(-1).t),null);
  assert.ok(readDial(plan,plan.at(-1).t-1).fraction<1);
});

test('all current and archived plans contain continuous validated motion',()=>{
  const current=JSON.parse(fs.readFileSync('web/current.json'));
  assert.ok(fs.existsSync('web/plans/'+current.edition+'.json'));
  for (const path of fs.readdirSync('web/plans')) {
    const data=JSON.parse(fs.readFileSync('web/plans/'+path));
    assert.ok(data.length>0);
    assert.equal(new Set(data.map(p=>p.code)).size,data.length);
    for (const p of data) {
      const rows=turns(p);
      rows.slice(0,-1).forEach((a,i)=>{
        const b=rows[i+1];
        assert.notEqual(a.type,b.type);
        assert.equal((b.t-a.t)/60,p.minutes[i]);
        assert.ok(readDial(rows,a.t+60));
      });
    }
  }
});

test('add a station, absent old stations, wrong series and missing names',()=>{
  assert.equal(third.zone,'UTC');
  assert.equal(station(records,code,[{code,zone:'America/St_Johns'}]).zone,'America/St_Johns');
  assert.equal(create(sample).first,'Low');
  assert.equal(create(sample).minutes.length,4);
  assert.throws(()=>station(records,'08001'));
  assert.throws(()=>station([{...records[0],timeSeries:[]}],code));
  assert.throws(()=>station([{...records[0],officialName:' '}],code));
  assert.throws(()=>station(records,'08000?bad'));
});

test('reject truncation, duplicate, disordered, non-alternating, equal, flagged or wrong series rows',()=>{
  for (const bad of [[],sample.slice(2),sample.slice(0,3),[...sample].reverse(),[sample[0],...sample]]) {
    assert.throws(()=>create(bad));
  }
  for(const mutation of [{value:null},{value:3},{value:4},{value:NaN},{timeSeriesId:'different'},{eventDate:'broken'},{qcFlagCode:'3'}]) {
    const bad=structuredClone(sample);
    Object.assign(bad[2],mutation);
    assert.throws(()=>create(bad));
  }
  for (const minutes of [[3,1234],[],[200,-60],[50,200]]) assert.throws(()=>checkPlan({...halifax,minutes}));
});

test('a generated controller contains only numerical motion and station ID',()=>{
  const p={...halifax,name:'"</script>bad'};
  const text=program('PLAN=__PLAN__',p);
  const payload=JSON.parse(text.split('=')[1]);
  assert.deepEqual(Object.keys(payload),['station','start','high','minutes']);
  assert.equal(payload.station,'00490');
  assert.equal(payload.high,1);
  assert.deepEqual(payload.minutes,halifax.minutes);
  assert.throws(()=>program('invalid',halifax));
  assert.throws(()=>program('__PLAN__',{...p,code:'0<script>'}));
  assert.match(printFace(p.code),/width="210mm" height="297mm"/);
  assert.throws(()=>printFace('"><bad>'));
});
