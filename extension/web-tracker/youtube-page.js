// MAIN-world bridge: only the current YouTube/YouTube Music song and its clock.
(() => {
  const ID = /^[A-Za-z0-9_-]{11}$/, LIST = /^[A-Za-z0-9_-]{10,100}$/;
  // YouTube Music wraps the real player in an outer element that is also #player, so never take the first id match.
  const findPlayer = () => {
    for (const sel of ['#movie_player', '.html5-video-player', '#player']) {
      for (const el of document.querySelectorAll(sel)) if (typeof el.getVideoData === 'function' || typeof el.getPlayerResponse === 'function') return el;
    }
    return null;
  };
  const send = () => {
    try {
      const player = findPlayer();
      const response = player?.getPlayerResponse?.();
      const data = player?.getVideoData?.() || {};
      const details = response?.videoDetails || {};
      const video = document.querySelector('video.html5-main-video') || document.querySelector('video');
      const url = new URL(location.href);
      const music = location.hostname === 'music.youtube.com';
      const id = String(details.videoId || data.video_id || data.videoId || '');
      const expected = url.searchParams.get('v');
      const bar = document.querySelector('ytmusic-player-bar');
      const ad = !!player?.classList?.contains('ad-showing') || !!player?.classList?.contains('ad-interrupting') || !!bar?.hasAttribute?.('is-advertisement');
      // YouTube Music keeps playing while the member browses other pages, where the address has no video; the player is then the only truth.
      const browsing = music && !expected;
      const valid = ID.test(id) && (expected === id || browsing);
      const meta = navigator.mediaSession?.metadata;
      const rawTitle = String(details.title || data.title || bar?.querySelector('.title')?.textContent || meta?.title || '');
      const channel = String(details.author || data.author || bar?.querySelector('.byline a')?.textContent || meta?.artist || '');
      // Same title cleanup as the room importer; never use a recommendation or page heading.
      const strip = (s) => s.replace(/\s*[([][^)\]]*(official|lyric|lyrics|audio|video|visualizer|mv|hd|4k)[^)\]]*[)\]]/gi, '').replace(/\s+/g, ' ').trim();
      const parts = rawTitle.split(/\s+[-–—]\s+/);
      const artist = parts.length >= 2 ? parts[0].trim() : channel.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
      const title = parts.length >= 2 ? strip(parts.slice(1).join(' - ')) : strip(rawTitle);
      const list = browsing ? [String(player?.getPlaylistId?.() || data.list || '')] : url.searchParams.getAll('list');
      const playlist = valid && list.length === 1 && LIST.test(list[0]) ? list[0] : '';
      const position = video && Number.isFinite(video.currentTime) ? video.currentTime : null;
      const duration = video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
      // The song's own length: the video element still shows the previous song's for a moment after a change.
      const length = String(details.videoId || '') === id && Number(details.lengthSeconds) > 0 ? Number(details.lengthSeconds) : null;
      const live = !!details.isLiveContent || !!details.isLive || !!data.isLive;
      window.postMessage({ source: 'osg-tracker-youtube-page', title: valid ? title : '', artist: valid ? artist : '', videoId: valid ? id : '', playlist,
        position, duration, length, ad, live, muted: valid && !!video && (video.muted || video.volume === 0), playing: valid && !ad && !live && !!video && !video.paused && !video.ended && video.readyState >= 3 }, location.origin);
    } catch (_) { /* Player is loading. */ }
  };
  send();
  setInterval(send, 1000);
})();
