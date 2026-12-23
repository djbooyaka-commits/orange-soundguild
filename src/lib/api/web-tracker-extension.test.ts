import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

function worker(initial: Record<string, any> = {}) {
  const state = { ...initial };
  const opened: any[] = [];
  const badges: string[] = [];
  let handler: any;
  const chrome = {
    storage: { local: {
      get: (keys: string[], cb: any) => cb(Object.fromEntries(keys.map((k) => [k, state[k]]))),
      set: (values: any, cb: any) => { Object.assign(state, values); cb?.(); },
      remove: (keys: string[], cb: any) => { keys.forEach((k) => delete state[k]); cb?.(); },
    } },
    runtime: { onMessage: { addListener: (h: any) => { handler = h; } }, onInstalled: { addListener: () => {} }, onStartup: { addListener: () => {} }, lastError: null },
    action: { setBadgeText: ({ text }: { text: string }) => badges.push(text), setBadgeBackgroundColor: () => {} },
    tabs: { update: (id: number, data: any, cb: any) => { opened.push({ id, ...data }); cb({ windowId: 1 }); }, create: (data: any) => { opened.push(data); } },
    windows: { update: (_id: number, _data: any, cb: any) => cb() },
  };
  runInNewContext(readFileSync("extension/web-tracker/background.js", "utf8"), { chrome, URL, Date, fetch: async () => ({ ok: true, status: 200, json: async () => ({ credited: 1 }) }) });
  const send = (message: any, sender: any = {}) => new Promise<any>((resolve) => handler(message, sender, resolve));
  return { state, opened, send, badges };
}

test("opening Apple Music reuses only its own tab and leaves the Spotify selection alone", async () => {
  const w = worker({ appleTab: 20, spotifyTab: 10, chosen: { id: "Spotify" } });
  assert.equal((await w.send({ type: "open", platform: "apple_music", id: "pl.u-Apple123", name: "Apple", url: "https://music.apple.com/ph/playlist/apple/pl.u-Apple123" })).ok, true);
  assert.equal(w.opened[0]?.id, 20);
  assert.equal(w.state["chosen"]?.id, "Spotify");
  assert.equal(w.state["chosenApple"]?.id, "pl.u-Apple123");
});

test("Apple opening rejects a different host or mismatching playlist id", async () => {
  const w = worker();
  assert.equal((await w.send({ type: "open", platform: "apple_music", id: "pl.u-Apple123", url: "https://evil.test/ph/playlist/apple/pl.u-Apple123" })).ok, false);
  assert.equal((await w.send({ type: "open", platform: "apple_music", id: "pl.u-Apple123", url: "https://music.apple.com/ph/playlist/apple/pl.u-Other" })).ok, false);
  assert.equal(w.opened.length, 0);
});

test("both services keep independent live status and an idle extra tab cannot overwrite playback", async () => {
  const w = worker({ key: "test" });
  await w.send({ type: "status", platform: "spotify", title: "Spotify song", playing: true, tracked: true }, { url: "https://open.spotify.com/playlist/example", tab: { id: 10 } });
  await w.send({ type: "status", platform: "apple_music", title: "Apple song", playing: true, tracked: true }, { url: "https://music.apple.com/ph/playlist/example/pl.u-Apple123", tab: { id: 20 } });
  await w.send({ type: "status", platform: "spotify", title: "Idle song", playing: false }, { url: "https://open.spotify.com/", tab: { id: 30 } });
  assert.equal(w.state["now"]?.title, "Spotify song");
  assert.equal(w.state["nowApple"]?.title, "Apple song");
  assert.equal(w.state["spotifyTab"], 10);
  assert.equal(w.state["appleTab"], 20);
});

test("a status cannot claim to be Apple Music from another origin", async () => {
  const w = worker();
  assert.equal((await w.send({ type: "status", platform: "apple_music", playing: true }, { url: "https://evil.test/", tab: { id: 30 } })).ok, false);
  assert.equal(w.state["nowApple"], undefined);
});

test("a credited play invalidates cached playlist points", async () => {
  const w = worker({ key: "test", playlistsAt: Date.now() });
  await w.send({ type: "complete", ticket: "test" });
  assert.equal(w.state["playlistsAt"], 0);
  assert.equal(w.state["count"], 1);
});

