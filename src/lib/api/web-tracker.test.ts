import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applePlaylistId,
  completeTrackerPlay,
  listTrackerPlaylists,
  redeemConnectCode,
  requiredListenMs,
  startTrackerPlay,
  signConnectCode,
  signPlayTicket,
  signTrackerKey,
  ticketState,
  verifyPlayTicket,
  verifyTrackerCaller,
  verifyTrackerKey,
  youtubeTrackerPlaylistId,
} from "./web-tracker.server";

const uid = "11111111-2222-3333-4444-555555555555";
const track = "1234567890123456789012";
const playlist = "PLAYLIST90123456789012";
const otherPlaylist = "OTHERLIST0123456789012";
process.env["SUPABASE_SERVICE_ROLE_KEY"] = "test-secret";

test("a song counts only after 80% of its length has played, never under 30 seconds", () => {
  assert.equal(requiredListenMs(200_000), 160_000);
  assert.equal(requiredListenMs(30_000), 30_000);
  assert.equal(requiredListenMs(20 * 60_000), 16 * 60_000);
  assert.equal(requiredListenMs(null), 150_000);
  assert.equal(requiredListenMs(0), 150_000);
});

test("a tracker key works only for its own member and until it expires", () => {
  assert.equal(verifyTrackerKey(signTrackerKey(uid).key), uid);
  assert.equal(verifyTrackerKey(signTrackerKey(uid, Date.now() - 366 * 86_400_000).key), null);
  const raw = Buffer.from(signTrackerKey(uid).key, "base64url").toString();
  const forged = Buffer.from(raw.replace(uid, "99999999-2222-3333-4444-555555555555")).toString("base64url");
  assert.equal(verifyTrackerKey(forged), null);
});

test("a play ticket cannot be redeemed before the listening time has passed", () => {
  const ticket = verifyPlayTicket(signPlayTicket({ userId: uid, trackId: track, playlistId: playlist, startMs: 1_000_000, requiredMs: 100_000 }));
  assert.ok(ticket);
  assert.deepEqual(ticketState(ticket, 1_000_000 + 99_000), { ok: false, waitMs: 1_000 });
  assert.deepEqual(ticketState(ticket, 1_000_000 + 100_000), { ok: true });
  assert.deepEqual(ticketState(ticket, 1_000_000 + 4 * 3_600_000), { ok: false, expired: true });
});

test("a ticket edited to start earlier or to another song is rejected", () => {
  const good = signPlayTicket({ userId: uid, trackId: track, playlistId: playlist, startMs: 1_000_000, requiredMs: 100_000 });
  const raw = Buffer.from(good, "base64url").toString();
  assert.equal(verifyPlayTicket(Buffer.from(raw.replace("1000000", "900000")).toString("base64url")), null);
  assert.equal(verifyPlayTicket(Buffer.from(raw.replace(track, "abcdefghijklmnopqrstuv")).toString("base64url")), null);
});

test("a ticket edited to credit a different playlist is rejected", () => {
  const good = signPlayTicket({ userId: uid, trackId: track, playlistId: playlist, startMs: 1_000_000, requiredMs: 100_000 });
  assert.equal(verifyPlayTicket(good)?.playlistId, playlist);
  const raw = Buffer.from(good, "base64url").toString();
  assert.equal(verifyPlayTicket(Buffer.from(raw.replace(playlist, otherPlaylist)).toString("base64url")), null);
});

