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

## What is different from golden-hour-ride.space.fast

- three.js still loads from cdn.jsdelivr.net, so the rider's browser needs internet access.
- The phone gear shifter, Ride together and Send to Strava need the author's server code (`remote/server/index.ts`, for Spacefast). They do not work on a static server.
- The public repository does not have the "Your worlds… → Open a world folder" menu. `kit-host.js` replaces it for worlds stored with the site. It has no sandbox: only use it for worlds you trust.
- Laps, best times, ghost and ride log are kept per web address, so they start empty on a new one.
