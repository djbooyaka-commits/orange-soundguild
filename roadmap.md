- [x] Privacy Policy: public /privacy page linked from both Terms views; desktop navigation and public mobile layout verified. Android-specific policy and Google Play release review remain deferred until the app exists.
- [ ] Standalone Android OSG Stream Tracker: deferred to a later daily allowance; keep Phone Remote separate. Phone permissions, playback detection and Google Play requirements need verification before release.
- [ ] Cross-room tracker points: awaiting choice of OSG Artists only versus all Curator playlists, and whether Last.fm room points are retained; no changes to crediting yet.
- [x] Spotify Helper: holding-playlist paste option keeps the original queue pending; Go tests and Windows v1.2.3 packaging passed. Actual holding paste needs Windows/Spotify testing after publication.
- [x] Curator playlists tab: show joined playlists with direct Spotify links.
- [x] Last.fm track submissions: show the destination playlist name to members.
- [x] Artist profiles: show listening highlights in the right column.
- [x] 7-day streams tab on curator's own "My OSG Artists" section (Members/7-day sub-tabs).
- [x] Spotify stream tracker: live hourly points feed + auto-update start/stop times on the card.

- [x] Investigate @Haseena 0/180 pts — 601 streamed minus 510 curator removals = correct
- [x] Last.fm team rooms: Tracking times tab showing 7 days of start/stop times per member.
- [x] Last.fm passes: waive the weekly shortfall by preventing point removals from creating debt.
- [x] Last.fm room links: one curator-named tab containing all links for members.

- [x] Header: fix search/Upload overlap so it works and looks good.
- [x] Join Curator Pool for Last.fm stream tracker playlists (show on /curator-playlists, daily pass).
- [x] Curator Pool: visible membership, estimated earnings, available balance and existing cashout access.
- [x] Shared playlist page: save to library + /playlist landing.
- [x] Curator Playlists: platform tabs (Spotify, YouTube, Tidal, Apple Music, OSG) with ?platform= link.
- [x] Playlist submissions admin: filter by platform and genre.
- [x] Curator Playlists: filter submission dropdown by service and genre, and select a playlist from its card.
- [x] Phone Remote website side (/remote): pairing, live screen, tap/swipe, app/web launcher.
- [x] Phone Remote Android app source (android/) + GitHub APK build workflow.
- [x] OSG Remote: in-app update check, verified download, Android install confirmation and release metadata (policy tests and updater compilation passed; phone installation requires the GitHub APK).
- [x] PC Remote: own /pc-remote page with monitor look.
- [x] PC Remote: one-click installer (Windows .exe, Mac, Linux) via GitHub release.
- [x] PC Remote: pick the live PC by default, faster screen updates.
- [x] PC Remote app: checks for and installs new versions by itself.
- [x] PC Remote: adjacent lock controls, unobstructed Live status, trackpad and manual focus navigation, sleep prevention without bypassing Windows security; v1.4 agent rejects unsafe credential injection rather than claiming Windows sign-in support.
- [x] Verify PC Remote controls in signed-in desktop/mobile views, screenshot command returned done, and 8 command tests passed.
- [ ] PC Remote Windows locked-screen control: blocked by the user-session agent architecture; requires a separately designed secure-desktop remote solution and Windows hardware testing.
- [x] Subscription: account menu link, plan status, expiration/days remaining, PayPal/Phantom renewal, and atomic preserved-time stacking; signed-in page and rule tests verified (no payment charged).
- [x] Remote idle sleep: phone/PC stay asleep until Go live, 15 s idle check-ins, fewer database writes (PC v1.7, Android v3.3).
- [x] Room track submissions accept YouTube, Tidal, Apple Music and OSG links matching the playlist.
- [x] Approved Orange Sound Guild room tracks are added to the real playlist (Culture and The Renegade N2 added to N28 Radio).
- [x] YouTube room playlists: Sync tracks pulls the song list from the YouTube playlist (also on add and on the 12-hour auto-sync).
- [x] Apple Music and Tidal room playlists: Sync tracks pulls the song list (also on add and on the 12-hour auto-sync).
- [x] Submitted tracks auto-approve and auto-add to curator playlists (Spotify Stream Tracker, OSG Artists, Last.fm rooms; YouTube/Tidal/Apple tracked and flagged for hand add).
- [x] Team rooms: "Re-add pending" badge after a pass; re-adding skips songs already back on the Spotify playlist.
- [x] Submission playlists (not team/OSG Artists): per-playlist "Auto-remove old songs" past hold days (on toggle, Sync, daily 03:00 UTC job).
- [x] Package Spotify Helper as a standalone Windows executable; queue tests and executable download verified. Real Windows/Spotify paste needs hardware testing; signed-in requester has an Artist account without the Curator tools tab.
- [x] Curator-only Spotify tracker: playlist tabs, searchable member cards, submission totals, point timeline and separate add/remove controls (sample-data browser checks passed; real curator account unavailable for live adjustment verification).
- [x] ISRC Finder search visibility: sitemap, AI-readable description, canonical metadata, application schema and public code explanations; SSR, real public lookup, mobile layout and 4 lookup tests verified. Search Console reports URL unknown to Google.
- [ ] Finder Google indexing: publish updated sitemap, then request indexing through Search Console URL Inspection (no indexing-request API available).
- [x] Spotify Helper: daily shuffled artist track per managed Spotify playlist; 17 unique live picks and stable reloads verified, resumable cached catalog scan, 14 rule/queue tests passed. Actual Windows pasting remains a hardware check after publication.
- [x] Spotify Helper: include owned Last.fm room Spotify queues and independently owner-scoped confirmations; 6 queue/key tests passed and the requester's 17 Last.fm playlists returned through the live endpoint.
- [x] Spotify Helper: startup auto-update, verified download, detached swap with retry/rollback, v1.1.0 executable and matching release manifest; Go tests and served download verified. Actual Windows file-swap/relaunch and Spotify paste require Windows hardware testing.
- [x] Spotify Helper: v1.2.0 automatically focuses Spotify and pastes without a countdown; focus-guard tests, Windows packaging, served download and matching update manifest verified. Real Windows/Spotify automation still needs hardware testing after publication.