// A tiny stand-in for the database: one room where the same song sits on two playlists.
function fakeDb(apple = false) {
  const tables: Record<string, any[]> = {
    beta_room_members: [{ room_id: "room1", user_id: uid }],
    beta_rooms: [],
    beta_room_playlists: [
      { id: "plA", room_id: "room1", spotify_playlist_id: playlist, name: "Alpha" },
      { id: "plB", room_id: "room1", spotify_playlist_id: otherPlaylist, name: "Beta" },
      { id: "plC", room_id: "room1", spotify_playlist_id: "ext-not-a-spotify-playlist", name: "YouTube list" },
    ],
    beta_room_tracks: [
      { room_id: "room1", playlist_id: "plA", spotify_track_id: track, track_name: "Song", artist_name: "Artist" },
      { room_id: "room1", playlist_id: "plB", spotify_track_id: track, track_name: "Song", artist_name: "Artist" },
      { room_id: "room1", playlist_id: "plB", spotify_track_id: "ONLYONB890123456789012", track_name: "Only B", artist_name: "Artist" },
    ],
    beta_stream_points: [],
    beta_playlist_tracking_sessions: [],
  };
  if (apple) {
    tables["beta_room_playlists"]!.push({ id: "plApple", room_id: "room1", platform: "apple_music", spotify_playlist_id: "ext-room-playlist", name: "Apple list", external_url: "https://music.apple.com/ph/playlist/apple-list/pl.u-Apple123" });
    tables["beta_room_tracks"]!.push({ room_id: "room1", playlist_id: "plApple", spotify_track_id: "ext:artist|song", track_name: "Song", artist_name: "Artist" });
  }
  const saved: any[] = [];
  const from = (name: string) => {
    let rows = [...(tables[name] ?? [])];
    const q: any = {
      select: () => q,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), q),
      in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
      is: (c: string, v: unknown) => ((rows = rows.filter((r) => (r[c] ?? null) === v)), q),
      gt: (c: string, v: string) => ((rows = rows.filter((r) => r[c] > v)), q),
      gte: (c: string, v: string) => ((rows = rows.filter((r) => r[c] >= v)), q),
      ilike: () => q,
      order: () => q,
      limit: () => q,
      upsert: (r: any[]) => {
        const inserted = r.filter((row) => !(tables[name] ?? []).some((old) => old.room_id === row.room_id && old.user_id === row.user_id && old.spotify_track_id === row.spotify_track_id && old.played_at === row.played_at));
        saved.push(...inserted);
        tables[name]!.push(...inserted);
        rows = inserted.map((_, i) => ({ id: String(i) }));
        return q;
      },
      then: (ok: (v: { data: any[]; error: null }) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok),
    };
    return q;
  };
  const rpc = (name: string, args: { p_user_id: string; p_playlist_ids: string[] }) => {
    assert.equal(name, "beta_tracker_playlist_points");
    assert.equal(args.p_user_id, uid);
    const points: Record<string, number> = { plA: 2, plB: 7 };
    return Promise.resolve({
      data: args.p_playlist_ids.map((playlist_id) => ({ playlist_id, points: points[playlist_id] ?? 0 })),
      error: null,
    });
  };
  return { admin: { from, rpc }, saved, tables };
}

test("the point goes only to the playlist being streamed, not to another playlist holding the same song", async () => {
  const { admin, saved } = fakeDb();
  const song = { title: "Song", artist: "Artist", trackId: track, durationMs: 200_000 };
  const start = await startTrackerPlay(admin, uid, { ...song, playlistIds: [otherPlaylist] }, 1_000_000);
  assert.equal(start.matched, true);
  if (!start.matched) return;
  const done = await completeTrackerPlay(admin, uid, start.ticket, 1_000_000 + 160_000);
  assert.equal(done.credited, 1);
  assert.deepEqual(saved.map((r) => r.playlist_id), ["plB"]);
});

test("no point without a known playlist, for a playlist outside the member's rooms, or for a song not on the streamed playlist", async () => {
  const { admin } = fakeDb();
  const song = { title: "Only B", artist: "Artist", trackId: "ONLYONB890123456789012", durationMs: 200_000 };
  assert.equal((await startTrackerPlay(admin, uid, { ...song, playlistIds: [] })).reason, "no_playlist");
  assert.equal((await startTrackerPlay(admin, uid, { ...song, playlistIds: ["NOTMINE890123456789012"] })).reason, "playlist_not_in_rooms");
  assert.equal((await startTrackerPlay(admin, uid, { ...song, playlistIds: [playlist] })).reason, "not_on_playlist");
});

test("a play redeemed before 80% of the song has passed earns nothing", async () => {
  const { admin, saved } = fakeDb();
  const start = await startTrackerPlay(admin, uid, { title: "Song", artist: "Artist", trackId: track, durationMs: 200_000, playlistIds: [playlist] }, 1_000_000);
  assert.equal(start.matched, true);
  if (!start.matched) return;
  const early = await completeTrackerPlay(admin, uid, start.ticket, 1_000_000 + 159_000);
  assert.equal(early.reason, "too_early");
  assert.equal(saved.length, 0);
});

