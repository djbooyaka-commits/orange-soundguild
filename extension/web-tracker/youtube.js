// Both YouTube players share one service slot; playlist context comes from the playing video URL.
(() => {
  let page = null, current = null, chosen = null;
  // anchor: the last playing reading of this song; budget: real time not yet matched by the song's clock;
  // lastList: the playlist the player last named, kept across songs because it reads empty between them.
  let anchor = null, prev = null, budget = 0, lastList = null;
  const LIST = /^[A-Za-z0-9_-]{10,100}$/;
  let sent = '', sentAt = 0;
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'osg-tracker-youtube-page') return;
    page = { ...event.data, at: Date.now() };
    sample(page);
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
  const fresh = (videoId) => ({ videoId, playlist: '', asked: '', dur: 0, stable: 0, ticket: null, listenedMs: 0, requiredMs: 0, pending: false, done: false, counted: false, reason: '', retryAt: 0, attempts: 0 });
  // Runs once per reading from the page, so a slow or uneven timer loses no listening time.
  const sample = (p) => {
    const id = !p.ad && !p.live && p.videoId ? String(p.videoId) : '';
    if (!id) { anchor = null; budget = 0; return; }
    if (p.playlist && LIST.test(p.playlist)) lastList = { id: p.playlist, at: p.at };
    const playlist = lastList && p.at - lastList.at < 600000 ? lastList.id : '';
    const same = current?.videoId === id;
    const restarted = same && prev?.videoId === id && Number.isFinite(p.position) && p.position < 4 && prev.position > 30;
    if (!same || restarted || (current.asked && playlist && playlist !== current.asked)) {
      const kept = same && !restarted ? current : null;
      current = fresh(id);
      if (kept) { current.dur = kept.dur; current.stable = kept.stable; }
      anchor = null; budget = 0;
    }
    current.playlist = playlist;
    // The song's own length when the player gives it; otherwise the clock's, once it has settled on the new song.
    const dur = Number(p.length) > 0 ? Number(p.length) : Number(p.duration) > 0 ? Number(p.duration) : 0;
    if (dur && dur === current.dur) current.stable++; else { current.dur = dur; current.stable = dur ? (Number(p.length) > 0 ? 2 : 1) : 0; }
    const ok = !!p.playing && Number.isFinite(p.position);
    if (ok && anchor && anchor.videoId === id) {
      const wall = p.at - anchor.at, delta = (p.position - anchor.position) * 1000;
      if (wall > 0 && wall <= 70000) {
        // Clock movement is capped by real time: seeks, buffering, ads and faster playback add no extra time.
        budget += wall;
        if (delta > 0 && delta <= wall * 2.5 + 2500) {
          const add = Math.min(delta, budget);
          budget -= add;
          if (current.ticket && !current.done) current.listenedMs += add;
        }
        budget = Math.min(budget, 2500);
      } else budget = 0;
    }
    if (!ok) budget = 0;
    anchor = ok ? { videoId: id, at: p.at, position: p.position } : null;
    prev = { videoId: id, position: p.position };
  };
  const begin = async (play, p) => {
    play.pending = true;
    play.asked = play.playlist;
    const r = await ask({ type: 'start', platform: 'youtube', title: p.title, artist: p.artist, durationMs: Math.round(play.dur * 1000), playlistIds: [play.playlist] });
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
    // Chrome slows timers in a tab that is not in front, so a reading stays good for a while.
    const p = page && at - page.at < 15000 ? page : null;
    const active = p?.videoId && !p.ad && !p.live && current?.videoId === p.videoId ? current : null;
    const readable = !!(p && Number.isFinite(p.position) && active && active.dur > 0);
    const playing = !!(p?.playing && readable);
    if (active && playing) {
      if (!active.pending && !active.ticket && active.playlist && active.stable >= 2 && at >= active.retryAt && active.attempts < 4) void begin(active, p);
      if (active.ticket && !active.done && !active.pending && active.listenedMs >= active.requiredMs && at >= active.retryAt) void finish(active);
    }
    const status = { type: 'status', platform: 'youtube', title: p?.title || '', artist: p?.artist || '', playing,
      tracked: !!active?.ticket, counted: !!active?.counted, playlist: active?.playlistName || '',
      reason: p?.ad ? 'ad' : p?.live ? 'live' : !p?.title ? 'player_not_detected' : !readable ? 'unreadable_clock' : !active.playlist ? 'no_playlist' : active.reason || '',
      percent: active?.requiredMs ? Math.min(100, Math.floor(active.listenedMs / active.requiredMs * 100)) : 0 };
    const signature = JSON.stringify(status);
    if (signature !== sent || at - sentAt > 10000) { sent = signature; sentAt = at; void ask(status); }
  }, 1000);
})();
