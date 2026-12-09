import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  detectPlaylistPlatform,
  parseTracklist,
  PLATFORM_LABELS,
  type PlaylistPlatform,
} from "@/lib/playlist-platforms";

/**
 * Curator features for the Last.fm stream tracker rooms:
 * playlists, invite link, point economy and track submissions.
 * Kept separate from the live Spotify curator system on purpose.
 */

const SUBMIT_COST = 50;

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function nameFromSlug(url: string): string | null {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    const i = parts.indexOf("playlist");
    const slug = i >= 0 ? parts[i + 1] : null;
    if (!slug || /^[0-9a-f-]{20,}$/i.test(slug) || slug.startsWith("pl.")) return null;
    return decodeURIComponent(slug)
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return null;
  }
}

/** Splits a stored "Artist - Title" name so Last.fm/OSG play matching works. */
function externalTrackNames(full: string | null) {
  const parts = (full ?? "").split(/\s+[-–—]\s+/);
  if (parts.length < 2) return { track_name: full };
  return { artist_name: parts[0].trim(), track_name: parts.slice(1).join(" - ").trim() };
}

/** Best-effort title lookup for non-Spotify playlist links. */
async function fetchExternalPlaylistName(
  platform: PlaylistPlatform,
  url: string,
): Promise<string | null> {
  try {
    if (platform === "youtube") {
      const r = await fetch(
        `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`,
      );
      if (r.ok) {
        const j = (await r.json()) as { title?: string };
        if (j.title) return j.title.slice(0, 120);
      }
      return null;
    }
    const r = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
        Accept: "text/html",
      },
    });
    if (r.ok) {
      const html = (await r.text()).slice(0, 300_000);
      const m =
        html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ??
        html.match(/<title>([^<]+)<\/title>/i);
      if (m) {
        let t = decodeEntities(m[1]).trim();
        t = t.replace(/\s+on Apple Music$/i, "").replace(/\s+on TIDAL$/i, "");
        t = t.replace(/\s+by\s+[^|]+$/i, "").replace(/\s*\|\s*TIDAL$/i, "").trim();
        if (t && !/^(tidal|apple music)$/i.test(t)) return t.slice(0, 120);
      }
    }
  } catch {
    /* fall through */
  }
  return nameFromSlug(url);
}

function parseOsgPlaylistId(url: string): string | null {
  const m = url.match(/\/playlist\/([0-9a-f-]{36})/i);
  return m ? m[1] : null;
}
const DEFAULT_SUBMISSIONS_PER_DAY = 2;

function clampDailyLimit(n: unknown): number {
  const v = Math.round(Number(n) || 0);
  return Math.max(1, Math.min(6, v || DEFAULT_SUBMISSIONS_PER_DAY));
}

async function assertOwner(supabaseAdmin: any, roomId: string, userId: string) {
  const { data: room } = await supabaseAdmin
    .from("beta_rooms")
    .select("id, owner_id, invite_code, name, daily_submission_limit")
    .eq("id", roomId)
    .maybeSingle();
  if (!room || room.owner_id !== userId) throw new Error("Only the room owner can do that");
  return room;
}

async function assertMember(supabaseAdmin: any, roomId: string, userId: string) {
  const { data: room } = await supabaseAdmin
    .from("beta_rooms")
    .select("id, owner_id, invite_code, name, daily_submission_limit")
    .eq("id", roomId)
    .maybeSingle();
  if (!room) throw new Error("Room not found");
  if (room.owner_id === userId) return room;
  const { data: member } = await supabaseAdmin
    .from("beta_room_members")
    .select("id")
    .eq("room_id", roomId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!member) throw new Error("Join this room first");
  return room;
}

/**
 * Points are earned per playlist: a counted play only funds the playlist that
 * contains that track. Submitting spends the points permanently (no refund on
 * reject) for that playlist only.
 */
async function pointsByPlaylist(supabaseAdmin: any, roomId: string, userId: string) {
  // Aggregated server-side: rooms can hold far more than 1000 tracks/plays, and
  // fetching raw rows silently truncated totals (users saw far fewer points
  // than they earned). Unused points expire after 30 days.
  const { data, error } = await supabaseAdmin.rpc("beta_room_points_by_playlist", {
    p_room_id: roomId,
    p_user_id: userId,
  });
  if (error) throw new Error(error.message);

  const rows = ((data ?? []) as Array<{
    playlist_id: string;
    earned: number;
    spent: number;
    adjust: number;
  }>).map((r) => {
    const earned = Number(r.earned ?? 0) + Math.max(0, Number(r.adjust ?? 0));
    const spent = Number(r.spent ?? 0) + Math.abs(Math.min(0, Number(r.adjust ?? 0)));
    return { playlistId: r.playlist_id, earned, spent, available: earned - spent };
  });

  // Each playlist is fully separate: a deficit on one playlist never drains
  // points earned on another. Negative balances simply show as 0.
  for (const r of rows) if (r.available < 0) r.available = 0;
  return rows;
}



async function pointsForPlaylist(
  supabaseAdmin: any,
  roomId: string,
  userId: string,
  playlistId: string,
) {
  const rows = await pointsByPlaylist(supabaseAdmin, roomId, userId);
  return (
    rows.find((r) => r.playlistId === playlistId) ?? {
      playlistId,
      earned: 0,
      spent: 0,
      available: 0,
    }
  );
}


/* ----------------------------- invite link ----------------------------- */

export const getBetaRoomInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string }) => ({ roomId: String(data?.roomId ?? "") }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const room = await assertOwner(supabaseAdmin, data.roomId, context.userId);
    return { code: room.invite_code as string };
  });

export const joinBetaRoomByCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { code: string }) => ({ code: String(data?.code ?? "").trim() }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room } = await supabaseAdmin
      .from("beta_rooms")
      .select("id, owner_id, name")
      .eq("invite_code", data.code)
      .maybeSingle();
    if (!room) throw new Error("That invite link is not valid");
    if (room.owner_id !== context.userId) {
      const { error } = await supabaseAdmin
        .from("beta_room_members")
        .upsert({ room_id: room.id, user_id: context.userId }, { onConflict: "room_id,user_id" });
      if (error) throw new Error(error.message);
    }
    return { roomId: room.id as string, name: room.name as string };
  });

/* ------------------------------ playlists ------------------------------ */

