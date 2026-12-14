import { createHmac, timingSafeEqual } from "node:crypto";
import { matchTrack } from "./lastfm.server";

// Web Player Tracker: a browser extension reports what the Spotify web player is playing.
// Reports come from the member's own browser, so the server decides everything that
// matters: which song counts, how long it must have played in real time, and that plays
// never overlap. The key only identifies the member; it grants nothing else.
const KEY_DAYS = 365;
export const WEB_TRACKER_SOURCE = "web_extension";
export const MAX_PLAYS_PER_HOUR = 40;
const TICKET_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;

const secret = () => {
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!key) throw new Error("Tracker keys are unavailable");
  return key;
};
const sign = (scope: string, payload: string) =>
  createHmac("sha256", secret()).update(`${scope}.${payload}`).digest("hex");
const sameSig = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function signTrackerKey(userId: string, nowMs = Date.now()): { key: string; expiresAt: string } {
  const exp = nowMs + KEY_DAYS * 86_400_000;
  const payload = `${userId}.${exp}`;
  return {
    key: Buffer.from(`${payload}.${sign("webtracker", payload)}`).toString("base64url"),
    expiresAt: new Date(exp).toISOString(),
  };
}

/** Returns the member id if the key is genuine and not expired. */
export function verifyTrackerKey(key: string, nowMs = Date.now()): string | null {
  try {
    const parts = Buffer.from(key, "base64url").toString().split(".");
    if (parts.length !== 3) return null;
    const [u, expStr, sig] = parts as [string, string, string];
    if (!/^[0-9a-f-]{36}$/i.test(u)) return null;
    if (!sameSig(sig, sign("webtracker", `${u}.${expStr}`))) return null;
    const exp = Number(expStr);
    return Number.isFinite(exp) && exp > nowMs ? u : null;
  } catch {
    return null;
  }
}

/**
 * How long a song must play before it counts: half the song, never less than
 * 30 seconds and never more than 4 minutes. An unknown length needs 2 minutes.
 */
export function requiredListenMs(durationMs: number | null | undefined): number {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) return 120_000;
  return Math.min(240_000, Math.max(30_000, Math.round(durationMs / 2)));
}

export type PlayTicket = { userId: string; trackId: string; startMs: number; requiredMs: number };

export function signPlayTicket(t: PlayTicket): string {
  const payload = `${t.userId}.${t.trackId}.${t.startMs}.${t.requiredMs}`;
  return Buffer.from(`${payload}.${sign("webtracker-play", payload)}`).toString("base64url");
}

export function verifyPlayTicket(ticket: string): PlayTicket | null {
  try {
    const parts = Buffer.from(ticket, "base64url").toString().split(".");
    if (parts.length !== 5) return null;
    const [userId, trackId, start, required, sig] = parts as [string, string, string, string, string];
    if (!sameSig(sig, sign("webtracker-play", `${userId}.${trackId}.${start}.${required}`))) return null;
    const startMs = Number(start);
    const requiredMs = Number(required);
    if (!SPOTIFY_ID.test(trackId) || !Number.isFinite(startMs) || !Number.isFinite(requiredMs)) return null;
    return { userId, trackId, startMs, requiredMs };
  } catch {
    return null;
  }
}

/** A ticket can be redeemed only after its listening time has really passed, and not hours later. */
export function ticketState(t: PlayTicket, nowMs: number): { ok: true } | { ok: false; waitMs: number } | { ok: false; expired: true } {
  const elapsed = nowMs - t.startMs;
  if (elapsed > TICKET_MAX_AGE_MS) return { ok: false, expired: true };
  if (elapsed < t.requiredMs) return { ok: false, waitMs: t.requiredMs - elapsed };
  return { ok: true };
}

async function memberRoomIds(admin: any, userId: string): Promise<string[]> {
  const [{ data: joined }, { data: owned }] = await Promise.all([
    admin.from("beta_room_members").select("room_id").eq("user_id", userId).limit(500),
    admin.from("beta_rooms").select("id").eq("owner_id", userId).limit(500),
  ]);
  return [
    ...new Set<string>([
      ...(joined ?? []).map((r: any) => r.room_id as string),
      ...(owned ?? []).map((r: any) => r.id as string),
    ]),
  ];
}

const likeExact = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

export type TrackerSong = { title: string; artist: string; trackId: string | null; durationMs: number | null };

