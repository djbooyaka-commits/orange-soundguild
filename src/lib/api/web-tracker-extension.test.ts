import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

function worker(initial: Record<string, any> = {}) {
  const state = { ...initial };
  const opened: any[] = [];
  let handler: any;
  const chrome = {
    storage: { local: {
      get: (keys: string[], cb: any) => cb(Object.fromEntries(keys.map((k) => [k, state[k]]))),
      set: (values: any, cb: any) => { Object.assign(state, values); cb?.(); },
      remove: (keys: string[], cb: any) => { keys.forEach((k) => delete state[k]); cb?.(); },
    } },
    runtime: { onMessage: { addListener: (h: any) => { handler = h; } }, onInstalled: { addListener: () => {} }, onStartup: { addListener: () => {} }, lastError: null },
    action: { setBadgeText: () => {}, setBadgeBackgroundColor: () => {} },
    tabs: { update: (id: number, data: any, cb: any) => { opened.push({ id, ...data }); cb({ windowId: 1 }); }, create: (data: any) => { opened.push(data); } },
    windows: { update: (_id: number, _data: any, cb: any) => cb() },
  };
  runInNewContext(readFileSync("extension/web-tracker/background.js", "utf8"), { chrome, URL, Date, fetch: async () => ({ ok: true, status: 200, json: async () => ({ credited: 1 }) }) });
  const send = (message: any, sender: any = {}) => new Promise<any>((resolve) => handler(message, sender, resolve));
  return { state, opened, send };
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