export const listBetaRoomPlaylists = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string }) => ({ roomId: String(data?.roomId ?? "") }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertMember(supabaseAdmin, data.roomId, context.userId);
    const { data: rows } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, spotify_playlist_id, name, image_url, track_hold_days, is_team, created_at, daily_submission_limit, accept_pool_submissions, genre, platform, external_url, auto_remove_expired, helper_only")
      .eq("room_id", data.roomId)
      .order("created_at", { ascending: true });

    // Do not load all track rows to calculate these totals. Database reads are
    // capped at 1,000 rows, which made playlists later in a large room appear
    // to have zero tracks even though their imports completed successfully.
    const countEntries = await Promise.all(
      (rows ?? []).map(async (row: any) => {
        const { count, error } = await supabaseAdmin
          .from("beta_room_tracks")
          .select("id", { count: "exact", head: true })
          .eq("playlist_id", row.id);
        if (error) throw new Error(error.message);
        return [row.id as string, count ?? 0] as const;
      }),
    );
    const counts = new Map<string, number>(countEntries);

    return (rows ?? []).map((r: any) => ({
      id: r.id as string,
      spotifyPlaylistId: r.spotify_playlist_id as string,
      platform: ((r.platform as string) || "spotify") as PlaylistPlatform,
      externalUrl: (r.external_url as string | null) ?? null,
      name: r.name as string,
      imageUrl: (r.image_url as string | null) ?? null,
      holdDays: (r.track_hold_days as number) ?? 30,
      dailyLimit: (r.daily_submission_limit as number | null) ?? null,
      isTeam: Boolean(r.is_team),
      inPool: Boolean(r.accept_pool_submissions),
      genre: (r.genre as string | null) ?? null,
      autoRemoveExpired: Boolean(r.auto_remove_expired),
      helperOnly: Boolean(r.helper_only),
      trackCount: counts.get(r.id) ?? 0,
    }));
  });

export const setBetaPlaylistPool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string; on: boolean }) => ({
    playlistId: String(data?.playlistId ?? ""),
    on: Boolean(data?.on),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, room_id, is_team")
      .eq("id", data.playlistId)
      .maybeSingle();
    if (!pl) throw new Error("Playlist not found");
    await assertOwner(supabaseAdmin, pl.room_id as string, context.userId);
    if (data.on && (pl as any).is_team) throw new Error("Team playlists can't join the Curator Pool");
    await supabaseAdmin
      .from("beta_room_playlists")
      .update({ accept_pool_submissions: data.on } as any)
      .eq("id", pl.id);
    return { ok: true, on: data.on };
  });

export const setBetaPlaylistGenre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string; genre: string }) => ({
    playlistId: String(data?.playlistId ?? ""),
    genre: String(data?.genre ?? "").trim().slice(0, 40),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pl } = await supabaseAdmin.from("beta_room_playlists").select("id, room_id").eq("id", data.playlistId).maybeSingle();
    if (!pl) throw new Error("Playlist not found");
    await assertOwner(supabaseAdmin, pl.room_id as string, context.userId);
    await supabaseAdmin.from("beta_room_playlists").update({ genre: data.genre || null } as any).eq("id", pl.id);
    return { ok: true };
  });

/**
 * Submission to a Last.fm room playlist from the public Curator Playlists page.
 * Uses the artist's free daily pass first; otherwise room members can spend
 * 50 points earned on that playlist.
 */
export async function submitBetaPoolTrack(
  supabaseAdmin: any,
  userSupabase: any,
  userId: string,
  playlistId: string,
  trackId: string,
  trackName: string | null,
  trackUrl?: string,
) {
  const { data: pl } = await supabaseAdmin
    .from("beta_room_playlists")
    .select("id, room_id, name, is_team, track_hold_days, daily_submission_limit, accept_pool_submissions")
    .eq("id", playlistId)
    .maybeSingle();
  if (!pl || !pl.accept_pool_submissions || pl.is_team) throw new Error("Playlist not found");
  const { data: room } = await supabaseAdmin
    .from("beta_rooms")
    .select("id, owner_id, daily_submission_limit")
    .eq("id", pl.room_id)
    .maybeSingle();
  if (!room) throw new Error("Playlist not found");
  if (room.owner_id === userId) throw new Error("You cannot submit to your own playlist");

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: recent } = await supabaseAdmin
    .from("beta_submissions")
    .select("id", { count: "exact", head: true })
    .eq("playlist_id", pl.id)
    .eq("submitter_user_id", userId)
    .gte("created_at", since);
  const dailyLimit = clampDailyLimit(pl.daily_submission_limit ?? room.daily_submission_limit);
  if ((recent ?? 0) >= dailyLimit) {
    throw new Error(`You can submit ${dailyLimit} track${dailyLimit === 1 ? "" : "s"} to "${pl.name}" every 24 hours`);
  }

  const [{ data: onPlaylist }, { data: pendingDup }] = await Promise.all([
    supabaseAdmin.from("beta_room_tracks").select("id").eq("playlist_id", pl.id).eq("spotify_track_id", trackId).limit(1),
    supabaseAdmin.from("beta_submissions").select("id").eq("playlist_id", pl.id).eq("spotify_track_id", trackId).eq("status", "pending").limit(1),
  ]);
  if ((onPlaylist ?? []).length > 0) throw new Error(`That track is already on "${pl.name}" — pick a different track`);
  if ((pendingDup ?? []).length > 0) throw new Error("That track has already been submitted and is waiting for review");

  const holdDays = (pl.track_hold_days as number) ?? 30;
  if (holdDays > 0) {
    const holdSince = new Date(Date.now() - holdDays * 24 * 60 * 60 * 1000).toISOString();
    const { data: held } = await supabaseAdmin
      .from("beta_submissions").select("id")
      .eq("playlist_id", pl.id).eq("spotify_track_id", trackId).eq("status", "approved")
      .gte("created_at", holdSince).limit(1);
    if ((held ?? []).length > 0) throw new Error(`That track was added within the last ${holdDays} days`);
  }

  const { data: pass } = await userSupabase.rpc("artist_daily_pass_available");
  let cost = 0;
  let remaining = 0;
  if (!pass) {
    const { data: member } = await supabaseAdmin
      .from("beta_room_members").select("id").eq("room_id", room.id).eq("user_id", userId).maybeSingle();
    if (!member) throw new Error("Your free pass isn't available right now — Artist passes reset at 00:00 UTC; Pioneer passes need 5 uploaded tracks and reset every 15 days");
    const pts = await pointsForPlaylist(supabaseAdmin, room.id, userId, pl.id);
    if (pts.available < SUBMIT_COST) {
      throw new Error(`Your free daily pass is used. You need ${SUBMIT_COST} points from "${pl.name}" — you have ${pts.available}`);
    }
    cost = SUBMIT_COST;
    remaining = pts.available - SUBMIT_COST;
  }

  const { data: row, error } = await supabaseAdmin
    .from("beta_submissions")
    .insert({
      room_id: room.id,
      playlist_id: pl.id,
      submitter_user_id: userId,
      owner_id: room.owner_id,
      spotify_track_id: trackId,
      spotify_track_url: trackUrl ?? `https://open.spotify.com/track/${trackId}`,
      spotify_track_name: trackName,
      cost_points: cost,
      daily_pass: Boolean(pass),
      via_pool: true,
    } as any)
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const auto = await autoApproveBetaSubmission(
    supabaseAdmin,
    {
      id: row.id as string,
      room_id: room.id as string,
      playlist_id: pl.id as string,
      spotify_track_id: trackId,
      spotify_track_name: trackName,
      spotify_track_url: trackUrl ?? `https://open.spotify.com/track/${trackId}`,
    },
    room.owner_id as string,
  );
  return {
    id: row.id as string,
    cost,
    playlistName: pl.name as string,
    newBalance: remaining,
    approved: auto.approved,
    added: auto.added,
  };
}


