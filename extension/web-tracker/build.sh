#!/usr/bin/env bash
# Packages the extension folder into the download the site serves.
set -euo pipefail
cd "$(dirname "$0")"
out=../../public/downloads/osg-web-tracker.zip
rm -f "$out"
zip -q -X -r "$out" manifest.json mute.js background.js spotify.js apple.js tidal.js tidal-page.js youtube.js youtube-page.js spotify-page.js site.js popup.html popup.js icon16.png icon48.png icon128.png
echo "wrote $out"