test("a wrong guess about the playlist is skipped: the point goes to the first room playlist that holds the song", async () => {
  const { admin, saved } = fakeDb();
  const song = { title: "Only B", artist: "Artist", trackId: "ONLYONB890123456789012", durationMs: 200_000 };
  // The player pointed at a playlist outside the room, then at one without the song, then at the right one.
  const start = await startTrackerPlay(admin, uid, { ...song, playlistIds: ["NOTMINE890123456789012", playlist, otherPlaylist] }, 1_000_000);
  assert.equal(start.matched, true);
  if (!start.matched) return;
  assert.equal(start.playlistId, otherPlaylist);
  assert.equal(start.playlistName, "Beta");
  const done = await completeTrackerPlay(admin, uid, start.ticket, 1_000_000 + 160_000);
  assert.equal(done.credited, 1);
  assert.deepEqual(saved.map((r) => r.playlist_id), ["plB"]);
});

test("a song on two room playlists is credited to the one listed first, never to both", async () => {
  const { admin, saved } = fakeDb();
  const song = { title: "Song", artist: "Artist", trackId: track, durationMs: 200_000 };
  const start = await startTrackerPlay(admin, uid, { ...song, playlistIds: [playlist, otherPlaylist] }, 1_000_000);
  assert.equal(start.matched, true);
  if (!start.matched) return;
  await completeTrackerPlay(admin, uid, start.ticket, 1_000_000 + 160_000);
  assert.deepEqual(saved.map((r) => r.playlist_id), ["plA"]);
});

test("the tracker's playlist list shows the member's points and puts earning playlists first", async () => {
  const { admin } = fakeDb();
  assert.deepEqual(
    (await listTrackerPlaylists(admin, uid)).map((p) => ({ id: p.id, points: p.points })),
    [
      { id: otherPlaylist, points: 7 },
      { id: playlist, points: 2 },
    ],
  );
  assert.deepEqual(await listTrackerPlaylists(admin, "99999999-2222-3333-4444-555555555555"), []);
});