export async function importPlaylistTracks(
  supabaseAdmin: any,
  roomId: string,
  playlistRowId: string,
  spotifyPlaylistId: string,
  ownerId: string,
) {
  // Non-Spotify playlists: YouTube, Apple Music and Tidal read the public playlist; others use a pasted tracklist.
  if (spotifyPlaylistId.startsWith("ext-")) {
    const { data: ext } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("platform, external_url")
      .eq("id", playlistRowId)
      .maybeSingle();
    if (ext?.platform === "youtube" && ext.external_url) {
      const { importYoutubePlaylistTracks } = await import("./youtube-playlist.server");
      return importYoutubePlaylistTracks(supabaseAdmin, roomId, playlistRowId, ext.external_url as string);
    }
    if ((ext?.platform === "apple_music" || ext?.platform === "tidal") && ext.external_url) {
      const { importExternalPlaylistTracks } = await import("./external-playlist.server");
      return importExternalPlaylistTracks(supabaseAdmin, roomId, playlistRowId, ext.platform, ext.external_url as string);
    }
    return { imported: 0, name: null };
  }
  const {
    getBetaAccessToken,
    getBetaAppToken,
    fetchBetaPlaylistTracks,
    fetchBetaPlaylistMeta,
    fetchBetaPublicPlaylistMeta,
    fetchBetaPublicPlaylistTracks,
  } = await import("./beta-spotify.server");

  const userToken = await getBetaAccessToken(ownerId, supabaseAdmin);
  const appToken = await getBetaAppToken();
  const candidates = [userToken, appToken].filter(Boolean) as string[];
  if (candidates.length === 0)
    throw new Error("Spotify is not configured — cannot read that playlist");

  let meta: { name: string; imageUrl: string | null } | null = null;
  let tracks: Array<{ id: string; name: string; artist: string }> = [];
  let lastError: string | null = null;

  for (const token of candidates) {
    const m = await fetchBetaPlaylistMeta(token, spotifyPlaylistId);
    if (m && !meta) meta = m;
    const r = await fetchBetaPlaylistTracks(token, spotifyPlaylistId);
    if (r.items.length > 0) {
      tracks = r.items;
      lastError = null;
      break;
    }
    lastError = r.error;
  }

  // Spotify's Web API currently rejects some otherwise-public playlists for both
  // user and app tokens. Its public embed still exposes the playlist's canonical
  // metadata and full track list, so use that read-only source as the fallback.
  if (tracks.length === 0) {
    meta = meta ?? (await fetchBetaPublicPlaylistMeta(spotifyPlaylistId));
    tracks = await fetchBetaPublicPlaylistTracks(spotifyPlaylistId);
    if (tracks.length > 0) lastError = null;
  }

  if (tracks.length === 0) {
    if (lastError === "spotify_403" || lastError === "spotify_401") {
      throw new Error(
        userToken
          ? "Spotify blocked reading that playlist. Reconnect the Spotify account that owns it, then sync again."
          : "Reading playlist tracks needs a connected Spotify account. Connect Spotify (the account that owns the playlist) and sync again.",
      );
    }

    if (lastError) throw new Error(`Spotify could not read that playlist (${lastError}).`);
    if (!meta) throw new Error("Could not read that playlist — make sure it is public");
    throw new Error("That playlist has no playable tracks on Spotify.");
  }

  if (meta) {
    await supabaseAdmin
      .from("beta_room_playlists")
      .update({ name: meta.name, image_url: meta.imageUrl })
      .eq("id", playlistRowId);
  }

  // Replace this playlist's tracked tracks with the current playlist contents.
  // Batched: large playlists (400+ tracks) time out when upserted one row at a time.
  await supabaseAdmin.from("beta_room_tracks").delete().eq("playlist_id", playlistRowId);
  const seen = new Set<string>();
  const rows = tracks
    .filter((t) => {
      if (!t.id || seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    })
    .map((t) => ({
      room_id: roomId,
      playlist_id: playlistRowId,
      spotify_track_id: t.id,
      track_name: t.name,
      artist_name: t.artist,
    }));
  const CHUNK = 200;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error: upErr } = await supabaseAdmin
      .from("beta_room_tracks")
      .upsert(rows.slice(i, i + CHUNK), { onConflict: "room_id,playlist_id,spotify_track_id" });
    if (upErr) throw new Error(upErr.message);
  }
  return { imported: tracks.length, name: meta?.name ?? null };
}

