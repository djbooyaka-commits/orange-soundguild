/** Older trackers cannot tell which playlist is playing, so they no longer earn points. */
export const WEB_TRACKER_MIN_VERSION = [1, 2, 0] as const;

/** Keep this in step with extension/web-tracker/manifest.json. */
export const WEB_TRACKER_LATEST_VERSION = [1, 6, 3] as const;

export function isVersionBelow(version: string | null, required: readonly number[]) {
  const parts = (version ?? "0").split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < required.length; i++) {
    const have = parts[i] ?? 0;
    const need = required[i] ?? 0;
    if (have !== need) return have < need;
  }
  return false;
}

export function roomSupportsWebTracker(
  playlists: ReadonlyArray<{ platform?: string; spotifyPlaylistId: string }>,
) {
  return playlists.some((playlist) => {
    const platform = playlist.platform ?? "spotify";
    if (platform === "apple_music" || platform === "tidal" || platform === "youtube") return true;
    return platform === "spotify" && !playlist.spotifyPlaylistId.startsWith("ext-");
  });
}