// Runs apple.js against a stand-in page with a clock the test controls.
function applePlayer() {
  let t = 1_000_000;
  let tick: () => void = () => {};
  let onMessage: (e: any) => void = () => {};
  const sent: any[] = [];
  const window = { location: { origin: "https://music.apple.com", pathname: "/ph/playlist/x/pl.u-Apple123" }, addEventListener: (_: string, h: any) => { onMessage = h; } };
  const chrome = {
    storage: { local: { get: (_k: any, cb: any) => cb({}), set: () => {} }, onChanged: { addListener: () => {} } },
    runtime: { lastError: null, sendMessage: (m: any, cb: any) => { sent.push(m); cb(m.type === "start" ? { matched: true, ticket: "T", requiredMs: 100_000, playlistId: "pl.u-Apple123" } : m.type === "complete" ? { credited: 1 } : { ok: true }); } },
  };
  runInNewContext(readFileSync("extension/web-tracker/apple.js", "utf8"), {
    window, chrome, document: { querySelector: () => null, addEventListener: () => {} }, Date: { now: () => t }, setInterval: (fn: any) => { tick = fn; }, Promise, Object, Number, String, JSON, Math,
  });
  const step = async (page: Record<string, any>) => {
    t += 1000;
    onMessage({ source: window, origin: window.location.origin, data: { source: "osg-tracker-page", title: "Fire It Up", artist: "A", duration: 125, ...page } });
    tick();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { sent, step };
}

test("Apple Music counts a playing song even when its clock stalls", async () => {
  const p = applePlayer();
  // The clock sticks at 9 seconds for the whole song, as on the real player, and the artist wording flips.
  for (let i = 0; i < 110; i++) await p.step({ position: Math.min(i, 9), playing: true, artist: i % 2 ? "A" : "A & B" });
  assert.equal(p.sent.filter((m) => m.type === "start").length, 1);
  assert.equal(p.sent.filter((m) => m.type === "complete").length, 1);
});

test("a paused Apple Music song never counts", async () => {
  const p = applePlayer();
  for (let i = 0; i < 6; i++) await p.step({ position: i, playing: true });
  for (let i = 0; i < 200; i++) await p.step({ position: 6, playing: false });
  assert.equal(p.sent.filter((m) => m.type === "complete").length, 0);
});

test("jumping ahead in an Apple Music song gains no listening time", async () => {
  const p = applePlayer();
  for (let i = 0; i < 20; i++) await p.step({ position: i < 5 ? i : 115 + (i % 5), playing: true });
  assert.equal(p.sent.filter((m) => m.type === "complete").length, 0);
});

test("an Apple Music preview is never sent for points", async () => {
  const p = applePlayer();
  for (let i = 0; i < 40; i++) await p.step({ position: i, playing: true, preview: true });
  assert.equal(p.sent.filter((m) => m.type === "start").length, 0);
});

test("Tidal opening and status stay isolated from Spotify and Apple", async () => {
  const id = "11111111-2222-3333-4444-555555555555";
  const w = worker({ tidalTab: 40, appleTab: 20, spotifyTab: 10, chosen: { id: "Spotify" }, chosenApple: { id: "Apple" } });
  assert.equal((await w.send({ type: "open", platform: "tidal", id, name: "Tidal" })).ok, true);
  assert.equal(w.opened[0]?.id, 40);
  assert.equal(w.opened[0]?.url, `https://tidal.com/playlist/${id}`);
  assert.equal(w.state["chosenTidal"]?.id, id);
  assert.equal(w.state["chosen"]?.id, "Spotify");
  assert.equal(w.state["chosenApple"]?.id, "Apple");
  assert.equal((await w.send({ type: "status", platform: "tidal", title: "Tidal song", playing: true }, { url: "https://listen.tidal.com/", tab: { id: 40 } })).ok, true);
  assert.equal(w.state["nowTidal"]?.title, "Tidal song");
  assert.equal((await w.send({ type: "status", platform: "tidal", playing: true }, { url: "https://evil.test/" })).ok, false);
  assert.equal((await w.send({ type: "status", platform: "tidal", playing: true }, { url: "https://tidal.com.evil.test/" })).ok, false);
  assert.equal((await w.send({ type: "status", platform: "tidal", playing: true }, { url: "https://music.apple.com/" })).ok, false);
  assert.equal((await w.send({ type: "open", platform: "tidal", id: "not-a-playlist" })).ok, false);
});

function tidalPlayer() {
  let t = 1_000_000;
  let tick: () => void = () => {};
  let onMessage: (e: any) => void = () => {};
  const sent: any[] = [];
  const window = { location: { origin: "https://listen.tidal.com", pathname: "/playlist/11111111-2222-3333-4444-555555555555" }, addEventListener: (_: string, h: any) => { onMessage = h; } };
  const chrome = { storage: { local: { get: (_: any, cb: any) => cb({}), set: () => {} }, onChanged: { addListener: () => {} } }, runtime: { lastError: null, sendMessage: (m: any, cb: any) => { sent.push(m); cb(m.type === "start" ? { matched: true, ticket: "T", requiredMs: 100_000 } : m.type === "complete" ? { credited: 1 } : { ok: true }); } } };
  runInNewContext(readFileSync("extension/web-tracker/tidal.js", "utf8"), { window, chrome, document: { querySelector: () => null, addEventListener: () => {} }, Date: { now: () => t }, setInterval: (fn: any) => { tick = fn; }, Promise, Object, Number, String, JSON, Math });
  return { sent, step: async (data: any, ms = 1000) => { t += ms; onMessage({ source: window, origin: window.location.origin, data: { source: "osg-tracker-tidal-page", playlist: "11111111-2222-3333-4444-555555555555", title: "Song", artist: "Artist", position: 5, duration: 125, playing: true, ...data } }); tick(); await Promise.resolve(); await Promise.resolve(); } };
}
test("Tidal real listening counts despite a stalled clock", async () => {
  const p = tidalPlayer();
  for (let i = 0; i < 110; i++) await p.step({});
  assert.equal(p.sent.filter((m) => m.type === "complete").length, 1);
});
test("Tidal pauses, skips and previews do not earn unplayed time", async () => {
  const paused = tidalPlayer(), skipped = tidalPlayer(), preview = tidalPlayer(), unreadable = tidalPlayer();
  for (let i = 0; i < 110; i++) {
    await paused.step({ playing: false, position: i });
    await preview.step({ preview: true });
    await unreadable.step({ position: null });
    if (i < 10) await skipped.step({ position: i < 5 ? i : 120 });
  }
  for (const p of [paused, skipped, preview, unreadable]) assert.equal(p.sent.filter((m) => m.type === "complete").length, 0);
  assert.equal(preview.sent.filter((m) => m.type === "start").length, 0);
});

 test("Tidal switches attribution instead of keeping the previous room playlist", async () => {
  const p = tidalPlayer();
  await p.step({});
  await p.step({ playlist: "99999999-2222-3333-4444-555555555555" });
  const starts = p.sent.filter((m) => m.type === "start");
  assert.equal(starts.length, 2);
  assert.deepEqual(Array.from(starts[1].playlistIds), ["99999999-2222-3333-4444-555555555555"]);
  const viewed = tidalPlayer();
  await viewed.step({ playlist: "" });
  assert.equal(viewed.sent.filter((m) => m.type === "start").length, 0);
});

test("the tracker runs on tidal.com, where Tidal serves its web player", async () => {
  const { readFileSync } = await import("node:fs");
  const manifest = JSON.parse(readFileSync("extension/web-tracker/manifest.json", "utf8"));
  const tidal = manifest.content_scripts.filter((c: any) => c.js.some((f: string) => f.startsWith("tidal")));
  assert.equal(tidal.length, 2);
  for (const c of tidal) for (const m of ["https://tidal.com/*", "https://www.tidal.com/*", "https://listen.tidal.com/*"]) assert.ok(c.matches.includes(m), m);
  const w = worker({});
  for (const host of ["tidal.com", "www.tidal.com", "listen.tidal.com"]) {
    assert.equal((await w.send({ type: "status", platform: "tidal", title: "Baddadan", playing: true }, { url: `https://${host}/playlist/685f22b0-6670-4c8a-9533-3f1072e43ff0`, tab: { id: 7 } })).ok, true, host);
  }
  assert.equal(w.state["nowTidal"]?.title, "Baddadan");
});

test("YouTube opens on the requested player and keeps other service tabs unchanged", async () => {
  const w = worker({ youtubeTab: 50, spotifyTab: 10, chosen: { id: "Spotify" } });
  const id = "PLYoutube123456";
  for (const host of ["www.youtube.com", "music.youtube.com"]) {
    assert.equal((await w.send({ type: "open", platform: "youtube", id, name: "YouTube room", url: `https://${host}/playlist?list=${id}` })).ok, true);
    assert.equal(w.opened.at(-1)?.url, `https://${host}/playlist?list=${id}`);
    assert.equal(w.opened.at(-1)?.id, 50);
    assert.equal((await w.send({ type: "status", platform: "youtube", title: "Song", playing: true }, { url: `https://${host}/watch?v=abcdefghijk&list=${id}`, tab: { id: 50 } })).ok, true);
  }
  assert.equal(w.state["chosen"]?.id, "Spotify");
  assert.equal(w.state["nowYoutube"]?.title, "Song");
  for (const url of ["https://youtube.com.evil.test/playlist?list=" + id, "http://www.youtube.com/playlist?list=" + id, "https://www.youtube.com/playlist?list=DifferentPlaylist", `https://www.youtube.com/playlist?list=${id}&list=${id}`]) {
    assert.equal((await w.send({ type: "open", platform: "youtube", id, url })).ok, false);
  }
  assert.equal((await w.send({ type: "status", platform: "youtube", title: "Spoof" }, { url: "https://evil.test/" })).ok, false);
});

function youtubePlayer() {
  let t = 1_000_000;
  let tick: () => void = () => {};
  let onMessage: (e: any) => void = () => {};
  const sent: any[] = [];
  const location = { origin: "https://www.youtube.com", href: "https://www.youtube.com/watch?v=abcdefghijk&list=PLYoutube123456" };
  const window = { addEventListener: (_: string, h: any) => { onMessage = h; } };
  const chrome = { storage: { local: { get: (_: any, cb: any) => cb({}), set: () => {} }, onChanged: { addListener: () => {} } }, runtime: { lastError: null, sendMessage: (m: any, cb: any) => { sent.push(m); cb(m.type === "start" ? { matched: true, ticket: "T", requiredMs: 100_000 } : m.type === "complete" ? { credited: 1 } : { ok: true }); } } };
  runInNewContext(readFileSync("extension/web-tracker/youtube.js", "utf8"), { location, window, chrome, document: { querySelector: () => null }, Date: { now: () => t }, setInterval: (fn: any) => { tick = fn; }, URL, Promise, Object, Number, String, JSON, Math });
  return { sent, step: async (data: any, ms = 1000) => { t += ms; onMessage({ source: window, origin: location.origin, data: { source: "osg-tracker-youtube-page", playlist: "PLYoutube123456", videoId: "abcdefghijk", title: "Song", artist: "Artist", position: (t - 1_000_000) / 1000, duration: 125, playing: true, ...data } }); tick(); await Promise.resolve(); await Promise.resolve(); } };
}

test("a real YouTube full listen counts once with the streamed playlist", async () => {
  const p = youtubePlayer();
  for (let i = 0; i < 110; i++) await p.step({});
  const starts = p.sent.filter((m) => m.type === "start");
  assert.equal(starts.length, 1);
  assert.equal(starts[0].platform, "youtube");
  assert.deepEqual(Array.from(starts[0].playlistIds), ["PLYoutube123456"]);
  assert.equal(p.sent.filter((m) => m.type === "complete").length, 1);
});

test("YouTube ads, live streams, pauses, buffering and seeks cannot earn unplayed time", async () => {
  for (const data of [{ ad: true }, { live: true }, { playing: false }, { position: 5 }, { position: null }, { playlist: "" }]) {
    const p = youtubePlayer();
    for (let i = 0; i < 110; i++) await p.step(data);
    assert.equal(p.sent.filter((m) => m.type === "complete").length, 0, JSON.stringify(data));
  }
  const skipped = youtubePlayer();
  for (let i = 0; i < 20; i++) await skipped.step({ position: i < 5 ? i : 110 + i });
  assert.equal(skipped.sent.filter((m) => m.type === "complete").length, 0);
});

test("YouTube ad breaks add no time and playlist or video transitions start a new listen", async () => {
  const p = youtubePlayer();
  for (let i = 0; i < 50; i++) await p.step({ position: i });
  for (let i = 0; i < 100; i++) await p.step({ ad: true, position: i });
  for (let i = 0; i < 40; i++) await p.step({ position: 50 + i });
  assert.equal(p.sent.filter((m) => m.type === "complete").length, 0);
  await p.step({ playlist: "PLDifferent1234", position: 95 });
  await p.step({ playlist: "PLDifferent1234", videoId: "another1234", position: 0 });
  await p.step({ playlist: "PLDifferent1234", videoId: "another1234", position: 1 });
  const starts = p.sent.filter((m) => m.type === "start");
  assert.equal(starts.length, 3);
  assert.deepEqual(Array.from(starts[1].playlistIds), ["PLDifferent1234"]);
});

test("YouTube keeps counting when the tab's timer runs slow or unevenly", async () => {
  const slow = youtubePlayer();
  for (let i = 0; i < 2; i++) await slow.step({});
  for (let i = 0; i < 6; i++) await slow.step({}, 20_000);
  await slow.step({});
  assert.equal(slow.sent.filter((m) => m.type === "complete").length, 1);

  // Readings that repeat and then jump two seconds still add up to the real time played.
  const uneven = youtubePlayer();
  for (let i = 0; i < 110; i++) await uneven.step({ position: i - (i % 2) });
  assert.equal(uneven.sent.filter((m) => m.type === "complete").length, 1);

  const asleep = youtubePlayer();
  for (let i = 0; i < 2; i++) await asleep.step({});
  for (let i = 0; i < 3; i++) await asleep.step({}, 80_000);
  assert.equal(asleep.sent.filter((m) => m.type === "complete").length, 0);

  const fast = youtubePlayer();
  for (let i = 0; i < 60; i++) await fast.step({ position: i * 2 });
  assert.equal(fast.sent.filter((m) => m.type === "complete").length, 0);
});

test("every YouTube song after the first is measured against its own length and playlist", async () => {
  const p = youtubePlayer();
  for (let i = 0; i < 105; i++) await p.step({ position: i });
  assert.equal(p.sent.filter((m) => m.type === "complete").length, 1);
  // The next song starts: the player names no playlist for a moment and the video element still shows the old length.
  await p.step({ videoId: "second12345", playlist: "", position: 0, duration: 125 });
  assert.equal(p.sent.filter((m) => m.type === "start").length, 1);
  for (let i = 1; i < 108; i++) await p.step({ videoId: "second12345", playlist: "", position: i, duration: 300 });
  const starts = p.sent.filter((m) => m.type === "start");
  assert.equal(starts.length, 2);
  assert.equal(starts[1].durationMs, 300_000);
  assert.deepEqual(Array.from(starts[1].playlistIds), ["PLYoutube123456"]);
  assert.equal(p.sent.filter((m) => m.type === "complete").length, 2);
  // The player's own song length is used at once.
  await p.step({ videoId: "third123456", position: 0, duration: 300, length: 180 });
  assert.equal(p.sent.filter((m) => m.type === "start")[2].durationMs, 180_000);
  const last = p.sent.filter((m) => m.type === "status").pop();
  assert.equal(last.percent, 0);
});

function youtubePage(href: string, opts: { musicLayout?: boolean; playerList?: string } = {}) {
  const posted: any[] = [];
  const real = { classList: { contains: () => false }, getVideoData: () => ({ video_id: "abcdefghijk", title: "Original Nuttah 25", author: "UK Apache - Topic", list: opts.playerList ?? "" }),
    getPlayerResponse: () => ({ videoDetails: { videoId: "abcdefghijk", title: "Original Nuttah 25", author: "UK Apache - Topic" } }), getPlaylistId: () => opts.playerList ?? "" };
  const outer = { classList: { contains: () => false } }; // YouTube Music's wrapper: same id, no player methods.
  const video = { currentTime: 45, duration: 200, paused: false, ended: false, readyState: 4 };
  const document = {
    querySelectorAll: (sel: string) => sel === "#movie_player" ? [real] : sel === "#player" ? (opts.musicLayout ? [outer, real] : [real]) : [],
    querySelector: (sel: string) => sel.startsWith("video") ? video : null,
  };
  const u = new URL(href);
  runInNewContext(readFileSync("extension/web-tracker/youtube-page.js", "utf8"), { document, location: { href, origin: u.origin, hostname: u.hostname }, navigator: {},
    window: { postMessage: (m: any) => posted.push(m) }, setInterval: () => 0, URL, Number, String });
  return posted[0];
}

test("YouTube Music's wrapper element does not hide the playing song", () => {
  const m = youtubePage("https://music.youtube.com/watch?v=abcdefghijk&list=PLYoutube123456", { musicLayout: true });
  assert.equal(m.title, "Original Nuttah 25");
  assert.equal(m.artist, "UK Apache");
  assert.equal(m.playlist, "PLYoutube123456");
  assert.equal(m.playing, true);
  assert.equal(m.length, null);
});

test("YouTube Music keeps tracking while browsing, but a mismatched watch address is rejected", () => {
  const browsing = youtubePage("https://music.youtube.com/playlist?list=PLOtherPage12345", { musicLayout: true, playerList: "PLYoutube123456" });
  assert.equal(browsing.videoId, "abcdefghijk");
  assert.equal(browsing.playlist, "PLYoutube123456");
  const wrong = youtubePage("https://music.youtube.com/watch?v=zzzzzzzzzzz&list=PLYoutube123456", { musicLayout: true });
  assert.equal(wrong.title, "");
  assert.equal(wrong.playing, false);
  const plain = youtubePage("https://www.youtube.com/results?search_query=x", { playerList: "PLYoutube123456" });
  assert.equal(plain.videoId, "");
});


test("mute warning survives status updates, clears on unmute and wins over another playing service", async () => {
  const w = worker({ key: "test" });
  const sender = { url: "https://music.youtube.com/watch", tab: { id: 50 } };
  await w.send({ type: "mute", platform: "youtube", muted: true }, sender);
  await w.send({ type: "status", platform: "youtube", title: "Song", playing: true, tracked: true }, sender);
  await w.send({ type: "status", platform: "spotify", title: "Other", playing: true, tracked: true }, { url: "https://open.spotify.com/", tab: { id: 10 } });
  assert.equal(w.state["nowYoutube"].muted, true);
  assert.equal(w.badges.at(-1), "MUTE");
  await w.send({ type: "mute", platform: "youtube", muted: false }, sender);
  assert.equal(w.badges.at(-1), "ON");
  assert.equal((await w.send({ type: "mute", platform: "youtube", muted: true }, { url: "https://evil.test/" })).ok, false);
});

test("idle extra tabs cannot replace the active player's mute state", async () => {
  const w = worker({ key: "test" });
  const sender = { url: "https://music.youtube.com/", tab: { id: 50 } };
  await w.send({ type: "status", platform: "youtube", playing: true, tracked: true }, sender);
  await w.send({ type: "mute", platform: "youtube", muted: true }, sender);
  await w.send({ type: "mute", platform: "youtube", muted: false }, { url: "https://music.youtube.com/", tab: { id: 51 } });
  assert.equal(w.state["nowYoutube"].muted, true);
});

test("mute reader reports each platform's bridge mute state and clears it on unmute", () => {
  for (const [host, platform, source] of [["music.youtube.com", "youtube", "osg-tracker-youtube-page"], ["music.apple.com", "apple_music", "osg-tracker-page"], ["tidal.com", "tidal", "osg-tracker-tidal-page"], ["open.spotify.com", "spotify", "osg-tracker-page"]]) {
    let listener: any, tick: any;
    const sent: any[] = [];
    const location = { hostname: host, origin: "https://" + host };
    const window = { addEventListener: (_: string, fn: any) => { listener = fn; } };
    runInNewContext(readFileSync("extension/web-tracker/mute.js", "utf8"), { location, window, Date, document: { querySelector: () => null }, setInterval: (fn: any) => { tick = fn; }, chrome: { runtime: { lastError: null, sendMessage: (m: any, cb: any) => { sent.push(m); cb(); } } } });
    for (const muted of [true, false]) {
      listener({ source: window, origin: location.origin, data: { source, muted } }); tick();
      assert.equal(sent.at(-1).platform, platform);
      assert.equal(sent.at(-1).muted, muted);
    }
  }
});
