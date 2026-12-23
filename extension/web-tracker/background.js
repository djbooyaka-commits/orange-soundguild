// Talks to Orange Sound Guild for the content scripts and keeps the toolbar badge current.
const SITES = ["https://orangesoundguild.com", "https://www.orangesoundguild.com", "https://orange-soundguild.lovable.app"];
const DEFAULT_SITE = SITES[0];
const service = (p) => p === "apple_music" || p === "tidal" || p === "youtube" ? p : "spotify";
const chosenKeys = { spotify: "chosen", apple_music: "chosenApple", tidal: "chosenTidal", youtube: "chosenYoutube" };
const tabKeys = { spotify: "spotifyTab", apple_music: "appleTab", tidal: "tidalTab", youtube: "youtubeTab" };
const statusKeys = { spotify: "now", apple_music: "nowApple", tidal: "nowTidal", youtube: "nowYoutube" };
// Tidal serves its web player from tidal.com; listen.tidal.com is its older address.
const hosts = { spotify: ["open.spotify.com"], apple_music: ["music.apple.com"], tidal: ["tidal.com", "www.tidal.com", "listen.tidal.com"], youtube: ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"] };

const stored = (keys) => new Promise((resolve) => chrome.storage.local.get(keys, (v) => resolve(v || {})));
const save = (values) => new Promise((resolve) => chrome.storage.local.set(values, resolve));

async function call(body, site) {
  const s = await stored(["key", "site"]);
  const key = body.key || s.key;
  if (!key) return { error: "not_connected" };
  const base = SITES.includes(site || s.site) ? site || s.site : DEFAULT_SITE;
  try {
    const res = await fetch(base + "/api/public/web-tracker", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(Object.assign({}, body, { key })),
    });
    const data = await res.json().catch(() => null);
    if (res.status === 401) return { error: "not_connected" };
    if (!res.ok || !data) return { error: "unavailable" };
    return data;
  } catch (_) {
    return null; // offline
  }
}

const today = () => new Date().toISOString().slice(0, 10);

