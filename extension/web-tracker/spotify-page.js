// Runs inside the Spotify page. Shares only what the player says is playing.
(() => {
  const send = () => {
    try {
      const session = navigator.mediaSession;
      const meta = session && session.metadata;
      // Native playback time crosses the isolated-world boundary, including open shadow roots.
      const media = [];
      const scan = (root) => {
        media.push(...root.querySelectorAll("audio, video"));
        for (const el of root.querySelectorAll("*")) if (el.shadowRoot) scan(el.shadowRoot);
      };
      if (location.hostname === "music.apple.com") scan(document);
      const active = media.find((el) => !el.paused && Number.isFinite(el.duration)) || media.find((el) => Number.isFinite(el.duration));
      window.postMessage(
        {
          source: "osg-tracker-page",
          title: meta ? String(meta.title || "") : "",
          artist: meta ? String(meta.artist || "") : "",
          position: active ? active.currentTime : null,
          duration: active ? active.duration : null,
          nativePlaying: !!(active && !active.paused),
          state: session ? String(session.playbackState || "none") : "none",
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