const appleSong = { title: "Song", artist: "Artist", trackId: null, durationMs: 200_000, playlistIds: ["pl.u-Apple123"], platform: "apple_music" as const };
test("Apple room links accept only Apple Music playlist URLs", () => {
  assert.equal(applePlaylistId("https://music.apple.com/ph/playlist/name/pl.u-Apple123"), "pl.u-Apple123");
  assert.equal(applePlaylistId("https://music.apple.com.evil.test/ph/playlist/name/pl.u-Apple123"), null);
  assert.equal(applePlaylistId("https://music.apple.com/ph/album/name/123"), null);
});
test("Apple playlists appear with points and the exact room link", async () => {
  const { admin } = fakeDb(true);
  const lists = await listTrackerPlaylists(admin, uid);
  const apple = lists.find((p) => p.platform === "apple_music");
  assert.equal(apple?.id, "pl.u-Apple123");
  assert.equal(apple?.url, "https://music.apple.com/ph/playlist/apple-list/pl.u-Apple123");
  assert.equal(apple?.points, 0);
  assert.equal(lists[0]?.points, 7);
});
test("Apple plays match existing external track keys and credit only the streamed Apple playlist", async () => {
  const { admin, saved } = fakeDb(true);
  const start = await startTrackerPlay(admin, uid, appleSong, 1_000_000);
  assert.equal(start.matched, true);
  if (!start.matched) return;
  assert.equal(verifyPlayTicket(start.ticket)?.trackId, "ext:artist|song");
  assert.equal(verifyPlayTicket(start.ticket)?.platform, "apple_music");
  assert.equal((await completeTrackerPlay(admin, uid, start.ticket, 1_160_000)).credited, 1);
  assert.deepEqual(saved.map((r) => [r.playlist_id, r.source]), [["plApple", "web_extension:apple_music"]]);
  assert.equal((await completeTrackerPlay(admin, uid, start.ticket, 1_161_000)).credited, 0);
});
test("an Apple ticket's platform or playlist cannot be changed", () => {
  const ticket = signPlayTicket({ userId: uid, trackId: "ext:artist|song.with.periods", playlistId: "pl.u-Apple123", platform: "apple_music", startMs: 1_000_000, requiredMs: 160_000 });
  assert.ok(verifyPlayTicket(ticket));
  const [v, payload, sig] = ticket.split(".");
  const edited = Buffer.from(Buffer.from(payload!, "base64url").toString().replace("apple_music", "spotify")).toString("base64url");
  assert.equal(verifyPlayTicket(`${v}.${edited}.${sig}`), null);
});
test("Spotify and Apple Music can count during the same interval", async () => {
  const { admin, saved } = fakeDb(true);
  const spotify = await startTrackerPlay(admin, uid, { title: "Song", artist: "Artist", trackId: track, durationMs: 200_000, playlistIds: [playlist] }, 1_000_000);
  const apple = await startTrackerPlay(admin, uid, appleSong, 1_001_000);
  assert.ok(spotify.matched && apple.matched);
  if (!spotify.matched || !apple.matched) return;
  assert.equal((await completeTrackerPlay(admin, uid, spotify.ticket, 1_160_000)).credited, 1);
  assert.equal((await completeTrackerPlay(admin, uid, apple.ticket, 1_161_000)).credited, 1);
  assert.equal(saved.length, 2);
});
test("overlapping songs on the same platform are still refused", async () => {
  const { admin } = fakeDb(true);
  const first = await startTrackerPlay(admin, uid, appleSong, 1_000_000);
  const second = await startTrackerPlay(admin, uid, appleSong, 1_001_000);
  assert.ok(first.matched && second.matched);
  if (!first.matched || !second.matched) return;
  await completeTrackerPlay(admin, uid, first.ticket, 1_160_000);
  assert.equal((await completeTrackerPlay(admin, uid, second.ticket, 1_161_000)).reason, "overlap");
});
test("Last.fm sessions block only the matching service", async () => {
  const { admin, tables } = fakeDb(true);
  tables["beta_playlist_tracking_sessions"]!.push({ id: "session", user_id: uid, playlist_id: "plA", stopped_at: null });
  const apple = await startTrackerPlay(admin, uid, appleSong, 1_000_000);
  const spotify = await startTrackerPlay(admin, uid, { title: "Song", artist: "Artist", trackId: track, durationMs: 200_000, playlistIds: [playlist] }, 1_000_000);
  assert.ok(apple.matched && spotify.matched);
  if (!apple.matched || !spotify.matched) return;
  assert.equal((await completeTrackerPlay(admin, uid, apple.ticket, 1_160_000)).credited, 1);
  assert.equal((await completeTrackerPlay(admin, uid, spotify.ticket, 1_160_000)).reason, "lastfm_running");
});
test("Apple cannot earn a Spotify playlist point, and an unknown Apple song earns nothing", async () => {
  const { admin } = fakeDb(true);
  assert.equal((await startTrackerPlay(admin, uid, { ...appleSong, playlistIds: [playlist] })).reason, "no_playlist");
  assert.equal((await startTrackerPlay(admin, uid, { ...appleSong, title: "Unknown song" })).reason, "not_on_playlist");
});

test("the existing 40-play hourly cap stays shared across services", async () => {
  const { admin, tables } = fakeDb(true);
  for (let i = 0; i < 40; i++) tables["beta_stream_points"]!.push({ user_id: uid, source: "web_extension", played_at: new Date(900_000 - i * 1000).toISOString() });
  const apple = await startTrackerPlay(admin, uid, appleSong, 1_000_000);
  assert.ok(apple.matched);
  if (!apple.matched) return;
  assert.equal((await completeTrackerPlay(admin, uid, apple.ticket, 1_160_000)).reason, "hourly_limit");
});

