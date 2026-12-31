package com.orangesoundguild.tracker

import android.Manifest
import android.content.ComponentName
import android.provider.Settings
import android.os.Handler
import android.os.Looper
import android.os.Build
import android.service.notification.NotificationListenerService
import androidx.core.app.NotificationManagerCompat
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.content.res.ColorStateList
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private lateinit var store: Store
    private lateinit var page: LinearLayout
    private var playlists: List<RoomPlaylist>? = null
    private var filter: String? = null
    private var problem: String? = null
    private var busy = false
    private var trackingText: TextView? = null
    private val handler = Handler(Looper.getMainLooper())
    private val refreshTracking = object : Runnable {
        override fun run() { if (store.key == null && trackingText != null) render() else trackingText?.text = trackingStatus(); handler.postDelayed(this, 1_000) }
    }
    /** Ignores answers that arrive after the member disconnected or started over. */
    private var request = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        if (intent?.getBooleanExtra("stop_tracking", false) == true) TrackerState.stop()
        filter = savedInstanceState?.getString("filter")
        page = column()
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            clipToPadding = false
            addView(page, MATCH_PARENT, WRAP_CONTENT)
        }
        ViewCompat.setOnApplyWindowInsetsListener(scroll) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(scroll)
        // After a rotation the old link is still attached; it was already used.
        if (savedInstanceState != null || !finishConnect(intent)) render()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra("stop_tracking", false)) { TrackerState.stop(); render() } else finishConnect(intent)
    }

    override fun onStart() {
        super.onStart()
        if (store.key != null && !busy) loadPlaylists()
    }

    override fun onResume() {
        super.onResume()
        if (TrackerState.enabled && !musicAccess()) TrackerState.stop()
        render()
        handler.removeCallbacks(refreshTracking); handler.post(refreshTracking)
    }

    override fun onPause() { handler.removeCallbacks(refreshTracking); super.onPause() }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString("filter", filter)
    }

    override fun onDestroy() {
        request++
        super.onDestroy()
    }

    // ---- Connecting ----

    private fun startConnect() {
        val verifier = Connect.newVerifier()
        store.verifier = verifier
        problem = null
        open(Uri.parse("${BuildConfig.SERVER_URL}/connect-phone?challenge=${Connect.challenge(verifier)}"), null)
    }

    private fun finishConnect(intent: Intent?): Boolean {
        val uri = intent?.data ?: return false
        if (uri.scheme != "osgtracker" || uri.host != "connect") return false
        val code = uri.getQueryParameter("code") ?: return false
        // Only a connection this phone started can finish here.
        val verifier = store.verifier ?: return false
        work({ Api.finishConnect(code, verifier) }) { (key, name) ->
            store.key = key
            store.username = name
            store.verifier = null
            playlists = null
            loadPlaylists()
        }
        return true
    }

    private fun loadPlaylists() {
        val key = store.key ?: return
        work({ Api.playlists(key) }) { playlists = it }
    }

    private fun <T> work(job: () -> T, done: (T) -> Unit) {
        val mine = ++request
        busy = true
        problem = null
        render()
        thread {
            val result = runCatching(job)
            runOnUiThread {
                if (mine != request) return@runOnUiThread
                busy = false
                result.onSuccess(done).onFailure { e ->
                    if (e is NotConnectedException) {
                        TrackerState.clear()
                        store.disconnect()
                        playlists = null
                        problem = "That connection has expired. Tap Connect to link this phone again."
                    } else {
                        problem = if (e is ServerException) "The site could not answer. Try again in a minute."
                        else "No connection. Check your internet and try again."
                    }
                }
                render()
            }
        }
    }

    private fun confirmDisconnect() {
        AlertDialog.Builder(this)
            .setTitle("Disconnect this phone?")
            .setMessage("Your points stay on your account. You can connect again any time.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Disconnect") { _, _ ->
                request++
                busy = false
                TrackerState.clear()
                getSystemService(android.app.NotificationManager::class.java).cancel(700)
                store.disconnect()
                playlists = null
                filter = null
                problem = null
                render()
            }
            .show()
    }

    /** Opens the music app itself, or the browser when that app is not installed. */
    private fun open(uri: Uri, app: MusicApp?) {
        val view = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            if (app != null) {
                try {
                    startActivity(Intent(view).setPackage(app.packageName))
                    return
                } catch (_: ActivityNotFoundException) {}
            }
            startActivity(view)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "No app on this phone can open that link", Toast.LENGTH_LONG).show()
        }
    }

    // ---- Screens ----

    private fun render() {
        page.removeAllViews()
        trackingText = null
        if (store.key == null) welcome() else home()
    }

    private fun welcome() {
        page.gravity = Gravity.CENTER_VERTICAL
        page.setPadding(dp(28), dp(40), dp(28), dp(32))
        page.addView(ImageView(this).apply {
            setImageResource(R.drawable.ic_note)
            background = rounded(R.color.orange, 24)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(dp(96), dp(96)))
        page.addView(text("Orange\nSound Guild", 40f, R.color.text, bold = true).apply { setLineSpacing(0f, 0.95f) }, gap(28))
        page.addView(text("Your room playlists and points, on your phone. No Last.fm account and no codes to type.", 17f, R.color.text_soft), gap(14))
        problem?.let { page.addView(notice(it), gap(24)) }
        page.addView(primary(if (busy) "Connecting…" else "Connect my account") { startConnect() }.apply { isEnabled = !busy }, gap(32))
        page.addView(text("Your browser opens. Sign in if asked, then tap Connect.", 14f, R.color.text_soft), gap(14))
    }

    private fun home() {
        page.gravity = Gravity.TOP
        page.setPadding(dp(20), dp(20), dp(20), dp(32))
        page.addView(row().apply {
            addView(column().apply {
                addView(text("Orange Sound Guild", 28f, R.color.text, bold = true).apply { ViewCompat.setAccessibilityHeading(this, true) })
                store.username?.let { addView(text("Connected as @$it", 14f, R.color.text_soft)) }
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(quiet("Refresh") { loadPlaylists() }.apply { isEnabled = !busy })
        })
        page.addView(text("Stream tracking", 20f, R.color.text, bold = true), gap(20))
        trackingText = notice(trackingStatus())
        page.addView(trackingText, gap(10))
        page.addView(row().apply {
            addView(primary(if (TrackerState.enabled) "Stop tracking" else "Start tracking") {
                if (TrackerState.enabled) {
                    TrackerState.stop()
                    getSystemService(android.app.NotificationManager::class.java).cancel(700)
                    render()
                } else startTracking()
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        }, gap(12))
        page.addView(quiet("Music access & privacy") { explainAccess() }, gap(6))
        page.addView(text("Your playlists", 22f, R.color.text, bold = true), gap(22))
        problem?.let { page.addView(notice(it), gap(12)) }

        val all = playlists
        if (all == null) {
            if (busy) page.addView(ProgressBar(this).apply { contentDescription = "Loading playlists" },
                LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(40); gravity = Gravity.CENTER_HORIZONTAL })
        } else if (all.isEmpty()) {
            page.addView(text("No room playlists yet", 18f, R.color.text, bold = true), gap(32))
            page.addView(text("Join a stream tracker room on the website, then tap Refresh.", 15f, R.color.text_soft), gap(6))
            page.addView(primary("Find a room") { open(Uri.parse("${BuildConfig.SERVER_URL}/st-rooms"), null) }, gap(20))
        } else {
            val services = all.map { it.platform }.distinct()
            if (filter !in services) filter = null
            if (services.size > 1) page.addView(chips(services), gap(18))
            all.filter { filter == null || it.platform == filter }.forEach { page.addView(playlistRow(it), gap(12)) }
        }
        page.addView(quiet("Disconnect this phone") { confirmDisconnect() }, gap(28, WRAP_CONTENT))
    }

    private fun chips(services: List<String>) = HorizontalScrollView(this).apply {
        isHorizontalScrollBarEnabled = false
        addView(row().apply {
            (listOf<String?>(null) + services).forEach { s ->
                val on = s == filter
                addView(button(if (s == null) "All" else MusicApps.label(s), if (on) R.color.orange else R.color.surface, if (on) R.color.on_orange else R.color.text) {
                    filter = s
                    render()
                }.apply { isSelected = on }, LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)).apply { marginEnd = dp(8) })
            }
        })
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
            addView(button("Open", R.color.orange, R.color.on_orange) { open(Uri.parse(p.url), app) }.apply {
                contentDescription = "Open ${p.name} in ${app?.label ?: "browser"}"
            }, LinearLayout.LayoutParams(MATCH_PARENT, dp(48)))
            addView(quiet(if (TrackerState.picks()[p.platform]?.id == p.id) "Selected" else "Select") {
                TrackerState.choose(p); render()
            }.apply { contentDescription = "Select ${p.name} for stream tracking" }, gap(4, MATCH_PARENT))
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
    }

    private fun musicAccess() = NotificationManagerCompat.getEnabledListenerPackages(this).contains(packageName)

    private fun trackingStatus(): String {
        val picks = TrackerState.picks().values
        if (picks.isEmpty()) return "Select the playlist you are actually playing, then tap Start tracking. One playlist per music service."
        if (!TrackerState.enabled) return "Tracking OFF.\n" + picks.joinToString("\n") { "${it.name} · ${it.room}" } + "\nOpening a playlist alone does not earn points."
        if (!TrackerState.connected) return "Connecting to Android music access… If this stays here, stop tracking and reopen Music access."
        return TrackerState.messages().values.joinToString("\n\n").ifEmpty { "Tracking ON — waiting for music in your selected playlists." }
    }

    private fun startTracking() {
        if (TrackerState.picks().isEmpty()) { Toast.makeText(this, "Select a room playlist first", Toast.LENGTH_LONG).show(); return }
        if (!musicAccess()) { explainAccess(); return }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 10)
        }
        TrackerState.start()
        if (!TrackerState.connected) NotificationListenerService.requestRebind(ComponentName(this, PlaybackListener::class.java))
        render()
    }

    private fun explainAccess() {
        AlertDialog.Builder(this)
            .setTitle("Allow music access?")
            .setMessage("Android calls this Notification access. Orange Sound Guild uses it to read the current song, artist, length and playback position from Spotify, YouTube/YouTube Music, Tidal and Apple Music while Stream tracking is ON, including when the screen is locked. It sends song details, the selected playlist and qualifying plays to Orange Sound Guild to check points. It does not read or send message notifications, record audio or control your player.\n\nChoose the playlist you are actually playing. Pauses, muted music, seeks and unreadable songs do not count. Turn access off in Android settings any time. Tracking starts OFF after a phone/app process restart.")
            .setNegativeButton("Not now", null)
            .setNeutralButton("Privacy policy") { _, _ -> open(Uri.parse("${BuildConfig.SERVER_URL}/privacy"), null) }
            .setPositiveButton("Open Android settings") { _, _ ->
                try { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
                catch (_: ActivityNotFoundException) { Toast.makeText(this, "Open Android Settings, then Notification access", Toast.LENGTH_LONG).show() }
            }.show()
    }

    // ---- Small view helpers ----

    private fun column() = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    private fun row() = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()
    private fun gap(top: Int, width: Int = MATCH_PARENT) = LinearLayout.LayoutParams(width, WRAP_CONTENT).apply { topMargin = dp(top) }
    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply { setColor(getColor(color)); cornerRadius = dp(radius).toFloat() }

    private fun text(value: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
        text = value
        textSize = size
        setTextColor(getColor(color))
        if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
    }

    private fun notice(value: String) = text(value, 14f, R.color.text).apply {
        background = rounded(R.color.surface, 12).apply { setStroke(dp(1), getColor(R.color.line)) }
        setPadding(dp(14), dp(12), dp(14), dp(12))
    }

    private fun button(label: String, fill: Int, ink: Int, tap: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 15f
        stateListAnimator = null
        minWidth = 0
        minimumWidth = 0
        setTextColor(getColor(ink))
        setPadding(dp(18), 0, dp(18), 0)
        background = RippleDrawable(ColorStateList.valueOf(0x33000000), rounded(fill, 24), null)
        setOnClickListener { tap() }
    }

    private fun primary(label: String, tap: () -> Unit) = button(label, R.color.orange, R.color.on_orange, tap).apply {
        textSize = 17f
        minHeight = dp(56)
    }

    private fun quiet(label: String, tap: () -> Unit) = button(label, R.color.background, R.color.text_soft, tap).apply { minHeight = dp(48) }
}
