#!/bin/sh
# Put together a plain static copy of the ride in site/, to copy to your own web server. See SELF-HOSTING.md.
set -e
cd "$(dirname "$0")"
# The world is edited in ../aaveroya-ride/Averoya. Where that folder exists, bring the copy here up to date first.
WORLD=../aaveroya-ride/Averoya
if [ -f "$WORLD/world.js" ]; then rm -rf worlds/averoya; cp -r "$WORLD" worlds/averoya; fi
rm -rf site
mkdir -p site/assets/sound site/worlds
cp index.html kit-host.js together.js workouts.js lakeside-world.js alpine-world.js alpine-village.js LICENSE site/
cp assets/*.jpg assets/alp.bin assets/leckhampton.js assets/leckhampton_osm.js site/assets/
cp assets/sound/*.mp3 site/assets/sound/
cp -r worlds/averoya site/worlds/averoya
chmod -R a+rX site
du -sh site