export const addBetaRoomPlaylist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string; url: string }) => ({
    roomId: String(data?.roomId ?? ""),
    url: String(data?.url ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertOwner(supabaseAdmin, data.roomId, context.userId);
    const { parseSpotifyPlaylistId } = await import("./beta-spotify.server");
    const platform = detectPlaylistPlatform(data.url);
    if (!platform)
      throw new Error("Paste a Spotify, YouTube, Tidal, Apple Music or Orange Sound Guild playlist link");
    if (platform !== "spotify") {
      const cleanUrl = data.url.trim();
      const { data: existing } = await supabaseAdmin
        .from("beta_room_playlists")
        .select("id")
        .eq("room_id", data.roomId)
        .eq("external_url", cleanUrl)
        .maybeSingle();
      if (existing) return { ok: true, imported: 0, name: null, platform, id: existing.id as string };
      const osgId = platform === "osg" ? parseOsgPlaylistId(cleanUrl) : null;
      const fetchedName = osgId
        ? (((await supabaseAdmin.from("playlists").select("name").eq("id", osgId).maybeSingle()).data
            ?.name as string | undefined) ?? null)
        : await fetchExternalPlaylistName(platform, cleanUrl);
      const { data: row, error } = await supabaseAdmin
        .from("beta_room_playlists")
        .insert({
          room_id: data.roomId,
          spotify_playlist_id: `ext-${crypto.randomUUID()}`,
          name: fetchedName || `${PLATFORM_LABELS[platform]} playlist`,
          platform,
          external_url: cleanUrl,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      let imported = 0;
      if (osgId) {
        const { data: items } = await supabaseAdmin
          .from("playlist_tracks")
          .select("track_id")
          .eq("playlist_id", osgId);
        const ids = (items ?? []).map((i) => i.track_id as string);
        const { data: trs } = ids.length
          ? await supabaseAdmin.from("tracks").select("title, profiles(username)").in("id", ids)
          : { data: [] };
        const rows = ((trs ?? []) as unknown as Array<{
          title: string;
          profiles: { username: string | null } | null;
        }>)
          .map((t) => {
            const artist = t.profiles?.username ?? "Artist";
            const name = t.title;
            return {
              room_id: data.roomId,
              playlist_id: row.id,
              spotify_track_id: `ext:${artist.toLowerCase()}|${name.toLowerCase()}`.slice(0, 250),
              track_name: name,
              artist_name: artist,
            };
          });
        const uniq = Array.from(new Map(rows.map((r) => [r.spotify_track_id, r])).values());
        if (uniq.length) {
          await supabaseAdmin
            .from("beta_room_tracks")
            .upsert(uniq, { onConflict: "room_id,playlist_id,spotify_track_id" });
          imported = uniq.length;
        }
      }
      if (platform === "youtube") {
        try {
          const { importYoutubePlaylistTracks } = await import("./youtube-playlist.server");
          imported = (await importYoutubePlaylistTracks(supabaseAdmin, data.roomId, row.id as string, cleanUrl))
            .imported;
        } catch (e) {
          console.error("YouTube import on add failed", e); // curator can press Sync tracks later
        }
      }
      if (platform === "apple_music" || platform === "tidal") {
        try {
          const { importExternalPlaylistTracks } = await import("./external-playlist.server");
          imported = (
            await importExternalPlaylistTracks(supabaseAdmin, data.roomId, row.id as string, platform, cleanUrl)
          ).imported;
        } catch (e) {
          console.error(`${platform} import on add failed`, e); // curator can press Sync tracks later
        }
      }
      return { ok: true, imported, name: fetchedName, platform, id: row.id as string };
    }
    const playlistId = parseSpotifyPlaylistId(data.url);
    if (!playlistId) throw new Error("Paste a Spotify playlist link (open.spotify.com/playlist/…)");


    const { data: row, error } = await supabaseAdmin
      .from("beta_room_playlists")
      .upsert(
        { room_id: data.roomId, spotify_playlist_id: playlistId, name: "Playlist" },
        { onConflict: "room_id,spotify_playlist_id" },
      )
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    try {
      const result = await importPlaylistTracks(
        supabaseAdmin,
        data.roomId,
        row.id as string,
        playlistId,
        context.userId,
      );
      return { ok: true, ...result };
    } catch (importError) {
      await supabaseAdmin.from("beta_room_playlists").delete().eq("id", row.id);
      throw importError;
    }
  });

export const syncBetaRoomPlaylist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string }) => ({
    playlistId: String(data?.playlistId ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, room_id, spotify_playlist_id")
      .eq("id", data.playlistId)
      .maybeSingle();
    if (!pl) throw new Error("Playlist not found");
    await assertOwner(supabaseAdmin, pl.room_id as string, context.userId);
    let expiredRemoved = 0;
    try {
      const { BETA_EXPIRY_COLUMNS, cleanupBetaPlaylist } = await import("./expired-tracks.server");
      const { data: row } = await supabaseAdmin
        .from("beta_room_playlists")
        .select(BETA_EXPIRY_COLUMNS)
        .eq("id", pl.id)
        .maybeSingle();
      if (row) expiredRemoved = (await cleanupBetaPlaylist(supabaseAdmin, row as any, context.userId)).removed;
    } catch (e) {
      console.error("Expired-track cleanup failed", pl.id, e);
    }
    const result = await importPlaylistTracks(
      supabaseAdmin,
      pl.room_id as string,
      pl.id as string,
      pl.spotify_playlist_id as string,
      context.userId,
    );
    return { ok: true, ...result, expiredRemoved };
  });

/** Room owner turns "auto-remove songs older than the hold days" on/off (Spotify, non-team playlists only). */
export const setBetaPlaylistAutoRemoveExpired = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string; on: boolean }) => ({
    playlistId: String(data?.playlistId ?? ""),
    on: Boolean(data?.on),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { BETA_EXPIRY_COLUMNS, canAutoRemoveExpired, cleanupBetaPlaylist } = await import(
      "./expired-tracks.server"
    );
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select(BETA_EXPIRY_COLUMNS)
      .eq("id", data.playlistId)
      .maybeSingle();
    if (!pl) throw new Error("Playlist not found");
    await assertOwner(supabaseAdmin, (pl as any).room_id as string, context.userId);
    if (data.on && !canAutoRemoveExpired(pl as any))
      throw new Error("Only Spotify submission playlists (not team) can auto-remove old songs");
    const { error } = await supabaseAdmin
      .from("beta_room_playlists")
      .update({ auto_remove_expired: data.on })
      .eq("id", data.playlistId);
    if (error) throw new Error(error.message);
    if (!data.on) return { on: false, removed: 0, error: null as string | null };
    const r = await cleanupBetaPlaylist(supabaseAdmin, { ...(pl as any), auto_remove_expired: true }, context.userId);
    if (r.removed) {
      await importPlaylistTracks(
        supabaseAdmin,
        (pl as any).room_id,
        (pl as any).id,
        (pl as any).spotify_playlist_id,
        context.userId,
      ).catch(() => {});
    }
    return { on: true, removed: r.removed, error: r.error };
  });

export const setBetaPlaylistTracklist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string; name?: string; text: string }) => ({
    playlistId: String(data?.playlistId ?? ""),
    name: String(data?.name ?? "").trim().slice(0, 120),
    text: String(data?.text ?? "").slice(0, 200_000),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, room_id, spotify_playlist_id")
      .eq("id", data.playlistId)
      .maybeSingle();
    if (!pl) throw new Error("Playlist not found");
    await assertOwner(supabaseAdmin, pl.room_id as string, context.userId);
    if (!String(pl.spotify_playlist_id).startsWith("ext-"))
      throw new Error("Spotify playlists sync automatically — use Sync instead.");
    const tracks = parseTracklist(data.text);
    if (tracks.length === 0) throw new Error('Paste one track per line as "Artist - Song"');
    if (data.name)
      await supabaseAdmin.from("beta_room_playlists").update({ name: data.name }).eq("id", pl.id);
    await supabaseAdmin.from("beta_room_tracks").delete().eq("playlist_id", pl.id);
    const rows = tracks.map((t) => ({
      room_id: pl.room_id,
      playlist_id: pl.id,
      spotify_track_id: `ext:${t.artist.toLowerCase()}|${t.name.toLowerCase()}`.slice(0, 250),
      track_name: t.name,
      artist_name: t.artist,
    }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabaseAdmin
        .from("beta_room_tracks")
        .upsert(rows.slice(i, i + 200), { onConflict: "room_id,playlist_id,spotify_track_id" });
      if (error) throw new Error(error.message);
    }
    return { ok: true, imported: rows.length };
  });

export const removeBetaRoomPlaylist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string }) => ({
    playlistId: String(data?.playlistId ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, room_id")
      .eq("id", data.playlistId)
      .maybeSingle();
    if (!pl) return { ok: true };
    await assertOwner(supabaseAdmin, pl.room_id as string, context.userId);
    await supabaseAdmin.from("beta_room_playlists").delete().eq("id", pl.id);
    return { ok: true };
  });

export const setBetaPlaylistHoldDays = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string; days: number }) => ({
    playlistId: String(data?.playlistId ?? ""),
    days: Math.max(0, Math.min(365, Math.round(Number(data?.days) || 0))),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, room_id")
      .eq("id", data.playlistId)
      .maybeSingle();
    if (!pl) throw new Error("Playlist not found");
    await assertOwner(supabaseAdmin, pl.room_id as string, context.userId);
    await supabaseAdmin
      .from("beta_room_playlists")
      .update({ track_hold_days: data.days })
      .eq("id", pl.id);
    return { ok: true, days: data.days };
  });

