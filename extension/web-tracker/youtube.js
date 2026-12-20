// Both YouTube players share one service slot; playlist context comes from the playing video URL.
(() => {
  let page = null, current = null, last = null, chosen = null;
  let sent = '', sentAt = 0;
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'osg-tracker-youtube-page') return;
    page = { ...event.data, at: Date.now() };
  });
  try {
    chrome.storage.local.get(['chosenYoutube'], (s) => { chosen = s.chosenYoutube || null; });
    chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.chosenYoutube) chosen = changes.chosenYoutube.newValue || null; });
  } catch (_) { /* Reload after an extension update. */ }
  const ask = (m) => new Promise((resolve) => {
    try { chrome.runtime.sendMessage(m, (r) => resolve(chrome.runtime.lastError ? null : r)); } catch (_) { resolve(null); }
  });
  const autoPlay = () => {
    if (!chosen?.play) return;
    const url = new URL(location.href);
    if (Date.now() - chosen.at > 90000) { chosen = { ...chosen, play: false }; chrome.storage.local.set({ chosenYoutube: chosen }); return; }
    if (url.pathname !== '/playlist' || url.searchParams.get('list') !== chosen.id) return;
    // Only a link from this playlist's first item, never a recommendation or player resume control.
    const item = document.querySelector('ytd-playlist-video-renderer a#video-title, ytmusic-playlist-shelf-renderer ytmusic-responsive-list-item-renderer a[href*="watch?"]');
    if (!item) return;
    const target = new URL(item.getAttribute('href'), location.origin);
    if (target.origin !== location.origin || target.pathname !== '/watch' || !target.searchParams.get('v')) return;
    target.searchParams.set('list', chosen.id);
    chosen = { ...chosen, play: false };
    chrome.storage.local.set({ chosenYoutube: chosen });
    location.assign(target.href);
  };
  const begin = async (play, p) => {
    play.pending = true;
    const r = await ask({ type: 'start', platform: 'youtube', title: p.title, artist: p.artist, durationMs: Math.round(p.duration * 1000), playlistIds: [p.playlist] });
    if (current !== play) return;
    play.pending = false;
    if (r?.matched && r.ticket) { play.ticket = r.ticket; play.requiredMs = r.requiredMs; play.playlistName = r.playlistName || ''; play.reason = ''; }
    else { play.reason = r?.reason || r?.error || 'offline'; play.retryAt = Date.now() + 15000; play.attempts++; }
  };
  const finish = async (play) => {
    play.pending = true;
    const r = await ask({ type: 'complete', ticket: play.ticket });
    play.pending = false;
    if (!r || r.reason === 'too_early' || r.error === 'unavailable') { play.retryAt = Date.now() + Math.max(5000, Number(r?.waitMs) || 15000); return; }
    play.done = true; play.counted = Number(r.credited) > 0; play.reason = play.counted ? '' : r.reason || r.error || '';
  };
  setInterval(() => {
    autoPlay();
    const at = Date.now();
    const p = page && at - page.at < 3500 ? page : null;
    const readable = p && Number.isFinite(p.position) && Number.isFinite(p.duration) && p.duration > 0;
    const playing = !!(p?.playing && readable && !p.ad && !p.live);
    const key = p?.videoId && p.playlist ? p.videoId + '|' + p.playlist : '';
    if (key && !p.ad && !p.live) {
      const restarted = current?.key === key && last?.key === key && p.position < 4 && last.position > 30;
      if (!current || current.key !== key || restarted) current = { key, ticket: null, listenedMs: 0, requiredMs: 0, pending: false, done: false, counted: false, reason: '', retryAt: 0, attempts: 0 };
      if (playing && !current.pending && !current.ticket && at >= current.retryAt && current.attempts < 4) void begin(current, p);
      if (playing && current.ticket && !current.done) {
        // Clock movement is capped by real time: seeks, buffering, ads and faster playback add no extra time.
        if (last?.playing && last.key === key && at - last.at <= 3500) {
          const delta = (p.position - last.position) * 1000;
          if (delta > 0 && delta <= (at - last.at) * 2.5) current.listenedMs += Math.min(delta, at - last.at);
        }
        if (!current.pending && current.listenedMs >= current.requiredMs && at >= current.retryAt) void finish(current);
      }
    }
    const active = current?.key === key ? current : null;
    const status = { type: 'status', platform: 'youtube', title: p?.title || '', artist: p?.artist || '', playing,
      tracked: !!active?.ticket, counted: !!active?.counted, playlist: active?.playlistName || '',
      reason: p?.ad ? 'ad' : p?.live ? 'live' : !p?.title ? 'player_not_detected' : !readable ? 'unreadable_clock' : !p.playlist ? 'no_playlist' : active?.reason || '',
      percent: active?.requiredMs ? Math.min(100, Math.floor(active.listenedMs / active.requiredMs * 100)) : 0 };
    const signature = JSON.stringify(status);
    if (signature !== sent || at - sentAt > 10000) { sent = signature; sentAt = at; void ask(status); }
    last = { at, key, position: p?.position, playing };
  }, 1000);
})();
