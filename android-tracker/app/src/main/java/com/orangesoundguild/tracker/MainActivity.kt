package com.orangesoundguild.tracker

import android.app.Activity
import android.app.AlertDialog
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.ColorStateList
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.Toast
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** The frame around every screen: tabs, the small player, sign-in and going back. */
class MainActivity : Activity() {
    lateinit var store: Store private set
    lateinit var ui: Ui private set
    private lateinit var body: FrameLayout
    private lateinit var mini: LinearLayout
    private lateinit var nav: LinearLayout
    private var tabs: List<Tab> = emptyList()
    private var tab = 0
    private val stack = ArrayDeque<Screen>()
    private var current: Screen? = null
    private var visible = false
    private var typing = false
    private var picked: ((Uri) -> Unit)? = null

    private val trackingHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private var trackingAppearance = -1
    private val trackingTick = object : Runnable {
        override fun run() { updateTrackingIndicator(); trackingHandler.postDelayed(this, 1_000) }
    }
    fun updateTrackingIndicator() {
        val state = if (!TrackerState.enabled) 0 else if (TrackerState.connected) 2 else 1
        if (state != trackingAppearance) { trackingAppearance = state; chrome() }
    }

    private class Tab(val name: String, val icon: Int, val screen: Screen)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        Site.init(this)
        ui = Ui(this)
        if (intent?.getBooleanExtra("stop_tracking", false) == true) TrackerState.stop()
        tab = savedInstanceState?.getInt("tab") ?: 0
        body = FrameLayout(this)
        mini = ui.row().apply { visibility = View.GONE }
        nav = ui.row()
        val frame = ui.column().apply {
            addView(body, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
            addView(mini, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { setMargins(ui.dp(10), 0, ui.dp(10), ui.dp(6)) })
            addView(nav, MATCH_PARENT, WRAP_CONTENT)
        }
        ViewCompat.setOnApplyWindowInsetsListener(frame) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            typing = insets.isVisible(WindowInsetsCompat.Type.ime())
            chrome()
            WindowInsetsCompat.CONSUMED
        }
        setContentView(frame)
        start()
        // After Android restores the app the old link is still attached; it was already used.
        if (savedInstanceState == null) finishConnect(intent)
    }

    /** Shows the tabs to a connected member and the welcome screen to everyone else. */
    private fun start(message: String? = null) {
        stack.clear()
        if (!Site.ready) {
            tabs = emptyList()
            show(WelcomeScreen(this, message))
        } else {
            tabs = listOf(
                Tab("Discover", R.drawable.ic_discover, DiscoverScreen(this)),
                Tab("Upload", R.drawable.ic_upload, UploadScreen(this)),
                Tab("Chat", R.drawable.ic_chat, ChatScreen(this)),
                Tab("Tracker", R.drawable.ic_tracker, TrackerScreen(this)),
                Tab("Profile", R.drawable.ic_person, ArtistScreen(this, store.userId!!, mine = true)),
            )
            show(tabs[tab].screen)
        }
        chrome()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra("stop_tracking", false)) { TrackerState.stop(); current?.render() } else finishConnect(intent)
    }

    override fun onStart() {
        super.onStart()
        visible = true
        trackingHandler.removeCallbacks(trackingTick); trackingHandler.post(trackingTick)
        Music.changed = { chrome(); (current as? PlayerScreen)?.update() }
        if (Site.ready) Music.connect(this)
        current?.shown()
    }

    override fun onStop() { trackingHandler.removeCallbacks(trackingTick); visible = false; current?.hidden(); super.onStop() }

    override fun onSaveInstanceState(outState: Bundle) { super.onSaveInstanceState(outState); outState.putInt("tab", tab) }

    override fun onDestroy() {
        if (isFinishing) { Music.changed = {}; Music.release() }
        super.onDestroy()
    }

    // ---- Moving around ----

    fun openScreen(s: Screen) { current?.let { stack.addLast(it) }; show(s) }

    fun openTab(name: String) {
        val i = tabs.indexOfFirst { it.name == name }
        if (i < 0) return
        tab = i
        stack.clear()
        show(tabs[i].screen)
    }

    fun goBack() {
        when {
            stack.isNotEmpty() -> show(stack.removeLast())
            tab != 0 && tabs.isNotEmpty() -> openTab("Discover")
            else -> finish()
        }
    }

    @Deprecated("Deprecated in Java") override fun onBackPressed() = goBack()

    private fun show(s: Screen) {
        if (s !== current) current?.hidden()
        currentFocus?.let { getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(it.windowToken, 0); it.clearFocus() }
        current = s
        body.removeAllViews()
        body.addView(s.root, MATCH_PARENT, MATCH_PARENT)
        s.render()
        if (visible) s.shown()
        chrome()
    }

    /** Tabs and the small player; both step aside while typing or in the full player. */
    private fun chrome() {
        val hide = tabs.isEmpty() || typing || current is PlayerScreen
        nav.visibility = if (hide) View.GONE else View.VISIBLE
        nav.removeAllViews()
        if (!hide) tabs.forEachIndexed { i, t ->
            val on = i == tab
            val tracking = t.name == "Tracker" && TrackerState.enabled
            val ink = if (tracking) { if (TrackerState.connected) R.color.tracking_green else R.color.connecting } else if (on) R.color.orange else R.color.text_soft
            nav.addView(ui.column().apply {
                gravity = Gravity.CENTER
                background = ui.ripple(R.color.background, 12)
                setPadding(0, ui.dp(8), 0, ui.dp(8))
                addView(ImageView(this@MainActivity).apply {
                    setImageResource(t.icon)
                    imageTintList = ColorStateList.valueOf(getColor(ink))
                }, LinearLayout.LayoutParams(ui.dp(24), ui.dp(24)))
                addView(ui.line(if (tracking) "● Tracker" else t.name, 12f, if (tracking) ink else if (on) R.color.text else R.color.text_soft, bold = on || tracking), ui.gap(3, WRAP_CONTENT))
                contentDescription = "${t.name} tab" + if (tracking) { if (TrackerState.connected) ", tracking ON" else ", connecting" } else ""
                isSelected = on
                isFocusable = true
                setOnClickListener { openTab(t.name) }
            }, ui.wide())
        }
        val p = Music.player
        val song = p?.currentMediaItem
        mini.visibility = if (hide || song == null) View.GONE else View.VISIBLE
        if (mini.visibility != View.VISIBLE) return
        mini.removeAllViews()
        mini.background = ui.ripple(R.color.raised, 14)
        mini.setPadding(ui.dp(8), ui.dp(8), ui.dp(4), ui.dp(8))
        mini.addView(ui.picture(song!!.mediaMetadata.artworkUri?.toString(), 44, 8))
        mini.addView(ui.column().apply {
            addView(ui.line(song.mediaMetadata.title?.toString().orEmpty(), 15f, bold = true))
            addView(ui.line(song.mediaMetadata.artist?.toString().orEmpty(), 13f, R.color.text_soft))
        }, ui.wide().apply { marginStart = ui.dp(12) })
        val playing = p.playWhenReady && p.playbackState != androidx.media3.common.Player.STATE_ENDED
        mini.addView(ui.icon(if (playing) R.drawable.ic_pause else R.drawable.ic_play, if (playing) "Pause" else "Play") { PlayerScreen.toggle() }, LinearLayout.LayoutParams(ui.dp(48), ui.dp(48)))
        mini.contentDescription = "Open player: ${song.mediaMetadata.title}"
        mini.setOnClickListener { openScreen(PlayerScreen(this)) }
    }

    // ---- Connecting ----

    fun startConnect() {
        val verifier = Connect.newVerifier()
        store.verifier = verifier
        open(Uri.parse("${BuildConfig.SERVER_URL}/connect-phone?challenge=${Connect.challenge(verifier)}"), null)
    }

    private fun finishConnect(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme != "osgtracker" || uri.host != "connect") return
        val code = uri.getQueryParameter("code") ?: return
        // Only a connection this phone started can finish here.
        val verifier = store.verifier ?: return
        (current as? WelcomeScreen ?: WelcomeScreen(this, null).also { tabs = emptyList(); stack.clear(); show(it) }).finish(code, verifier)
    }

    fun connected() { TrackerState.clear(); tab = 0; start(); Music.connect(this) }

    fun signedOut() { leave(); start("This phone is no longer connected. Tap Connect to link it again.") }

    private fun leave() {
        TrackerState.clear()
        getSystemService(NotificationManager::class.java).cancel(700)
        Music.stop()
        Site.disconnect()
        tab = 0
    }

    fun confirmDisconnect() {
        AlertDialog.Builder(this)
            .setTitle("Disconnect this phone?")
            .setMessage("Your music, messages and points stay on your account. You can connect again any time.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Disconnect") { _, _ -> leave(); start() }
            .show()
    }

    // ---- Shared help ----

    /** What went wrong, in words a member can act on. */
    fun explain(e: Throwable): String = when (e) {
        is NotConnectedException -> { if (tabs.isNotEmpty()) body.post { if (tabs.isNotEmpty()) signedOut() }; "This phone is no longer connected." }
        is RefusedException -> e.message ?: "The site refused that."
        is ServerException -> "The site could not answer. Try again in a minute."
        is java.io.IOException -> "No connection. Check your internet and try again."
        else -> "Something went wrong. Try again."
    }
    fun failed(e: Throwable) = say(explain(e))
    fun say(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()

    fun pick(type: String, done: (Uri) -> Unit) {
        picked = done
        try { startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type), 20) }
        catch (_: ActivityNotFoundException) { say("No file picker on this phone") }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 20 && resultCode == RESULT_OK) data?.data?.let { picked?.invoke(it) }
        picked = null
    }

    /** Opens the music app itself, or the browser when that app is not installed. */
    fun open(uri: Uri, app: MusicApp?) {
        val view = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            if (app != null) {
                try {
                    startActivity(Intent(view).setPackage(app.packageName))
                    return
                } catch (_: ActivityNotFoundException) {}
            }
            startActivity(view)
        } catch (_: ActivityNotFoundException) { say("No app on this phone can open that link") }
    }
}

class WelcomeScreen(a: MainActivity, message: String?) : Screen(a) {
    init { problem = message; page.gravity = Gravity.CENTER_VERTICAL; page.setPadding(dp(28), dp(40), dp(28), dp(32)) }

    fun finish(code: String, verifier: String) = load({ Site.connect(code, verifier) }) { a.connected() }

    override fun render() {
        page.removeAllViews()
        page.addView(ImageView(a).apply {
            setImageResource(R.drawable.ic_note)
            background = rounded(R.color.orange, 24)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(dp(96), dp(96)))
        page.addView(heading("Orange\nSound Guild", 40f).apply { setLineSpacing(0f, 0.95f) }, gap(28))
        page.addView(text("Independent music, the artists behind it, and your room points.", 17f, R.color.text_soft), gap(14))
        problem?.let { page.addView(notice(it), gap(24)) }
        page.addView(primary(if (busy) "Connecting…" else "Connect my account") { a.startConnect() }.apply { isEnabled = !busy }, gap(32))
        page.addView(text("Your browser opens. Sign in if asked, then tap Connect.", 14f, R.color.text_soft), gap(14))
    }
}
