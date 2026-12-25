# Running the ride, with Averøya, on your own server

The site is plain static files. `kit-host.js` runs the Averøya world inside the ride. It is the only course: the original ride's other courses have been removed, and `?theme=`, `?course=` and `?season=` in the address do nothing.

`worlds/averoya` is a copy. The world is edited in `../aaveroya-ride/Averoya`; `node tools/build-site.mjs` copies it here again if that folder exists, so do not edit the copy.

## On this computer

```sh
python3 -m http.server 8791 --bind 127.0.0.1
```

Open http://localhost:8791/

## On a server

```sh
node tools/build-site.mjs                          # makes site/, about 34 MB, with the world copied in
rsync -av --delete site/ user@server:/srv/ride/    # --delete clears anything else in that folder
```

Serve that folder with any web server. **Use HTTPS**: browsers only allow Bluetooth trainers on `https://` or `localhost`. With Caddy the whole configuration is:

```
ride.example.com {
	root * /srv/ride
	encode zstd gzip
	file_server
}
```

Ride in Chrome or Edge, which have Web Bluetooth.

## Riding without internet

Once a ride is on screen, the browser saves the whole ride on that computer, about 30 MB. A message says when it is done, and the start screen then says "Saved on this computer". After that the ride opens and runs with no connection, at the same address and in the same browser.

- It needs `https://` or `localhost`, like the trainers.
- Run `node tools/build-site.mjs` for every update and upload all of `site/`. `sw.js` lists each file with a hash of its contents, so do not change files on the server by hand, and turn off anything there that rewrites HTML or scripts: a file that does not match its hash stops the saving.
- Settings → About shows the running build ID, derived from the contents of the offline files and worker. Rebuilding identical files produces the same ID. The source folder shows “Development” instead.
- Once the ride loads, the browser checks for updates and downloads only changed files. Data Saver skips automatic checks. Riders can check manually, apply a downloaded version right away, or wait until the ride ends or the next visit.
- `npm run test:offline` tests all this. The source folder on localhost has no `sw.js`, so nothing is kept there.

## What is different from golden-hour-ride.space.fast

- three.js comes with the site, in `vendor/three`, instead of from a CDN.
- The phone gear shifter, Ride together and Send to Strava need the author's server code (`remote/server/index.ts`, for Spacefast). They do not work on a static server.
- The public repository does not have the "Your worlds… → Open a world folder" menu. `kit-host.js` replaces it for worlds stored with the site. It has no sandbox: only use it for worlds you trust.
- Laps, best times, ghost and ride log are kept per web address, so they start empty on a new one.
