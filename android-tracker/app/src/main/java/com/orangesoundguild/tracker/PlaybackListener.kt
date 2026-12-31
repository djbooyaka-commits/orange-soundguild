package com.orangesoundguild.tracker

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.ComponentName
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/** Android binds this after explicit notification-access consent. Does not read notification text or send player keys. */
class PlaybackListener : NotificationListenerService() {
    private var worker: ScheduledExecutorService? = null
    private val plays = mutableMapOf<String, Play>()
    private var run = -1
    private class Play(val identity: String, val title: String, val artist: String, val duration: Long) {
        val clock = ListeningClock()
        var ticket: String? = null
        var required = 0L
        var done = false
        var nextRequest = 0L
        var lastPosition = -1L
    }
    override fun onListenerConnected() {
        super.onListenerConnected()
        TrackerState.connected = true
        worker?.shutdownNow()
        worker = Executors.newSingleThreadScheduledExecutor().also {
            it.scheduleWithFixedDelay({ runCatching { tick() }.onFailure {
                val g = TrackerState.generation
                for (p in TrackerState.picks().keys) TrackerState.report(p, "Cannot read playback. Reopen the app and check music access.", g)
            } }, 0, 3, TimeUnit.SECONDS)
        }
    }
    override fun onListenerDisconnected() {
        TrackerState.connected = false; TrackerState.stop(); worker?.shutdownNow(); worker = null
        super.onListenerDisconnected()
    }
    override fun onDestroy() { TrackerState.connected = false; TrackerState.stop(); worker?.shutdownNow(); super.onDestroy() }
    private fun indicator() {
        val nm = getSystemService(NotificationManager::class.java)
        if (!TrackerState.enabled) { nm.cancel(700); return }
        nm.createNotificationChannel(NotificationChannel("stream_tracking", "Stream tracking", NotificationManager.IMPORTANCE_LOW))
        val stop = PendingIntent.getActivity(this, 700, Intent(this, MainActivity::class.java).putExtra("stop_tracking", true), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val show = PendingIntent.getActivity(this, 701, Intent(this, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = Notification.Builder(this, "stream_tracking").setSmallIcon(R.drawable.ic_note)
            .setContentTitle("Orange Sound Guild · tracking ON").setContentText("Checking music in your selected room playlists")
            .setContentIntent(show).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(Notification.Action.Builder(null, "Stop tracking", stop).build()).build()
        runCatching { nm.notify(700, n) }
    }
    private fun valid(g: Int, key: String) = TrackerState.enabled && TrackerState.generation == g && Store(this).key == key
    private fun tick() {
        indicator()
        val g = TrackerState.generation
        if (g != run || !TrackerState.enabled) { plays.clear(); run = g }
        if (!TrackerState.enabled) return
        val key = Store(this).key ?: run { TrackerState.stop(); return }
        val manager = getSystemService(MediaSessionManager::class.java)
        val sessions = manager.getActiveSessions(ComponentName(this, PlaybackListener::class.java))
        val audio = getSystemService(AudioManager::class.java)
        val muted = audio.isStreamMute(AudioManager.STREAM_MUSIC) || audio.getStreamVolume(AudioManager.STREAM_MUSIC) == 0
        for ((platform, playlist) in TrackerState.picks()) {
            if (!valid(g, key)) return
            val label = "${playlist.name} · ${playlist.room}"
            val matching = sessions.filter { MusicApps.platformForPackage(it.packageName) == platform }
            val active = matching.filter { it.playbackState?.state == PlaybackState.STATE_PLAYING }
            // Never guess which of two simultaneous players is heard.
            val session = if (active.size == 1) active.single() else if (active.isEmpty() && matching.size == 1) matching.single() else null
            val state = session?.playbackState
            val meta = session?.metadata
            val title = meta?.getString(MediaMetadata.METADATA_KEY_TITLE)?.trim().orEmpty()
            val artist = meta?.getString(MediaMetadata.METADATA_KEY_ARTIST)?.trim().orEmpty()
            val duration = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
            val now = SystemClock.elapsedRealtime()
            if (state == null || title.isEmpty() || artist.isEmpty() || duration !in 30_000..14_400_000 || state.position < 0) {
                plays.remove(platform)
                TrackerState.report(platform, "$label\nWaiting for readable song details in ${MusicApps.label(platform)}.", g)
                continue
            }
            val identity = "${session.packageName}|$title|$artist|$duration"
            // Project Android's timestamped position to this reading, but never through buffering or pause.
            val playing = state.state == PlaybackState.STATE_PLAYING && state.playbackSpeed in 0.99f..1.01f && !muted
            val pos = if (playing && state.lastPositionUpdateTime > 0) minOf(duration, state.position + maxOf(0, now - state.lastPositionUpdateTime)) else state.position
            var play = plays[platform]
            if (play == null || play.identity != identity || pos < play.lastPosition - 2_000) {
                play = Play(identity, title, artist, duration); plays[platform] = play
            }
            play.lastPosition = pos
            play.clock.read(now, pos, playing)
            if (!playing) {
                TrackerState.report(platform, "$label\n${play.title} — ${play.artist}\n${if (muted) "Music is muted. Turn the volume up to count." else "Paused or buffering — no time counted."}", g)
                continue
            }
            if (play.done) { TrackerState.report(platform, "$label\n${play.title} — ${play.artist}\nPoint credited. Waiting for the next song.", g); continue }
            try {
                if (play.ticket == null && now >= play.nextRequest) {
                    play.nextRequest = now + 20_000
                    val start = Api.start(key, playlist, title, artist, duration)
                    if (!valid(g, key)) return
                    if (!start.matched) {
                        TrackerState.report(platform, "$label\n$title — $artist\nThis song is not on the selected room playlist, or the room needs a sync.", g)
                        continue
                    }
                    play.ticket = start.ticket; play.required = start.requiredMs
                    // Server ticket starts NOW, so time heard before the answer never counts.
                    play.clock.reset(); play.clock.read(SystemClock.elapsedRealtime(), pos, true)
                    play.nextRequest = 0
                }
                val ticket = play.ticket
                if (ticket != null && play.clock.listenedMs >= play.required && now >= play.nextRequest) {
                    play.nextRequest = now + 15_000
                    val result = Api.complete(key, ticket)
                    if (!valid(g, key)) return
                    if (result.credited > 0 || result.reason == "already_counted") {
                        play.done = true
                        TrackerState.report(platform, "$label\n$title — $artist\nPoint credited. Tap Refresh to see your balance.", g)
                    } else if (result.waitMs > 0) {
                        TrackerState.report(platform, "$label\nFinishing the server time check…", g)
                    } else {
                        // Membership, overlap and hourly limits are final for this song, not retry storms.
                        play.nextRequest = Long.MAX_VALUE
                        TrackerState.report(platform, "$label\nNo point: ${result.reason.replace('_', ' ')}. Try the next song.", g)
                    }
                } else if (ticket != null && play.nextRequest != Long.MAX_VALUE) {
                    val progress = minOf(100, (play.clock.listenedMs * 100 / maxOf(1, play.required)).toInt())
                    TrackerState.report(platform, "$label\n$title — $artist\n$progress% of the listening target · keep playing to 100%.", g)
                }
            } catch (_: NotConnectedException) {
                if (valid(g, key)) { TrackerState.stop(); Store(this).disconnect(); indicator() }
                return
            } catch (_: Exception) {
                if (!valid(g, key)) return
                play.nextRequest = SystemClock.elapsedRealtime() + 15_000
                TrackerState.report(platform, "$label\nInternet or site unavailable. Retrying while this song stays on; no point promised until confirmed.", g)
            }
        }
    }
}
