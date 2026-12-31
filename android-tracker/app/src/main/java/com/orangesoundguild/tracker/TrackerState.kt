package com.orangesoundguild.tracker

/** Process-local: tracking starts OFF after Android restarts the process. No tickets or playback history on disk. */
object TrackerState {
    @Volatile var enabled = false
        private set
    @Volatile var generation = 0
        private set
    @Volatile var connected = false
    private val selected = mutableMapOf<String, RoomPlaylist>()
    private val statuses = mutableMapOf<String, String>()
    @Synchronized fun choose(p: RoomPlaylist) { generation++; selected[p.platform] = p; statuses[p.platform] = "Ready: ${p.name} · ${p.room}" }
    @Synchronized fun picks() = selected.toMap()
    @Synchronized fun messages() = statuses.toMap()
    @Synchronized fun start() { generation++; enabled = true; statuses.clear() }
    @Synchronized fun stop() { generation++; enabled = false; statuses.clear() }
    @Synchronized fun clear() { stop(); selected.clear() }
    @Synchronized fun report(platform: String, text: String, run: Int) { if (enabled && run == generation) statuses[platform] = text }
}
