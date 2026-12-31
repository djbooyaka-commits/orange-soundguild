import { hasPass, noPassStars } from "../pass-schedule.ts";

const DAY = 24 * 60 * 60 * 1000;

/**
 * What should happen to a member's tracks. With a room schedule (`pace` set), being ahead in points
 * keeps tracks on only when supported by current-week listening, and 2 days under the daily target takes them off even during a pass.
 */
export function removalDecision(m: {
  isRemoved: boolean;
  passed: boolean;
  stars: number;
  threshold: number | null;
  pace?: { ahead: boolean; daysUnder: number };
}): "keep" | "remove" | "restore" {
  const safe = !!m.pace?.ahead;
  const behind = !!m.pace && !safe && m.pace.daysUnder >= 2;
  const ok = safe || (m.passed && !behind);
  if (m.isRemoved) return ok || !m.threshold ? "restore" : "keep";
  if (!m.threshold || ok) return "keep";
  return behind || m.stars >= m.threshold ? "remove" : "keep";
}

async function spotifyRemove(token: string, playlistId: string, trackIds: string[]) {
  const res = await fetch(`https://api.spotify.com/v1/playlists/${playlistId}/items`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    // The /items DELETE endpoint requires `items`; `tracks` returns 400 "No uris provided".
    body: JSON.stringify({ items: trackIds.map((id) => ({ uri: `spotify:track:${id}` })) }),
  });
  if (!res.ok) console.error(`Auto-remove DELETE failed [${res.status}]`, await res.text().catch(() => ""));
  return res.ok;
}

/** Removed tracks that still need adding back: skips any already on the playlist (e.g. re-added by hand). */
export function tracksToReAdd(removedIds: string[], onPlaylist: Set<string>): string[] {
  return Array.from(new Set(removedIds)).filter((id) => !onPlaylist.has(id));
}

/** Tracks whose time on the playlist is longer than the hold days. Local files / unknown dates are kept. */
export function expiredTrackIds(
  items: { id: string | null; added_at: string | null }[],
  holdDays: number,
  now = Date.now(),
): string[] {
  if (!holdDays || holdDays < 1) return [];
  const cutoff = now - holdDays * DAY;
  const out = new Set<string>();
  for (const it of items) {
    if (!it.id || !it.added_at) continue;
    const at = new Date(it.added_at).getTime();
    if (isFinite(at) && at < cutoff) out.add(it.id);
  }
  return Array.from(out);
}

/**
 * Removes every track that has been on a (non-team) Spotify playlist longer than its hold days.
 * Only the playlist owner's token can edit it, so a failed read/delete just leaves the playlist alone.
 */
export async function removeExpiredSpotifyTracks(
  token: string,
  spotifyPlaylistId: string,
  holdDays: number,
): Promise<{ removed: number; error: string | null }> {
  if (!holdDays || holdDays < 1) return { removed: 0, error: null };
  const items: { id: string | null; added_at: string | null }[] = [];
  let url: string | null =
    `https://api.spotify.com/v1/playlists/${spotifyPlaylistId}/items?limit=100&additional_types=track`;
  for (let page = 0; page < 100 && url; page++) {
    const res: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return { removed: 0, error: `spotify_${res.status}` };
    const body: any = await res.json();
    for (const it of body.items ?? []) {
      const t = it?.item ?? it?.track;
      if (!t?.id || it?.is_local || (t.type && t.type !== "track")) continue;
      items.push({ id: t.id as string, added_at: (it.added_at as string | null) ?? null });
    }
    url = body.next ?? null;
  }
  const expired = expiredTrackIds(items, holdDays);
  let removed = 0;
  for (let i = 0; i < expired.length; i += 100) {
    const batch = expired.slice(i, i + 100);
    if (!(await spotifyRemove(token, spotifyPlaylistId, batch))) {
      return { removed, error: "spotify_delete_failed" };
    }
    removed += batch.length;
  }
  return { removed, error: null };
}

async function spotifyAdd(token: string, playlistId: string, trackIds: string[]) {
  const res = await fetch(`https://api.spotify.com/v1/playlists/${playlistId}/items`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ uris: trackIds.map((id) => `spotify:track:${id}`) }),
  });
  return res.ok;
}

/**
 * Removes a member's tracks from a team Spotify playlist once their red stars reach the
 * curator's threshold, and puts them back automatically once the member has a pass again.
 * Track links stay saved on OSG; only the Spotify playlist changes.
 */
