import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { matchTrack } from "./lastfm.server";
import { verifyDesktopKey } from "./curator-desktop.server";

// Web Player Tracker: the browser reports Spotify, Apple Music, Tidal or YouTube playback.
// Reports come from the member's own browser, so the server decides everything that
// matters: which song counts, how long it must have played in real time, and that plays
// never overlap. The key only identifies the member; it grants nothing else.
const KEY_DAYS = 365;
export const WEB_TRACKER_SOURCE = "web_extension";
export const MAX_PLAYS_PER_HOUR = 40;
const TICKET_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
export type TrackerPlatform = "spotify" | "apple_music" | "tidal" | "youtube";
const APPLE_ID = /^pl\.[A-Za-z0-9.-]+$/;
const sourceFor = (platform: TrackerPlatform) => platform === "spotify" ? WEB_TRACKER_SOURCE : `web_extension:${platform}`;
export function applePlaylistId(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.hostname !== "music.apple.com") return null;
    const id = u.pathname.split("/").pop() ?? "";
    return u.pathname.includes("/playlist/") && APPLE_ID.test(id) ? id : null;
  } catch { return null; }
}
const TIDAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function tidalPlaylistId(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || !["tidal.com", "www.tidal.com", "listen.tidal.com"].includes(u.hostname)) return null;
    const match = /^\/(?:browse\/)?playlist\/([^/]+)\/?$/.exec(u.pathname);
    return match && TIDAL_ID.test(match[1] ?? "") ? match[1]! : null;
  } catch { return null; }
}
const YOUTUBE_ID = /^[A-Za-z0-9_-]{10,150}$/;
/** Standard YouTube and YouTube Music share playlist IDs and one listening slot. */
export function youtubeTrackerPlaylistId(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || !["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(u.hostname) ||
        !["/playlist", "/watch"].includes(u.pathname) || u.searchParams.getAll("list").length !== 1) return null;
    const id = u.searchParams.get("list") ?? "";
    return YOUTUBE_ID.test(id) ? id : null;
  } catch { return null; }
}
const idPattern = (platform: TrackerPlatform) => platform === "youtube" ? YOUTUBE_ID : platform === "apple_music" ? APPLE_ID : platform === "tidal" ? TIDAL_ID : SPOTIFY_ID;
const playlistKey = (p: any) => p.platform === "youtube" ? youtubeTrackerPlaylistId(String(p.external_url ?? "")) : p.platform === "tidal" ? tidalPlaylistId(String(p.external_url ?? "")) : p.platform === "apple_music" ? applePlaylistId(String(p.external_url ?? "")) :
  (!p.platform || p.platform === "spotify") && SPOTIFY_ID.test(String(p.spotify_playlist_id ?? "")) ? String(p.spotify_playlist_id) : null;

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

const CONNECT_CODE_MS = 5 * 60_000;
export const CONNECT_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/** Short code the website hands back to the phone app that opened the Connect page. */
export function signConnectCode(userId: string, challenge: string, nowMs = Date.now()): string {
  const payload = `${userId}.${nowMs + CONNECT_CODE_MS}.${challenge}`;
  return Buffer.from(`${payload}.${sign("phone-connect", payload)}`).toString("base64url");
}

/** The member id, only for the app holding the secret behind the code's challenge. */
export function redeemConnectCode(code: string, verifier: string, nowMs = Date.now()): string | null {
  const parts = Buffer.from(code, "base64url").toString().split(".");
  if (parts.length !== 4) return null;
  const [userId, exp, challenge, sig] = parts as [string, string, string, string];
  if (!sameSig(sig, sign("phone-connect", `${userId}.${exp}.${challenge}`))) return null;
  if (!(Number(exp) > nowMs)) return null;
  return sameSig(createHash("sha256").update(verifier).digest("base64url"), challenge) ? userId : null;
}

/**
 * The Windows Helper reports desktop players with the member's tracker key, or with the
 * curator desktop key already pasted into it; either only names whose listening it is.
 */
export function verifyTrackerCaller(key: string, nowMs = Date.now()): string | null {
  return verifyTrackerKey(key, nowMs) ?? verifyDesktopKey(key, nowMs);
}

/**
 * How long a song must play before it counts: 80% of the song, never less than
 * 30 seconds. An unknown length needs 2.5 minutes.
 */
