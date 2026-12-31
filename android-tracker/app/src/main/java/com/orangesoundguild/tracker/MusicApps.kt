package com.orangesoundguild.tracker

class MusicApp(val platform: String, val label: String, val packageName: String)

/** Names match the services the website reports for each room playlist. */
object MusicApps {
    private val apps = listOf(
        MusicApp("spotify", "Spotify", "com.spotify.music"),
        MusicApp("youtube", "YouTube", "com.google.android.youtube"),
        MusicApp("youtube", "YouTube Music", "com.google.android.apps.youtube.music"),
        MusicApp("tidal", "Tidal", "com.aspiro.tidal"),
        MusicApp("apple_music", "Apple Music", "com.apple.android.music"),
    )

    fun forPlaylist(p: RoomPlaylist): MusicApp? =
        if (p.platform == "youtube" && p.url.startsWith("https://music.youtube.com/")) apps.first { it.label == "YouTube Music" }
        else apps.firstOrNull { it.platform == p.platform }

    fun platformForPackage(packageName: String) = apps.firstOrNull { it.packageName == packageName }?.platform

    fun label(platform: String) = apps.firstOrNull { it.platform == platform }?.label ?: "Music"
}