const tidalId = "11111111-2222-3333-4444-555555555555";
const tidalSong = { ...appleSong, platform: "tidal" as const, playlistIds: [tidalId] };
function tidalDb() {
  const db = fakeDb(true);
  db.tables["beta_room_playlists"]!.push({ id: "plTidal", room_id: "room1", platform: "tidal", name: "Tidal list", external_url: `https://tidal.com/browse/playlist/${tidalId}` });
  db.tables["beta_room_tracks"]!.push({ room_id: "room1", playlist_id: "plTidal", spotify_track_id: "ext:artist|song", track_name: "Song", artist_name: "Artist" });
  return db;
}
test("Tidal playlist links are validated and listed as web-player links", async () => {
  const { tidalPlaylistId } = await import("./web-tracker.server");
  assert.equal(tidalPlaylistId(`https://tidal.com/browse/playlist/${tidalId}`), tidalId);
  assert.equal(tidalPlaylistId(`https://listen.tidal.com/playlist/${tidalId}`), tidalId);
  assert.equal(tidalPlaylistId(`https://evil.test/playlist/${tidalId}`), null);
  assert.equal(tidalPlaylistId(`https://tidal.com/track/${tidalId}`), null);
  const list = await listTrackerPlaylists(tidalDb().admin, uid);
  assert.equal(list.find((p) => p.platform === "tidal")?.url, `https://tidal.com/playlist/${tidalId}`);
});
test("Tidal credits only its streamed room playlist and rejects altered tickets", async () => {
  const db = tidalDb();
  const play = await startTrackerPlay(db.admin, uid, tidalSong, 1_000_000);
  assert.ok(play.matched);
  if (!play.matched) return;
  assert.equal((await completeTrackerPlay(db.admin, uid, play.ticket, 1_159_000)).reason, "too_early");
  assert.equal((await completeTrackerPlay(db.admin, uid, play.ticket, 1_160_000)).credited, 1);
  assert.deepEqual(db.saved.map((r) => [r.playlist_id, r.source]), [["plTidal", "web_extension:tidal"]]);
  const [v, payload, sig] = play.ticket.split(".");
  const forged = Buffer.from(Buffer.from(payload!, "base64url").toString().replace('"tidal"', '"apple_music"')).toString("base64url");
  assert.equal(verifyPlayTicket(`${v}.${forged}.${sig}`), null);
});
test("Tidal, Apple and Spotify count together but two overlapping Tidal plays cannot", async () => {
  const db = tidalDb();
  const s = await startTrackerPlay(db.admin, uid, { ...appleSong, platform: "spotify", trackId: track, playlistIds: [playlist] }, 1_000_000);
  const a = await startTrackerPlay(db.admin, uid, appleSong, 1_001_000);
  const t = await startTrackerPlay(db.admin, uid, tidalSong, 1_002_000);
  const t2 = await startTrackerPlay(db.admin, uid, tidalSong, 1_003_000);
  assert.ok(s.matched && a.matched && t.matched && t2.matched);
  if (!s.matched || !a.matched || !t.matched || !t2.matched) return;
  for (const p of [s, a, t]) assert.equal((await completeTrackerPlay(db.admin, uid, p.ticket, 1_162_000)).credited, 1);
  assert.equal((await completeTrackerPlay(db.admin, uid, t2.ticket, 1_163_000)).reason, "overlap");
});
test("Tidal shares the hourly cap and respects only Tidal Last.fm sessions", async () => {
  const db = tidalDb();
  db.tables["beta_playlist_tracking_sessions"]!.push({ user_id: uid, playlist_id: "plApple", stopped_at: null });
  const t = await startTrackerPlay(db.admin, uid, tidalSong, 1_000_000);
  assert.ok(t.matched);
  if (!t.matched) return;
  db.tables["beta_stream_points"] = Array.from({ length: 40 }, (_, i) => ({ user_id: uid, source: i % 2 ? "web_extension:tidal" : "web_extension", played_at: new Date(900_000 + i * 1000).toISOString(), play_ends_at: new Date(950_000).toISOString() }));
  assert.equal((await completeTrackerPlay(db.admin, uid, t.ticket, 1_160_000)).reason, "hourly_limit");
  db.tables["beta_stream_points"] = [];
  db.tables["beta_playlist_tracking_sessions"]!.push({ user_id: uid, playlist_id: "plTidal", stopped_at: null });
  assert.equal((await completeTrackerPlay(db.admin, uid, t.ticket, 1_160_000)).reason, "lastfm_running");
});