export function requiredListenMs(durationMs: number | null | undefined): number {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) return 150_000;
  return Math.max(30_000, Math.round(durationMs * 0.8));
}

/** playlistId is the service id of the playlist the member is streaming; only it can earn the point. */
export type PlayTicket = { userId: string; trackId: string; playlistId: string; startMs: number; requiredMs: number; platform?: TrackerPlatform };

export function signPlayTicket(t: PlayTicket): string {
  if (t.platform && t.platform !== "spotify") {
    const payload = Buffer.from(JSON.stringify(t)).toString("base64url");
    return `v2.${payload}.${sign("webtracker-play-v2", payload)}`;
  }
  const payload = `${t.userId}.${t.trackId}.${t.playlistId}.${t.startMs}.${t.requiredMs}`;
  return Buffer.from(`${payload}.${sign("webtracker-play", payload)}`).toString("base64url");
}

export function verifyPlayTicket(ticket: string): PlayTicket | null {
  try {
    if (ticket.startsWith("v2.")) {
      const [version, payload, sig, extra] = ticket.split(".");
      if (version !== "v2" || !payload || !sig || extra || !sameSig(sig, sign("webtracker-play-v2", payload))) return null;
      const t = JSON.parse(Buffer.from(payload, "base64url").toString()) as PlayTicket;
      if ((!t.platform || !["apple_music", "tidal", "youtube"].includes(t.platform)) || !idPattern(t.platform!).test(t.playlistId) || !t.trackId.startsWith("ext:") ||
          t.trackId.length > 250 || !Number.isFinite(t.startMs) || !Number.isFinite(t.requiredMs)) return null;
      return t;
    }
    const parts = Buffer.from(ticket, "base64url").toString().split(".");
    if (parts.length !== 6) return null;
    const [userId, trackId, playlistId, start, required, sig] = parts as [string, string, string, string, string, string];
    if (!sameSig(sig, sign("webtracker-play", `${userId}.${trackId}.${playlistId}.${start}.${required}`))) return null;
    const startMs = Number(start);
    const requiredMs = Number(required);
    if (!SPOTIFY_ID.test(trackId) || !SPOTIFY_ID.test(playlistId) || !Number.isFinite(startMs) || !Number.isFinite(requiredMs))
      return null;
    return { userId, trackId, playlistId, startMs, requiredMs };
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

/** The member's room playlists that are this exact Spotify playlist (one row per room that lists it). */
async function streamedRoomPlaylists(admin: any, userId: string, id: string, platform: TrackerPlatform): Promise<{ id: string; room_id: string }[]> {
  const rooms = await memberRoomIds(admin, userId);
  if (!rooms.length) return [];
  const query = admin.from("beta_room_playlists")
    .select("id, room_id, platform, spotify_playlist_id, external_url").in("room_id", rooms);
  const { data, error } = await (platform === "spotify" ? query.eq("spotify_playlist_id", id) : query.eq("platform", platform)).limit(1000);
  if (error) throw new Error("Could not check room playlists");
  return (data ?? []).filter((p: any) => (p.platform ?? "spotify") === platform && playlistKey(p) === id);
}

const likeExact = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

export type TrackerSong = {
  title: string;
  artist: string;
  trackId: string | null;
  durationMs: number | null;
  /**
   * Service ids of the playlists the web player may be playing from, most certain first
   * (what the player shows, then the playlist the member opened from the tracker).
   */
  playlistIds: string[];
  platform?: TrackerPlatform;
};

/** The supported playlists of the member's rooms, with that member's available points on each one. */
export async function listTrackerPlaylists(admin: any, userId: string, youtubeReady = false) {
  const rooms = await memberRoomIds(admin, userId);
  if (rooms.length === 0) return [];
  const [{ data: playlists }, { data: roomRows }] = await Promise.all([
    admin.from("beta_room_playlists").select("id, spotify_playlist_id, name, room_id, platform, external_url").in("room_id", rooms).order("name").limit(1000),
    admin.from("beta_rooms").select("id, name").in("id", rooms).limit(500),
  ]);
  const roomName = new Map<string, string>((roomRows ?? []).map((r: any) => [r.id as string, String(r.name ?? "")]));
  // Only supported web players with a verified service link are listed.
  // Existing extensions cannot read YouTube yet; do not offer untrackable playlists.
  const supportedPlaylists = (playlists ?? []).filter((p: any) => (youtubeReady || p.platform !== "youtube") && playlistKey(p));
  const roomPlaylistIds = [...new Set<string>(supportedPlaylists.map((p: any) => String(p.id)))];
  // One SQL call returns the available balance the room page shows (earned - spent + adjustments) instead of truncating play rows.
  const { data: pointRows, error: pointsError } = roomPlaylistIds.length
    ? await admin.rpc("beta_tracker_playlist_points", { p_user_id: userId, p_playlist_ids: roomPlaylistIds })
    : { data: [], error: null };
  if (pointsError) throw new Error("Could not load playlist points");
  const pointsByRoomPlaylist = new Map<string, number>(
    (pointRows ?? []).map((r: any) => [String(r.playlist_id), Number(r.points) || 0]),
  );
  const pointsByServicePlaylist = new Map<string, number>();
  for (const p of supportedPlaylists) {
    const id = `${p.platform ?? "spotify"}:${playlistKey(p)}`;
    pointsByServicePlaylist.set(
      id,
      (pointsByServicePlaylist.get(id) ?? 0) + (pointsByRoomPlaylist.get(String(p.id)) ?? 0),
    );
  }
  const seen = new Set<string>();
  const out: { id: string; name: string; room: string; points: number; platform: TrackerPlatform; url: string }[] = [];
  for (const p of supportedPlaylists) {
    const id = playlistKey(p)!;
    const key = `${p.platform ?? "spotify"}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id,
      name: String(p.name ?? "").trim() || "Playlist",
      room: roomName.get(p.room_id) ?? "",
      points: pointsByServicePlaylist.get(key) ?? 0,
      platform: p.platform ?? "spotify",
      url: p.platform === "youtube" ? String(p.external_url) : p.platform === "tidal" ? `https://tidal.com/playlist/${id}` : p.platform === "apple_music" ? String(p.external_url) : `https://open.spotify.com/playlist/${id}`,
    });
  }
  return out.sort(
    (a, b) => b.points - a.points || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

async function songOnPlaylists(admin: any, playlistIds: string[], song: TrackerSong): Promise<string | null> {
  if ((song.platform ?? "spotify") === "spotify" && song.trackId && SPOTIFY_ID.test(song.trackId)) {
    const { data } = await admin
      .from("beta_room_tracks")
      .select("spotify_track_id")
      .in("playlist_id", playlistIds)
      .eq("spotify_track_id", song.trackId)
      .limit(1);
    if (data?.length) return song.trackId;
  }
  if (!song.title) return null;
  const { data } = await admin
    .from("beta_room_tracks")
    .select("spotify_track_id, track_name, artist_name")
    .in("playlist_id", playlistIds)
    .ilike("track_name", likeExact(song.title))
    .limit(50);
  const hit = (data ?? []).find(
    (t: any) =>
      ((song.platform ?? "spotify") !== "spotify" ? String(t.spotify_track_id ?? "").startsWith("ext:") : SPOTIFY_ID.test(t.spotify_track_id ?? "")) && matchTrack(song.title, song.artist, t.track_name ?? "", t.artist_name ?? ""),
  );
  return hit ? (hit.spotify_track_id as string) : null;
}

/**
 * Called when a song starts in the web player. Hands back a ticket for one playlist only:
 * the first of the playlists the player may be streaming that is a room playlist holding
 * the song. The same song on any other playlist earns nothing.
 */
export async function startTrackerPlay(admin: any, userId: string, song: TrackerSong, nowMs = Date.now()) {
  const platform = song.platform ?? "spotify";
  const candidates = [...new Set(song.playlistIds.filter((id) => idPattern(platform).test(id)))].slice(0, 6);
  if (candidates.length === 0) return { matched: false as const, reason: "no_playlist" as const };
  const rooms = await memberRoomIds(admin, userId);
  let data: any[] = [];
  if (rooms.length) {
    const query = admin.from("beta_room_playlists")
      .select("id, spotify_playlist_id, name, platform, external_url").in("room_id", rooms);
    const result = await (platform === "spotify" ? query.in("spotify_playlist_id", candidates) : query.eq("platform", platform)).limit(500);
    if (result.error) throw new Error("Could not check room playlists");
    data = result.data ?? [];
  }
  const rows = (data ?? []).filter((p: any) => (p.platform ?? "spotify") === platform && candidates.includes(playlistKey(p) ?? ""));
  if (rows.length === 0) return { matched: false as const, reason: "playlist_not_in_rooms" as const };

  for (const candidate of candidates) {
    const mine = rows.filter((r: any) => playlistKey(r) === candidate);
    if (mine.length === 0) continue;
    const trackId = await songOnPlaylists(
      admin,
      mine.map((r: any) => r.id),
      song,
    );
    if (!trackId) continue;
    const requiredMs = requiredListenMs(song.durationMs);
    return {
      matched: true as const,
      requiredMs,
      playlistId: candidate,
      playlistName: String(mine[0]?.name ?? "").trim(),
      ticket: signPlayTicket({ userId, trackId, playlistId: candidate, startMs: nowMs, requiredMs, platform }),
    };
  }
  return { matched: false as const, reason: "not_on_playlist" as const };
}

/** Called once the song has played long enough. Awards the point to the streamed playlist only. */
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
  const platform = ticket.platform ?? "spotify";
  const source = sourceFor(platform);
  // Only a Last.fm session for this service can conflict with this service's play.
  const rooms = await memberRoomIds(admin, userId);
  const { data: serviceRows } = rooms.length ? await admin.from("beta_room_playlists")
    .select("id, platform").in("room_id", rooms).limit(1000) : { data: [] };
  const servicePlaylistIds = (serviceRows ?? []).filter((p: any) => (p.platform ?? "spotify") === platform).map((p: any) => p.id);


  const [{ data: overlap }, { data: recent }, { data: lastfmSession }] = await Promise.all([
    // One song per service at a time: an earlier counted play must have ended before this one began.
    admin
      .from("beta_stream_points")
      .select("id, played_at, spotify_track_id")
      .eq("user_id", userId)
      .eq("source", source)
      .gt("play_ends_at", startIso)
      .limit(100),
    admin
      .from("beta_stream_points")
      .select("played_at")
      .eq("user_id", userId)
      .in("source", [WEB_TRACKER_SOURCE, sourceFor("apple_music"), sourceFor("tidal"), sourceFor("youtube")])
      .gte("played_at", new Date(nowMs - 3_600_000).toISOString())
      .limit(1000),
    // While a Last.fm session is running, Last.fm counts the plays; counting here too would double them.
    admin
      .from("beta_playlist_tracking_sessions")
      .select("id")
      .eq("user_id", userId)
      .in("playlist_id", servicePlaylistIds)
      .is("stopped_at", null)
      .limit(1),
  ]);
  if ((overlap ?? []).some((r: any) => r.played_at !== startIso || r.spotify_track_id !== ticket.trackId)) return { credited: 0, reason: "overlap" as const };
  if (new Set((recent ?? []).map((r: any) => r.played_at)).size >= MAX_PLAYS_PER_HOUR)
    return { credited: 0, reason: "hourly_limit" as const };
  if (lastfmSession?.length) return { credited: 0, reason: "lastfm_running" as const };

  const playlists = await streamedRoomPlaylists(admin, userId, ticket.playlistId, platform);
  if (playlists.length === 0) return { credited: 0, reason: "playlist_not_in_rooms" as const };
  const { data: tracks } = await admin
    .from("beta_room_tracks")
    .select("room_id, playlist_id, track_name")
    .in(
      "playlist_id",
      playlists.map((p) => p.id),
    )
    .eq("spotify_track_id", ticket.trackId);
  // Only rows of the streamed playlist are read, so the point can land nowhere else.
  const byRoom = new Map<string, any>();
  for (const t of tracks ?? []) if (!byRoom.has(t.room_id)) byRoom.set(t.room_id, t);
  if (byRoom.size === 0) return { credited: 0, reason: "not_on_playlist" as const };

  const rows = [...byRoom.values()].map((t) => ({
    room_id: t.room_id,
    user_id: userId,
    playlist_id: t.playlist_id,
    spotify_track_id: ticket.trackId,
    spotify_track_name: t.track_name ?? null,
    played_at: startIso,
    play_ends_at: new Date(nowMs).toISOString(),
    source,
  }));
  // The ticket's start time is the play's identity, so redeeming a ticket twice adds nothing.
  const { data: inserted, error } = await admin
    .from("beta_stream_points")
    .upsert(rows, { onConflict: "room_id,user_id,spotify_track_id,played_at", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error("Could not save the play");
  return { credited: inserted?.length ?? 0, reason: null };
}
