// Watches the Tidal web player and reports songs to the background worker.
// It reads the now-playing bar and the open playlist only: no account details, no library, no history.
(() => {
  let page = { title: "", artist: "", state: "none", at: 0 };
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const d = event.data;
    if (!d || d.source !== "osg-tracker-tidal-page") return;
    page = { title: String(d.title || ""), artist: String(d.artist || ""), state: String(d.state || "none"), position: d.position, duration: d.duration, nativePlaying: d.nativePlaying,
      playing: typeof d.playing === "boolean" ? d.playing : null, playlist: String(d.playlist || ""), preview: !!d.preview, at: Date.now() };
  });

  const text = (selector) => {
    const el = document.querySelector(selector);
    return el ? (el.textContent || "").trim() : "";
  };
  const nowBar = () => document.querySelector('#footerPlayer, [data-test="footer-player"], [data-testid="footer-player"]') || document.querySelector('footer, [data-test="player"], [data-testid="player"], [data-test="now-playing"]');
  const href = (a) => a.getAttribute("href") || "";
  const trackIdFromBar = () => null;
  // Which playlist is being streamed. Tidal does not say it in one dependable place, so every
  // sign is collected, most certain first, and the server keeps the first one that is a room
  // playlist holding the song. A wrong guess is skipped instead of blocking the point.
  const PLAYLIST = /\/playlist\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/i;
  const PAGE = /^\/(?:browse\/)?playlist\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i;
  let chosen = null; // the playlist picked in the tracker's list: { id, name, at, play }
  let bound = null; // playlist whose own Play control was used in this tab
  const pagePlaylist = () => {
    const m = PAGE.exec(window.location.pathname);
    return m ? m[1] : null;
  };
  const pageButton = () => {
    // The playlist's own Play button, never the player bar's: the bar resumes whatever played last.
    const main = document.querySelector('main, [role="main"], #main') || document.body;
    if (!main) return null;
    const bar = nowBar();
    const name = /^(play|pause)( playlist)?$/i;
    const buttons = [...main.querySelectorAll("button")].filter((b) => !bar || !bar.contains(b));
    return buttons.find((b) => name.test((b.textContent || "").trim())) || buttons.find((b) => name.test((b.getAttribute("aria-label") || "").trim())) || null;
  };
  const playlistsNow = () => {
    const open = pagePlaylist();
    const button = pageButton();
    let active = null;
    if (Date.now() - page.at < 5000 && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(page.playlist || "")) active = page.playlist;
    const bar = nowBar();
    if (!active && bar) for (const a of bar.querySelectorAll("a[href]")) {
      const m = PLAYLIST.exec(href(a));
      if (m) { active = m[1]; break; }
    }
    if (!active && open && button && /pause/i.test(button.getAttribute("aria-label") || "")) active = open;
    // Known playback context wins, even outside our rooms. Never fall back to a stale selection.
    if (active) { bound = active; return [active]; }
    // Navigating to Search does not discard playback started in this tab.
    return bound ? [bound] : [];
  };
  document.addEventListener("click", (event) => {
    const button = pageButton();
    if (button && event.target && button.contains(event.target) && !/pause/i.test(button.getAttribute("aria-label") || "")) bound = pagePlaylist();
  }, true);

  try {
    chrome.storage.local.get(["chosenTidal"], (v) => {
      if (!chrome.runtime.lastError && v && v.chosenTidal) chosen = v.chosenTidal;
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.chosenTidal) chosen = changes.chosenTidal.newValue || null;
    });
  } catch (_) {
    /* the extension was updated; reload the Tidal tab */
  }

  // A playlist opened from the tracker's list starts by itself: press its Play button once.
  const autoPlay = () => {
    if (!chosen || !chosen.play) return;
    const stop = () => {
      chosen = Object.assign({}, chosen, { play: false });
      try {
        chrome.storage.local.set({ chosenTidal: chosen });
      } catch (_) {
        /* ignore */
      }
    };
    if (Date.now() - Number(chosen.at || 0) > 90000) return stop();
    if (pagePlaylist() !== chosen.id) return;
    const button = pageButton();
    if (!button || button.disabled) return; // the page is still loading
    const label = button.getAttribute("aria-label") || "";
    if (!/pause/i.test(label + " " + (button.textContent || ""))) button.click();
    bound = chosen.id;
    stop();
  };

  const read = () => {
    const fresh = Date.now() - page.at < 5000;
    const bar = nowBar();
    const value = (selector) => (bar && bar.querySelector(selector)?.textContent || "").trim();
    const title = (fresh ? page.title : "") || value('[data-test="footer-track-title"], [data-test="track-title"], [data-testid="track-title"], a[href*="/track/"]');
    const artist = (fresh ? page.artist : "") || value('[data-test="artist-name"], [data-testid="artist-name"], a[href*="/artist/"]');
    const position = fresh && Number.isFinite(page.position) ? page.position : null;
    const duration = fresh && Number.isFinite(page.duration) ? page.duration : null;
    const preview = fresh && page.preview;
    return { title, artist, position: preview ? null : position, duration: preview ? null : duration,
      mediaPlaying: fresh ? page.playing : null, preview };
  };

  const ask = (message) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (reply) => resolve(chrome.runtime.lastError ? null : reply || null));
      } catch (_) {
        resolve(null); // the extension was updated; reload the Tidal tab
      }
    });

  let current = null; // one song: { key, ticket, requiredMs, listenedMs, done, counted, reason, ... }
  let last = { at: Date.now(), position: null, playing: false };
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
      platform: "tidal",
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
    // Chrome slows timers in a tab that is not in front; a gap of up to 70 seconds still counts, as on Apple Music.
    const wall = (at - last.at <= 70000 ? at - last.at : 0);
    if (now.position !== null && last.position !== null && now.position !== last.position) positionMovedAt = at;
    // The playback clock can stall for long stretches while the song keeps playing, so the player's own
    // playing state counts as well as a moving clock. A paused player shows neither.
    const playing = !now.preview && (now.mediaPlaying === true || (now.mediaPlaying === null && now.position !== null && at - positionMovedAt < 3500));
    const playlistIds = playlistsNow();
    autoPlay();

    if (now.title) {
      // Both title and artist identify a Tidal song.
      const key = (now.title.trim() + "|" + now.artist.trim() + "|" + playlistIds.join(",")).toLowerCase();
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
        if (last.playing) current.listenedMs += wall;
        if (current.listenedMs >= current.requiredMs && at >= current.retryAt) void finish(current);
      }
    }
    // Tell the toolbar button only when something changed, or every 10 seconds.
    const status = {
      type: "status",
      platform: "tidal",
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
    last = { at, position: now.position, playing };
  }, 1000);
})();
