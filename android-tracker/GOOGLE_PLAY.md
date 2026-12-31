# Orange Sound Guild: Google Play preparation

## Status
This is release preparation, not a store submission or approval. The test app is 0.3, version code 3. The production application ID remains `com.orangesoundguild.tracker`; the test ID has `.test`. Stream tracking is a function, not the app name. Phone Remote is separate.

## Listing draft
- App name: Orange Sound Guild
- Short description: Play music, meet artists, upload, chat and track your room points.
- Full description:
  Orange Sound Guild brings your music room playlists and points to your Android phone. Connect your existing Orange Sound Guild account, see your room playlists and open them in their matching music apps.

  Play songs from independent artists, open their pages, publish your own music from an Artist or Pioneer account and message friends.

  Stream tracking is optional. Choose the playlist you are actually playing, allow Android music access and turn tracking on. The app checks supported Spotify, YouTube/YouTube Music, Tidal and Apple Music playback against your room's songs. You can see the song, selected room, playlist and listening progress. Only confirmed qualifying plays earn points; room rules and playback availability apply.

  Stop tracking at any time. No Last.fm account is needed for this function. The app does not record audio or control your music player. It needs internet access, an Orange Sound Guild account and membership in a supported room. Your music subscription, ad-free playback and each player's Android media-session support are separate; not every playback mode is supported.
- Privacy policy: https://orangesoundguild.com/privacy (publish the Android section before inviting testers).
- Account/deletion request page: https://orangesoundguild.com/privacy (contact instructions already on that page). This is a request process, not automatic deletion. Google may require a dedicated deletion flow; confirm the applicable account policy in Play Console before submission.
- Support contact: use the existing privacy contact only after the owner confirms it is the intended store support email.
- Category suggestion: Music & Audio. Owner chooses distribution countries, age/content rating and target audience.
- Store images: use screenshots from the final real-phone test, not simulated points or invented earning claims. The app icon is already included; Play store icon/feature-graphic exports still need final store specifications checked.

## Data safety worksheet (owner must verify against final build)
- Collected: account identifier and username through connection; music title/artist/duration, playlist selection and qualifying listening/points activity for app functionality and duplicate/abuse prevention. Identify the relevant data categories in the current Play Console form.
- Optional listening: only while the member enables Stream tracking. The connection is required for member features.
- Transport: fixed HTTPS endpoint, no cleartext and no credential redirects.
- Local credential: private app preferences, excluded from backup, removed on disconnect; not logged. Playback progress, selections and tickets are in memory only.
- No microphone, audio recording, contacts, location, message notification contents, advertising identifier or analytics SDK in this native app. Website data practices are documented separately; do not claim the entire website collects nothing.
- Confirm room-visible listening history and deletion/retention details against the privacy policy. Do not automatically declare "no data collected" or blanket "no sharing".

- Since 0.3 the app also handles email-linked account session, messages, friends, uploaded audio and pictures, and play history. Declare these. It contains no ads.
- Members can publish songs and send messages, so Google's user-generated content policy applies: an in-app way to report songs and members and to block a member is required and NOT built yet.

## Build and signing
- GitHub Actions builds the named test APK and an UNSIGNED production AAB as a private workflow artifact. The unsigned AAB is not ready to upload and cannot update the test app.
- Google Play upload signing must use a private owner-controlled upload key, never `signing/test-only.jks`. Keep it out of the repository.
- Build with `gradle testDebugUnitTest bundleRelease --no-daemon`. Production signing is enabled only when `OSG_UPLOAD_STORE`, `OSG_UPLOAD_STORE_PASSWORD`, `OSG_UPLOAD_KEY_ALIAS` and `OSG_UPLOAD_KEY_PASSWORD` are present in the secure build environment. No value should be pasted into chat or committed.
- Increase versionCode on every release, retain the same production ID and upload key, then use Google Play App Signing and its update delivery. No custom updater is needed for Play installs.
- Verify the signed AAB and complete internal/closed testing before production. Store reviewer access needs an owner-provided account and readable permission steps; no credentials belong in this document.

## Owner-dependent tasks before submission
1. Confirm developer account, support email and store listing details.
2. Supply secure production upload signing in the release environment, not the test key.
3. Finish PHONE_TESTS.md, including each player's ads/background metadata, and fix failures.
4. Complete current Data safety, account deletion, content rating and permission declarations; Google decides approval.
5. Upload the signed bundle to an internal/closed track, then apply for production when eligible.

## Official references consulted
- Android music-session access: https://developer.android.com/reference/kotlin/android/media/session/MediaSessionManager.html
- Notification listener lifecycle and restrictions: https://developer.android.google.cn/reference/android/service/notification/NotificationListenerService
- User data and prominent disclosure: https://support.google.com/googleplay/android-developer/answer/10144311?hl=en
- Data safety: https://support.google.com/googleplay/android-developer/answer/10787469?hl=en
- New personal accounts created after November 13, 2023 currently require at least 12 opted-in testers for 14 continuous days before applying for production access: https://support.google.com/googleplay/android-developer/answer/14151465?hl=en . Recheck current requirements in the account's Play Console before submission.
