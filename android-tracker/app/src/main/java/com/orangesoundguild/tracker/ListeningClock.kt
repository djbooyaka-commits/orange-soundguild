package com.orangesoundguild.tracker

/** Counts only observed forward movement within real elapsed time. Never counts a seek, pause or long unread gap. */
class ListeningClock {
    var listenedMs = 0L
        private set
    private var at: Long? = null
    private var position: Long? = null
    private var wasPlaying = false
    fun reset() { listenedMs = 0; at = null; position = null; wasPlaying = false }
    fun read(now: Long, current: Long, playing: Boolean) {
        val gap = at?.let { now - it } ?: 0
        val movement = position?.let { current - it } ?: 0
        if (playing && wasPlaying && gap in 1..15_000 && movement > 0 && movement <= gap + 1_500) {
            listenedMs += minOf(gap, movement)
        }
        at = now; position = current; wasPlaying = playing
    }
}