- [x] Four-way Chess: cross board, bots, private online rooms and royal pawn creation; 11 rule tests, solo play, two-account live turns, saved-game rejoin and mobile square sizing verified.
- [x] Four-way Chess: check/checkmate and permanent ninth-rank pawn movement; 18 rule tests passed, live solo pawn upgrade/retreat and signed-in online moves/readback/resignation verified.
- [x] Four-way Chess: empty-square-only royal pawn milestones with skipped-reward feedback, stronger bots, and two-square queenless king movement until a queen returns; 30 tests, ten-turn solo milestone, mobile rules, and signed-in online move/bot replies/readback verified.

- [x] Games pages: hide the bottom audio player and add safe bottom spacing on 4-Way Chess.
- [x] Spotify Helper: artist/playlist song sources, complete playlist-source reads cached for 24 hours, 16 passing tests, and signed-in source display/removal verified; live Spotify scan and Windows paste still require a connected account/device.
- [x] Spotify Helper: one daily track per artist/source per enabled playlist and per-artist playlist exclusion checklists; 20 rule/queue tests passed, and a four-source/two-playlist live flow verified 8 picks → 7 after one exclusion → 8 after restore, with no narrow-screen overflow. Windows pasting still needs hardware verification.

- [x] Dark mode: light/dark switch in the top bar with no white flash on load; profile avatar and Upload/Upgrade buttons no longer vanish on wide screens (top bar checked signed-in from 1280 to 2560 px).
- [x] Streaming royalties: use actual subscription payment dates, preserve one payout per artist/month, and credit $27.94 in missed July-November payouts to four eligible artists.
- [ ] Streaming royalties: Pioneer streams now count at half Superfan weight (Artist 4 / Superfan 2 / Pioneer 1) for future payouts; awaiting whether to reconcile earlier payouts before changing balances.
- [x] Helper-only playlists: per-playlist switch (Curator and Stream Tracker) sends submissions straight to the Spotify Helper and skips old-song removal; Helper 1.2.4 asks Yes/No after a holding-playlist paste and clears confirmed tracks. Rule tests and download checks passed; the switch and Windows paste were not clicked through with a real account.

- [x] Spotify Helper PC playlist playback rotator: API-free, saved playlist list, ON/OFF, three-hour default and guarded Play-button invocation; race-checked Go tests, Windows compilation and served 1.2.6 download/manifest verified.
- [ ] PC rotator Windows/Spotify check: owner must test 1.2.9 hands-free Play on each switch, automatic retry, and Stop; Linux sandbox cannot run Spotify Windows.
- [ ] Full-playlist switching: deferred by the owner in favor of the three-hour timer; no reliable completion signal without Spotify API.
- [ ] Phone playback rotator: deferred until the owner confirms the PC version is good.

- [x] Spotify Helper 1.3.0: playlist checklist, Select All / Clear All, saved selections and shuffle play order; 25 race-checked tests, Windows compilation and served executable/manifest checks passed.
- [ ] Spotify Helper 1.3.0 Windows check: owner must publish, update the Helper, test ticking playlists and shuffle, restart to check saved choices, and confirm Spotify playback; the sandbox cannot run the native Windows app.

