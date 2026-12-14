chrome.storage.local.get(["key", "username", "now", "day", "count"], (s) => {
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
  const n = s.now && Date.now() - s.now.at < 15000 ? s.now : null;
  if (!n || !n.title) now.textContent = "Play a room playlist on the Spotify web player. Keep that tab open.";
  else if (!n.playing) now.textContent = "Paused: " + n.title;
  else if (n.counted) now.textContent = "Counted: " + n.title;
  else if (n.tracked) now.textContent = "Listening: " + n.title + " (counts after about half the song)";
  else now.textContent = n.title + " is not on your room playlists, so it does not count.";
  const count = s.day === new Date().toISOString().slice(0, 10) ? Number(s.count) || 0 : 0;
  todayEl.textContent = count + " song" + (count === 1 ? "" : "s") + " counted today in this browser";
});
