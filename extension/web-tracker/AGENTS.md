# OSG Web Player Tracker (browser extension)

- Plain Manifest V3 JavaScript with no build step or dependencies; build.sh zips the folder into public/downloads/osg-web-tracker.zip, and the zip must be rebuilt with every source change so the site serves the matching version.
- Pairing is one click: the site posts a signed key to site.js with window.postMessage on its own origin; the background worker accepts it only from the listed Orange Sound Guild origins and makes every network call, so content scripts never hit CORS.
- spotify.js reads only the now-playing bar (media session first, then data-testid fallbacks, then the tab title) and measures listening by the song's own clock; Spotify can rename these hooks, so keep several independent signals.
- spotify.js must report the playlist being streamed (now-playing bar link, then the open playlist page showing Pause, then the last one seen); without it the server gives no point, because a point belongs only to the streamed playlist.
- Bump manifest version on each release, and raise MIN_VERSION in WebTrackerCard when older versions can no longer earn points.
