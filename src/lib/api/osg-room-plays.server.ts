// Crediting of on-site Orange Sound Guild plays, shared by the web player and the phone app.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const osgIdFrom = (url: string | null) => (url ?? "").match(UUID)?.[0] ?? null;
const keyFor = (artist: string, name: string) =>
  `ext:${artist.toLowerCase()}|${name.toLowerCase()}`.slice(0, 250);

// A song must play for (almost) its full length in real time before it earns a
// point; 30 s is only the floor for files whose length can't be read. A member
// can only earn for one song at a time.
const MIN_PLAY_MS = 30_000;
const LOOKBACK_MS = 4 * 60 * 60 * 1000;
const MAX_TICKET_AGE_MS = 6 * 60 * 60 * 1000;

export async function startOsgPlay(userId: string, trackId: string) {
  if (!UUID.test(trackId)) return { ticket: null as string | null };
  const { signOsgPlayTicket } = await import("./osg-play-ticket.server");
  // Measure (and remember) the song's length now so the finish check is fast.
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getTrackDurationSeconds } = await import("./track-duration.server");
    await getTrackDurationSeconds(supabaseAdmin, trackId);
  } catch {
    /* measured again when the play finishes */
  }
  return { ticket: signOsgPlayTicket(userId, trackId, Date.now()) as string | null };
}

export async function creditOsgPlay(userId: string, trackId: string, ticketText: string) {
  if (!UUID.test(trackId)) return { added: 0 };
  const { verifyOsgPlayTicket } = await import("./osg-play-ticket.server");
  const startedMs = verifyOsgPlayTicket(ticketText, userId, trackId);
  const now = Date.now();
  if (startedMs == null || now - startedMs < MIN_PLAY_MS || now - startedMs > MAX_TICKET_AGE_MS) {
    return { added: 0 };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { getTrackDurationSeconds } = await import("./track-duration.server");
  const { requiredPlayMs, playsOverlap } = await import("@/lib/audio-duration");
  const durationSeconds = await getTrackDurationSeconds(supabaseAdmin, trackId);
  const neededMs = requiredPlayMs(durationSeconds, MIN_PLAY_MS);
  if (now - startedMs < neededMs) return { added: 0, reason: "not_full_play" as const };
  const playEndsMs = startedMs + neededMs;
  const uid = userId;
  const [{ data: mem }, { data: owned }] = await Promise.all([
    supabaseAdmin.from("beta_room_members").select("room_id").eq("user_id", uid),
    supabaseAdmin.from("beta_rooms").select("id").eq("owner_id", uid),
  ]);
  const roomIds = Array.from(
    new Set([...(mem ?? []).map((m) => m.room_id as string), ...(owned ?? []).map((r) => r.id as string)]),
  );
  if (!roomIds.length) return { added: 0 };
  const { data: pls } = await supabaseAdmin
    .from("beta_room_playlists")
    .select("id, room_id, external_url")
    .eq("platform", "osg")
    .in("room_id", roomIds);
  if (!pls?.length) return { added: 0 };
  const { data: hits } = await supabaseAdmin
    .from("playlist_tracks")
    .select("playlist_id")
    .eq("track_id", trackId);
  const containing = new Set((hits ?? []).map((h) => h.playlist_id as string));
  const targets = pls.filter((p) => {
    const id = osgIdFrom(p.external_url as string | null);
    return id && containing.has(id);
  });
  if (!targets.length) return { added: 0 };
  const { data: t } = await supabaseAdmin
    .from("tracks")
    .select("title, profiles(username)")
    .eq("id", trackId)
    .maybeSingle();
  if (!t) return { added: 0 };
  const artist = ((t as any).profiles?.username as string | null) ?? "Artist";
  const key = keyFor(artist, t.title as string);
  // The play time is the ticket's start time, so a reused ticket hits the
  // unique row and never earns twice.
  const playedAt = new Date(startedMs).toISOString();
  // One song at a time: refuse if another credited play ran during this one.
  const { data: recent } = await supabaseAdmin
    .from("beta_stream_points")
    .select("spotify_track_id, played_at, play_ends_at")
    .eq("user_id", uid)
    .eq("source", "osg_player")
    .gt("played_at", new Date(startedMs - LOOKBACK_MS).toISOString())
    .lt("played_at", new Date(playEndsMs).toISOString())
    .limit(500);
  const overlaps = (recent ?? []).some((r) => {
    const s = Date.parse(r.played_at as string);
    if (r.spotify_track_id === key && s === startedMs) return false; // this same play
    const e = r.play_ends_at ? Date.parse(r.play_ends_at as string) : s + MIN_PLAY_MS;
    return playsOverlap(startedMs, playEndsMs, s, e);
  });
  if (overlaps) return { added: 0, reason: "overlap" as const };
  const rows = targets.map((p) => ({
    room_id: p.room_id as string,
    user_id: uid,
    playlist_id: p.id as string,
    spotify_track_id: key,
    spotify_track_name: t.title as string,
    played_at: playedAt,
    play_ends_at: new Date(playEndsMs).toISOString(),
    source: "osg_player",
  }));
  const { error } = await supabaseAdmin
    .from("beta_stream_points")
    .upsert(rows, { onConflict: "room_id,user_id,spotify_track_id,played_at", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return { added: rows.length };
}
