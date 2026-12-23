document.getElementById("version").textContent = "v" + chrome.runtime.getManifest().version;
chrome.storage.local.get(["key", "username", "now", "day", "count", "chosen", "nowApple", "chosenApple", "nowTidal", "chosenTidal", "nowYoutube", "chosenYoutube"], (s) => {
  const account = document.getElementById("account");
  const now = document.getElementById("now");
  const todayEl = document.getElementById("today");
  const open = document.getElementById("open");
  if (!s.key) {
    account.className = "warn";
    account.textContent = "Not connected yet";
    now.textContent = "Open your Stream Tracker room on Orange Sound Guild and press Connect tracker.";
    open.textContent = "Open Orange Sound Guild";
    open.href = "https://orangesoundguild.com/beta-rooms";
    return;
  }
  account.className = "ok";
  account.textContent = s.username ? "Connected as @" + s.username : "Connected";
  const renderStatus = (raw, now, label) => {
  const n = raw && Date.now() - raw.at < 15000 ? raw : null;
  if (n?.reason === "ad") now.textContent = "Advertisement: waiting for the song. Ads do not count.";
  else if (n?.reason === "live") now.textContent = "Live streams do not count. Pick a song playlist.";
  else if (!n || !n.title) now.textContent = "Pick a " + label + " room playlist below. Keep its tab open.";
  else if (n.reason === "preview") now.textContent = "Preview only: sign in to " + label + " and play the full song.";
  else if (n.reason === "unreadable_clock") now.textContent = "Cannot read the playback clock yet. Refresh the " + label + " tab.";
  else if (!n.playing) now.textContent = "Paused: " + n.title;
  else if (n.counted) now.textContent = "Counted: " + n.title;
  else if (n.tracked) now.textContent = "Listening: " + n.title + " \u2014 " + (Number(n.percent) || 0) + "% of the way to counting (a song counts once 100% of it has played)" + (n.playlist ? ". Playlist: " + n.playlist : "");
  else if (n.reason === "no_playlist") now.textContent = "Can't tell which playlist is playing. Pick your playlist in the list below.";
  else if (n.reason === "playlist_not_in_rooms") now.textContent = "This playlist is not one of your room playlists, so it does not count. Pick your playlist in the list below.";
  else if (n.reason === "not_on_playlist") now.textContent = n.title + " is not on this room playlist yet, so it does not count.";
  else if (n.reason === "lastfm_running") now.textContent = "Last.fm tracking is on, so Last.fm counts this song instead.";
  else if (n.reason === "hourly_limit") now.textContent = "Hourly limit reached. Songs count again soon.";
  else if (n.reason === "overlap") now.textContent = "Another song was still being counted, so this one did not count.";
  else if (n.reason === "offline" || n.reason === "unavailable") now.textContent = "Can't reach Orange Sound Guild right now. Check your internet.";
  else if (n.reason === "not_connected") now.textContent = "Connection expired. Press Connect tracker on your room page again.";
  else now.textContent = "Checking " + n.title + "\u2026";
  };
  renderStatus(s.now, now, "Spotify");
  renderStatus(s.nowApple, document.getElementById("nowApple"), "Apple Music");
  renderStatus(s.nowTidal, document.getElementById("nowTidal"), "Tidal");
  renderStatus(s.nowYoutube, document.getElementById("nowYoutube"), "YouTube / YouTube Music");
  const count = s.day === new Date().toISOString().slice(0, 10) ? Number(s.count) || 0 : 0;
  todayEl.textContent = count + " song" + (count === 1 ? "" : "s") + " counted today in this browser";

  const warning = document.getElementById("muteWarning");
  const refreshMute = (values) => {
    const names = [["now", "Spotify"], ["nowApple", "Apple Music"], ["nowTidal", "Tidal"], ["nowYoutube", "YouTube"]]
      .filter(([key]) => values[key]?.muted && Date.now() - values[key].mutedAt < 15000)
      .map(([, label]) => label);
    warning.hidden = !names.length;
    warning.textContent = names.join(", ") + " player is muted. Please unmute the player to help your songs count reliably. If you need quiet, lower your device volume instead.";
  };
  refreshMute(s);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const key of ["now", "nowApple", "nowTidal", "nowYoutube"]) if (changes[key]) s[key] = changes[key].newValue;
    refreshMute(s);
  });

  // The member's room playlists: one click opens the playlist in Spotify, starts it and tracks it.
  const picker = document.getElementById("picker");
  const list = document.getElementById("list");
  const search = document.getElementById("search");
  const note = document.getElementById("note");
  picker.hidden = false;
  open.style.display = "none";
  let all = [];
  let platform = "all";
  const tabs = [...document.querySelectorAll("[data-platform]")];
  const chosenId = s.chosen && s.chosen.id;
  const appleId = s.chosenApple && s.chosenApple.id;
  const youtubeId = s.chosenYoutube && s.chosenYoutube.id;
  const tidalId = s.chosenTidal && s.chosenTidal.id;
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const shown = all
      .filter((p) => platform === "all" || (p.platform || "spotify") === platform)
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    list.textContent = "";
    for (const p of shown) {
      const points = Math.max(0, Number(p.points) || 0);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pl" + (p.id === (p.platform === "youtube" ? youtubeId : p.platform === "tidal" ? tidalId : p.platform === "apple_music" ? appleId : chosenId) ? " on" : "");
      b.title = "Open and play " + p.name + " — " + points + " points earned";
      const name = document.createElement("span");
      name.className = "pl-name";
      name.textContent = p.name + " · " + (p.platform === "youtube" ? "YouTube" : p.platform === "tidal" ? "Tidal" : p.platform === "apple_music" ? "Apple Music" : "Spotify");
      const earned = document.createElement("span");
      earned.className = "pl-points" + (points > 0 ? " has-points" : "");
      earned.textContent = points + " pts";
      b.append(name, earned);
      b.addEventListener("click", () => {
        note.textContent = "Opening " + p.name + "\u2026";
        chrome.runtime.sendMessage({ type: "open", id: p.id, name: p.name, platform: p.platform || "spotify", url: p.url }, () => window.close());
      });
      list.appendChild(b);
    }
    if (!all.length) note.textContent = "No Spotify, Apple Music, Tidal or YouTube playlists in your rooms yet. Join a room on Orange Sound Guild first.";
    else if (!shown.length) note.textContent = "No playlists match this service and search.";
    else note.textContent = "";
  };
  for (const tab of tabs) tab.addEventListener("click", () => {
    platform = tab.dataset.platform;
    for (const button of tabs) button.setAttribute("aria-pressed", String(button === tab));
    draw();
  });
  search.addEventListener("input", draw);
  note.textContent = "Loading your playlists\u2026";
  chrome.runtime.sendMessage({ type: "playlists" }, (reply) => {
    if (chrome.runtime.lastError || !reply) {
      note.textContent = "Could not load your playlists. Close this and try again.";
      return;
    }
    all = Array.isArray(reply.playlists) ? reply.playlists : [];
    search.hidden = all.length < 8;
    draw();
    if (!all.length && reply.error) note.textContent = "Could not load your playlists. Check your internet and try again.";
  });
});
