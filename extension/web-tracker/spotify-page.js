// Runs inside the Spotify page. Shares only what the player says is playing.
(() => {
  const send = () => {
    try {
      const session = navigator.mediaSession;
      const meta = session && session.metadata;
      window.postMessage(
        {
          source: "osg-tracker-page",
          title: meta ? String(meta.title || "") : "",
          artist: meta ? String(meta.artist || "") : "",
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
