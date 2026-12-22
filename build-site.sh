#!/bin/sh
# Put together a plain static copy of the ride in site/, to copy to your own web server. See SELF-HOSTING.md.
set -e
cd "$(dirname "$0")"
# Output directory can be overridden: ./build-site.sh dist
OUT=${1:-site}
# The world is edited in ../aaveroya-ride/Averoya. Where that folder exists, bring the copy here up to date first.
WORLD=../aaveroya-ride/Averoya
if [ -f "$WORLD/world.js" ]; then rm -rf worlds/averoya; cp -r "$WORLD" worlds/averoya; fi
rm -rf "$OUT"
mkdir -p "$OUT/assets/sound" "$OUT/worlds"
cp index.html kit-host.js together.js workouts.js lakeside-world.js alpine-world.js alpine-village.js LICENSE "$OUT/"
cp assets/*.jpg assets/alp.bin assets/leckhampton.js assets/leckhampton_osm.js "$OUT/assets/"
cp assets/sound/*.mp3 "$OUT/assets/sound/"
cp -r worlds/averoya "$OUT/worlds/averoya"
chmod -R a+rX "$OUT"
du -sh "$OUT"
