"""Acquire a bounded snapshot from CHS. Use the same JS validation as the browser."""
import datetime as dt
import json
import pathlib
import subprocess
import sys
import time
import urllib.request

WEB = pathlib.Path(__file__).resolve().parents[1] / "web"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent":"CoolCode Tide Dial (+https://coolcode.ca/tidedial/)"})
    with urllib.request.urlopen(req, timeout=25) as response:
        if response.status!=200:
            raise RuntimeError("Unexpected status")
        payload=response.read(2_000_001)
        if len(payload)>2_000_000:
            raise ValueError("Excessive response")
    time.sleep(2.2)
    return json.loads(payload)


def run(source, data):
    expr = """import * as m from './model.mjs'; import fs from 'node:fs';
    const x=JSON.parse(fs.readFileSync(0,'utf8')); process.stdout.write(JSON.stringify("""+source+"));"
    return json.loads(subprocess.check_output(["node","--input-type=module","-e",expr],
                      cwd=WEB,input=json.dumps(data).encode()))


def main(date):
    cfg=json.loads((WEB/"config.json").read_text())
    start=int(dt.datetime.combine(dt.date.fromisoformat(date),dt.time(),tzinfo=dt.timezone.utc).timestamp())
    if not 2<=cfg["days"]<=28:
        raise ValueError("Use 2 to 28 days")
    dataset=[]
    for site in cfg["stations"]:
        code=site["code"]
        if not (code.isascii() and code.isdigit() and len(code)==5):
            raise ValueError("Bad station number")
        sites=get(run("m.lookup(x)",code))
        details=run("m.station(...x)",[sites,code,cfg["stations"]])
        if details['name']!=site['name']:
            raise ValueError("Review station name")
        end=start+cfg["days"]*86400
        url=run("m.sourceURL(x)",dict(**details,**{"from":start,"to":end}))
        rows=get(url)
        saved=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
        plan=run("m.makePlan(...x)",[details,start,end,rows,saved])
        print(code,len(rows),url)
        dataset.append(plan)
    if not dataset or len({p['code'] for p in dataset})!=len(dataset):
        raise ValueError("Empty or repeated station")
    path=WEB/'plans'/(dt.date.fromisoformat(date).isoformat()+'.json')
    with path.open('x',encoding='utf-8') as output:
        output.write(json.dumps(dataset,ensure_ascii=False,indent=2)+'\n')
    tmp=WEB/'current.tmp'
    tmp.write_text(json.dumps({'edition':path.stem})+'\n')
    tmp.replace(WEB/'current.json')


if __name__=="__main__":
    main(sys.argv[1])