export const setBetaPlaylistDailyLimit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string; limit: number }) => ({
    playlistId: String(data?.playlistId ?? ""),
    limit: clampDailyLimit(data?.limit),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, room_id")
      .eq("id", data.playlistId)
      .maybeSingle();
    if (!pl) throw new Error("Playlist not found");
    await assertOwner(supabaseAdmin, pl.room_id as string, context.userId);
    const { error } = await supabaseAdmin
      .from("beta_room_playlists")
      .update({ daily_submission_limit: data.limit } as any)
      .eq("id", pl.id);
    if (error) throw new Error(error.message);
    return { ok: true, limit: data.limit };
  });

export const setBetaPlaylistTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string; isTeam: boolean }) => ({
    playlistId: String(data?.playlistId ?? ""),
    isTeam: Boolean(data?.isTeam),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, room_id")
      .eq("id", data.playlistId)
      .maybeSingle();
    if (!pl) throw new Error("Playlist not found");
    await assertOwner(supabaseAdmin, pl.room_id as string, context.userId);
    await supabaseAdmin
      .from("beta_room_playlists")
      .update({ is_team: data.isTeam })
      .eq("id", pl.id);
    return { ok: true, isTeam: data.isTeam };
  });

export const setBetaRoomDailyLimit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string; limit: number }) => ({
    roomId: String(data?.roomId ?? ""),
    limit: clampDailyLimit(data?.limit),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertOwner(supabaseAdmin, data.roomId, context.userId);
    const { error } = await supabaseAdmin
      .from("beta_rooms")
      .update({ daily_submission_limit: data.limit })
      .eq("id", data.roomId);
    if (error) throw new Error(error.message);
    return { ok: true, limit: data.limit };
  });

/* ------------------------------- points -------------------------------- */

export const getBetaRoomPoints = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string }) => ({ roomId: String(data?.roomId ?? "") }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const room = await assertMember(supabaseAdmin, data.roomId, context.userId);
    const rows = await pointsByPlaylist(supabaseAdmin, data.roomId, context.userId);
    const totals = rows.reduce(
      (acc, r) => ({
        earned: acc.earned + r.earned,
        spent: acc.spent + r.spent,
        available: acc.available + r.available,
      }),
      { earned: 0, spent: 0, available: 0 },
    );
    return {
      ...totals,
      byPlaylist: rows,
      cost: SUBMIT_COST,
      dailyLimit: clampDailyLimit((room as any)?.daily_submission_limit),
    };
  });

/* ----------------------------- submissions ----------------------------- */

