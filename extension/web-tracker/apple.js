// Watches the Apple Music web player and reports songs to the background worker.
// It reads the now-playing bar and the open playlist only: no account details, no library, no history.
(() => {
  let page = { title: "", artist: "", state: "none", at: 0 };
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const d = event.data;
    if (!d || d.source !== "osg-tracker-page") return;
    page = { title: String(d.title || ""), artist: String(d.artist || ""), state: String(d.state || "none"), position: d.position, duration: d.duration, nativePlaying: d.nativePlaying,
      playing: typeof d.playing === "boolean" ? d.playing : null, playlist: String(d.playlist || ""), preview: !!d.preview, at: Date.now() };
  });

  const text = (selector) => {
    const el = document.querySelector(selector);
    return el ? (el.textContent || "").trim() : "";
  };
  // "3:45" or "1:02:03" -> seconds; a leading minus means time remaining.
  const clock = (value) => {
    const m = /^(-?)(?:(\d+):)?(\d+):(\d{2})$/.exec(value.replace(/[\u2212\u2013]/g, "-").trim());
    if (!m) return null;
    return { remaining: m[1] === "-", seconds: Number(m[2] || 0) * 3600 + Number(m[3]) * 60 + Number(m[4]) };
  };
  const nowBar = () => document.querySelector('[data-testid="player-bar"]');
  const href = (a) => a.getAttribute("href") || "";
  const trackIdFromBar = () => null;
  // Which playlist is being streamed. Apple Music does not say it in one dependable place, so every
  // sign is collected, most certain first, and the server keeps the first one that is a room
  // playlist holding the song. A wrong guess is skipped instead of blocking the point.
  const PLAYLIST = /\/(pl\.[A-Za-z0-9.-]+)/;
  const PAGE = /\/playlist\/(?:[^/]+\/)?(pl\.[A-Za-z0-9.-]+)\/?$/;
  const CHOSEN_MS = 24 * 60 * 60 * 1000;
  let chosen = null; // the playlist picked in the tracker's list: { id, name, at, play }
  let matched = null; // the playlist the server last accepted
  const pagePlaylist = () => {
    const m = PAGE.exec(window.location.pathname);
    return m ? m[1] : null;
  };
  const pageButton = () => {
    const main = document.querySelector("main");
    if (!main) return null;
    return [...main.querySelectorAll("button")].find((b) => /^(play|pause)( playlist)?$/i.test((b.getAttribute("aria-label") || b.textContent || "").trim())) || null;
  };
  const playlistsNow = () => {
    const ids = [];
    const add = (id) => {
      if (id && !ids.includes(id)) ids.push(id);
    };
    const open = pagePlaylist();
    const button = pageButton();
    // 0. Apple's own player names the playlist the song came from
    if (Date.now() - page.at < 5000 && /^pl\.[A-Za-z0-9.-]+$/.test(page.playlist || "")) add(page.playlist);
    // 1. the open playlist's own big button shows Pause: this playlist is the one playing
    if (open && button && /pause/i.test(button.getAttribute("aria-label") || "")) add(open);
    // 2. the playlist opened from the tracker's list
    if (chosen && chosen.id && Date.now() - Number(chosen.at || 0) < CHOSEN_MS) add(chosen.id);
    // 3. links in the now-playing bar
    const bar = nowBar();
    if (bar) {
      for (const a of bar.querySelectorAll("a[href]")) {
        const m = PLAYLIST.exec(href(a));
        if (m) add(m[1]);
      }
    }
    // 4. the playlist page that is open, 5. the playlist that counted last
    add(open);
    add(matched);
    return ids.slice(0, 6);
  };

  try {
    chrome.storage.local.get(["chosenApple"], (v) => {
      if (!chrome.runtime.lastError && v && v.chosenApple) chosen = v.chosenApple;
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.chosenApple) chosen = changes.chosenApple.newValue || null;
    });
  } catch (_) {
    /* the extension was updated; reload the Apple Music tab */
  }

  // A playlist opened from the tracker's list starts by itself: press its Play button once.
  const autoPlay = () => {
    if (!chosen || !chosen.play) return;
    const stop = () => {
      chosen = Object.assign({}, chosen, { play: false });
      try {
        chrome.storage.local.set({ chosenApple: chosen });
      } catch (_) {
        /* ignore */
      }
    };
    if (Date.now() - Number(chosen.at || 0) > 90000) return stop();
    if (pagePlaylist() !== chosen.id) return;
    const button = pageButton();
    if (!button || button.disabled) return; // the page is still loading
    const label = button.getAttribute("aria-label") || "";
    if (!/pause/i.test(label)) button.click();
    stop();
  };

  const read = () => {
    const fresh = Date.now() - page.at < 5000;
    const bar = nowBar();
    const value = (selector) => (bar && bar.querySelector(selector)?.textContent || "").trim();
    const title = (fresh ? page.title : "") || value('.marquee--primary [data-testid="marquee-text-item"], [data-testid="player-lcd-song-name"], .player-lcd__song-name');
    const artist = (fresh ? page.artist : "") || value('.marquee--secondary [data-testid="marquee-text-item-button"], [data-testid="player-lcd-artist-name"], .player-lcd__artist-name');
    const pos = clock(value('[data-testid="player-lcd-playback-time"], .player-lcd__playback-time'));
    const dur = clock(value('[data-testid="player-lcd-duration"], .player-lcd__duration'));
    const position = fresh && Number.isFinite(page.position) ? page.position : pos && !pos.remaining ? pos.seconds : null;
    const duration = fresh && Number.isFinite(page.duration) ? page.duration : dur ? (dur.remaining && position !== null ? position + dur.seconds : dur.seconds) : null;
    // Apple previews are not full streams. Never credit one, or an unreadable playback clock.
    const preview = !!(bar && bar.querySelector('[data-testid="preview-badge"]')) || (fresh && page.preview);
    // The player's own word on whether it is playing; older signs only when it gives none.
    const signal = fresh && (page.playing !== null ? page.playing : page.nativePlaying || page.state === "playing");
    return { title, artist, position: preview ? null : position, duration: preview ? null : duration,
      buttonPlaying: false, mediaPlaying: !preview && !!signal, preview };
  };

  const ask = (message) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (reply) => resolve(chrome.runtime.lastError ? null : reply || null));
      } catch (_) {
        resolve(null); // the extension was updated; reload the Apple Music tab
      }
    });

  let current = null; // one song: { key, ticket, requiredMs, listenedMs, done, counted, reason, ... }
  let last = { at: Date.now(), position: null };
  let positionMovedAt = 0;
  let sentStatus = "";
  let sentStatusAt = 0;

  const begin = async (play, now, playlistIds) => {
    play.asked = true;
    play.tries += 1;
    play.asks += 1;
    play.askedFor = playlistIds.join(",");
    const reply = await ask({
      type: "start",
      platform: "apple_music",
      title: now.title,
      artist: now.artist,
      trackId: trackIdFromBar(),
      durationMs: now.duration ? Math.round(now.duration * 1000) : null,
      playlistIds,
    });
    if (current !== play) return;
    if (reply && reply.matched && reply.ticket) {
      play.ticket = reply.ticket;
      play.playlistName = String(reply.playlistName || "");
      if (reply.playlistId) matched = String(reply.playlistId);
      play.requiredMs = Number(reply.requiredMs) || 150000;
      play.reason = "";
      return;
    }
    play.reason = (reply && (reply.reason || reply.error)) || "offline";
    // The playlist may show up a moment after the song does, and the network can blink: try again a few times.
    if ((play.reason === "no_playlist" || play.reason === "offline" || play.reason === "unavailable") && play.tries < 4) {
      play.asked = false;
      play.since = Date.now() + 6000;
    } else {
      play.done = true;
    }
  };

  const finish = async (play) => {
    play.retryAt = Date.now() + 15000;
    const reply = await ask({ type: "complete", ticket: play.ticket });
    if (!reply) return; // offline: try again shortly
    if (reply.reason === "too_early") {
      play.retryAt = Date.now() + Math.min(60000, Number(reply.waitMs) || 5000) + 1000;
      return;
    }
    play.done = true;
    play.counted = Number(reply.credited) > 0;
    play.reason = play.counted ? "" : String(reply.reason || reply.error || "");
  };

  setInterval(() => {
    const now = read();
    const at = Date.now();
    const wall = Math.min(at - last.at, 70000);
    if (now.position !== null && last.position !== null && now.position !== last.position) positionMovedAt = at;
    // Apple's clock can stall for long stretches while the song keeps playing, so the player's own
    // playing state counts as well as a moving clock. A paused player shows neither.
    const playing = !now.preview && (now.mediaPlaying || now.buttonPlaying || (now.position !== null && at - positionMovedAt < 3500));
    const playlistIds = playlistsNow();
    autoPlay();

    if (now.title) {
      // The title alone names the song: Apple words the artist differently from one reading to the next.
      const key = now.title.trim().toLowerCase();
      const restarted =
        current && current.key === key && now.position !== null && last.position !== null && now.position < 4 && last.position > 30;
      if (!current || current.key !== key || restarted) {
        current = { key, ticket: null, requiredMs: 0, listenedMs: 0, done: false, retryAt: 0, counted: false, asked: false, since: at, tries: 0, asks: 0, askedFor: "", playlistName: "", reason: "" };
      }
      // The song was turned down, and since then another playlist came into view: ask again.
      if (current.done && !current.ticket && current.asks < 8 && playlistIds.length && playlistIds.join(",") !== current.askedFor) {
        current.done = false;
        current.asked = false;
        current.tries = 0;
        current.since = at;
      }
      if (!current.asked && !current.done && at >= current.since) {
        // Wait a few seconds for the playlist and song length to appear, then ask anyway.
        if (playlistIds.length && now.duration && now.position !== null && !now.preview) void begin(current, now, playlistIds);
      } else if (playing && now.position !== null && current.ticket && !current.done) {
        // Count real time spent playing this song, so a stalled clock loses nothing and a jump
        // forward gains nothing. The server checks the same real time before it gives the point.
        current.listenedMs += wall;
        if (current.listenedMs >= current.requiredMs && at >= current.retryAt) void finish(current);
      }
    }
    // Tell the toolbar button only when something changed, or every 10 seconds.
    const status = {
      type: "status",
      platform: "apple_music",
      playing,
      title: now.title,
      artist: now.artist,
      tracked: !!(current && current.ticket),
      counted: !!(current && current.counted),
      reason: now.preview ? "preview" : now.title && now.position === null ? "unreadable_clock" : current ? current.reason : "",
      playlist: current && current.ticket ? current.playlistName : "",
      percent: current && current.ticket && current.requiredMs ? Math.min(100, Math.floor((current.listenedMs / current.requiredMs) * 100)) : 0,
    };
    const signature = JSON.stringify(status);
    if (signature !== sentStatus || at - sentStatusAt > 10000) {
      sentStatus = signature;
      sentStatusAt = at;
      void ask(status);
    }
    last = { at, position: now.position };
  }, 1000);
})();