export async function syncAutoRemovals(
  supabaseAdmin: any,
  opts: {
    playlistId: string;
    spotifyPlaylistId: string;
    ownerId: string;
    threshold: number | null;
    periodDays: number;
    /** `passed` overrides the pass check, e.g. a member who already meets the room minimum. */
    members: { user_id: string; last_deduction_at: string | null; joined_at: string | null; passed?: boolean; pace?: { ahead: boolean; daysUnder: number } }[];
    /** The room's shared check time, so passes end together. */
    slot?: number | null;
    /** Spotify stream tracker team rooms keep their own removal list and member links. */
    removalsTable?: string;
    accessToken?: string | null;
    trackIdsByUser?: (userIds: string[]) => Promise<Map<string, string[]>>;
  },
) {
  const table = opts.removalsTable ?? "beta_playlist_auto_removals";
  const { data: existing } = await supabaseAdmin
    .from(table)
    .select("user_id, spotify_track_id")
    .eq("playlist_id", opts.playlistId);
  const removedBy = new Map<string, string[]>();
  for (const r of existing ?? []) {
    const arr = removedBy.get(r.user_id) ?? [];
    arr.push(r.spotify_track_id);
    removedBy.set(r.user_id, arr);
  }

  const toRestore: string[] = [];
  const toRemoveUsers: string[] = [];
  for (const m of opts.members) {
    if (m.user_id === opts.ownerId) continue;
    const action = removalDecision({
      isRemoved: removedBy.has(m.user_id),
      passed: m.passed ?? hasPass(m.last_deduction_at, opts.periodDays, opts.slot ?? null),
      stars: noPassStars(m.last_deduction_at, m.joined_at, opts.periodDays, opts.slot ?? null),
      threshold: opts.threshold,
      pace: m.pace,
    });
    if (action === "restore") toRestore.push(m.user_id);
    else if (action === "remove") toRemoveUsers.push(m.user_id);
  }
  /** Members who have a pass but whose tracks are not confirmed back on the playlist yet. */
  const pendingRestore: string[] = [];
  const result = { pendingRestore };
  if (!toRestore.length && !toRemoveUsers.length) return result;

  const { getBetaAccessToken, fetchBetaPlaylistTracks, parseSpotifyTrackId } = await import(
    "./beta-spotify.server"
  );
  const token =
    opts.accessToken !== undefined ? opts.accessToken : await getBetaAccessToken(opts.ownerId, supabaseAdmin);
  if (!token) {
    pendingRestore.push(...toRestore);
    return result;
  }

  if (toRestore.length) {
    // Check what is on the playlist first so tracks the curator already put back by hand
    // are never added a second time. If the list can't be read reliably, wait for next sync.
    const current = await fetchBetaPlaylistTracks(token, opts.spotifyPlaylistId);
    const onPlaylist = current.error ? null : new Set(current.items.map((t: any) => t.id as string));
    for (const uid of toRestore) {
      if (!onPlaylist) {
        pendingRestore.push(uid);
        continue;
      }
      const ids = tracksToReAdd(removedBy.get(uid) ?? [], onPlaylist);
      if (ids.length && !(await spotifyAdd(token, opts.spotifyPlaylistId, ids))) {
        pendingRestore.push(uid);
        continue;
      }
      for (const id of ids) onPlaylist.add(id);
      await supabaseAdmin
        .from(table)
        .delete()
        .eq("playlist_id", opts.playlistId)
        .eq("user_id", uid);
    }
  }

  if (!toRemoveUsers.length) return result;
  if (opts.trackIdsByUser) {
    const [byUser, current] = await Promise.all([
      opts.trackIdsByUser(toRemoveUsers),
      fetchBetaPlaylistTracks(token, opts.spotifyPlaylistId),
    ]);
    const onPl = new Set(current.items.map((t: any) => t.id as string));
    for (const uid of toRemoveUsers) {
      const list = (byUser.get(uid) ?? []).filter((id) => onPl.has(id));
      if (!list.length || !(await spotifyRemove(token, opts.spotifyPlaylistId, list))) continue;
      await supabaseAdmin
        .from(table)
        .upsert(
          list.map((id) => ({ playlist_id: opts.playlistId, user_id: uid, spotify_track_id: id })),
          { onConflict: "playlist_id,user_id,spotify_track_id", ignoreDuplicates: true },
        );
    }
    return result;
  }
  const [{ data: links }, { data: subs }, current] = await Promise.all([
    supabaseAdmin
      .from("beta_playlist_member_links")
      .select("user_id, track_url, track2_url, track3_url, track4_url, track5_url")
      .eq("playlist_id", opts.playlistId)
      .in("user_id", toRemoveUsers),
    supabaseAdmin
      .from("beta_submissions")
      .select("submitter_user_id, spotify_track_id")
      .eq("playlist_id", opts.playlistId)
      .eq("status", "approved")
      .in("submitter_user_id", toRemoveUsers),
    fetchBetaPlaylistTracks(token, opts.spotifyPlaylistId),
  ]);
  const onPlaylist = new Set(current.items.map((t: any) => t.id as string));
  for (const uid of toRemoveUsers) {
    const ids = new Set<string>();
    for (const l of (links ?? []).filter((l: any) => l.user_id === uid)) {
      for (const u of [l.track_url, l.track2_url, l.track3_url, l.track4_url, l.track5_url]) {
        const id = u ? parseSpotifyTrackId(u) : null;
        if (id) ids.add(id);
      }
    }
    for (const s of (subs ?? []).filter((s: any) => s.submitter_user_id === uid))
      if (s.spotify_track_id) ids.add(s.spotify_track_id);
    const list = Array.from(ids).filter((id) => onPlaylist.has(id));
    if (!list.length) continue;
    if (!(await spotifyRemove(token, opts.spotifyPlaylistId, list))) continue;
    await supabaseAdmin
      .from(table)
      .upsert(
        list.map((id) => ({ playlist_id: opts.playlistId, user_id: uid, spotify_track_id: id })),
        { onConflict: "playlist_id,user_id,spotify_track_id", ignoreDuplicates: true },
      );
  }
  return result;
}
