import { test } from "node:test";
import assert from "node:assert/strict";
import {
  completeTrackerPlay,
  listTrackerPlaylists,
  requiredListenMs,
  startTrackerPlay,
  signPlayTicket,
  signTrackerKey,
  ticketState,
  verifyPlayTicket,
  verifyTrackerKey,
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
function fakeDb() {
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
  const saved: any[] = [];
  const from = (name: string) => {
    let rows = [...(tables[name] ?? [])];
    const q: any = {
      select: () => q,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      neq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] !== v)), q),
      in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
      is: (c: string, v: unknown) => ((rows = rows.filter((r) => (r[c] ?? null) === v)), q),
      gt: () => ((rows = []), q),
      gte: () => ((rows = []), q),
      ilike: () => q,
      order: () => q,
      limit: () => q,
      upsert: (r: any[]) => {
        saved.push(...r);
        rows = r.map((_, i) => ({ id: String(i) }));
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
  return { admin: { from, rpc }, saved };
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