/** Called when a song starts in the web player. Hands back a ticket only for a song on one of the member's room playlists. */
export async function startTrackerPlay(admin: any, userId: string, song: TrackerSong, nowMs = Date.now()) {
  const rooms = await memberRoomIds(admin, userId);
  if (rooms.length === 0) return { matched: false as const, reason: "no_rooms" as const };

  let trackId: string | null = null;
  if (song.trackId && SPOTIFY_ID.test(song.trackId)) {
    const { data } = await admin
      .from("beta_room_tracks")
      .select("spotify_track_id")
      .in("room_id", rooms)
      .eq("spotify_track_id", song.trackId)
      .limit(1);
    if (data?.length) trackId = song.trackId;
  }
  if (!trackId && song.title) {
    const { data } = await admin
      .from("beta_room_tracks")
      .select("spotify_track_id, track_name, artist_name")
      .in("room_id", rooms)
      .ilike("track_name", likeExact(song.title))
      .limit(50);
    const hit = (data ?? []).find(
      (t: any) =>
        SPOTIFY_ID.test(t.spotify_track_id ?? "") &&
        matchTrack(song.title, song.artist, t.track_name ?? "", t.artist_name ?? ""),
    );
    if (hit) trackId = hit.spotify_track_id as string;
  }
  if (!trackId) return { matched: false as const, reason: "not_on_playlist" as const };

  const requiredMs = requiredListenMs(song.durationMs);
  return {
    matched: true as const,
    requiredMs,
    ticket: signPlayTicket({ userId, trackId, startMs: nowMs, requiredMs }),
  };
}

/** Called once the song has played long enough. Awards one point per room that tracks the song. */
export async function completeTrackerPlay(admin: any, userId: string, ticketText: string, nowMs = Date.now()) {
  const ticket = verifyPlayTicket(ticketText);
  if (!ticket || ticket.userId !== userId) return { credited: 0, reason: "bad_ticket" as const };
  const state = ticketState(ticket, nowMs);
  if (!state.ok) {
    return "waitMs" in state
      ? { credited: 0, reason: "too_early" as const, waitMs: state.waitMs }
      : { credited: 0, reason: "expired" as const };
  }
  const startIso = new Date(ticket.startMs).toISOString();

  const [{ data: overlap }, { data: recent }, { data: lastfmSession }] = await Promise.all([
    // One song at a time: an earlier counted play must have ended before this one began.
    admin
      .from("beta_stream_points")
      .select("id")
      .eq("user_id", userId)
      .eq("source", WEB_TRACKER_SOURCE)
      .gt("play_ends_at", startIso)
      .neq("played_at", startIso)
      .limit(1),
    admin
      .from("beta_stream_points")
      .select("played_at")
      .eq("user_id", userId)
      .eq("source", WEB_TRACKER_SOURCE)
      .gte("played_at", new Date(nowMs - 3_600_000).toISOString())
      .limit(1000),
    // While a Last.fm session is running, Last.fm counts the plays; counting here too would double them.
    admin
      .from("beta_playlist_tracking_sessions")
      .select("id")
      .eq("user_id", userId)
      .is("stopped_at", null)
      .limit(1),
  ]);
  if (overlap?.length) return { credited: 0, reason: "overlap" as const };
  if (new Set((recent ?? []).map((r: any) => r.played_at)).size >= MAX_PLAYS_PER_HOUR)
    return { credited: 0, reason: "hourly_limit" as const };
  if (lastfmSession?.length) return { credited: 0, reason: "lastfm_running" as const };

  const rooms = await memberRoomIds(admin, userId);
  if (rooms.length === 0) return { credited: 0, reason: "no_rooms" as const };
  const { data: tracks } = await admin
    .from("beta_room_tracks")
    .select("room_id, playlist_id, track_name, created_at")
    .in("room_id", rooms)
    .eq("spotify_track_id", ticket.trackId)
    .order("created_at", { ascending: true });
  // One playlist per room: the oldest entry wins, as with the room's Spotify sync.
  const byRoom = new Map<string, any>();
  for (const t of tracks ?? []) if (!byRoom.has(t.room_id)) byRoom.set(t.room_id, t);
  if (byRoom.size === 0) return { credited: 0, reason: "not_on_playlist" as const };

  const rows = [...byRoom.values()].map((t) => ({
    room_id: t.room_id,
    user_id: userId,
    playlist_id: t.playlist_id ?? null,
    spotify_track_id: ticket.trackId,
    spotify_track_name: t.track_name ?? null,
    played_at: startIso,
    play_ends_at: new Date(nowMs).toISOString(),
    source: WEB_TRACKER_SOURCE,
  }));
  // The ticket's start time is the play's identity, so redeeming a ticket twice adds nothing.
  const { data: inserted, error } = await admin
    .from("beta_stream_points")
    .upsert(rows, { onConflict: "room_id,user_id,spotify_track_id,played_at", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error("Could not save the play");
  return { credited: inserted?.length ?? 0, reason: null };
}