const youtubeId = "PL_YouTube-1234567890";
const youtubeSong = { ...appleSong, platform: "youtube" as const, playlistIds: [youtubeId] };
function youtubeDb() {
  const db = tidalDb();
  for (const [id, list] of [["plYouTube", youtubeId], ["plYouTubeOther", "PL_Other-1234567890"]]) {
    db.tables["beta_room_playlists"]!.push({ id, room_id: "room1", platform: "youtube", name: "YouTube list", external_url: `https://music.youtube.com/playlist?list=${list}` });
    db.tables["beta_room_tracks"]!.push({ room_id: "room1", playlist_id: id, spotify_track_id: "ext:artist|song", track_name: "Song", artist_name: "Artist" });
  }
  return db;
}
test("YouTube and Music accept only genuine HTTPS playlist links", () => {
  for (const host of ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]) {
    assert.equal(youtubeTrackerPlaylistId(`https://${host}/playlist?list=${youtubeId}`), youtubeId);
    assert.equal(youtubeTrackerPlaylistId(`https://${host}/watch?v=abcdefghijk&list=${youtubeId}`), youtubeId);
  }
  for (const url of [`https://youtube.com.evil.test/playlist?list=${youtubeId}`, `http://www.youtube.com/playlist?list=${youtubeId}`, "https://www.youtube.com/watch?v=abcdefghijk", `https://www.youtube.com/channel?list=${youtubeId}`, `https://www.youtube.com/playlist?list=${youtubeId}&list=other`, "https://www.youtube.com/playlist?list=bad!", "not a url"]) assert.equal(youtubeTrackerPlaylistId(url), null);
});
test("YouTube playlists stay hidden from older extensions until playback support opts in", async () => {
  const db = youtubeDb();
  assert.equal((await listTrackerPlaylists(db.admin, uid)).some((p) => p.platform === "youtube"), false);
  const list = await listTrackerPlaylists(db.admin, uid, true);
  assert.equal(list.find((p) => p.id === youtubeId)?.url, `https://music.youtube.com/playlist?list=${youtubeId}`);
  assert.equal(list.filter((p) => p.platform === "youtube").length, 2);
});
test("YouTube credits only its streamed playlist after 80%, and rejects altered or reused tickets", async () => {
  const db = youtubeDb();
  const play = await startTrackerPlay(db.admin, uid, youtubeSong, 1_000_000);
  assert.ok(play.matched);
  if (!play.matched) return;
  assert.equal(verifyPlayTicket(play.ticket)?.trackId, "ext:artist|song");
  assert.equal((await completeTrackerPlay(db.admin, uid, play.ticket, 1_159_000)).reason, "too_early");
  assert.equal((await completeTrackerPlay(db.admin, uid, play.ticket, 1_160_000)).credited, 1);
  assert.deepEqual(db.saved.map((r) => [r.playlist_id, r.source]), [["plYouTube", "web_extension:youtube"]]);
  assert.equal((await completeTrackerPlay(db.admin, uid, play.ticket, 1_161_000)).credited, 0);
  const [v, payload, sig] = play.ticket.split(".");
  for (const edited of [Buffer.from(payload!, "base64url").toString().replace('"youtube"', '"tidal"'), Buffer.from(payload!, "base64url").toString().replace(youtubeId, "PL_Other-1234567890")]) {
    assert.equal(verifyPlayTicket(`${v}.${Buffer.from(edited).toString("base64url")}.${sig}`), null);
  }
});
test("YouTube counts alongside other services but YouTube and Music cannot overlap", async () => {
  const db = youtubeDb();
  const youtube = await startTrackerPlay(db.admin, uid, youtubeSong, 1_000_000);
  const music = await startTrackerPlay(db.admin, uid, youtubeSong, 1_001_000);
  const tidal = await startTrackerPlay(db.admin, uid, tidalSong, 1_002_000);
  const apple = await startTrackerPlay(db.admin, uid, appleSong, 1_003_000);
  const spotify = await startTrackerPlay(db.admin, uid, { ...appleSong, platform: "spotify", trackId: track, playlistIds: [playlist] }, 1_004_000);
  assert.ok(youtube.matched && music.matched && tidal.matched && apple.matched && spotify.matched);
  if (!youtube.matched || !music.matched || !tidal.matched || !apple.matched || !spotify.matched) return;
  for (const p of [youtube, tidal, apple, spotify]) assert.equal((await completeTrackerPlay(db.admin, uid, p.ticket, 1_164_000)).credited, 1);
  assert.equal((await completeTrackerPlay(db.admin, uid, music.ticket, 1_165_000)).reason, "overlap");
});
test("YouTube and existing services share the hourly cap", async () => {
  for (const cappedPlatform of ["youtube", "apple_music"] as const) {
    const db = youtubeDb();
    db.tables["beta_stream_points"] = Array.from({ length: 40 }, (_, i) => ({ user_id: uid, source: i % 2 ? "web_extension:youtube" : "web_extension", played_at: new Date(900_000 + i * 1000).toISOString() }));
    const p = await startTrackerPlay(db.admin, uid, cappedPlatform === "youtube" ? youtubeSong : appleSong, 1_000_000);
    assert.ok(p.matched);
    if (p.matched) assert.equal((await completeTrackerPlay(db.admin, uid, p.ticket, 1_160_000)).reason, "hourly_limit");
  }
});
test("YouTube respects only its own Last.fm sessions and cannot count unknown playlists or songs", async () => {
  const db = youtubeDb();
  assert.equal((await startTrackerPlay(db.admin, uid, { ...youtubeSong, playlistIds: [] })).reason, "no_playlist");
  assert.equal((await startTrackerPlay(db.admin, uid, { ...youtubeSong, playlistIds: ["PL_NotMine-1234567890"] })).reason, "playlist_not_in_rooms");
  assert.equal((await startTrackerPlay(db.admin, uid, { ...youtubeSong, title: "Unknown song" })).reason, "not_on_playlist");
  db.tables["beta_playlist_tracking_sessions"]!.push({ user_id: uid, playlist_id: "plTidal", stopped_at: null });
  const p = await startTrackerPlay(db.admin, uid, youtubeSong, 1_000_000);
  assert.ok(p.matched);
  if (!p.matched) return;
  assert.equal((await completeTrackerPlay(db.admin, uid, p.ticket, 1_160_000)).credited, 1);
  db.tables["beta_playlist_tracking_sessions"]!.push({ user_id: uid, playlist_id: "plYouTube", stopped_at: null });
  const next = await startTrackerPlay(db.admin, uid, youtubeSong, 1_200_000);
  assert.ok(next.matched);
  if (next.matched) assert.equal((await completeTrackerPlay(db.admin, uid, next.ticket, 1_360_000)).reason, "lastfm_running");
});

