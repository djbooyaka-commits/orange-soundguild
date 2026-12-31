import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type MediaItem = { bucket: "audio" | "covers" | "avatars"; path: string };
// Longer TTL keeps URLs stable so the browser/CDN can cache the media
// instead of re-downloading it on every navigation.
const SIGNED_TTL = 60 * 60 * 24; // 24 hours

/** Signs media that belongs to a visible track or profile; audio only for signed-in members. */
export async function signMediaItems(items: MediaItem[], signedIn: boolean) {
  // Collect distinct paths per bucket and verify they belong to a publicly
  // visible row before signing. This lets anonymous browsing work while
  // preventing arbitrary storage-path signing.
  const audioPaths = new Set<string>();
  const coverPaths = new Set<string>();
  const avatarPaths = new Set<string>();
  for (const { bucket, path } of items) {
    if (path.startsWith("http")) continue;
    if (bucket === "audio") { if (signedIn) audioPaths.add(path); }
    else if (bucket === "covers") coverPaths.add(path);
    else if (bucket === "avatars") avatarPaths.add(path);
  }

  const allowed = { audio: new Set<string>(), covers: new Set<string>(), avatars: new Set<string>() };

  if (audioPaths.size > 0) {
    const { data: rows } = await supabaseAdmin
      .from("tracks")
      .select("audio_url")
      .in("audio_url", Array.from(audioPaths));
    rows?.forEach((r) => r.audio_url && allowed.audio.add(r.audio_url));
  }
  if (coverPaths.size > 0) {
    const { data: rows } = await supabaseAdmin
      .from("tracks")
      .select("cover_art_url")
      .in("cover_art_url", Array.from(coverPaths));
    rows?.forEach((r) => r.cover_art_url && allowed.covers.add(r.cover_art_url));
  }
  if (avatarPaths.size > 0) {
    const { data: rows } = await supabaseAdmin
      .from("profiles")
      .select("avatar_url")
      .in("avatar_url", Array.from(avatarPaths));
    rows?.forEach((r) => r.avatar_url && allowed.avatars.add(r.avatar_url));
  }

  const results = await Promise.all(
    items.map(async ({ bucket, path }) => {
      if (path.startsWith("http")) return { bucket, path, url: path };
      if (!allowed[bucket].has(path)) return { bucket, path, url: null };
      const { data: signed } = await supabaseAdmin.storage
        .from(bucket)
        .createSignedUrl(path, SIGNED_TTL);
      return { bucket, path, url: signed?.signedUrl ?? null };
    }),
  );
  return { results };
}
