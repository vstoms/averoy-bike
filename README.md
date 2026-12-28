# Averøya rundt

An indoor bike ride around Averøya, Norway, that runs in the browser. Connect a smart trainer and ride the island in low autumn sun: past farms, fjords and birches, and Kvernes stave church.

![The road out of Bruhagen, with red houses and autumn birches in low sun](assets/share.jpg)

It is built on [Golden Hour Ride](https://github.com/jamiemarsland/golden-hour-ride) by Jamie Marsland (MIT), with Averøya as its only course.

## The route

- One lap is 49.6 km with 645 m of climbing. The steepest slope is about 12 % clockwise and 8 % anticlockwise.
- It starts and finishes in Bruhagen. Choose the direction on the start screen: **Kvernes first** (clockwise, along Kvernesveien) or **Kårvåg first** (anticlockwise). Reload the page to choose again. Each direction has its own ghost and best lap.
- To skip the question, add `?dir=kvernes` or `?dir=karvag` to the address.
- The road follows a real GPS recording. Terrain, roads, buildings and place names come from survey and map data; the scenery is stylised.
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
| `tools/build-site.mjs` | Makes `site/`, ready to copy to a server |
| `tools/offline-worker.js` | Keeps the built site on the rider's computer, for riding without internet |
| `vendor/three/` | three.js 0.160.0, the parts the ride uses |
| `tools/pretend-trainer.js` | A simulated trainer and heart rate strap |
| `remote/`, `together.js`, `video/` | Kept from the original project |

To try it without a bike, open http://localhost:8791/?trainer=pretend. Add `&kind=fortius`, `&kind=fec`, `&kind=wahoo` or `&kind=power` for the other kinds of trainer. This works from the repository, not from the built `site/`.

Run `npm ci` and `npm run test:trainer` to check power loss and recovery with simulated trainers. `npm run test:direction` checks the two directions. The tests use Python 3 and Chromium (set `CHROMIUM` if it is not at `/usr/bin/chromium`). To try a dropout by hand, set `pretend.dropPower = true` in the browser console, then set it back to `false`.

## Credits and licence

- Original ride: Jamie Marsland.
- Terrain: © Kartverket.
- Roads, buildings, land and place names: © OpenStreetMap contributors (ODbL).
- Horizon: Mapzen terrain tiles and OpenFreeMap.
- Textures: Poly Haven (CC0).
- 3D engine: Three.js (MIT), loaded from jsDelivr.

The code is under the MIT licence: see [LICENSE](LICENSE). The files in `worlds/averoya/` made from map data stay under the terms of their sources. If you share or adapt them, keep those credits.
