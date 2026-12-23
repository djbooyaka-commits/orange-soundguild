// MAIN-world bridge: only the current song, playback clock and playing signal.
(() => {
  const send = () => {
    try {
      const session = navigator.mediaSession;
      const meta = session && session.metadata;
      const media = [...document.querySelectorAll('audio, video')];
      const live = media.find((m) => !m.paused && Number.isFinite(m.duration) && m.duration > 0);
      const active = live || media.find((m) => Number.isFinite(m.duration) && m.duration > 0);
      const bar = document.querySelector('#footerPlayer, [data-test="footer-player"], [data-testid="footer-player"]') || document.querySelector('footer, [data-test="player"], [data-testid="player"], [data-test="now-playing"]');
      let position = active ? active.currentTime : null;
      let duration = active ? active.duration : null;
      const clock = (s) => {
        const parts = String(s || '').trim().match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
        return !parts ? null : parts[3] ? Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]) : Number(parts[1]) * 60 + Number(parts[2]);
      };
      if (!active && bar) {
        for (const slider of bar.querySelectorAll('[role="slider"], input[type="range"]')) {
          const label = (slider.getAttribute('aria-label') || '') + ' ' + (slider.getAttribute('data-test') || '');
          if (/volume/i.test(label)) continue;
          const valueText = slider.getAttribute('aria-valuetext') || '';
          const parts = valueText.split(/\s+(?:of|\/)\s+/i);
          const pos = clock(parts[0]), dur = clock(parts[1]);
          if (pos !== null && dur && dur > 30) { position = pos; duration = dur; break; }
          const max = Number(slider.getAttribute('aria-valuemax') || slider.max);
          const value = Number(slider.getAttribute('aria-valuenow') || slider.value);
          // A percentage slider cannot supply the song's duration. Never guess it.
          if (max > 100 && Number.isFinite(value) && /time|seek|progress|position/i.test(label)) { position = value; duration = max; break; }
        }
      }
      // Last resort: the two clocks printed in the player bar (elapsed and full length).
      if (position === null && bar) {
        const named = (n) => clock((bar.querySelector('[data-test="' + n + '"], [data-testid="' + n + '"]') || {}).textContent);
        let pos = named('current-time'), dur = named('duration');
        if (pos === null || !dur) {
          const shown = [...bar.querySelectorAll('time, span, div')].filter((e) => !e.children.length).map((e) => clock(e.textContent)).filter((v) => v !== null);
          if (shown.length === 2) { pos = Math.min(shown[0], shown[1]); dur = Math.max(shown[0], shown[1]); }
        }
        if (pos !== null && dur && dur > 30 && pos <= dur) { position = pos; duration = dur; }
      }
      const pause = bar && [...bar.querySelectorAll('button')].some((b) => /^pause(?: playback)?$/i.test(b.getAttribute('aria-label') || '') || b.getAttribute('data-test') === 'pause');
      const playing = active ? !active.paused : session && session.playbackState !== 'none' ? session.playbackState === 'playing' : pause ? true : null;
      const preview = !!(active && /preview/i.test(active.currentSrc || '')) || !!(bar && bar.querySelector('[data-test="preview"], [data-testid="preview"]')) || !!(duration && duration <= 30);
      window.postMessage({ source: 'osg-tracker-tidal-page', title: meta ? String(meta.title || '') : '', artist: meta ? String(meta.artist || '') : '', position, duration, playing, preview, muted: !!active && (active.muted || active.volume === 0) }, window.location.origin);
    } catch (_) { /* Player not ready. */ }
  };
  send();
  setInterval(send, 1000);
})();
