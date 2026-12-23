// Runs inside the player page. Shares only what the player says is playing.
(() => {
  const apple = location.hostname === "music.apple.com";
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  // Apple Music's own player object: the most dependable clock and playing state it has.
  const kit = () => {
    try {
      const MK = window.MusicKit;
      const inst = MK && typeof MK.getInstance === "function" ? MK.getInstance() : null;
      if (!inst) return null;
      const item = inst.nowPlayingItem || null;
      const box = item && item.container ? item.container : null;
      const duration = num(inst.currentPlaybackDuration);
      return {
        position: num(inst.currentPlaybackTime),
        duration: duration && duration > 0 ? duration : null,
        playing: typeof inst.isPlaying === "boolean" ? inst.isPlaying : typeof inst.playbackState === "number" ? inst.playbackState === 2 : null,
        title: item ? String(item.title || (item.attributes && item.attributes.name) || "") : "",
        artist: item ? String(item.artistName || (item.attributes && item.attributes.artistName) || "") : "",
        playlist: box && /playlist/i.test(String(box.type || "")) ? String(box.id || "") : "",
        preview: inst.isAuthorized === false,
        muted: typeof inst.volume === "number" ? inst.volume === 0 : null,
      };
    } catch (_) {
      return null;
    }
  };
  const send = () => {
    try {
      const session = navigator.mediaSession;
      const meta = session && session.metadata;
      const state = session ? String(session.playbackState || "none") : "none";
      // Native playback time crosses the isolated-world boundary, including open shadow roots.
      const media = [];
      let slider = null;
      let pauseButton = false;
      const scan = (root) => {
        media.push(...root.querySelectorAll("audio, video"));
        for (const el of root.querySelectorAll('[role="slider"], input[type="range"]')) {
          const max = Number(el.getAttribute("aria-valuemax") || el.max);
          const value = Number(el.getAttribute("aria-valuenow") || el.value);
          const label = (el.getAttribute("aria-label") || "") + " " + (el.getAttribute("aria-valuetext") || "");
          if (!slider && max >= 20 && Number.isFinite(value) && !/volume/i.test(label)) slider = { position: value, duration: max };
        }
        for (const b of root.querySelectorAll("button[aria-label]")) if (/^pause$/i.test((b.getAttribute("aria-label") || "").trim())) pauseButton = true;
        for (const el of root.querySelectorAll("*")) if (el.shadowRoot) scan(el.shadowRoot);
      };
      if (apple) scan(document);
      const live = media.find((el) => !el.paused && Number.isFinite(el.duration));
      const active = live || media.find((el) => Number.isFinite(el.duration));
      const k = apple ? kit() : null;
      const clock =
        k && k.position !== null && k.duration ? k : live ? { position: live.currentTime, duration: live.duration } : slider || (active ? { position: active.currentTime, duration: active.duration } : null);
      // One answer to "is it playing", most dependable sign first; null when the page gives no sign.
      const playing =
        k && k.playing !== null ? k.playing : active ? !!live : state !== "none" ? state === "playing" : apple ? pauseButton || null : null;
      window.postMessage(
        {
          source: "osg-tracker-page",
          title: (meta ? String(meta.title || "") : "") || (k ? k.title : ""),
          artist: (meta ? String(meta.artist || "") : "") || (k ? k.artist : ""),
          position: clock ? clock.position : null,
          duration: clock ? clock.duration : null,
          nativePlaying: !!live,
          muted: k && k.muted !== null ? k.muted : active ? active.muted || active.volume === 0 : null,
          playing,
          playlist: k ? k.playlist : "",
          preview: !!(k && k.preview),
          state,
        },
        window.location.origin,
      );
    } catch (_) {
      /* the player is still loading */
    }
  };
  send();
  setInterval(send, 1000);
})();
