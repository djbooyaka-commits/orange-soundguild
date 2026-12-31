import { teamMemberHasPass, missedDaysCount, paceStart, paceStatus, type PassSchedule } from "../pass-schedule";
import { syncAutoRemovals } from "./beta-auto-remove.server";

export type TeamKind = "room" | "team" | "osg";
const OSG_PERIOD_DAYS = 7;

type TeamPlaylist = { id: string; spotifyPlaylistId: string };
type TeamRoom = {
  kind: TeamKind;
  /** Playlist id, or the curator's id for an OSG Artists room. */
  id: string;
  ownerId: string;
  periodDays: number;
  threshold: number | null;
  schedule: PassSchedule;
  /** Last shared check, or when the schedule was last changed. */
  lastRunAt: string | null;
  playlists: TeamPlaylist[];
};

export async function loadTeamRoom(admin: any, kind: TeamKind, id: string): Promise<TeamRoom | null> {
  if (kind === "room") {
    const { data: pl } = await admin
      .from("beta_room_playlists")
      .select("id, room_id, spotify_playlist_id, platform, is_team, min_period_days, auto_remove_stars, pass_slot_utc, pass_utc_offset, pass_last_run_at")
      .eq("id", id)
      .maybeSingle();
    if (!pl?.is_team) return null;
    const { data: room } = await admin.from("beta_rooms").select("owner_id").eq("id", pl.room_id).maybeSingle();
    if (!room) return null;
    return {
      kind,
      id,
      ownerId: room.owner_id,
      periodDays: pl.min_period_days ?? 7,
      threshold: pl.auto_remove_stars ?? null,
      schedule: { slot: pl.pass_slot_utc ?? null, offset: pl.pass_utc_offset },
      lastRunAt: pl.pass_last_run_at ?? null,
      // Only Spotify playlists can have tracks taken off and put back.
      playlists:
        (pl.platform ?? "spotify") === "spotify" && pl.spotify_playlist_id
          ? [{ id: pl.id, spotifyPlaylistId: pl.spotify_playlist_id }]
          : [],
    };
  }
  let q = admin
    .from("curator_playlists")
    .select("id, curator_id, spotify_playlist_id, min_period_days, auto_remove_stars, pass_slot_utc, pass_utc_offset, pass_last_run_at")
    .order("created_at")
    .order("id");
  q = kind === "osg" ? q.eq("curator_id", id).eq("is_osg", true) : q.eq("id", id);
  const { data: rows } = await q;
  const first = rows?.[0];
  if (!first) return null;
  return {
    kind,
    id,
    ownerId: first.curator_id,
    periodDays: kind === "osg" ? OSG_PERIOD_DAYS : (first.min_period_days ?? 7),
    threshold: rows.find((r: any) => r.auto_remove_stars)?.auto_remove_stars ?? null,
    schedule: { slot: first.pass_slot_utc ?? null, offset: first.pass_utc_offset },
    lastRunAt: first.pass_last_run_at ?? null,
    playlists: rows
      .filter((r: any) => r.spotify_playlist_id)
      .map((r: any) => ({ id: r.id, spotifyPlaylistId: r.spotify_playlist_id })),
  };
}

const removalsTable = (kind: TeamKind) =>
  kind === "room" ? "beta_playlist_auto_removals" : "curator_team_auto_removals";

async function curatorTrackIds(admin: any, room: TeamRoom, uids: string[]) {
  const { parseSpotifyTrackId } = await import("./beta-spotify.server");
  const out = new Map<string, string[]>();
  const add = (uid: string, id: string | null) => {
    if (!id) return;
    const arr = out.get(uid) ?? [];
    if (!arr.includes(id)) arr.push(id);
    out.set(uid, arr);
  };
  if (room.kind === "team") {
    const { data: links } = await admin
      .from("curator_team_member_links")
      .select("user_id, track_urls")
      .eq("playlist_id", room.id)
      .in("user_id", uids);
    for (const l of links ?? []) for (const u of l.track_urls ?? []) add(l.user_id, u ? parseSpotifyTrackId(u) : null);
    return out;
  }
  const [{ data: links }, { data: subs }] = await Promise.all([
    admin.from("osg_artist_follow_links").select("user_id, track_urls").eq("curator_id", room.id).in("user_id", uids),
    admin
      .from("curator_submissions")
      .select("submitter_user_id, spotify_track_id")
      .in("curator_playlist_id", room.playlists.map((p) => p.id))
      .eq("status", "approved")
      .in("submitter_user_id", uids),
  ]);
  for (const l of links ?? []) for (const u of l.track_urls ?? []) add(l.user_id, u ? parseSpotifyTrackId(u) : null);
  for (const s of subs ?? []) add(s.submitter_user_id, s.spotify_track_id ?? null);
  return out;
}

/**
 * Checks every member against their pass, red stars and daily target, and removes or restores
 * their tracks on the room's Spotify playlist(s). Returns who currently has tracks off.
 */
