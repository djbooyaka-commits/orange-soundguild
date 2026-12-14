// Watches the Spotify web player and reports songs to the background worker.
// It reads the now-playing bar only: no account details, no library, no history.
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
  const trackIdFromBar = () => {
    const bar = document.querySelector('[data-testid="now-playing-widget"]') || document.querySelector("footer");
    if (!bar) return null;
    for (const a of bar.querySelectorAll("a[href]")) {
      const href = decodeURIComponent(a.getAttribute("href") || "");
      const m = /(?:spotify:track:|\/track\/)([A-Za-z0-9]{22})/.exec(href);
      if (m) return m[1];
    }
    return null;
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

  let current = null; // { key, ticket, requiredMs, listenedMs, done, retryAt }
  let last = { at: Date.now(), position: null };
  let positionMovedAt = 0;
  let sentStatus = "";
  let sentStatusAt = 0;

  const begin = async (now) => {
    const play = { key: now.title + "|" + now.artist, ticket: null, requiredMs: 0, listenedMs: 0, done: false, retryAt: 0, counted: false };
    current = play;
    const reply = await ask({
      type: "start",
      title: now.title,
      artist: now.artist,
      trackId: trackIdFromBar(),
      durationMs: now.duration ? now.duration * 1000 : null,
    });
    if (current !== play) return;
    if (reply && reply.matched && reply.ticket) {
      play.ticket = reply.ticket;
      play.requiredMs = Number(reply.requiredMs) || 120000;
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
  };

  setInterval(() => {
    const now = read();
    const at = Date.now();
    const wall = Math.min(at - last.at, 70000);
    if (now.position !== null && last.position !== null && now.position !== last.position) positionMovedAt = at;
    const playing = now.position !== null ? at - positionMovedAt < 3500 : now.mediaPlaying || now.buttonPlaying;

    if (now.title) {
      const key = now.title + "|" + now.artist;
      const restarted =
        current && current.key === key && now.position !== null && last.position !== null && now.position < 4 && last.position > 30;
      if (!current || current.key !== key || restarted) {
        void begin(now);
      } else if (playing && current.ticket && !current.done) {
        // Count real playback only: the song's own clock when it is visible, otherwise elapsed time.
        const moved = now.position !== null && last.position !== null ? (now.position - last.position) * 1000 : wall;
        current.listenedMs += Math.max(0, Math.min(moved, wall + 1500));
        if (current.listenedMs >= current.requiredMs && at >= current.retryAt) void finish(current);
      }
    }
    // Tell the toolbar button only when something changed, or every 10 seconds.
    const status = { type: "status", playing, title: now.title, artist: now.artist, tracked: !!(current && current.ticket), counted: !!(current && current.counted) };
    const signature = JSON.stringify(status);
    if (signature !== sentStatus || at - sentStatusAt > 10000) {
      sentStatus = signature;
      sentStatusAt = at;
      void ask(status);
    }
    last = { at, position: now.position };
  }, 1000);
})();
