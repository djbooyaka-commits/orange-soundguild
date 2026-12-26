import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isVersionBelow,
  roomWebPlayers,
  roomSupportsWebTracker,
  WEB_TRACKER_LATEST_VERSION,
  WEB_TRACKER_MIN_VERSION,
} from "./web-tracker.ts";

test("YouTube, Tidal, Apple Music and real Spotify room playlists show the web tracker", () => {
  assert.equal(roomSupportsWebTracker([{ platform: "youtube", spotifyPlaylistId: "ext-youtube" }]), true);
  assert.equal(roomSupportsWebTracker([{ platform: "tidal", spotifyPlaylistId: "ext-tidal" }]), true);
  assert.equal(roomSupportsWebTracker([{ platform: "apple_music", spotifyPlaylistId: "pl.u-123" }]), true);
  assert.equal(roomSupportsWebTracker([{ spotifyPlaylistId: "spotify123" }]), true);
});

test("unsupported platforms and external Spotify placeholders do not show the web tracker", () => {
  assert.equal(roomSupportsWebTracker([{ platform: "unknown", spotifyPlaylistId: "ext-unknown" }]), false);
  assert.equal(roomSupportsWebTracker([{ platform: "spotify", spotifyPlaylistId: "ext-123" }]), false);
});

test("the latest installed version is not offered an update", () => {
  assert.equal(isVersionBelow("1.6.3", WEB_TRACKER_LATEST_VERSION), false);
  assert.equal(isVersionBelow("1.6.4", WEB_TRACKER_LATEST_VERSION), false);
});

test("an older installation is offered the latest download without changing the earning minimum", () => {
  assert.equal(isVersionBelow("1.4.0", WEB_TRACKER_LATEST_VERSION), true);
  assert.equal(isVersionBelow("1.4.0", WEB_TRACKER_MIN_VERSION), false);
  assert.equal(isVersionBelow("1.1.0", WEB_TRACKER_MIN_VERSION), true);
});

test("room player links match services without an unrelated Spotify link", () => {
  assert.deepEqual(roomWebPlayers(["youtube"]).map((p) => p.name), ["YouTube", "YouTube Music"]);
  assert.deepEqual(roomWebPlayers(["tidal", "apple_music"]).map((p) => p.name), ["Apple Music", "Tidal"]);
  assert.deepEqual(roomWebPlayers([undefined, "spotify"]).map((p) => p.name), ["Spotify"]);
});
