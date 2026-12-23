// Mute is a warning only: it never changes the listening or credit rules.
(() => {
  const platform = location.hostname.includes('youtube.com') ? 'youtube' : location.hostname.includes('tidal.com') ? 'tidal' : location.hostname === 'music.apple.com' ? 'apple_music' : 'spotify';
  const source = platform === 'youtube' ? 'osg-tracker-youtube-page' : platform === 'tidal' ? 'osg-tracker-tidal-page' : 'osg-tracker-page';
  let page = null;
  window.addEventListener('message', (event) => {
    if (event.source === window && event.origin === location.origin && event.data?.source === source) page = { ...event.data, at: Date.now() };
  });
  const check = () => {
    try {
      let muted = page && Date.now() - page.at < 15000 && page.muted === true;
      if (platform === 'spotify') {
        const slider = document.querySelector('[data-testid="volume-bar"] [role="slider"], [data-testid="volume-bar"] input[type="range"], [data-testid="volume-bar"][role="slider"]');
        const value = slider?.getAttribute('aria-valuenow') ?? slider?.value;
        if (value !== undefined && value !== null && value !== '') muted = Number(value) === 0;
        else {
          const button = document.querySelector('[data-testid="volume-bar-toggle-mute-button"]');
          if (button && /^unmute$/i.test(button.getAttribute('aria-label') || '')) muted = true;
        }
      }
      chrome.runtime.sendMessage({ type: 'mute', platform, muted: !!muted }, () => void chrome.runtime.lastError);
    } catch (_) { /* Reload the player after updating the extension. */ }
  };
  check();
  setInterval(check, 1000);
})();