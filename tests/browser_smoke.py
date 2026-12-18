"""Try the real plans and both downloads below a GitHub Pages subpath."""
import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import tempfile
import threading
import xml.etree.ElementTree as et

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def sample():
    # Fully synthetic, uniformly timed CHS-shaped JSON for a third station.
    sites=[dict(code='06444', officialName='Example', id='a'*24,
                timeSeries=[dict(code='wlp-hilo',id='b'*24)])]
    days=json.loads((ROOT/'web/config.json').read_bytes())['days']
    start=datetime.datetime(2026,12,14)
    rows=[dict(eventDate=(start+datetime.timedelta(hours=6*i)).isoformat()+'Z',
               qcFlagCode='1', value=i%2, timeSeriesId='b'*24) for i in range(4*days)]
    return sites,rows


def run(browser,base,w):
    page=browser.new_page(viewport={'width':w,'height':950})
    errors,requests=[],[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    sites,rows=sample()
    def api(route):
        address=route.request.url
        requests.append(address)
        route.fulfill(json=sites if '?code=' in address else rows,
                      headers={'Access-Control-Allow-Origin':'*'})
    page.route('https://api-iwls.dfo-mpo.gc.ca/**',api)
    page.goto(base+'?station=07735&at=2026-12-18T10:00Z')
    page.wait_for_selector('#hand[visibility=visible]')
    assert page.input_value('#station')=='07735'
    assert page.inner_text('#duration')=='4 h 33 min'
    assert page.inner_text('#following')=='6 h 46 min'
    assert '57.4°' in page.inner_text('#angle')
    assert '03:00 GMT-7' in page.inner_text('#local')
    assert page.get_attribute('#receipt','href')=='/tidereceipt/?station=07735'
    assert 'edition=2026-12-14' in page.get_attribute('#permalink','href')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not requests
    page.screenshot(path=ROOT/'browser-checks'/f'{w}.png',full_page=True)
    page.click('#forward')
    assert page.inner_text('#duration')=='6 h 46 min'
    assert '180.0°' in page.inner_text('#angle')
    page.fill('#seek','500')
    assert '270.0°' in page.inner_text('#angle')
    page.click('#back')
    page.click('#play')
    page.wait_for_function('document.querySelector("#seek").valueAsNumber>0')
    page.click('#play')
    page.select_option('#station','00490')
    assert page.get_attribute('#receipt','href')=='/tidereceipt/?station=00490'
    assert page.inner_text('#duration')=='6 h 54 min'
    page.fill('#when','2027-01-09T19:20')
    page.locator('#when').blur()
    assert 'STALE' in page.inner_text('#mode').upper()
    assert page.get_attribute('#hand','visibility')=='hidden'
    assert page.is_disabled('#play')
    page.click('#back')
    assert not page.is_disabled('#play')
    with page.expect_download() as export:
        page.click('#controller')
    text=export.value.path().read_text()
    assert '__PLAN__' not in text and '"station":"00490"' in text
    compile(text,'dial.py','exec')
    with page.expect_download() as export:
        page.click('#face')
    svg=et.parse(export.value.path()).getroot()
    assert svg.attrib['width']=='210mm' and svg.attrib['height']=='297mm'
    assert '00490' in ''.join(svg.itertext())
    page.fill('#code','06444')
    page.fill('#start','2026-12-14')
    page.click('#get')
    page.wait_for_selector('#get:enabled')
    assert 'Loaded Example' in page.inner_text('#feedback')
    assert len(requests)==2
    assert requests[0].endswith('?code=06444')
    assert 'time-series-code=wlp-hilo&from=2026-12-14T00:00:00Z' in requests[1]
    assert page.is_hidden('#permalink')
    page.click('#manual summary')
    def upload(selector,payload):
        page.set_input_files(selector,dict(name='test.json',mimeType='application/json',
                                          buffer=json.dumps(payload).encode()))
    upload('#stationfile',sites)
    page.wait_for_selector('#datafile')
    upload('#datafile',rows[:-5])
    page.wait_for_function('document.getElementById("filemsg").textContent.startsWith("Could not")')
    assert 'Fetched plan' in page.inner_text('#coverage')
    upload('#datafile',rows)
    page.wait_for_function('document.getElementById("coverage").textContent.startsWith("Imported plan")')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors,errors
    assert len(requests)==2
    page.close()


def main():
    (ROOT/'browser-checks').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        shutil.copytree(ROOT/'dist',Path(tmp)/'tidedial')
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=tmp))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_BINARY'))
                for width in (360,1280):
                    run(browser,f'http://127.0.0.1:{server.server_port}/tidedial/',width)
                browser.close()
        finally:
            server.shutdown()
    print('Both widths, real saved plans, expiration, downloads, optional lookup and local file fallback passed.')


if __name__=='__main__':
    main()
