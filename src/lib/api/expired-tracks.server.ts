// Removes songs that have been on a submission playlist longer than its hold days.
// Only runs for playlists where the curator turned "Auto-remove old songs" on, and never
// for team playlists (or OSG Artists playlists), whose member tracks follow the star rules.

type CuratorRow = {
  id: string;
  curator_id: string;
  spotify_playlist_id: string;
  track_hold_days: number | null;
  is_team: boolean | null;
  is_osg: boolean | null;
  auto_remove_expired: boolean | null;
  helper_only?: boolean | null;
};

type BetaRow = {
  id: string;
  room_id: string;
  spotify_playlist_id: string;
  track_hold_days: number | null;
  is_team: boolean | null;
  platform: string | null;
  auto_remove_expired: boolean | null;
  helper_only?: boolean | null;
};

export function canAutoRemoveExpired(row: {
  is_team?: boolean | null;
  is_osg?: boolean | null;
  platform?: string | null;
  helper_only?: boolean | null;
}) {
  // Helper-only playlists belong to someone else's Spotify account: the site never edits them.
  return !row.helper_only && !row.is_team && !row.is_osg && (row.platform ?? "spotify") === "spotify";
}

export async function cleanupCuratorPlaylist(supabaseAdmin: any, row: CuratorRow) {
  if (!row.auto_remove_expired || !canAutoRemoveExpired(row)) return { removed: 0, error: null as string | null };
  const days = Number(row.track_hold_days ?? 30);
  const { getCuratorAccessToken } = await import("./curator-submissions.functions");
  const tok: any = await getCuratorAccessToken(row.curator_id, supabaseAdmin);
  if (!tok?.accessToken) return { removed: 0, error: (tok?.error as string) ?? "no_token" };
  const { removeExpiredSpotifyTracks } = await import("./beta-auto-remove.server");
  return removeExpiredSpotifyTracks(tok.accessToken, row.spotify_playlist_id, days);
}

export async function cleanupBetaPlaylist(supabaseAdmin: any, row: BetaRow, ownerId: string) {
  if (!row.auto_remove_expired || !canAutoRemoveExpired(row)) return { removed: 0, error: null as string | null };
  const days = Number(row.track_hold_days ?? 30);
  const { getBetaAccessToken } = await import("./beta-spotify.server");
  const token = await getBetaAccessToken(ownerId, supabaseAdmin);
  if (!token) return { removed: 0, error: "no_token" };
  const { removeExpiredSpotifyTracks } = await import("./beta-auto-remove.server");
  return removeExpiredSpotifyTracks(token, row.spotify_playlist_id, days);
}

export const CURATOR_EXPIRY_COLUMNS =
  "id, curator_id, spotify_playlist_id, track_hold_days, is_team, is_osg, auto_remove_expired, helper_only";
export const BETA_EXPIRY_COLUMNS =
  "id, room_id, spotify_playlist_id, track_hold_days, is_team, platform, auto_remove_expired, helper_only";

export const HELPER_ONLY_NOTE = "Helper-only playlist: this track is waiting in your Spotify Helper.";

/**
 * Turns "Helper only" on/off for every copy of one Spotify playlist the owner manages
 * (curator playlist and Stream Tracker room playlist), so both lists always agree.
 */
export async function setHelperOnlyForOwner(db: any, ownerId: string, spotifyPlaylistId: string, on: boolean) {
  const patch = on ? { helper_only: true, auto_remove_expired: false } : { helper_only: false };
  const curator = await db.from("curator_playlists").update(patch)
    .eq("curator_id", ownerId).eq("spotify_playlist_id", spotifyPlaylistId);
  if (curator.error) throw new Error(curator.error.message);
  const rooms = await db.from("beta_rooms").select("id").eq("owner_id", ownerId);
  if (rooms.error) throw new Error(rooms.error.message);
  const roomIds = (rooms.data ?? []).map((r: { id: string }) => r.id);
  if (!roomIds.length) return;
  const room = await db.from("beta_room_playlists").update(patch)
    .in("room_id", roomIds).eq("spotify_playlist_id", spotifyPlaylistId).eq("platform", "spotify");
  if (room.error) throw new Error(room.error.message);
}
