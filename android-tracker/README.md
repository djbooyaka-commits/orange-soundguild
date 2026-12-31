# Orange Sound Guild (Android stream tracker)

Standalone member app, separate from Phone Remote (`android/`).

- **Test installs:** GitHub Actions → *Build Orange Sound Guild Android app* publishes `orange-sound-guild-test.apk` under Releases → **Orange Sound Guild (test)**. The existing test release tag stays unchanged so old links still work.
- **Test key:** `signing/test-only.jks` signs only `com.orangesoundguild.tracker.test`. Never use it for the Google Play app (`com.orangesoundguild.tracker`); that upload key must stay out of the repository.
- **Connect:** the app opens `/connect-phone?challenge=…`; the site returns a 5-minute code to `osgtracker://connect`, and the app swaps it plus its private verifier for a member tracker key at `/api/public/web-tracker`.


## Stream tracking (0.2)

Select the playlist actually playing for each service, grant Android Notification access after the disclosure, then Start tracking. Spotify, YouTube/YouTube Music (one shared slot), Tidal and Apple Music are read from their Android media sessions; unreadable metadata never earns points. The app does not press Play or infer playlists from the open screen. A chosen playlist is a member declaration, not proof of player context; the server checks song membership and its existing ticket, overlap and hourly rules.

The listening clock only counts normal-speed forward movement bounded by elapsed real time. Pauses, seeks, mute and gaps longer than 15 seconds count nothing. Requests retry while that same song remains active; offline songs are not banked or replayed later. Tracking stays on across screen/activity changes while the listener remains bound, but starts OFF on a new process and stops if music access disconnects. The app shows an ongoing notification when notification permission allows it. Stop tracking or Disconnect drops pending work; a request already accepted by the site cannot be undone.

See `GOOGLE_PLAY.md` for release prerequisites and `PHONE_TESTS.md` for the real-device checks. A passing compile or simulated test is not proof that a particular player publishes reliable metadata on a phone.
