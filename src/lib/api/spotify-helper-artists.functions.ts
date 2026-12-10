import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseSpotifyRotationSource, parseSpotifyTrackIds, rotationDay } from "./spotify-helper-rotation";

const spotifyPlaylistId = z.string().regex(/^[A-Za-z0-9]{22}$/);

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

async function resetSourcePicks(ownerId: string, sourceId?: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result = await supabaseAdmin.rpc("reset_spotify_helper_rotation", {
    _owner_id: ownerId, _day: rotationDay(), ...(sourceId ? { _source_id: sourceId } : {}),
  });
  if (result.error) throw new Error("Could not refresh today's unconfirmed picks");
}

const MAX_ARTISTS = 25;

export const listRotationArtists = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const res = await supabaseAdmin.from("spotify_helper_rotation_artists")
      .select("artist_id, artist_name, source_type, excluded_playlist_ids").eq("owner_id", context.userId).order("added_at").limit(MAX_ARTISTS);
    if (res.error) throw new Error("Could not load artists");
    return (res.data ?? []).map((artist) => ({
      ...artist, excluded_playlist_ids: stringArray(artist.excluded_playlist_ids),
    }));
  });

export const addRotationArtist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ link: z.string().trim().min(1).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    const source = parseSpotifyRotationSource(data.link);
    if (!source) throw new Error("Paste a Spotify artist or playlist link, or an artist ID");
    const artistId = source.id;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const count = await supabaseAdmin.from("spotify_helper_rotation_artists")
      .select("artist_id", { count: "exact", head: true }).eq("owner_id", context.userId);
    if (count.error) throw new Error("Could not check saved sources");
    const existing = await supabaseAdmin.from("spotify_helper_rotation_artists").select("artist_id").eq("owner_id", context.userId).eq("artist_id", artistId).maybeSingle();
    if (existing.error) throw new Error("Could not check saved source");
    if (!existing.data && (count.count ?? 0) >= MAX_ARTISTS) throw new Error(`Up to ${MAX_ARTISTS} song sources`);
    let name = "";
    const { getBetaAccessToken } = await import("./beta-spotify.server");
    const token = await getBetaAccessToken(context.userId, supabaseAdmin);
    if (!token) throw new Error("Connect Spotify on your profile first");
    const res = await fetch(`https://api.spotify.com/v1/${source.type === "playlist" ? "playlists" : "artists"}/${artistId}${source.type === "playlist" ? "?fields=name" : ""}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404 || res.status === 400) throw new Error("Spotify could not find that source");
    if (res.status === 429) throw new Error("Spotify is busy. Try adding this source again later.");
    if (!res.ok) throw new Error(`Spotify could not read that ${source.type} (${res.status}). Check access or reconnect Spotify.`);
    if (res.ok) {
      const body = (await res.json()) as { name?: unknown };
      if (typeof body.name === "string") name = body.name;
    }
    const ins = await supabaseAdmin.from("spotify_helper_rotation_artists")
      .upsert({ owner_id: context.userId, artist_id: artistId, artist_name: name, source_type: source.type }, { onConflict: "owner_id,artist_id" });
    if (ins.error) throw new Error("Could not save artist");
    await resetSourcePicks(context.userId, artistId);
    return { artist_id: artistId, artist_name: name, source_type: source.type };
  });

export const removeRotationArtist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ artistId: z.string().regex(/^[A-Za-z0-9]{22}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const res = await supabaseAdmin.from("spotify_helper_rotation_artists")
      .delete().eq("owner_id", context.userId).eq("artist_id", data.artistId);
    if (res.error) throw new Error("Could not remove artist");
    await resetSourcePicks(context.userId, data.artistId);
    return { ok: true };
  });

/** Managed Spotify playlists used by the per-source inclusion checklist. */
export const listRotationPlaylists = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadDesktopQueue } = await import("./curator-desktop-queue.server");
    const queue = await loadDesktopQueue(supabaseAdmin, context.userId, false);
    return queue.playlists.map((playlist) => ({
      id: playlist.spotify_playlist_id,
      name: playlist.name,
    }));
  });

export const updateRotationArtistExclusions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    artistId: z.string().regex(/^[A-Za-z0-9]{22}$/),
    excludedPlaylistIds: z.array(spotifyPlaylistId).max(200),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const source = await supabaseAdmin.from("spotify_helper_rotation_artists")
      .select("artist_id").eq("owner_id", context.userId).eq("artist_id", data.artistId).maybeSingle();
    if (source.error || !source.data) throw new Error("Song source not found");
    const { loadDesktopQueue } = await import("./curator-desktop-queue.server");
    const queue = await loadDesktopQueue(supabaseAdmin, context.userId, false);
    const owned = new Set(queue.playlists.map((playlist) => playlist.spotify_playlist_id));
    const excludedPlaylistIds = [...new Set(data.excludedPlaylistIds)];
    if (excludedPlaylistIds.some((id) => !owned.has(id))) throw new Error("A selected playlist is not managed by your account");
    const updated = await supabaseAdmin.from("spotify_helper_rotation_artists")
      .update({ excluded_playlist_ids: excludedPlaylistIds })
      .eq("owner_id", context.userId).eq("artist_id", data.artistId);
    if (updated.error) throw new Error("Could not save playlist choices");
    await resetSourcePicks(context.userId, data.artistId);
    return { artistId: data.artistId, excludedPlaylistIds };
  });

/** Saves songs pasted from the Spotify app as a source — no Spotify API calls. */
export const addPastedSongList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().trim().min(1).max(80), text: z.string().max(400_000), sourceId: spotifyPlaylistId.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const ids = parseSpotifyTrackIds(data.text);
    if (!ids.length) throw new Error("No Spotify song links found. In Spotify, select the songs (Ctrl+A), copy (Ctrl+C) and paste here.");
    if (ids.length > 5000) throw new Error("Up to 5000 songs per list");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Editing targets the saved list by id (so it can be renamed); otherwise the same name replaces a list.
    const lookup = supabaseAdmin.from("spotify_helper_rotation_artists").select("artist_id").eq("owner_id", context.userId).eq("source_type", "pasted");
    const existing = await (data.sourceId ? lookup.eq("artist_id", data.sourceId) : lookup.eq("artist_name", data.name)).maybeSingle();
    if (existing.error) throw new Error("Could not check saved lists");
    if (data.sourceId && !existing.data) throw new Error("That list no longer exists. Save it as a new list.");
    if (!existing.data) {
      const count = await supabaseAdmin.from("spotify_helper_rotation_artists").select("artist_id", { count: "exact", head: true }).eq("owner_id", context.userId);
      if (count.error) throw new Error("Could not check saved sources");
      if ((count.count ?? 0) >= MAX_ARTISTS) throw new Error(`Up to ${MAX_ARTISTS} song sources`);
    }
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const sourceId = existing.data?.artist_id ?? Array.from(crypto.getRandomValues(new Uint8Array(22)), (b) => alphabet[b % alphabet.length]).join("");
    // Song names come from songs the site already knows; otherwise a generic label.
    const names = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 500) {
      const known = await supabaseAdmin.from("beta_room_tracks").select("spotify_track_id, track_name, artist_name").in("spotify_track_id", ids.slice(i, i + 500));
      for (const k of known.data ?? []) if (k.track_name) names.set(k.spotify_track_id, k.artist_name ? `${k.track_name} — ${k.artist_name}` : k.track_name);
    }
    const tracks = ids.map((id, n) => ({ id, name: names.get(id) ?? `${data.name} song ${n + 1}` }));
    const src = await supabaseAdmin.from("spotify_helper_rotation_artists")
      .upsert({ owner_id: context.userId, artist_id: sourceId, artist_name: data.name, source_type: "pasted" }, { onConflict: "owner_id,artist_id" });
    if (src.error) throw new Error("Could not save list");
    const cache = await supabaseAdmin.from("spotify_helper_artist_catalog_cache")
      .upsert({ owner_id: context.userId, artist_id: sourceId, source_type: "pasted", album_ids: [], tracks, next_album: 0, complete: true, refreshed_at: new Date().toISOString(), retry_at: null }, { onConflict: "owner_id,artist_id" });
    if (cache.error) throw new Error("Could not save list songs");
    await resetSourcePicks(context.userId, sourceId);
    return { name: data.name, count: ids.length, replaced: !!existing.data };
  });

/** The saved links of one of the caller's pasted lists, for editing. */
export const getPastedSongList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ artistId: spotifyPlaylistId }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const source = await supabaseAdmin.from("spotify_helper_rotation_artists").select("artist_name")
      .eq("owner_id", context.userId).eq("artist_id", data.artistId).eq("source_type", "pasted").maybeSingle();
    if (source.error || !source.data) throw new Error("Could not load that list");
    const cache = await supabaseAdmin.from("spotify_helper_artist_catalog_cache").select("tracks")
      .eq("owner_id", context.userId).eq("artist_id", data.artistId).maybeSingle();
    if (cache.error) throw new Error("Could not load that list");
    const ids = stringArray((Array.isArray(cache.data?.tracks) ? cache.data.tracks : [])
      .map((t) => (t && typeof t === "object" && !Array.isArray(t) ? (t as Record<string, unknown>)["id"] : null)));
    return { artistId: data.artistId, name: source.data.artist_name ?? "", text: ids.map((id) => `https://open.spotify.com/track/${id}`).join("\n") };
  });

/** Today's daily artist picks, same as the Windows Helper will load. */
export const getTodayRotationPicks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadDesktopQueue } = await import("./curator-desktop-queue.server");
    try {
      const q = await loadDesktopQueue(supabaseAdmin, context.userId, true);
      const picks = q.playlists.flatMap((p) => p.tracks
        .filter((t) => t.name.startsWith("Daily artist track: "))
        .map((t) => ({ id: t.id, playlist: p.name, track: t.name.slice("Daily artist track: ".length), uri: t.uri })));
      return { playlistCount: q.playlists.length, picks, error: null as string | null };
    } catch (e) {
      console.error("Daily rotation preview failed", e);
      return { playlistCount: 0, picks: [], error: e instanceof Error ? e.message : "Could not load today's picks" };
    }
  });