export async function runTeamAutoRemove(admin: any, room: TeamRoom) {
  const pending = new Set<string>();
  const ids = room.playlists.map((p) => p.id);
  if (!ids.length) return { removedUserIds: [] as string[], pendingRestoreUserIds: [] as string[] };
  const table = removalsTable(room.kind);
  try {
    const { data: existing } = await admin.from(table).select("user_id").in("playlist_id", ids).limit(1);
    // Only touch Spotify when the feature is on, or tracks still need restoring.
    if (room.threshold || existing?.length) {
      const { slot } = room.schedule;
      const start = slot === null ? null : paceStart(slot, room.periodDays);
      // Even with scheduling off, OSG's minimum-balance shortcut requires recent listening.
      const streamStart = start ?? (room.kind === "osg" ? Date.now() - room.periodDays * 86_400_000 : null);
      const [members, days] = await Promise.all([
        admin.rpc("team_pass_members", { p_kind: room.kind, p_id: room.id }),
        streamStart === null
          ? { data: [], error: null }
          : admin.rpc("team_day_streams", { p_kind: room.kind, p_id: room.id, p_since: new Date(streamStart).toISOString() }),
      ]);
      if (members.error || days.error) throw members.error ?? days.error;
      const byUser = new Map<string, Map<number, number>>();
      for (const d of days.data ?? []) {
        const m = byUser.get(d.user_id) ?? new Map<number, number>();
        m.set(d.day_index, Number(d.streams));
        byUser.set(d.user_id, m);
      }
      const countMissed = start !== null && missedDaysCount(start, room.periodDays, room.lastRunAt);
      const rows = (members.data ?? []).map((m: any) => {
        const min = Number(m.min_points) || 0;
        const points = Number(m.points) || 0;
        return {
          user_id: m.user_id as string,
          joined_at: m.joined_at as string | null,
          last_deduction_at: m.last_pass_at as string | null,
          passed: teamMemberHasPass({
            kind: room.kind, lastPassAt: m.last_pass_at, periodDays: room.periodDays, slot, points, min,
            recentStreams: Array.from((byUser.get(m.user_id) ?? new Map<number, number>()).values()).reduce((sum, n) => sum + n, 0),
          }),
          pace:
            start === null
              ? undefined
              : {
                  ...paceStatus({
                    points,
                    min,
                    periodDays: room.periodDays,
                    start,
                    joinedAt: m.joined_at,
                    streamsByDay: byUser.get(m.user_id) ?? new Map(),
                  }),
                  ...(countMissed ? {} : { daysUnder: 0 }),
                },
        };
      });
      let accessToken: string | null | undefined;
      if (room.kind !== "room") {
        const { getCuratorAccessToken } = await import("./curator-submissions.functions");
        const tok: any = await getCuratorAccessToken(room.ownerId, admin);
        accessToken = (tok?.accessToken as string) ?? null;
      }
      for (const p of room.playlists) {
        const r = await syncAutoRemovals(admin, {
          playlistId: p.id,
          spotifyPlaylistId: p.spotifyPlaylistId,
          ownerId: room.ownerId,
          threshold: room.threshold,
          periodDays: room.periodDays,
          slot,
          members: rows,
          removalsTable: table,
          accessToken,
          trackIdsByUser: room.kind === "room" ? undefined : (uids) => curatorTrackIds(admin, room, uids),
        });
        for (const uid of r.pendingRestore) pending.add(uid);
      }
    }
  } catch (e) {
    console.error("Team auto-remove sync failed", room.kind, room.id, e);
  }
  const { data: removed } = await admin.from(table).select("user_id").in("playlist_id", ids);
  return {
    removedUserIds: Array.from(new Set((removed ?? []).map((r: any) => r.user_id as string))) as string[],
    pendingRestoreUserIds: Array.from(pending),
  };
}

/** Rooms with auto-remove on whose daily check hour ended in the last hour. */
export async function runDueDailyChecks(admin: any, now = Date.now()) {
  const hour = new Date(now).getUTCHours();
  const [{ data: rooms }, { data: curators }] = await Promise.all([
    admin
      .from("beta_room_playlists")
      .select("id, pass_slot_utc")
      .eq("is_team", true)
      .not("auto_remove_stars", "is", null)
      .not("pass_slot_utc", "is", null),
    admin
      .from("curator_playlists")
      .select("id, curator_id, is_osg, is_team, pass_slot_utc")
      .not("auto_remove_stars", "is", null)
      .not("pass_slot_utc", "is", null),
  ]);
  const due = (slot: number) => (Math.floor(slot / 60) + 1) % 24 === hour;
  const keys = new Set<string>();
  for (const r of rooms ?? []) if (due(r.pass_slot_utc)) keys.add(`room:${r.id}`);
  for (const r of curators ?? [])
    if ((r.is_osg || r.is_team) && due(r.pass_slot_utc)) keys.add(r.is_osg ? `osg:${r.curator_id}` : `team:${r.id}`);
  for (const key of keys) {
    const [kind, id] = key.split(":");
    const room = await loadTeamRoom(admin, kind as TeamKind, id);
    if (room) await runTeamAutoRemove(admin, room);
  }
  return keys.size;
}
