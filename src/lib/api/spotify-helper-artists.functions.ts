import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseSpotifyRotationSource } from "./spotify-helper-rotation";

const MAX_ARTISTS = 25;

export const listRotationArtists = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const res = await supabaseAdmin.from("spotify_helper_rotation_artists")
      .select("artist_id, artist_name, source_type").eq("owner_id", context.userId).order("added_at").limit(MAX_ARTISTS);
    if (res.error) throw new Error("Could not load artists");
    return res.data ?? [];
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
    return { ok: true };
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
