# Tide Dial

[Try Tide Dial](https://coolcode.ca/tidedial/) · By Jeffrey Dyer

Print a paper clock or make a motorized desk clock. The hand sweeps clockwise from high to low on the right and back to high on the left. Time is the quantity on this scale. It cannot measure water height, depth, current or changing weather.

<!-- coolcode:guide -->
At Vancouver on December 18, 2026, the predicted fall took 4 h 33 min and the next rise took 6 h 46 min. Open the Vancouver example, advance one half-turn and watch the clock change speed. Download the paper face or use the Raspberry Pi program to move a hand.
<!-- /coolcode:guide -->

## Source and limitations

For non-commercial learning only. The [CHS licence](https://tides.gc.ca/en/licence-agreement) applies to the data. The derived clock plans are separate from the software. Do not distribute CHS data or use the tool for navigation.

> This product is not to be used for navigation. This product was made by or for the User Jeffrey Dyer and contains intellectual property (Data) of the Canadian Hydrographic Service of the Department of Fisheries and Oceans. The copyrights in the Data are and remain the property of His Majesty the King in Right of Canada and shall not be sold, licensed, leased, assigned or given to a third party. The incorporation of the Data in this product does not constitute an endorsement or an approval of this product by the Canadian Hydrographic Service, the Department of Fisheries and Oceans or His Majesty the King in Right of Canada.

The [Integrated Water Level System](https://tides.gc.ca/en/web-services-offered-canadian-hydrographic-service) provides predictions, which can change. Use the official Canadian Tide and Current Tables if they differ. No request to CHS occurs until you choose **Load predictions** or open one of the source links. For a station outside the saved set, the browser sends CHS the five-digit station number. It requests predictions by station ID and UTC interval for any station. If your browser cannot reach CHS directly, open the file import section, save the linked JSON and select the file locally. Imported plans display the validation time, which can be later than the download. Browser calculations are local. Reloading forgets fetched plans. No API key, server-side scheduler or account is needed. A code deployment does not update the plans.

The [December 18 example](https://coolcode.ca/tidedial/?station=07735&at=2026-12-18T10:00Z) uses the December 14 UTC edition. Its two inputs are [Vancouver 07735](https://api-iwls.dfo-mpo.gc.ca/api/v1/stations/5cebf1de3d0f4a073c4bb943/data?time-series-code=wlp-hilo&from=2026-12-14T00:00:00Z&to=2027-01-10T00:00:00Z) and [Halifax 00490](https://api-iwls.dfo-mpo.gc.ca/api/v1/stations/5cebf1df3d0f4a073c4bbcbb/data?time-series-code=wlp-hilo&from=2026-12-14T00:00:00Z&to=2027-01-10T00:00:00Z). Each contained 104 predicted turns when checked on December 18, 2026. Only derived half-turn durations, initial direction, start time and source metadata are saved. No raw level series is packaged.

At 10:00 UTC, 87 minutes of the 273 minutes from high at 08:33 to low at 13:06 have elapsed. The target angle is 180 × 87 / 273, or 57.4° clockwise from high. From low at 13:06 to high at 19:52 the duration is 406 minutes. Add 180° to the fraction of the rising half. At the last turn the hand stops because the next turn is unknown. Playback can pause or lag in a background tab. Use Now to return to the system clock.

Each CHS record must match the station's wlp-hilo timeSeriesId, have qcFlagCode 1, a finite value and a UTC eventDate at a whole minute. Consecutive changes in value must alternate in sign. Missing endpoints, repeated times and intervals outside the conservative 1–10 hour range fail the check. These checks can exclude valid complex or diurnal stations and cannot prove the publisher's series is complete. Halifax uses America/Halifax. [Vancouver uses UTC−7](https://news.gov.bc.ca/releases/2026AG0013-000209) from March 8, 2026 at 10:00 UTC. Other station numbers default to UTC.

## Build a physical dial

The [illustrated simulator and download area](https://coolcode.ca/tidedial/#build) has the setup steps. Print the SVG at 100% on A4 and measure the 50 mm reference. The diameter is 156 mm and the pointer reaches 73 mm from the pivot. Use a paper fastener to make a manual model.

For an optional motor use a Raspberry Pi 4 running Raspberry Pi OS, the [Build HAT and official supply](https://www.raspberrypi.com/products/build-hat/), a SPIKE 45603 angular motor, a straight direct-drive axle and a lightweight hand. Follow the [assembly instructions](https://www.raspberrypi.com/documentation/accessories/build-hat.html), disable the serial login console, enable serial hardware and install the [Python driver](https://buildhat.readthedocs.io/en/latest/buildhat/motor.html). With power off connect port A. Keep clear of the moving shaft. Disconnect power before fitting the hand. Software tests use a simulated motor. Physical hardware has not been bench-tested.

Download dial.py after selecting a station and covering today's date. The plan is bounded and offline. The Pi needs a reliable clock, for example network time after every reboot or an independently set real-time clock. Check UTC before relying on the simulation.

```sh
sudo apt install python3-build-hat
date -u
python3 dial.py
python3 dial.py --zero
# Power off and align the pointer at HIGH before the next step.
python3 dial.py --quarter
# If the quarter test points left, repeat with --reverse and add it to --drive.
python3 dial.py --drive
```

The program updates a whole-degree target every 30 seconds. Keep its terminal visible, as power loss or an expired plan can leave the hand at a plausible position. It prints STALE and stops the motor at plan expiry. Press Ctrl+C to stop manually. Replace the program with a new download after getting fresh dates. The simulator's time slider does not change the motor's clock.

## Expand or customize

The five-digit station control accepts stations beyond the saved set. To bundle another, confirm the officialName and wlp-hilo time series using the [station lookup](https://api-iwls.dfo-mpo.gc.ca/api/v1/stations?code=07735). Append an object like `{"code":"01234","name":"Exact CHS name","zone":"UTC"}` to web/config.json, substituting real values. Choose the correct IANA time zone. Set days from 2 to 28 for new plans. The example field sets the default replay time. Code edits alone need only tests and a normal push. A new bundled plan requires a refresh.

Run this from the repository root with Python 3.12 or later and Node 24, replacing the first date with a new UTC start date, usually yesterday.

```sh
python3 scripts/refresh.py 2027-01-05
git diff web/current.json
git status --short web/plans
```

The refresh checks station names, series, times, alternating directions and end coverage before changing the active edition. It rejects reused filenames. Review the generated web/plans/YYYY-MM-DD.json, its checked dates, counts and at least one interval against CHS. Keep older files intact for links with edition=YYYY-MM-DD. The original December 18, 2026 example without an edition also uses the historical December 14 file. The browser keeps a failed lookup separate from a previously validated plan.

## Test and publish

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
python3 -m pip install -r tests/browser-requirements.txt
python3 -m playwright install chromium
python3 tests/browser_smoke.py
python3 -m http.server 8000 --directory dist
```

The default build is offline. Playwright is used only in tests. Enable GitHub Actions for Pages, commit the tested source, configuration and any new plans, then push to main. The Pages workflow builds and tests before deployment. Verify both station links and the downloads on mobile and desktop. Keep the catalogue, deployment receipt, repository inventory, search, guides and sitemap consistent with the [CoolCode lifecycle](https://github.com/jsdyer/jsdyer.github.io/blob/main/docs/tool-lifecycle.md). The independent watchdog only needs a record of this unscheduled tool.