test("the Windows Helper is recognised by a tracker key or a desktop key, and by nothing else", async () => {
  const { signDesktopKey } = await import("./curator-desktop.server");
  assert.equal(verifyTrackerCaller(signTrackerKey(uid).key), uid);
  assert.equal(verifyTrackerCaller(signDesktopKey(uid).key), uid);
  assert.equal(verifyTrackerCaller(signDesktopKey(uid, Date.now() - 91 * 86_400_000).key), null);
  assert.equal(verifyTrackerCaller(Buffer.from(`${uid}.${Date.now() + 60_000}.forged`).toString("base64url")), null);
});

test("a desktop player reports only title and artist: the point goes to the picked playlist and only if the song is on it", async () => {
  const { admin, saved } = fakeDb();
  const start = await startTrackerPlay(admin, uid, { title: "Only B", artist: "Artist", trackId: null, durationMs: null, playlistIds: [otherPlaylist] }, 1_000_000);
  assert.equal(start.matched, true);
  if (!start.matched) return;
  // Unknown length needs 2.5 minutes of real time.
  assert.equal((await completeTrackerPlay(admin, uid, start.ticket, 1_000_000 + 149_000)).reason, "too_early");
  assert.equal((await completeTrackerPlay(admin, uid, start.ticket, 1_000_000 + 150_000)).credited, 1);
  assert.deepEqual(saved.map((r) => r.playlist_id), ["plB"]);
  assert.equal((await startTrackerPlay(admin, uid, { title: "Only B", artist: "Artist", trackId: null, durationMs: null, playlistIds: [playlist] })).reason, "not_on_playlist");
});

test("a phone connect code works only for the app that asked, for five minutes", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
  const code = signConnectCode(uid, challenge, 1_000);
  assert.equal(redeemConnectCode(code, verifier, 2_000), uid);
  assert.equal(redeemConnectCode(code, "x".repeat(43), 2_000), null);
  assert.equal(redeemConnectCode(code, verifier, 1_000 + 5 * 60_000), null);
  assert.equal(redeemConnectCode("not-a-code", verifier, 2_000), null);
  assert.equal(verifyTrackerKey(code, 2_000), null);
});
