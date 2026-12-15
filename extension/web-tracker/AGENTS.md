# OSG Web Player Tracker (browser extension)

- Plain Manifest V3 JavaScript with no build step or dependencies; build.sh zips the folder into public/downloads/osg-web-tracker.zip, and the zip must be rebuilt with every source change so the site serves the matching version.
- Pairing is one click: the site posts a signed key to site.js with window.postMessage on its own origin; the background worker accepts it only from the listed Orange Sound Guild origins and makes every network call, so content scripts never hit CORS.
- spotify.js reads only the now-playing bar (media session first, then data-testid fallbacks, then the tab title) and measures listening by the song's own clock; Spotify can rename these hooks, so keep several independent signals.
- spotify.js reports every sign of the streamed playlist as an ordered list (open page showing Pause, the playlist picked in the popup, now-playing bar links, the open page, the last accepted one) and the server keeps the first room playlist holding the song; one guess alone is not trusted, because Spotify's page hooks proved unreliable and a wrong guess blocked every point.
- The popup lists the member's room playlists from the server; picking one stores it as `chosen`, opens it in the remembered Spotify tab (no tabs permission) and spotify.js presses that playlist's own Play button once within 90 seconds, never any other control.
- Bump manifest version on each release, and raise MIN_VERSION in WebTrackerCard when older versions can no longer earn points.
