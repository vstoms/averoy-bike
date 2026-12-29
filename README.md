# Averøya rundt

An indoor bike ride around Averøya, Norway, that runs in the browser. Connect a smart trainer and ride the island in low autumn sun: past farms, fjords and birches, and Kvernes stave church.

![The road out of Bruhagen, with red houses and autumn birches in low sun](assets/share.jpg)

It is built on [Golden Hour Ride](https://github.com/jamiemarsland/golden-hour-ride) by Jamie Marsland (MIT), with Averøya as its only course.

## The route

- One lap is 49.6 km with 645 m of climbing. The steepest slope is about 12 % clockwise and 8 % anticlockwise.
- It starts and finishes in Bruhagen. Choose the direction on the start screen: **Kvernes first** (clockwise, along Kvernesveien) or **Kårvåg first** (anticlockwise). Reload the page to choose again. Each direction has its own ghost and best lap.
- To skip the question, add `?dir=kvernes` or `?dir=karvag` to the address.
- The road follows the NVDB centre lines of Fv6072 and Fv64, smoothed through junctions. The original Garmin recording still sets the lap distance, elevation profile and trainer gradients.
- Pavement width, asphalt mix and road markings follow NVDB records where available. Across gaps, the road uses interpolated widths and plain asphalt. Roadside signs, bus stops, guardrails and streetlights are based on mapped locations, adjusted for clearance. The scenery is stylised, not a navigation aid.
- Bridge decks, retaining walls, rock and earth cuttings, open ditches and culverts follow NVDB records. Where only a road reference is available, the ride estimates the position beside the road, using terrain heights to locate uphill slopes.
- Kartverket's footpaths, tractor tracks and marked walking routes appear beside the road. Red-topped posts illustrate marked trails; their positions and the path widths are estimates. The ride stays on the road.
- Tree positions and heights are estimated from the difference between Kartverket's surface and terrain models. NIBIO maps show forest stands and farmland. The ride uses the dominant tree type in each mapped stand, with birch representing broadleaf trees and trees outside mapped stands. Roof heights are estimated within mapped building footprints where the survey gives a usable reading.
- Building types come from Kartverket’s Matrikkelen where a register point can be matched to an OpenStreetMap footprint. The ride keeps the original classification elsewhere. Colours and architectural details are illustrative.
- Yellow signs show the distance in kilometres to two villages ahead along the loop, whichever way you ride. Look for grazing sheep in the fields and cloud shadows passing over the hills.

## Ride it on your computer

```sh
git clone https://github.com/vstoms/averoy-bike
cd averoy-bike
python3 -m http.server 8791 --bind 127.0.0.1
```

Open http://localhost:8791/ in Chrome or Edge. Other browsers cannot connect to Bluetooth trainers. The whole ride loads at the start and nothing more is needed on the way round. From a server (see [SELF-HOSTING.md](SELF-HOSTING.md)), the browser also keeps it, so after one visit it opens without internet.

To put it on your own server, see [SELF-HOSTING.md](SELF-HOSTING.md). Bluetooth needs `https://` there.

## Offline updates

On the built site, open **Settings → About** to see the running version, whether the ride is saved offline and the last successful check. Choose **Check for updates** to check again.

When a new version is ready, **After my ride** keeps the current ride going. You can update from the ride summary or just open the site again next time. **Update now** asks before ending a ride, downloads a FIT copy when there are enough samples, then reloads.

**Clear offline cache** removes only the saved app files. Settings, ride history and personal records stay in the browser. You need internet to save the app again.

## Connect your trainer

Choose your direction, then select **Connect trainer** to pair a Bluetooth trainer or **Ride demo** to start without one. The ride clock, distance and recording wait for your choice. If the browser remembers your trainer, **Reconnect trainer** lets you reuse it. Cancelling or failing to connect leaves the demo available.

In the demo, power starts at 220 W. Use ↑ and ↓ to adjust it, or press **Connect bike** to pair a trainer later. Rides with simulated power cannot replace your ghost, and laps with simulated power cannot set a personal best. Restart after pairing to start a clean attempt.

| Trainer | What you get |
| --- | --- |
| Bluetooth FTMS (most current smart trainers) | Power, hills, gears and workouts |
| Older Tacx through [FortiusANT](https://github.com/WouterJD/FortiusANT), with its Bluetooth on | The same |
| Tacx with FE-C over Bluetooth | The same |
| Older Wahoo KICKR | The same |
| Bluetooth power meter, or a trainer that takes no commands | Power only |
| No trainer | Set your power in Settings or with the ↑ and ↓ keys |

FortiusANT's connection, Tacx FE-C and Wahoo's own messages have so far been tested only with simulated trainers. ANT+ without Bluetooth is not supported.

A Bluetooth heart rate strap can be connected under **Connect bike**. The last trainer is remembered, and a dropped connection is retried.

If the trainer disconnects or sends no power for five seconds, the bike coasts and the workout pauses. Check the warning under average watts or open the bike menu. The workout resumes when power readings and pedalling return, unless you paused it yourself. A reading of 0 W still counts as a connection.

## What's in it

- **Hills:** the trainer feels half of each slope to begin with. Change it in Settings, from off to 100 %.
- **Gears:** 24 sequential ratios from 1.00:1 (34 × 34) to 4.55:1 (50 × 11). Leave the physical bike in a straight chainline near 2.5:1, for example 50 × 20. Gear 15 is neutral. Shift down with `,` and up with `.` or say “gear twenty-four”. The trainer estimates crank load from the slope, ratio and cadence (80 rpm if unavailable). This simulates gearing through resistance, not a mechanical shift. Your power still determines your speed. During workouts the shift buttons adjust intensity instead.
- **Auto gears:** optional, off by default. Shifts down below 60 rpm and up above 90 rpm while pedalling. Adjust both thresholds in Settings. It responds sooner when cadence drops on climbs or rises on descents, waits four seconds between shifts, and leaves a manual choice alone for ten seconds. Requires trainer cadence.
- **Mini-map:** the lap so far in gold, and where you are. It can be turned off in Settings.
- **Height profile:** the whole lap or the next 5 km, with climbs coloured green from 2 %, yellow from 4 %, orange from 7 % and red from 10 %. It can be turned off in Settings.
- **Workouts:** twelve built-in sessions, including a ramp test that finds your FTP, or your own `.zwo`, `.erg` or `.mrc` file. A trainer with power control holds each target for you.
- **Company:** a pacer at a set power, or a ghost of your best ride of five minutes or more.
- **Lap target:** a lap time to ride against, or your own best.
- **Handlebar controllers:** Zwift Ride directly, or others through the BikeControl app.
- **Voice control:** say "gear up", "easier", "skip" or "stop". Help in Settings lists the rest.
- **Streaming view:** gathers the numbers into one strip and leaves a corner clear for your camera.
- **Look around:** drag on the picture to turn your head.

Settings, best times, ghost and ride log are kept in your browser. **Clear log** removes past rides without resetting the current ride.

If the browser resets the graphics, the page reloads and restores your position, recording and workout. The time spent reloading does not count. If the browser cannot save the ride for reload, download the ride file before reloading manually.

### Keys

| Key | Does |
| --- | --- |
| `M` | Settings |
| `H` | Hide everything on screen |
| `.` and `,` | Gear up and down |
| `↑` and `↓` | More or less power, with no trainer |
| `→` and `←` | Skip 250 m ahead or back |

## Save your ride

Press **Stop ride**, then **Download ride file**. The `.fit` file marks the ride as virtual cycling and includes the Averøya route, elevation, power, workout laps, and heart rate and cadence when available. Import it into [Garmin Connect](https://connect.garmin.com/modern/import-data) or [Strava](https://www.strava.com/upload/select). Check the activity type after importing: Strava may restrict virtual rides to supported recording sources.

## What does not work in this copy

The original site's phone gear shifter, Ride together and one-press Send to Strava need its author's server code. They do not work on a plain web server. The weather choices are not used on Averøya, which has its own light and sky.

## For developers

| Path | What it is |
| --- | --- |
| `index.html` | The ride: physics, trainer, screen and sound |
| `kit-host.js` | Runs the Averøya world inside the ride |
| `worlds/averoya/` | The world. A copy: it is edited in a separate project and refreshed by the build |
| `workouts.js` | Built-in workouts and workout file reading |
| `tools/scenery.py` | Adds the surface survey, trees and land cover to the GIS export |
| `tools/matrikkelen.py` | Matches registered building types to the mapped footprints |
| `tools/roads.py` | Builds the road surface, junctions, signs, structures and drainage from NVDB |
| `tools/trails.py` | Merges Kartverket footpaths, tracks and walking routes into the road map |
| `tools/build-site.mjs` | Makes `site/`, ready to copy to a server |
| `tools/offline-worker.js` | Keeps the built site on the rider's computer, for riding without internet |
| `vendor/three/` | three.js 0.160.0, the parts the ride uses |
| `tools/pretend-trainer.js` | A simulated trainer and heart rate strap |
| `remote/`, `together.js`, `video/` | Kept from the original project |

To try it without a bike, open http://localhost:8791/?trainer=pretend. Add `&kind=fortius`, `&kind=fec`, `&kind=wahoo` or `&kind=power` for the other kinds of trainer. This works from the repository, not from the built `site/`.

Run `npm ci` and `npm run test:trainer` to check power loss and recovery with simulated trainers. `npm run test:direction` checks the two directions. The tests use Python 3 and Chromium (set `CHROMIUM` if it is not at `/usr/bin/chromium`). To try a dropout by hand, set `pretend.dropPower = true` in the browser console, then set it back to `false`.

The checked-in world is ready to ride. After regenerating the base GIS export with `pipeline/game.py` and `pipeline/details.py` in the neighbouring project, refresh the world from here:

```sh
../aaveroya-ride/.venv/bin/python tools/scenery.py
../aaveroya-ride/.venv/bin/python tools/roads.py
npm run build
```

For roads and trails alone, run the last two commands. The tools use the original `terrain.tif` and cache the source maps in `~/.cache/averoy-gis/averoy_world/`. To fetch fresh data, move the `nvdb` subfolder (roads) or the relevant `*_1554_Averoy_25832_*_FGDB.zip` archive (buildings or trails) aside before rebuilding. Neither the GIS environment nor the raw data is needed to serve the ride.

## Credits and licence

- Original ride: Jamie Marsland.
- Terrain and surface heights: © Kartverket, [DTM 1](https://hoydedata.no/arcgis/rest/services/NHM_DTM_25832/ImageServer) and [DOM 1](https://hoydedata.no/arcgis/rest/services/NHM_DOM_25832/ImageServer), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resampled for the ride and used to estimate tree and roof heights.
- Footpaths, tracks and walking routes: © Kartverket, [N50 Kartdata](https://kartkatalog.geonorge.no/metadata/ea192681-d039-42ec-b1bc-f3ce04c189ac) and [Turrutebasen](https://kartkatalog.geonorge.no/metadata/d1422d17-6d95-4ef1-96ab-8af31744dd63), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Merged with the road network and adapted for the ride.
- Forest stands and land cover: [SR16R](https://kartkatalog.geonorge.no/no/metadata/5de45872-f534-4e97-840e-3cfd8db04398) and [AR50](https://kartkatalog.geonorge.no/no/metadata/4bc2d1e0-f693-4bf2-820d-c11830d849a3), [NLOD 1.0](https://data.norge.no/nlod/no/1.0). Kilde: NIBIO.
- Building classifications: © Kartverket, [Matrikkelen – Bygningspunkt](https://kartkatalog.geonorge.no/metadata/matrikkelen-bygningspunkt/24d7e9d1-87f6-45a0-b38e-3447f8d7f9a1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Matched to footprints and grouped into building styles.
- Road network, pavement, markings, roadside equipment, structures and drainage: Statens vegvesen, [Nasjonal vegdatabank (NVDB)](https://dataut.vegvesen.no/dataset/nasjonal-vegdatabank), [NLOD](https://data.norge.no/nlod/no). Adapted for the ride.
- Additional roads and paths, building footprints, water, land and place names: © OpenStreetMap contributors (ODbL).
- Horizon: Mapzen terrain tiles and OpenFreeMap.
- Textures: Poly Haven (CC0).
- 3D engine: Three.js (MIT), loaded from jsDelivr.

The code is under the MIT licence: see [LICENSE](LICENSE). The files in `worlds/averoya/` made from map data stay under the terms of their sources. If you share or adapt them, keep those credits.
