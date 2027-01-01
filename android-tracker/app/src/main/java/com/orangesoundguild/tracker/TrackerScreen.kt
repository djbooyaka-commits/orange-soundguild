package com.orangesoundguild.tracker

import android.Manifest
import android.app.AlertDialog
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.NotificationManagerCompat

/** Room playlists, points and stream tracking. */
class TrackerScreen(a: MainActivity) : Screen(a) {
    var playlists: List<RoomPlaylist>? = null
    private var filter: String? = null
    private var trackingText: TextView? = null
    private val handler = Handler(Looper.getMainLooper())
    private val refreshTracking = object : Runnable {
        override fun run() {
            if (!Site.ready) { a.signedOut(); return }
            updateStatus()
            handler.postDelayed(this, 1_000)
        }
    }

    override fun shown() {
        if (TrackerState.enabled && !musicAccess()) TrackerState.stop()
        loadPlaylists()
        handler.removeCallbacks(refreshTracking); handler.post(refreshTracking)
    }
    override fun hidden() = handler.removeCallbacks(refreshTracking)

    private fun loadPlaylists() {
        val key = a.store.key ?: return
        load({ Api.playlists(key) }) { playlists = it }
    }

    override fun render() {
        page.removeAllViews()
        page.addView(row().apply {
            addView(heading("Tracker", 30f), wide())
            addView(quiet("Refresh") { loadPlaylists() }.apply { isEnabled = !busy })
        })
        trackingText = notice(trackingStatus())
        updateStatus()
        page.addView(trackingText, gap(10))
        page.addView(row().apply {
            addView(primary(if (TrackerState.enabled) "Stop tracking" else "Start tracking") {
                if (TrackerState.enabled) {
                    TrackerState.stop()
                    a.getSystemService(NotificationManager::class.java).cancel(700)
                    render()
                } else startTracking()
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        }, gap(12))
        page.addView(quiet("Music access & privacy") { explainAccess() }, gap(6))
        page.addView(text("Your playlists", 22f, R.color.text, bold = true), gap(22))
        problem?.let { page.addView(notice(it), gap(12)) }

        val all = playlists
        if (all == null) {
            if (busy) page.addView(loading("playlists"))
        } else if (all.isEmpty()) {
            page.addView(text("No room playlists yet", 18f, R.color.text, bold = true), gap(32))
            page.addView(text("Join a stream tracker room on the website, then tap Refresh.", 15f, R.color.text_soft), gap(6))
            page.addView(primary("Find a room") { a.open(Uri.parse("${BuildConfig.SERVER_URL}/st-rooms"), null) }, gap(20))
        } else {
            val services = all.map { it.platform }.distinct()
            if (filter !in services) filter = null
            if (services.size > 1) page.addView(shelf((listOf<String?>(null) + services).map { s -> chip(if (s == null) "All" else MusicApps.label(s), s == filter) { filter = s; render() } }), edge(18))
            all.filter { filter == null || it.platform == filter }.forEach { page.addView(playlistRow(it), gap(12)) }
        }
    }

    private fun playlistRow(p: RoomPlaylist) = row().apply {
        val app = MusicApps.forPlaylist(p)
        background = rounded(R.color.surface, 16)
        setPadding(dp(16), dp(14), dp(12), dp(14))
        addView(column().apply {
            addView(text(p.name, 17f, R.color.text, bold = true))
            addView(text(listOf(p.room, app?.label.orEmpty()).filter { it.isNotEmpty() }.joinToString(" · "), 13f, R.color.text_soft), gap(2))
            addView(text("${p.points} pts", 15f, R.color.orange, bold = true), gap(6))
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginEnd = dp(12) })
        addView(column().apply {
            addView(button("Open", R.color.orange, R.color.on_orange) { a.open(Uri.parse(p.url), app) }.apply {
                contentDescription = "Open ${p.name} in ${app?.label ?: "browser"}"
            }, LinearLayout.LayoutParams(MATCH_PARENT, dp(48)))
            addView(quiet(if (TrackerState.picks()[p.platform]?.id == p.id) "Selected" else "Select") {
                TrackerState.choose(p); render()
            }.apply { contentDescription = "Select ${p.name} for stream tracking" }, gap(4, MATCH_PARENT))
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
    }

    private fun musicAccess() = NotificationManagerCompat.getEnabledListenerPackages(a).contains(a.packageName)

    private fun updateStatus() {
        trackingText?.apply {
            text = trackingStatus()
            val active = TrackerState.enabled && TrackerState.connected
            setTextColor(color(if (active) R.color.tracking_green else if (TrackerState.enabled) R.color.connecting else R.color.text_soft))
            background = rounded(if (active) R.color.tracking_surface else R.color.surface, 12).apply {
                setStroke(dp(1), color(if (active) R.color.tracking_green else R.color.line))
            }
        }
        a.updateTrackingIndicator()
    }

    private fun trackingStatus(): String {
        val picks = TrackerState.picks().values
        if (picks.isEmpty()) return "Select the playlist you are actually playing, then tap Start tracking. One playlist per music service."
        if (!TrackerState.enabled) return "Tracking OFF.\n" + picks.joinToString("\n") { "${it.name} · ${it.room}" } + "\nOpening a playlist alone does not earn points."
        if (!TrackerState.connected) return "Connecting to Android music access… If this stays here, stop tracking and reopen Music access."
        return "● Tracking ON\n" + TrackerState.messages().values.joinToString("\n\n").ifEmpty { "Waiting for music in your selected playlists." }
    }

    private fun startTracking() {
        if (TrackerState.picks().isEmpty()) { Toast.makeText(a, "Select a room playlist first", Toast.LENGTH_LONG).show(); return }
        if (!musicAccess()) { explainAccess(); return }
        if (Build.VERSION.SDK_INT >= 33 && a.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            a.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 10)
        }
        TrackerState.start()
        if (!TrackerState.connected) NotificationListenerService.requestRebind(ComponentName(a, PlaybackListener::class.java))
        render()
    }

    private fun explainAccess() {
        AlertDialog.Builder(a)
            .setTitle("Allow music access?")
            .setMessage("Android calls this Notification access. Orange Sound Guild uses it to read the current song, artist, length and playback position from Spotify, YouTube/YouTube Music, Tidal and Apple Music while Stream tracking is ON, including when the screen is locked. It sends song details, the selected playlist and qualifying plays to Orange Sound Guild to check points. It does not read or send message notifications, record audio or control your player.\n\nChoose the playlist you are actually playing. Pauses, muted music, seeks and unreadable songs do not count. Turn access off in Android settings any time. Tracking starts OFF after a phone/app process restart.")
            .setNegativeButton("Not now", null)
            .setNeutralButton("Privacy policy") { _, _ -> a.open(Uri.parse("${BuildConfig.SERVER_URL}/privacy"), null) }
            .setPositiveButton("Open Android settings") { _, _ ->
                try { a.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
                catch (_: ActivityNotFoundException) { Toast.makeText(a, "Open Android Settings, then Notification access", Toast.LENGTH_LONG).show() }
            }.show()
    }
}
