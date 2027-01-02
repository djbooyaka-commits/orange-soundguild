# Project Rules

- PC Remote uses a user-session agent, not a Windows secure-desktop service: fail closed for credential injection and secure-screen input; keep-awake must not disable sign-in or managed lock policies.
- PC live-adjacent controls live in a dedicated component and send the existing owner-scoped device command queue; the agent handles DPI before GUI imports and releases held mouse input when watching ends.
- PC agent self-updates through a detached helper that retries the file swap and always relaunches with a reset packager environment, because the running exe stays locked briefly and a onefile child must not reuse the parent's deleted temp folder.

- Subscription renewals reuse the existing verified payment handlers; a database insert trigger serializes same-user/tier payments and stacks paid time, and handlers return the stored expiration so all payment methods agree.
- The public Subscription page shows a sign-in prompt to visitors and reads subscription details only through authenticated user-scoped server functions.

- Last.fm curator passes are represented by a negative playlist adjustment, but removals must be clamped to the member's available balance so a pass never creates point debt.
- Last.fm room links share one room-level curator-named tab; each link is a row inside it, not another tab, so members can scan all links together.
- Curator Pool earnings use authenticated user-scoped reads of existing opt-ins and accounting; keep estimates separate from credited cashout balances because the summary does not accrue money.
- The Curator Playlists directory owns filtered options and selection for its submission form, using shared selection helpers so cards and the dropdown always target the same visible playlist.- Phone Remote: the Android app (android/) talks only to /api/public/remote/pair and /poll with a per-device token (server stores its sha256), so the phone never needs a site login; the web page sets watch_until so the phone streams frames only while viewed.
- Phone Remote live video uses WebRTC: the browser's offer travels as a webrtc_offer command and the phone's answer returns via /poll into remote_devices.webrtc_answer (non-trickle ICE, STUN only); taps go over the data channel when open, else fall back to queued commands, because the phone has no site login or realtime access.

- Android capture assistance must be bounded to a locally initiated capture request and a verified system capture dialog; stop on the activity result and locate confirmation controls afresh before gesture fallback to avoid touching unrelated prompts.
- Android updates use the fixed GitHub release's update.json, verify APK checksum/package/version/signature, and hand installation to Android via a cache-scoped FileProvider; this keeps phone credentials off GitHub and preserves user-confirmed installation.
- Android CI signs every release with the permanent keystore in android/signing (GitHub signing secrets override it); never replace or regenerate it, because Android rejects updates with a different signature.
- OSG Artists auto-remove reuses the team removal list and the OSG playlists' star setting, and counts meeting the minimum as a pass, so members shown as "Pass" never lose tracks.
- Spotify team and OSG Artists curator messages live in one server-only notice table keyed by room type and room id, read/written through membership-checked server functions, so members see the banner and only the room curator can edit it.
- Stream Tracker rooms resolve each member's Last.fm username through lastfm-room-account (room override in beta_room_lastfm_accounts; default lastfm_connections only for rooms with a Spotify/OSG playlist) for tracking, rescans and member cards, and every saved Last.fm username must be unused elsewhere on the site, so YouTube/Tidal/Apple Music plays never mix with another room's account.
- Remote devices sleep until Go live: /poll returns an idle_ms hint and rewrites last_seen only when stale (longer gap while idle), so the web online threshold must stay above idle interval plus that gap; this keeps idle phones/PCs from loading the database.
- Stream Tracker room submissions validate links against the selected playlist's platform via shared playlist-platforms helpers; non-Spotify tracks are stored under an ext: artist|title key so duplicate and hold checks keep working.
- Room playlist approvals for Orange Sound Guild playlists insert into the real on-site playlist (only when the room curator owns it), and YouTube, Apple Music and Tidal room playlists sync from their public pages/player APIs (YouTube's official API only if a YOUTUBE_API_KEY exists; Tidal falls back to its 50-song embed) with an empty result never wiping tracked songs; this keeps OSG/YouTube/Apple/Tidal rooms in step with their source playlists like Spotify ones.
- Track submissions (curator playlists, OSG Artists, Stream Tracker rooms, pool) auto-approve on submit through the same add-to-playlist helpers curators use, and a failed auto-approve leaves the row pending; this keeps one code path for adding tracks and never loses a paid submission.
- Admin WAV→MP3 optimization converts in the admin's browser and uses admin-verified signed download/upload URLs into the track owner's folder; the WAV becomes download_lossless_url only when none exists, so streaming gets the MP3 while buyers keep an original-quality download.
- Spotify stream points sync on demand (profile, playlist pages, Spotify card) through one server function that atomically claims spotify_connections.last_view_sync_at, at most once per hour per member; there is no background points job, so keeping cron load low doesn't require per-member polling.
- The Rubik's Cube solver teaches the same six beginner stages as the lessons (white on bottom, green front) and the page tracks the plan by comparing cube states, re-planning when the player deviates, so guidance always matches the cube on screen. White-on-top is a view-only half turn: the solver stays white-bottom and rubik/view.ts translates buttons, keys, move letters and text, so one solver serves both views.
- Team-room restores read the live Spotify playlist before re-adding and keep the removal row (shown as "Re-add pending") until the add succeeds; this prevents duplicates of songs curators re-added by hand.
- Old-song cleanup (auto_remove_expired) removes Spotify items whose added_at exceeds track_hold_days only on non-team, non-OSG Spotify playlists, via expired-tracks.server from the toggle, Sync and the daily playlist-sync hook; team member tracks follow star rules instead.
- Desktop navbar keeps only core links inline; new pages go in the More dropdown so tabs never overlap search.
- Curator invite links carry a per-curator secret code (curator_invite_links, ?invite=<curatorId>.<code>) checked by accept_curator_invite_by_link, so a guessable user id alone never enrolls anyone.
- OSG room points need a server-signed start ticket from startOsgRoomPlay redeemed only after the song's server-measured length (private track_durations, re-measured when audio_url changes; 30s floor only if unreadable) has passed in real time, with played_at/play_ends_at rejecting overlapping plays, so points can't be minted without a real full playthrough or by reusing a ticket.
- PayPal orders store `<purpose>:<buyerId>` in custom_id and captures check it first, so only the buyer who created an order can capture it.
- Curator invite member cards use playlist-keyed balance queries and existing owner-scoped adjustments; submission totals and their timeline use the same 30-day window so switching playlists cannot mix balances.
- Spotify Helper combines curator and owned Last.fm Spotify queues in curator-desktop-queue.server; signed desktop keys and independently owner-scoped confirmations protect both sources while keeping older apps compatible.

- Native Windows Spotify Helper source and packaging rules live in desktop/spotify-helper/AGENTS.md; this keeps no-Python downloads reproducible.
- Dark mode: inline head script sets html.dark from localStorage osg-theme/system before paint; use semantic color tokens.

- Web tracker isolation: src/lib/api/AGENTS.md.

