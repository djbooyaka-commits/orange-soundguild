package com.orangesoundguild.tracker

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaController
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** A play counts only when the song ran from its start to its end without skipping ahead. */
class PlayCounter {
    private var furthest = 0L
    private var clean = false
    private var finished = false

    fun begin(at: Long) { furthest = at; clean = at <= 1_000; finished = false }
    /** True when this move starts the song over, so it is a new play. */
    fun moved(from: Long, to: Long): Boolean {
        if (to <= 1_000 && (finished || !clean)) { begin(to); return true }
        furthest = maxOf(furthest, from)
        if (to > furthest + 1_000) clean = false
        return false
    }
    fun finish(): Boolean { val counts = clean && !finished; finished = true; return counts }
}

/** Plays Orange Sound Guild songs, also with the screen locked. */
class MusicService : MediaSessionService() {
    private var session: MediaSession? = null
    private val counter = PlayCounter()
    private var ticket: CompletableFuture<String?>? = null
    private var song: String? = null

    override fun onCreate() {
        super.onCreate()
        Site.init(this)
        val player = ExoPlayer.Builder(this)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build()
        player.addListener(object : Player.Listener {
            override fun onPositionDiscontinuity(old: Player.PositionInfo, new: Player.PositionInfo, reason: Int) {
                if (reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION) complete()
                else if (old.mediaItemIndex == new.mediaItemIndex && old.mediaItem?.mediaId == new.mediaItem?.mediaId && counter.moved(old.positionMs, new.positionMs)) {
                    ticket = null
                    if (player.isPlaying) requestTicket()
                }
            }
            override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
                song = item?.mediaId
                ticket = null
                counter.begin(player.currentPosition)
                if (player.isPlaying) requestTicket()
            }
            override fun onIsPlayingChanged(playing: Boolean) { if (playing) requestTicket() }
            override fun onPlaybackStateChanged(state: Int) { if (state == Player.STATE_ENDED) complete() }
        })
        val open = PendingIntent.getActivity(this, 2, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        session = MediaSession.Builder(this, player).setSessionActivity(open).setCallback(object : MediaSession.Callback {
            // Addresses travel separately from the song details between the screen and this service.
            override fun onAddMediaItems(s: MediaSession, c: MediaSession.ControllerInfo, items: MutableList<MediaItem>): ListenableFuture<MutableList<MediaItem>> =
                Futures.immediateFuture(items.map { it.buildUpon().setUri(it.requestMetadata.mediaUri).build() }.toMutableList())
        }).build()
    }

    private fun requestTicket() {
        val id = song ?: return
        if (ticket != null) return
        val waiting = CompletableFuture<String?>()
        ticket = waiting
        thread { waiting.complete(runCatching { Site.playStart(id) }.getOrNull()) }
    }

    private fun complete() {
        val id = song ?: return
        if (!counter.finish()) return
        val waiting = ticket
        thread {
            runCatching {
                Site.recordPlay(id)
                val pass = waiting?.get(20, TimeUnit.SECONDS) ?: return@runCatching
                // The server's own clock may be a few seconds behind the end of the song.
                if (Site.playComplete(id, pass) == "not_full_play") { Thread.sleep(6_000); Site.playComplete(id, pass) }
            }
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

    override fun onDestroy() {
        session?.run { player.release(); release() }
        session = null
        super.onDestroy()
    }
}

/** The screens' remote control for [MusicService]. Main thread only. */
object Music {
    private var future: ListenableFuture<MediaController>? = null
    var player: MediaController? = null
        private set
    var changed: () -> Unit = {}
    private var request = 0

    fun connect(context: Context) {
        if (future != null) return
        val f = MediaController.Builder(context, SessionToken(context, ComponentName(context, MusicService::class.java))).buildAsync()
        future = f
        f.addListener({
            player = runCatching { f.get() }.getOrNull()
            player?.addListener(object : Player.Listener { override fun onEvents(p: Player, events: Player.Events) = changed() })
            changed()
        }, context.mainExecutor)
    }

    fun release() { future?.let { MediaController.releaseFuture(it) }; future = null; player = null }

    fun play(a: MainActivity, songs: List<Song>, index: Int) {
        val mine = ++request
        // The song picked plus what follows; long lists are cut to one signing request.
        val queue = songs.drop(index).take(100)
        thread {
            val result = runCatching { Site.sign(queue.map { "audio" to it.audio }) }
            a.runOnUiThread {
                val p = player
                if (mine != request || a.isDestroyed) return@runOnUiThread
                result.exceptionOrNull()?.let { a.failed(it); return@runOnUiThread }
                val items = queue.mapNotNull { s -> Site.url("audio", s.audio)?.let { item(s, it) } }
                if (p == null || items.firstOrNull()?.mediaId != queue.first().id) { a.say("That song could not be opened"); return@runOnUiThread }
                p.setMediaItems(items, 0, 0)
                p.prepare()
                p.play()
            }
        }
    }

    fun stop() { request++; player?.run { stop(); clearMediaItems() } }

    private fun item(s: Song, url: String) = MediaItem.Builder().setMediaId(s.id)
        .setRequestMetadata(MediaItem.RequestMetadata.Builder().setMediaUri(Uri.parse(url)).build())
        .setMediaMetadata(MediaMetadata.Builder().setTitle(s.title).setArtist(s.artist)
            .setArtworkUri(Site.url("covers", s.cover)?.let(Uri::parse)).setExtras(Bundle().apply { putString("artistId", s.artistId) }).build())
        .build()
}
