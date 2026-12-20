// MAIN-world bridge: only the current YouTube/YouTube Music song and its clock.
(() => {
  const send = () => {
    try {
      const player = document.querySelector('#movie_player, #player');
      const response = player?.getPlayerResponse?.();
      const details = response?.videoDetails || player?.getVideoData?.() || {};
      const video = document.querySelector('video.html5-main-video') || document.querySelector('video');
      const url = new URL(location.href);
      const id = String(details.videoId || details.video_id || '');
      const expected = url.searchParams.get('v');
      const ad = !!player?.classList.contains('ad-showing') || !!player?.classList.contains('ad-interrupting') || !!document.querySelector('ytmusic-player-bar[is-advertisement]');
      const valid = /^[A-Za-z0-9_-]{11}$/.test(id) && expected === id;
      const bar = document.querySelector('ytmusic-player-bar');
      const rawTitle = String(details.title || bar?.querySelector('.title')?.textContent || '');
      const channel = String(details.author || bar?.querySelector('.byline a')?.textContent || '');
      // Same title cleanup as the room importer; never use a recommendation or page heading.
      const strip = (s) => s.replace(/\s*[([][^)\]]*(official|lyric|lyrics|audio|video|visualizer|mv|hd|4k)[^)\]]*[)\]]/gi, '').replace(/\s+/g, ' ').trim();
      const parts = rawTitle.split(/\s+[-–—]\s+/);
      const artist = parts.length >= 2 ? parts[0].trim() : channel.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
      const title = parts.length >= 2 ? strip(parts.slice(1).join(' - ')) : strip(rawTitle);
      const list = url.searchParams.getAll('list');
      const playlist = valid && list.length === 1 && /^[A-Za-z0-9_-]{10,100}$/.test(list[0]) ? list[0] : '';
      const position = video && Number.isFinite(video.currentTime) ? video.currentTime : null;
      const duration = video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
      const live = !!details.isLiveContent || !!details.isLive;
      window.postMessage({ source: 'osg-tracker-youtube-page', title: valid ? title : '', artist: valid ? artist : '', videoId: valid ? id : '', playlist,
        position, duration, ad, live, playing: valid && !ad && !live && !!video && !video.paused && !video.ended && video.readyState >= 3 }, location.origin);
    } catch (_) { /* Player is loading. */ }
  };
  send();
  setInterval(send, 1000);
})();