async function badge(state) {
  const { key } = await stored(["key"]);
  let text = "";
  let color = "#6b7280";
  if (!key) {
    text = "!";
    color = "#dc2626";
  } else if (state && state.muted && Date.now() - state.mutedAt < 15000) {
    text = "MUTE";
    color = "#d97706";
  } else if (state && state.playing && state.tracked) {
    text = "ON";
    color = "#16a34a";
  }
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  (async () => {
    if (!message || typeof message.type !== "string") return respond(null);
    if (message.type === "connect") {
      if (!sender.url || !SITES.includes(new URL(sender.url).origin)) return respond({ ok: false, error: "Open your room on orangesoundguild.com to connect." });
      const site = new URL(sender.url).origin;
      const hello = await call({ action: "hello", key: String(message.key) }, site);
      if (!hello || !hello.ok) return respond({ ok: false, error: "Could not connect. Sign in and try again." });
      await save({ key: String(message.key), site, username: hello.username || null, playlists: null, playlistsAt: 0 });
      await badge(null);
      return respond({ ok: true });
    }
    if (message.type === "disconnect") {
      await new Promise((resolve) => chrome.storage.local.remove(["key", "site", "username", "now", "playlists", "playlistsAt", "chosen", "chosenApple", "nowApple", "spotifyTab", "appleTab", "chosenTidal", "nowTidal", "tidalTab", "chosenYoutube", "nowYoutube", "youtubeTab"], resolve));
      await badge(null);
      return respond({ ok: true });
    }
    if (message.type === "start") {
      const reply = await call({ action: "start", title: message.title, artist: message.artist || "", trackId: message.trackId || null, durationMs: message.durationMs || null, platform: service(message.platform), playlistIds: Array.isArray(message.playlistIds) ? message.playlistIds.slice(0, 8) : [] });
      return respond(reply);
    }
    if (message.type === "complete") {
      const reply = await call({ action: "complete", ticket: message.ticket });
      if (reply && Number(reply.credited) > 0) {
        const s = await stored(["day", "count"]);
        // Refresh the playlist totals the next time the toolbar popup opens.
        await save({ day: today(), count: (s.day === today() ? Number(s.count) || 0 : 0) + 1, playlistsAt: 0 });
      }
      return respond(reply);
    }
    if (message.type === "playlists") {
      const s = await stored(["playlists", "playlistsAt"]);
      if (!message.fresh && Array.isArray(s.playlists) && Date.now() - Number(s.playlistsAt || 0) < 10 * 60 * 1000) return respond({ playlists: s.playlists });
      const reply = await call({ action: "playlists", youtubeReady: true });
      if (reply && Array.isArray(reply.playlists)) {
        await save({ playlists: reply.playlists, playlistsAt: Date.now() });
        return respond({ playlists: reply.playlists });
      }
      // Offline or a hiccup: the last list we had is better than none.
      return respond({ playlists: Array.isArray(s.playlists) ? s.playlists : [], error: (reply && reply.error) || "offline" });
    }
    if (message.type === "open") {
      const id = String(message.id || "");
      const platform = service(message.platform);
      let url;
      if (platform === "youtube") {
        if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) return respond({ ok: false });
        try {
          const u = new URL(String(message.url || ""));
          if (u.protocol !== "https:" || !hosts.youtube.includes(u.hostname) || !["/playlist", "/watch"].includes(u.pathname) || u.searchParams.getAll("list").length !== 1 || u.searchParams.get("list") !== id) return respond({ ok: false });
          url = u.origin + "/playlist?list=" + encodeURIComponent(id);
        } catch (_) { return respond({ ok: false }); }
      } else if (platform === "tidal") {
        if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return respond({ ok: false });
        url = "https://tidal.com/playlist/" + id;
      } else if (platform === "apple_music") {
        try {
          const u = new URL(String(message.url || ""));
          if (u.protocol !== "https:" || u.hostname !== "music.apple.com" || !u.pathname.includes("/playlist/") ||
              u.pathname.split("/").pop() !== id || !/^pl\.[A-Za-z0-9.-]+$/.test(id)) return respond({ ok: false });
          url = u.href;
        } catch (_) { return respond({ ok: false }); }
      } else {
        if (!/^[A-Za-z0-9]{22}$/.test(id)) return respond({ ok: false });
        url = "https://open.spotify.com/playlist/" + id;
      }
      const chosenKey = chosenKeys[platform];
      await save({ [chosenKey]: { id, name: String(message.name || "").slice(0, 200), at: Date.now(), play: true } });
      const tabKey = tabKeys[platform];
      const state = await stored([tabKey]);
      const spotifyTab = state[tabKey];
      const reused = await new Promise((resolve) => {
        if (typeof spotifyTab !== "number") return resolve(false);
        chrome.tabs.update(spotifyTab, { url, active: true }, (tab) => {
          if (chrome.runtime.lastError || !tab) return resolve(false);
          chrome.windows.update(tab.windowId, { focused: true }, () => void chrome.runtime.lastError);
          resolve(true);
        });
      });
      if (!reused) chrome.tabs.create({ url, active: true });
      return respond({ ok: true });
    }
    if (message.type === "mute") {
      const platform = service(message.platform);
      if (!sender.url || !hosts[platform].includes(new URL(sender.url).hostname)) return respond({ ok: false });
      const statusKey = statusKeys[platform];
      const previous = await stored([statusKey]);
      const old = previous[statusKey];
      if (old?.playing && Date.now() - old.at < 15000 && old.tabId !== sender.tab?.id) return respond({ ok: true });
      await save({ [statusKey]: { ...old, muted: !!message.muted, mutedAt: Date.now(), muteTabId: sender.tab?.id } });
      const values = await stored(Object.values(statusKeys));
      const states = Object.values(values);
      await badge(states.find((n) => n?.muted && Date.now() - n.mutedAt < 15000) || states.find((n) => n?.playing && n.tracked && Date.now() - n.at < 15000));
      return respond({ ok: true });
    }
    if (message.type === "status") {
      // Each platform has its own status; an idle tab must not overwrite an actively playing tab.
      const platform = service(message.platform);
      if (!sender.url || !hosts[platform].includes(new URL(sender.url).hostname)) return respond({ ok: false });
      const statusKey = statusKeys[platform];
      const previous = await stored([statusKey]);
      const old = previous[statusKey];
      if (old && old.playing && Date.now() - old.at < 15000 && !message.playing && old.tabId !== sender.tab?.id) return respond({ ok: true });
      const state = { muted: old?.muteTabId === sender.tab?.id && !!old?.muted, mutedAt: old?.mutedAt, muteTabId: old?.muteTabId, playing: !!message.playing, title: String(message.title || ""), artist: String(message.artist || ""), tracked: !!message.tracked, counted: !!message.counted, reason: String(message.reason || ""), playlist: String(message.playlist || ""), percent: Number(message.percent) || 0, at: Date.now(), tabId: sender.tab?.id };
      await save({ [statusKey]: state });
      if (sender.tab && typeof sender.tab.id === "number") await save({ [tabKeys[platform]]: sender.tab.id });
      const both = await stored(["now", "nowApple", "nowTidal", "nowYoutube"]);
      const states = [both.now, both.nowApple, both.nowTidal, both.nowYoutube];
      await badge(states.find((n) => n?.muted && Date.now() - n.mutedAt < 15000) || states.find((n) => n && n.playing && n.tracked && Date.now() - n.at < 15000) || state);
      return respond({ ok: true });
    }
    respond(null);
  })();
  return true; // the reply is sent after the network call
});

chrome.runtime.onInstalled.addListener(() => { void save({ playlistsAt: 0 }); void badge(null); });
chrome.runtime.onStartup.addListener(() => void badge(null));
