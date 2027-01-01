# Orange Sound Guild: real-phone acceptance checks

These checks require an Android phone, a member account and the actual music apps. They have not been performed by a compile or simulated screen test. Do not invite members to depend on points until they pass.

## Connect and access
- Publish the website changes, install Orange Sound Guild 0.4 test, tap Connect my account, sign in, and finish Connect. Confirm the correct username and room balances.
- Select a playlist, tap Start without music access. Read the disclosure, decline once; no listening should start. Then grant Android Notification access to Orange Sound Guild, return and tap Start.
- Allow the optional notification permission: tracking ON notification appears, and its Stop tracking button stops reporting.
- Disconnect removes the local key and stops any listening. Reconnect without typing a code.

## Music, upload and chat (0.3)
- Discover: covers load, search finds a song and a member, an artist page opens and Back returns.
- Play a song to its end: it moves to the next song, the play count rises by one, and an Orange Sound Guild room playlist song earns its point. Skipping ahead must not count.
- Lock the screen and switch apps while a song plays; use the lock-screen controls; unplug headphones (it pauses).
- Upload an MP3 with a cover from an Artist or Pioneer account; confirm it on the website, then delete it there. A Fan account sees no upload form.
- Send, receive and delete a message with a friend; add, accept and remove a friend.
- Disconnect: music stops and the welcome screen returns. A phone still on a 0.2 connection asks to connect again.

## Each player: Spotify, YouTube, YouTube Music, Tidal, Apple Music
- Pick a room playlist and play it in its own app. Confirm song, artist, room and playlist names in Orange Sound Guild.
- Play three consecutive songs, allowing 100% of the displayed listening target. Refresh and check each confirmed point on the same website room. Keep Last.fm tracking off for the same service to avoid its overlap block.
- Pause, buffer and mute for at least 20 seconds: no progress. Resume normal speed: progress continues without counting the gap.
- Seek near the end: no instant point. Speed changes, ads, previews, live content and unreadable duration/artist must not earn a point. Android cannot always identify every ad; verify that each player's ad metadata is rejected before claiming ad-supported support.
- Repeat a song after returning to the beginning: a new ticket, never reuse the previous completion.
- Choose a different room playlist containing a different song: only a matching song on the chosen playlist can count. Selection does not prove which playlist the music app is playing; users must choose honestly.

## Background and failures
- Lock the screen for 15 minutes, switch apps and rotate the phone. If Android continues publishing playback, points should continue. Any gap longer than 15 seconds must not be backfilled.
- Turn internet off, then on during the same song: bounded retry, no duplicate point. Change songs while offline: the old song must not later be credited from stored history.
- Stop, disconnect, revoke music access and force-stop/restart separately. No new listening after stop; process restart shows OFF. A request already sent may finish.
- Run YouTube and YouTube Music simultaneously: do not count two songs in the same service slot. Run a second supported service: verify the server overlap and shared hourly cap still apply.
- Test Android 8+ and a recent Android device; work profiles, low-RAM Android 10 and below, and manufacturer power restrictions can prevent notification-listener access or timely readings. Do not disable phone security to work around restrictions.

Record phone model, Android version, player version and the failed step. Never include the connection key in a report.

## Chat and tracking indicators (0.4)
- Attach a photo, inspect the preview, remove it, then send a photo alone and with a caption. Confirm both in the website chat; tap a received photo to view it inside the app.
- Cancel the picker, choose an unreadable/oversized file, and try sending offline: a failed send must retain the caption and photo for retry.
- Tap an HTTPS link and a www link in a received message; confirm Android opens the browser or matching app.
- Tracking ON and connected: status and Tracker tab turn green, even on another tab. Connecting is amber, OFF is neutral; Stop, revoke access and process restart must not leave a green indicator.