export const submitBetaTrack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string; playlistId: string; url: string }) => ({
    roomId: String(data?.roomId ?? ""),
    playlistId: String(data?.playlistId ?? ""),
    url: String(data?.url ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const room = await assertMember(supabaseAdmin, data.roomId, context.userId);
    const { parseSpotifyTrackId, getBetaAppToken, getBetaAccessToken } =
      await import("./beta-spotify.server");

    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, room_id, track_hold_days, name, is_team, daily_submission_limit, platform")
      .eq("id", data.playlistId)
      .eq("room_id", data.roomId)
      .maybeSingle();
    if (!pl) throw new Error("Pick a playlist in this room");

    // Each playlist takes links from its own service (YouTube room → YouTube links, etc.)
    const { trackLinkError, externalTrackKey } = await import("@/lib/playlist-platforms");
    const platform = ((pl as any).platform as string) || "spotify";
    const linkError = trackLinkError(platform, data.url);
    if (linkError) throw new Error(linkError);
    let trackId: string;
    let trackUrl: string;
    let name: string | null = null;
    if (platform === "spotify") {
      const id = parseSpotifyTrackId(data.url);
      if (!id) throw new Error("Paste a Spotify track link (open.spotify.com/track/…)");
      trackId = id;
      trackUrl = `https://open.spotify.com/track/${id}`;
    } else {
      const { resolveExternalTrack } = await import("./external-track.server");
      const t = await resolveExternalTrack(platform, data.url, supabaseAdmin);
      if (!t) throw new Error("Couldn't read that track — check the link");
      trackId = externalTrackKey(t);
      trackUrl = data.url.trim();
      name = t.artist ? `${t.artist} - ${t.name}` : t.name;
    }
    if ((pl as any).is_team) {
      throw new Error(
        `"${pl.name}" is a team playlist — points can't be used to submit to it. Track changes there are handled by the curator.`,
      );
    }

    // Daily limit — per playlist
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count: recent } = await supabaseAdmin
      .from("beta_submissions")
      .select("id", { count: "exact", head: true })
      .eq("room_id", data.roomId)
      .eq("playlist_id", pl.id)
      .eq("submitter_user_id", context.userId)
      .gte("created_at", since);
    const dailyLimit = clampDailyLimit(
      (pl as any).daily_submission_limit ?? (room as any)?.daily_submission_limit,
    );
    if ((recent ?? 0) >= dailyLimit) {
      throw new Error(
        `You can submit ${dailyLimit} track${dailyLimit === 1 ? "" : "s"} to "${pl.name}" every 24 hours`,
      );
    }

    // Reject tracks that are already on the playlist or already waiting for review
    const [{ data: onPlaylist }, { data: pendingDup }] = await Promise.all([
      supabaseAdmin
        .from("beta_room_tracks")
        .select("id")
        .eq("playlist_id", pl.id)
        .eq("spotify_track_id", trackId)
        .limit(1),
      supabaseAdmin
        .from("beta_submissions")
        .select("id")
        .eq("playlist_id", pl.id)
        .eq("spotify_track_id", trackId)
        .eq("status", "pending")
        .limit(1),
    ]);
    if ((onPlaylist ?? []).length > 0) {
      throw new Error(`That track is already on "${pl.name}" — pick a different track`);
    }
    if ((pendingDup ?? []).length > 0) {
      throw new Error("That track has already been submitted and is waiting for review");
    }

    // Hold window — same track can't come back too soon
    const holdDays = (pl.track_hold_days as number) ?? 30;
    if (holdDays > 0) {
      const holdSince = new Date(Date.now() - holdDays * 24 * 60 * 60 * 1000).toISOString();
      const { data: held } = await supabaseAdmin
        .from("beta_submissions")
        .select("id")
        .eq("playlist_id", pl.id)
        .eq("spotify_track_id", trackId)
        .eq("status", "approved")
        .gte("created_at", holdSince)
        .limit(1);
      if ((held ?? []).length > 0) {
        throw new Error(`That track was added within the last ${holdDays} days`);
      }
    }

    // Points — must be earned by streaming this playlist
    const points = await pointsForPlaylist(supabaseAdmin, data.roomId, context.userId, pl.id);
    if (points.available < SUBMIT_COST) {
      throw new Error(
        `You need ${SUBMIT_COST} points earned from "${pl.name}" — you have ${points.available}`,
      );
    }

    // Optional metadata (Spotify only — other services were read above)
    if (platform === "spotify") try {
      const token =
        (await getBetaAccessToken(context.userId, supabaseAdmin)) ?? (await getBetaAppToken());
      if (token) {
        const res = await fetch(`https://api.spotify.com/v1/tracks/${trackId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const t = await res.json();
          const artists = (t.artists ?? []).map((a: any) => a.name).join(", ");
          name = artists ? `${t.name} — ${artists}` : (t.name ?? null);
        }
      }
    } catch {
      /* metadata is optional */
    }

    const { data: row, error } = await supabaseAdmin
      .from("beta_submissions")
      .insert({
        room_id: data.roomId,
        playlist_id: pl.id,
        submitter_user_id: context.userId,
        owner_id: room.owner_id,
        spotify_track_id: trackId,
        spotify_track_url: trackUrl,
        spotify_track_name: name,
        cost_points: SUBMIT_COST,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    const auto = await autoApproveBetaSubmission(
      supabaseAdmin,
      {
        id: row.id as string,
        room_id: data.roomId,
        playlist_id: pl.id as string,
        spotify_track_id: trackId,
        spotify_track_name: name,
        spotify_track_url: trackUrl,
      },
      room.owner_id as string,
    );

    const after = await pointsForPlaylist(supabaseAdmin, data.roomId, context.userId, pl.id);
    return {
      id: row.id as string,
      cost: SUBMIT_COST,
      remaining: after.available,
      name,
      playlistName: pl.name as string,
      approved: auto.approved,
      added: auto.added,
    };
  });

export const listMyBetaSubmissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string }) => ({ roomId: String(data?.roomId ?? "") }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertMember(supabaseAdmin, data.roomId, context.userId);
    const { data: rows } = await supabaseAdmin
      .from("beta_submissions")
      .select(
        "id, playlist_id, spotify_track_id, spotify_track_url, spotify_track_name, cost_points, status, curator_note, created_at, reviewed_at, added_to_spotify",
      )
      .eq("room_id", data.roomId)
      .eq("submitter_user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);

    const playlistIds = Array.from(new Set((rows ?? []).map((row: any) => row.playlist_id)));
    const { data: playlists } = playlistIds.length
      ? await supabaseAdmin.from("beta_room_playlists").select("id, name").in("id", playlistIds)
      : { data: [] as any[] };
    const playlistNames = new Map((playlists ?? []).map((playlist: any) => [playlist.id, playlist.name]));

    // Approved tracks that are not on Spotify yet still look "pending" to the submitter
    return (rows ?? []).map(({ added_to_spotify, ...row }: any) => {
      const waiting = row.status === "approved" && !added_to_spotify;
      return {
        ...row,
        status: waiting ? "pending" : row.status,
        reviewed_at: waiting ? null : row.reviewed_at,
        curator_note: waiting ? null : row.curator_note,
        awaiting_add: waiting,
        playlist_name: playlistNames.get(row.playlist_id) ?? null,
      };
    });
  });

export const cancelBetaSubmission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { submissionId: string }) => ({
    submissionId: String(data?.submissionId ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Only the submitter can cancel, and only while still pending.
    // Deleting the row refunds the points (available = earned - spent).
    const { data: row, error } = await supabaseAdmin
      .from("beta_submissions")
      .delete()
      .eq("id", data.submissionId)
      .eq("submitter_user_id", context.userId)
      .eq("status", "pending")
      .select("id, cost_points")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Submission not found or already reviewed");
    return { refunded: row.cost_points as number };
  });

export const listBetaSubmissionsForOwner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string }) => ({ roomId: String(data?.roomId ?? "") }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertOwner(supabaseAdmin, data.roomId, context.userId);

    // Hide submissions older than 15 days from the queue
    const cutoff = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();
    const { data: rows } = await supabaseAdmin
      .from("beta_submissions")
      .select(
        "id, playlist_id, submitter_user_id, spotify_track_id, spotify_track_url, spotify_track_name, cost_points, status, curator_note, created_at, reviewed_at, added_to_spotify, spotify_error",
      )
      .eq("room_id", data.roomId)
      .gte("created_at", cutoff)
      .order("created_at", { ascending: false })
      .limit(200);

    const ids = Array.from(new Set((rows ?? []).map((r: any) => r.submitter_user_id)));
    const { data: profiles } = ids.length
      ? await supabaseAdmin.from("profiles").select("id, username").in("id", ids)
      : { data: [] as any[] };
    const nameById = new Map((profiles ?? []).map((p: any) => [p.id, p.username]));

    const { data: playlists } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("id, name")
      .eq("room_id", data.roomId);
    const plById = new Map((playlists ?? []).map((p: any) => [p.id, p.name]));

    return (rows ?? []).map((r: any) => ({
      ...r,
      submitter_username: nameById.get(r.submitter_user_id) ?? null,
      playlist_name: plById.get(r.playlist_id) ?? null,
    }));
  });

/** Turns a raw Spotify failure code into a short sentence the curator can act on. */
function describeSpotifyAddError(error?: string | null): string {
  switch (error) {
    case "spotify_429":
      return "Spotify was busy (too many requests). Press Add to Spotify again in a minute.";
    case "spotify_403":
      return "Spotify refused: the connected account cannot edit this playlist.";
    case "spotify_401":
      return "Your Spotify link expired. Reconnect Spotify, then press Add to Spotify.";
    case "spotify_404":
      return "Spotify could not find that playlist or track.";
    default:
      return error
        ? `Spotify rejected the add (${error}). Add the track by hand.`
        : "Spotify rejected the add. Add the track by hand.";
  }
}

type BetaSubmissionRow = {
  id: string;
  room_id: string;
  playlist_id: string;
  spotify_track_id: string;
  spotify_track_name: string | null;
  spotify_track_url: string | null;
};

/**
 * Puts an approved room submission on the curator's real playlist:
 * Spotify via the curator's Spotify login, Orange Sound Guild on-site.
 * YouTube/Tidal/Apple Music can't be written to, so `auto` flags them for a hand add.
 */
async function addBetaSubmissionToPlaylist(
  supabaseAdmin: any,
  sub: BetaSubmissionRow,
  ownerId: string,
  opts: { manual?: boolean; auto?: boolean },
): Promise<{ added: boolean; error: string | null; note: string }> {
  if (opts.manual) return { added: true, error: null, note: "Approved and marked as added to your playlist." };
  const { data: pl } = await supabaseAdmin
    .from("beta_room_playlists")
    .select("platform, external_url, spotify_playlist_id, helper_only")
    .eq("id", sub.playlist_id)
    .maybeSingle();
  const { autoAddTarget, manualAddNote } = await import("@/lib/submission-auto-add");
  const isExternal = String(sub.spotify_track_id).startsWith("ext:");
  const target = autoAddTarget(pl?.platform as string | null);

  if (target === "osg") {
    // Orange Sound Guild playlists live on this site, so add the track for real
    const { addTrackToOsgPlaylist } = await import("./osg-playlist-add.server");
    const res = await addTrackToOsgPlaylist(supabaseAdmin, {
      playlistUrl: (pl?.external_url as string | null) ?? null,
      trackUrl: sub.spotify_track_url,
      curatorId: ownerId,
    });
    if (res.ok) {
      return {
        added: true,
        error: null,
        note: res.already ? "Already on the playlist." : "Added to your Orange Sound Guild playlist.",
      };
    }
    return { added: false, error: res.error, note: `Approved. ${res.error}` };
  }

  if (target === "manual" || isExternal) {
    if (!opts.auto) return { added: true, error: null, note: "Approved and marked as added to your playlist." };
    const note = manualAddNote(pl?.platform as string | null);
    return { added: false, error: note, note };
  }

  if (pl?.helper_only) {
    // Someone else's Spotify playlist: skip Spotify and leave the track for the Spotify Helper.
    const { HELPER_ONLY_NOTE } = await import("./expired-tracks.server");
    return { added: false, error: HELPER_ONLY_NOTE, note: "Approved. Waiting in your Spotify Helper." };
  }

  try {
    const { getBetaAccessToken, betaAddTrackToPlaylist, betaPlaylistContainsTrack } =
      await import("./beta-spotify.server");
    const token = await getBetaAccessToken(ownerId, supabaseAdmin);
    if (!token || !pl?.spotify_playlist_id) {
      const error = "Spotify is not connected, so the track was not added automatically.";
      return { added: false, error, note: "Approved. Connect Spotify to add tracks automatically." };
    }
    const already = await betaPlaylistContainsTrack(
      token,
      pl.spotify_playlist_id as string,
      sub.spotify_track_id,
    );
    if (already) return { added: true, error: null, note: "Already on the playlist." };
    const res = await betaAddTrackToPlaylist(token, pl.spotify_playlist_id as string, sub.spotify_track_id);
    if (res.ok) return { added: true, error: null, note: "Added to your Spotify playlist." };
    const error = describeSpotifyAddError((res as any).error);
    return { added: false, error, note: `Approved. ${error}` };
  } catch {
    const error = "Adding to Spotify failed unexpectedly. Add the track by hand.";
    return { added: false, error, note: `Approved. ${error}` };
  }
}

/** Approves a room submission, adds it to the real playlist and keeps it on the room watch list. */
async function approveBetaSubmissionRow(
  supabaseAdmin: any,
  sub: BetaSubmissionRow,
  ownerId: string,
  opts: { note?: string | null; manual?: boolean; auto?: boolean },
): Promise<{ added: boolean; note: string }> {
  const res = await addBetaSubmissionToPlaylist(supabaseAdmin, sub, ownerId, opts);
  const { error } = await supabaseAdmin
    .from("beta_submissions")
    .update({
      status: "approved",
      curator_note: opts.note || null,
      reviewed_at: new Date().toISOString(),
      added_to_spotify: res.added,
      spotify_error: res.added ? null : res.error,
    })
    .eq("id", sub.id)
    .eq("status", "pending");
  if (error) throw new Error(error.message);
  // Track stays on the watch list so streams keep counting
  const isExternal = String(sub.spotify_track_id).startsWith("ext:");
  await supabaseAdmin.from("beta_room_tracks").upsert(
    {
      room_id: sub.room_id,
      playlist_id: sub.playlist_id,
      spotify_track_id: sub.spotify_track_id,
      ...(isExternal ? externalTrackNames(sub.spotify_track_name) : {}),
    },
    { onConflict: "room_id,playlist_id,spotify_track_id" },
  );
  return { added: res.added, note: res.note };
}

/** Auto-approves a fresh submission; on failure it simply stays pending for the curator. */
async function autoApproveBetaSubmission(
  supabaseAdmin: any,
  sub: BetaSubmissionRow,
  ownerId: string,
): Promise<{ approved: boolean; added: boolean; note: string | null }> {
  try {
    const r = await approveBetaSubmissionRow(supabaseAdmin, sub, ownerId, { auto: true });
    return { approved: true, added: r.added, note: r.note };
  } catch (e) {
    console.error("Auto-approve room submission failed", { id: sub.id, error: (e as Error)?.message });
    return { approved: false, added: false, note: null };
  }
}

export const reviewBetaSubmission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: { submissionId: string; approve: boolean; note?: string; manual?: boolean }) => ({
      submissionId: String(data?.submissionId ?? ""),
      approve: Boolean(data?.approve),
      note: String(data?.note ?? "").slice(0, 500),
      manual: Boolean(data?.manual),
    }),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: sub } = await supabaseAdmin
      .from("beta_submissions")
      .select("id, room_id, playlist_id, spotify_track_id, spotify_track_name, spotify_track_url, status")
      .eq("id", data.submissionId)
      .maybeSingle();
    if (!sub) throw new Error("Submission not found");
    await assertOwner(supabaseAdmin, sub.room_id as string, context.userId);
    if (sub.status !== "pending") throw new Error("That submission was already reviewed");

    if (data.approve) {
      const res = await approveBetaSubmissionRow(supabaseAdmin, sub, context.userId, {
        note: data.note || null,
        manual: data.manual,
      });
      return { ok: true, spotifyNote: res.note };
    }

    const { error } = await supabaseAdmin
      .from("beta_submissions")
      .update({
        status: "rejected",
        curator_note: data.note || null,
        reviewed_at: new Date().toISOString(),
        added_to_spotify: false,
        spotify_error: null,
      })
      .eq("id", sub.id);
    if (error) throw new Error(error.message);
    const spotifyNote: string | null = null;
    return { ok: true, spotifyNote };
  });

/** Re-adds an already approved beta submission to the owner's Spotify playlist. */
export const addBetaSubmissionToSpotify = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { submissionId: string }) => ({
    submissionId: String(data?.submissionId ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: sub } = await supabaseAdmin
      .from("beta_submissions")
      .select("id, room_id, playlist_id, spotify_track_id, status")
      .eq("id", data.submissionId)
      .maybeSingle();
    if (!sub) throw new Error("Submission not found");
    await assertOwner(supabaseAdmin, sub.room_id as string, context.userId);
    if (sub.status !== "approved") throw new Error("Only approved submissions can be added");

    const { getBetaAccessToken, betaAddTrackToPlaylist, betaPlaylistContainsTrack } = await import(
      "./beta-spotify.server"
    );
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("spotify_playlist_id, helper_only")
      .eq("id", sub.playlist_id)
      .maybeSingle();
    if (pl?.helper_only) return { spotifyNote: "Helper-only playlist: add this track with the Spotify Helper." };
    const token = await getBetaAccessToken(context.userId, supabaseAdmin);
    if (!token || !pl) return { spotifyNote: "Connect Spotify to add tracks automatically." };

    const already = await betaPlaylistContainsTrack(
      token,
      pl.spotify_playlist_id as string,
      sub.spotify_track_id as string,
    );
    if (already) {
      await supabaseAdmin
        .from("beta_submissions")
        .update({ added_to_spotify: true, spotify_error: null })
        .eq("id", sub.id);
      return { spotifyNote: "Already on the playlist." };
    }
    const res = await betaAddTrackToPlaylist(
      token,
      pl.spotify_playlist_id as string,
      sub.spotify_track_id as string,
    );
    const failNote = res.ok ? null : describeSpotifyAddError((res as any).error);
    await supabaseAdmin
      .from("beta_submissions")
      .update({ added_to_spotify: res.ok, spotify_error: failNote })
      .eq("id", sub.id);
    if (!res.ok) throw new Error(failNote ?? "Spotify rejected the add");
    return { spotifyNote: "Added to your Spotify playlist." };
  });

/** Marks an approved beta submission as added when the curator added it by hand in Spotify. */
export const markBetaSubmissionAdded = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { submissionId: string }) => ({
    submissionId: String(data?.submissionId ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: sub } = await supabaseAdmin
      .from("beta_submissions")
      .select("id, room_id, status")
      .eq("id", data.submissionId)
      .maybeSingle();
    if (!sub) throw new Error("Submission not found");
    await assertOwner(supabaseAdmin, sub.room_id as string, context.userId);
    if (sub.status !== "approved") throw new Error("Only approved submissions can be marked added");
    const { error } = await supabaseAdmin
      .from("beta_submissions")
      .update({ added_to_spotify: true, spotify_error: null })
      .eq("id", sub.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Whether the signed-in curator has a Spotify account connected for adding tracks. */
export const getBetaSpotifyStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("spotify_connections")
      .select("user_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    return { connected: !!data };
  });

/** Marks every approved-but-not-added submission in a room as added by hand. */
export const markAllBetaSubmissionsAdded = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string }) => ({ roomId: String(data?.roomId ?? "") }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertOwner(supabaseAdmin, data.roomId, context.userId);
    const { data: rows, error } = await supabaseAdmin
      .from("beta_submissions")
      .update({ added_to_spotify: true, spotify_error: null })
      .eq("room_id", data.roomId)
      .eq("status", "approved")
      .eq("added_to_spotify", false)
      .select("id");
    if (error) throw new Error(error.message);
    return { count: rows?.length ?? 0 };
  });

/** Approves every pending submission in a room and marks it added by hand (no Spotify connected). */
export const approveAllPendingBetaSubmissionsAdded = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { roomId: string }) => ({ roomId: String(data?.roomId ?? "") }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertOwner(supabaseAdmin, data.roomId, context.userId);
    const { data: rows, error } = await supabaseAdmin
      .from("beta_submissions")
      .update({
        status: "approved",
        reviewed_at: new Date().toISOString(),
        added_to_spotify: true,
        spotify_error: null,
      })
      .eq("room_id", data.roomId)
      .eq("status", "pending")
      .select("id, room_id, playlist_id, spotify_track_id, spotify_track_name, spotify_track_url");
    if (error) throw new Error(error.message);
    // Orange Sound Guild playlists live on this site, so add those tracks for real
    const plIds = Array.from(new Set((rows ?? []).map((r: any) => r.playlist_id as string)));
    const { data: pls } = plIds.length
      ? await supabaseAdmin.from("beta_room_playlists").select("id, platform, external_url").in("id", plIds)
      : { data: [] as any[] };
    const osgUrl = new Map(
      (pls ?? []).filter((p: any) => p.platform === "osg").map((p: any) => [p.id, p.external_url]),
    );
    if (osgUrl.size) {
      const { addTrackToOsgPlaylist } = await import("./osg-playlist-add.server");
      for (const r of (rows ?? []) as any[]) {
        if (!osgUrl.has(r.playlist_id)) continue;
        await addTrackToOsgPlaylist(supabaseAdmin, {
          playlistUrl: osgUrl.get(r.playlist_id) ?? null,
          trackUrl: r.spotify_track_url,
          curatorId: context.userId,
        });
      }
    }
    const tracks = (rows ?? []).map((r: any) => ({
      room_id: r.room_id,
      playlist_id: r.playlist_id,
      spotify_track_id: r.spotify_track_id,
      ...(String(r.spotify_track_id).startsWith("ext:") ? externalTrackNames(r.spotify_track_name) : {}),
    }));
    // Upsert Spotify and named rows separately so missing name columns never blank existing ones
    for (const group of [
      tracks.filter((t: any) => !("track_name" in t)),
      tracks.filter((t: any) => "track_name" in t),
    ]) {
      if (!group.length) continue;
      await supabaseAdmin
        .from("beta_room_tracks")
        .upsert(group, { onConflict: "room_id,playlist_id,spotify_track_id" });
    }
    return { count: rows?.length ?? 0 };
  });

/** Room owner marks a Spotify playlist "Helper only": the site never adds to or removes from it on Spotify. */
export const setBetaPlaylistHelperOnly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { playlistId: string; on: boolean }) => ({
    playlistId: String(data?.playlistId ?? ""),
    on: Boolean(data?.on),
  }))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { setHelperOnlyForOwner } = await import("./expired-tracks.server");
    const { data: pl } = await supabaseAdmin
      .from("beta_room_playlists")
      .select("room_id, spotify_playlist_id, platform")
      .eq("id", data.playlistId)
      .maybeSingle();
    if (!pl) throw new Error("Playlist not found");
    await assertOwner(supabaseAdmin, pl.room_id as string, context.userId);
    if ((pl.platform ?? "spotify") !== "spotify") throw new Error("Helper only is for Spotify playlists");
    await setHelperOnlyForOwner(supabaseAdmin, context.userId, pl.spotify_playlist_id as string, data.on);
    return { on: data.on };
  });