- [x] Spotify Helper 1.2.7: corrected number-control startup values and inline Yes/No confirmation; race-checked Go tests, Windows compilation, and matching executable/manifest verified. Actual startup and paste confirmation require owner testing on Windows.
- [x] Spotify Helper 1.2.8: plain links or optional names, separate Start/Stop controls and visible countdown; Go race tests and Windows packaging passed. Actual Spotify playback and Windows controls need owner testing.

- [x] Spotify Helper 1.2.9: hands-free rotation — playlist names looked up from plain links, Play pressed automatically on every switch, automatic retry when Play cannot be pressed; Go race tests, script syntax check and Windows packaging passed.
- [x] Web Player Tracker browser extension: one-click Connect on the room page, server-ticketed plays for Spotify room playlists, download zip; rule tests, live endpoint checks and an extension run against a stand-in Spotify page passed with no points written.
- [ ] Web Player Tracker real-world check: owner must install it, press Connect in a room and play a room song on open.spotify.com; the real Spotify page could not be opened signed-in from the sandbox.
- [ ] Web Player Tracker one-click install: needs the owner to publish the extension to the Chrome Web Store (one-time $5 developer fee, Google review); until then members load the downloaded folder by hand.
- [ ] Web Player Tracker for Curator Spotify rooms (S.T. Rooms): not covered yet; those points need the playlist a song was played from.

- [x] Web Player Tracker 1.1.0: points go only to the Spotify playlist being streamed, after 80% of the song; room card asks older trackers to update. 8 rule tests and stand-in page playlist detection passed; the real Spotify web player still needs a live listen.
- [x] Web Player Tracker 1.2.0: toolbar button lists the member's room playlists (click opens, starts and tracks one); a wrong playlist guess is skipped instead of blocking the point. 11 rule tests, live playlist-list/start checks and stand-in page runs passed; the real Spotify web player still needs a live listen.
- [x] Web Player Tracker 1.3.0: display the listening target as 100% (credit still starts at 80%), show the member's earned points beside every playlist and sort playlists with points first. 11 rule tests and a rendered popup check passed; the packaged zip matches version 1.3.0.

