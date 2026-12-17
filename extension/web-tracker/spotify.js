// Watches the Spotify web player and reports songs to the background worker.
// It reads the now-playing bar and the open playlist only: no account details, no library, no history.
(() => {
  let page = { title: "", artist: "", state: "none", at: 0 };
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const d = event.data;
    if (!d || d.source !== "osg-tracker-page") return;
    page = { title: String(d.title || ""), artist: String(d.artist || ""), state: String(d.state || "none"), at: Date.now() };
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
  const nowBar = () =>
    document.querySelector('[data-testid="now-playing-bar"]') ||
    document.querySelector('[data-testid="now-playing-widget"]') ||
    document.querySelector("footer");
  const href = (a) => {
    try {
      return decodeURIComponent(a.getAttribute("href") || "");
    } catch (_) {
      return a.getAttribute("href") || "";
    }
  };
  const trackIdFromBar = () => {
    const bar = nowBar();
    if (!bar) return null;
    for (const a of bar.querySelectorAll("a[href]")) {
      const m = /(?:spotify:track:|\/track\/)([A-Za-z0-9]{22})/.exec(href(a));
      if (m) return m[1];
    }
    return null;
  };

  // Which playlist is being streamed. Spotify does not say it in one dependable place, so every
  // sign is collected, most certain first, and the server keeps the first one that is a room
  // playlist holding the song. A wrong guess is skipped instead of blocking the point.
  const PLAYLIST = /(?:spotify:playlist:|\/playlist\/)([A-Za-z0-9]{22})/;
  const PAGE = /^\/(?:intl-[a-z-]+\/)?playlist\/([A-Za-z0-9]{22})/;
  const CHOSEN_MS = 24 * 60 * 60 * 1000;
  let chosen = null; // the playlist picked in the tracker's list: { id, name, at, play }
  let matched = null; // the playlist the server last accepted
  const pagePlaylist = () => {
    const m = PAGE.exec(window.location.pathname);
    return m ? m[1] : null;
  };
  const pageButton = () =>
    document.querySelector('[data-testid="action-bar-row"] [data-testid="play-button"]') ||
    document.querySelector('main [data-testid="play-button"]');
  const playlistsNow = () => {
    const ids = [];
    const add = (id) => {
      if (id && !ids.includes(id)) ids.push(id);
    };
    const open = pagePlaylist();
    const button = pageButton();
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
    chrome.storage.local.get(["chosen"], (v) => {
      if (!chrome.runtime.lastError && v && v.chosen) chosen = v.chosen;
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.chosen) chosen = changes.chosen.newValue || null;
    });
  } catch (_) {
    /* the extension was updated; reload the Spotify tab */
  }

  // A playlist opened from the tracker's list starts by itself: press its Play button once.
  const autoPlay = () => {
    if (!chosen || !chosen.play) return;
    const stop = () => {
      chosen = Object.assign({}, chosen, { play: false });
      try {
        chrome.storage.local.set({ chosen });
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
    let title = fresh ? page.title : "";
    let artist = fresh ? page.artist : "";
    if (!title) {
      title = text('[data-testid="context-item-info-title"]');
      artist = text('[data-testid="context-item-info-subtitles"]') || text('[data-testid="context-item-info-artist"]');
    }
    if (!title) {
      const parts = document.title.split(" \u2022 ");
      if (parts.length >= 2 && !/spotify/i.test(parts[0])) {
        title = parts[0].trim();
        artist = parts.slice(1).join(" ").trim();
      }
    }
    const pos = clock(text('[data-testid="playback-position"]'));
    const dur = clock(text('[data-testid="playback-duration"]'));
    const position = pos && !pos.remaining ? pos.seconds : null;
    let duration = null;
    if (dur) duration = dur.remaining ? (position === null ? null : position + dur.seconds) : dur.seconds;
    const button = document.querySelector('[data-testid="control-button-playpause"]');
    const label = button ? button.getAttribute("aria-label") || "" : "";
    return { title, artist, position, duration, buttonPlaying: /pause/i.test(label), mediaPlaying: fresh && page.state === "playing" };
  };

  const ask = (message) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (reply) => resolve(chrome.runtime.lastError ? null : reply || null));
      } catch (_) {
        resolve(null); // the extension was updated; reload the Spotify tab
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
      platform: "spotify",
      title: now.title,
      artist: now.artist,
      trackId: trackIdFromBar(),
      durationMs: now.duration ? now.duration * 1000 : null,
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
    const playing = now.position !== null ? at - positionMovedAt < 3500 : now.mediaPlaying || now.buttonPlaying;
    const playlistIds = playlistsNow();
    autoPlay();

    if (now.title) {
      const key = now.title + "|" + now.artist;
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
        if ((playlistIds.length && now.duration) || at - current.since > 8000) void begin(current, now, playlistIds);
      } else if (playing && current.ticket && !current.done) {
        // Count real playback only: the song's own clock when it is visible, otherwise elapsed time.
        const moved = now.position !== null && last.position !== null ? (now.position - last.position) * 1000 : wall;
        current.listenedMs += Math.max(0, Math.min(moved, wall + 1500));
        if (current.listenedMs >= current.requiredMs && at >= current.retryAt) void finish(current);
      }
    }
    // Tell the toolbar button only when something changed, or every 10 seconds.
    const status = {
      type: "status",
      platform: "spotify",
      playing,
      title: now.title,
      artist: now.artist,
      tracked: !!(current && current.ticket),
      counted: !!(current && current.counted),
      reason: current ? current.reason : "",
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
