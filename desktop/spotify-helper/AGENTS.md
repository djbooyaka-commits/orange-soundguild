# Windows Spotify Helper

- Build the native Windows helper with Go and Walk, with CGO disabled, so its single executable needs no Python installation.
- Holding-playlist pastes reuse the guarded Spotify paste path and the same explicit Yes/No confirmation; only a confirmed paste marks the tracks added, because the playlist owner moves them on from the shared holding playlist.
- Reuse the curator desktop endpoint and require explicit confirmation before marking pasted tracks added; desktop automation cannot verify playlist contents.
- Open the selected playlist, bring only a verified Spotify.exe window forward and paste without a user countdown; never send keys when foreground verification fails.
- Keep generated releases in public/downloads and rebuild with the source changes so the site serves the matching executable.
- Load both curator and owner-scoped Last.fm Spotify queues through the shared endpoint; keep UUID track IDs compatible with older helpers.
- Stably move playlists with waiting tracks ahead of empty playlists on every queue load; this makes pending additions easy to find without reshuffling each group.
- Check updates on opening from the fixed HTTPS site URL without curator credentials, verify bounded size/SHA-256 and Windows architecture, then swap via a detached helper with retries and rollback; this prevents interrupted pastes and locked-executable failures.
- Bump version.txt for each desktop release and generate spotify-helper-update.json from the packaged executable; the manifest and binary must ship together.- Persist only non-secret settings (the holding playlist link) in the user config folder and never the desktop key; a Helper only playlist is labelled in the queue and refuses a direct paste, because its owner's Spotify account is the only one that can edit it.

- Playback rotation is separate from submission queues, starts OFF on every launch, cancels pending playback work on OFF/paste/exit, and only starts a timer after the named playlist's own Play control is invoked in a verified Spotify.exe window (or it already reads Pause) or the user confirms playback; never send Space or media keys, because they can pause music or resume the previous playlist.
- Store rotation links and timing alongside the holding link, preserving both on every settings write; timing is elapsed-time, not proof of full-playlist completion.

- Show queue paste confirmation inline in the main Helper window, keep queue/key controls disabled until answered, and retain failed confirmations for retry; this prevents blocked Spotify views and accidental confirmation of a different queue.
- Initialize Walk NumberEdit values as float64 and validate restored settings against its range; integer properties fall back to zero and can prevent startup.

- Compile releases with -gcflags=all=-l and test with the same flag; limiting compiler inlining keeps the standalone executable within the repository size limit without changing its download or update contract.
- Accept bare links and optional names in playback rotation, with separate Start/Stop controls; a bare link's name comes from Spotify's public embed description (no key, no Web API), and a failed automatic Play retries by itself on a backoff while the manual confirmation stays available, so rotation continues unattended.
- Run the Play-button PowerShell through -EncodedCommand; quotes in an inline -Command script are mangled by the Windows command line.

- The Stream tracker tab reads Spotify, Tidal and Apple Music desktop playback from Windows media sessions through one hidden, owner-PID-bound PowerShell reader (never from browsers, window text or sent keys) and reports it to the web-tracker endpoint with the pasted key; Windows names no playlist, so the member picks the room playlist per player, the running rotator's current playlist overrides the Spotify pick, and OSG alone decides whether a song is on it and has played long enough.
- Tracker listening time is real elapsed time between readings, capped per gap and restarted when the ticket arrives; tracking starts OFF on every launch and the key is never saved.

- Run the media reader in MTA mode with distinct case-insensitive PowerShell names for WinRT types and song properties; surface bounded read failures instead of treating them as paused playback.

- Points rotation reads each room playlist's OSG points balance from the same tracker endpoint the Stream tracker uses and moves to the next playlist at a target the member sets, or plays only playlists at 0 pts and moves on as soon as one earns a point; a playlist OSG cannot report a balance for is refused instead of played blind, and points mode carries no timer because the balance alone decides the switch.

- The rotator fills its checklist from the same tracker playlists endpoint (Spotify rows merged into the pasted links by playlist ID), and a started rotation starts the Stream tracker itself; the tracker follows the rotator only once playback is confirmed (rotationState.Playing), never a timer, because points rotation has no deadline.
- Classic iTunes is absent from Windows media sessions, so the reader asks its COM interface only while the iTunes process exists and releases it after every reading; this never launches iTunes or blocks it from closing, and it fills the Apple Music slot.

- The media reader requests Windows' playback session manager once and reuses it, renewing only after a failed reading or every 200 readings; a new request per reading can overload Windows' Now Playing service, which keeps spinning after the Helper closes.
- The Play script reports steps as OSGLOG: lines and one reason as OSGERR: on stdout, and the Helper reads stdout only; PowerShell's CLIXML start-up text on stderr must never reach a label, because an unbroken line stretches the window.
- Rotator steps go to a bounded in-memory log (Copy debug log, mirrored to rotator-log.txt beside the settings) that never contains the OSG key; this lets members report switching failures without screenshots.