- [x] Web Player Tracker 1.4.0: Apple Music room playlists, independent tabs/status, service-scoped overlap, shared hourly cap, full-play and preview safeguards; 25 tests and simulated browser playback passed. Real signed-in Apple Music full streaming requires owner testing.
- [x] Web Player Tracker 1.5.0: Tidal picker, isolated status and playlist-scoped points packaged; automated checks passed.
- [x] Web Player Tracker 1.5.1: runs on tidal.com (the owner's player was not on listen.tidal.com, so 1.5.0 never loaded there), reads the player bar clocks as a fallback; 42 checks pass and the zip matches.
- [ ] Tidal real full-play check: owner must publish, install 1.5.1, refresh the Tidal tab and test signed-in playback; Tidal blocked the sandbox browser with verification.
- [x] YouTube foundation: standard YouTube and YouTube Music playlist validation, signed tickets, playlist-scoped credits, service isolation and shared hourly cap; hidden from existing extensions until playback support is ready.
- [x] YouTube extension 1.6.0: both players, active-video/playlist binding, ad/live/seek safeguards, isolated status and tab, room card and matching packaged download; 52 tracker tests and simulated browser checks passed.
- [x] YouTube extension 1.6.2: listening time is counted per player reading with a real-time budget, each song uses its own length and the last player-named playlist; fixes songs after the first never reaching 80%. 56 tracker tests pass and the zip matches.
- [ ] YouTube real playback check: owner must publish, reload 1.6.2, open a YouTube or YouTube Music room playlist from the tracker and listen; real account playback is not verified here.

- [x] Spotify Helper 1.4.0: Stream tracker tab for the Spotify, Tidal and Apple Music desktop apps (room playlist picked per app, Spotify follows the running rotator), Helper key on the room page; Go race tests, site rule tests, reader script syntax check and Windows packaging passed.
- [ ] Spotify Helper 1.4.0 Windows check: owner must publish, update the Helper and play room songs in each desktop app; reading Windows media sessions, the three apps' names and real points could not be exercised in the sandbox.
- [ ] Helper rotator: retry a failed playlist switch and keep Windows awake while rotating; per-playlist timers (asked 21 Dec, not started).

- [x] Spotify Helper 1.4.1: fresh bounded desktop media readings, curator warnings confined to Curator queue, Stream tracker opens first; 32 Helper tests and Windows compilation passed, matching executable/manifest packaged.
- [ ] Spotify Helper 1.4.1 real Windows check: owner must play consecutive songs on the regular member account; Windows media sessions cannot run in this sandbox.

- [x] Web Tracker 1.6.3: service filters, mute warning and packaged download; popup/search/unmute checks and 61 tests passed. Real player mute signals need owner testing.

- [x] Spotify Helper 1.4.2: MTA reader, distinct type/property names, playlist loading before Start and accurate waiting status; regression tests and Windows compilation passed, executable/update manifest packaged.
- [ ] Spotify Helper 1.4.2 Windows playback check: owner must publish, reopen to update, paste a member key, choose a playlist before Start, and play three consecutive songs; actual Windows media playback cannot be exercised here.
- [x] Spotify Helper 1.4.3: points rotation - switch to the next playlist at a points target the member sets, or play only 0-pt playlists and move on as soon as one earns a point; Go tests and Windows packaging passed. Real points switching needs Windows testing after publication.

- [x] Helper 1.4.5: main-playlist Play targeting and active credited room labels; regression tests and Windows compilation passed. Real switching needs the owner’s Windows test.
- [x] Room tracker: matching service links instead of Spotify in every room; service selection tests passed.

- [x] Helper 1.4.6: bounded targeted Play lookup, preserve waiting/error status, capture failures; Go regression checks and Windows compilation passed, release packaged.
- [ ] Helper 1.4.6 Windows check: owner must publish, reopen to update, verify CPU settles and test two playlist switches; Windows Spotify cannot run in this sandbox.
- [x] Helper 1.4.7: one reused Windows playback connection (readings every 3 s), short Play failure reasons without Windows start-up text, rotator debug log with Copy debug log; Go checks and Windows compilation passed, release packaged.
- [ ] Helper 1.4.7 Windows check: owner must publish, reopen to update, watch CPU over a long session, and send the copied debug log after a first-playlist Play failure.

- [x] Helper 1.4.8: whitespace-tolerant playlist labels, reject sidebar/global landmarks and refresh playlist targeting on each bounded retry; Go race checks and Windows packaging passed.
- [ ] Helper 1.4.8 Windows check: owner must update and test first playback and several switches, including My lucky Bonus hits 24; actual Windows Spotify cannot run in this sandbox.

- [ ] Team pass schedule: review, rolled-back practice run, 21 rule tests and member-room check passed; missed days start counting at the first shared check. After publishing: confirm the hourly check answers 200 and the first Monday run; curator saving a new time not yet tried signed in as the room curator.

- [x] Phone tracker app, first test version (`android-tracker/`): welcome, one-tap Connect through the website, room playlists with points, opens the right music app. Android build and tests passed.
- [ ] Phone tracker app: owner must publish the site, install the test app on a real phone and try Connect and Open.
- [x] Orange Sound Guild 0.2: bounded Android media-session tracker, per-service selections, start/stop and disclosure; Android compile/signature, 13 Android tests, 64 points/removal tests and signed-in connect/download checks passed; review found 0 critical/high issues.
- [x] Orange Sound Guild 0.2: named test APK on /connect-phone, matching GitHub workflow, unsigned production AAB and Google Play/privacy checklist prepared.
- [ ] Orange Sound Guild 0.2: publish, install and complete PHONE_TESTS.md on an actual Android phone (all music players, locked screen, pause/seek/offline/ads); hardware playback cannot be checked here.
- [ ] Orange Sound Guild Google Play: owner developer account, secure upload signing, real screenshots, final Data safety/account deletion declarations and store review remain; unsigned AAB is preparation only.
- [x] Overdue-team protection now requires current-week listening plus available points; OSG balance shortcut also rejects old points. Regression checks cover all three room types; no live Spotify tracks were changed during verification.
- [ ] After publishing overdue-team fix: verify the next live room sync/removal against Spotify; no live removal was performed during these checks.

- [x] Orange Sound Guild app 0.3: native Discover, search, artist pages, player, song upload, friends and messages, Profile and Tracker tabs; no ads. Phone tests, connection tests and a live read check passed; safety review's disconnect finding fixed.
- [ ] Orange Sound Guild app 0.3: owner must publish, install and run PHONE_TESTS.md (locked-screen playback, a real upload, a real message).
- [ ] Before Google Play: report and block for songs, members and messages (required by Google).
- [ ] App later: albums and collaborators in upload, room chat (all on the website today).

- [x] Android app 0.4: green tracking status/tab, chat photo sending and viewer, tappable links; Android regression tests passed and matching test APK rebuilt. Real-phone send/receive testing remains with the owner.

- [x] Windows app first piece: isolated desktop window source and desktop-only ad suppression prepared; no installer yet.
- [ ] Windows app later stages: browser account connection, integrated tracker/rotator/curator tools and packaged download; deferred to later daily free credits by owner. Real PC testing awaits packaging.
