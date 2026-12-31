package com.orangesoundguild.tracker

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.inputmethod.EditorInfo
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import androidx.media3.common.Player

/** New songs, artists and the most played list, with search. */
class DiscoverScreen(a: MainActivity) : Screen(a) {
    private class Home(val newest: List<Song>, val top: List<Song>)
    private class Found(val people: List<Member>, val songs: List<Song>)
    private var home: Home? = null
    private var found: Found? = null
    private var words = ""
    private var loadedAt = 0L
    private val results = column().apply { clipChildren = false }
    private val handler = Handler(Looper.getMainLooper())
    private val search = Runnable { find() }
    private val box = field("Search songs and artists").apply {
        imeOptions = EditorInfo.IME_ACTION_SEARCH
        addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, b: Int, c: Int, d: Int) {}
            override fun onTextChanged(s: CharSequence?, b: Int, c: Int, d: Int) {}
            override fun afterTextChanged(s: Editable?) {
                if (words == s.toString().trim()) return
                words = s.toString().trim()
                handler.removeCallbacks(search); handler.postDelayed(search, 400)
            }
        })
    }

    init {
        page.isFocusableInTouchMode = true // keeps the keyboard closed until search is tapped
        page.addView(heading("Discover", 30f))
        page.addView(box, gap(14))
        page.addView(results)
    }

    override fun shown() { if (words.isEmpty() && (home == null || System.currentTimeMillis() - loadedAt > 5 * 60_000)) refresh() }

    private fun refresh() = load({ Home(Site.newest(20), Site.mostPlayed(40)) }) { home = it; loadedAt = System.currentTimeMillis() }

    private fun find() {
        val asked = words
        if (asked.length < 2) { found = null; if (home == null) refresh() else load({ }) { }; return }
        load({ Found(Site.searchMembers(asked), Site.searchSongs(asked)) }) { found = it }
    }

    override fun render() {
        results.removeAllViews()
        problem?.let {
            results.addView(notice(it), gap(18))
            results.addView(second("Try again") { if (words.length >= 2) find() else refresh() }, gap(10, WRAP_CONTENT))
        }
        val f = found
        val h = home
        when {
            f != null && words.length >= 2 -> searched(f)
            h != null -> home(h)
            busy -> results.addView(loading("music"))
        }
    }

    private fun searched(f: Found) {
        if (f.people.isEmpty() && f.songs.isEmpty()) { if (!busy) results.addView(text("Nothing found for “$words”.", 16f, R.color.text_soft), gap(28)); return }
        if (f.people.isNotEmpty()) {
            results.addView(heading("People"), gap(24))
            results.addView(shelf(f.people.map { person(it.id, it.name, it.avatar) }), edge(12))
        }
        if (f.songs.isNotEmpty()) {
            results.addView(heading("Songs"), gap(24))
            f.songs.forEachIndexed { i, s -> results.addView(songRow(s, null) { Music.play(a, f.songs, i) }, gap(if (i == 0) 8 else 0)) }
        }
    }

    private fun home(h: Home) {
        if (h.newest.isEmpty() && h.top.isEmpty()) { results.addView(text("No songs yet.", 16f, R.color.text_soft), gap(28)); return }
        results.addView(heading("New releases"), gap(26))
        results.addView(shelf(h.newest.mapIndexed { i, s ->
            column().apply {
                addView(picture(Site.url("covers", s.cover), 156, 16))
                addView(line(s.title, 15f, bold = true), gap(9))
                addView(line(s.artist, 13f, R.color.text_soft))
                contentDescription = "Play ${s.title} by ${s.artist}"
                isFocusable = true
                setOnClickListener { Music.play(a, h.newest, i) }
                layoutParams = LinearLayout.LayoutParams(dp(156), WRAP_CONTENT).apply { marginEnd = dp(14) }
            }
        }), edge(12))
        results.addView(heading("Artists people play"), gap(28))
        results.addView(shelf(h.top.distinctBy { it.artistId }.take(12).map { person(it.artistId, it.artist.substringBefore(" & "), it.avatar) }), edge(12))
        results.addView(heading("Most played"), gap(28))
        h.top.forEachIndexed { i, s -> results.addView(songRow(s, i + 1) { Music.play(a, h.top, i) }, gap(if (i == 0) 8 else 0)) }
    }

    private fun person(id: String, name: String, avatar: String?) = column().apply {
        gravity = Gravity.CENTER_HORIZONTAL
        addView(face(Site.url("avatars", avatar), 84))
        addView(line(name, 13f).apply { gravity = Gravity.CENTER }, gap(8))
        contentDescription = "Open $name"
        isFocusable = true
        setOnClickListener { a.openScreen(ArtistScreen(a, id)) }
        layoutParams = LinearLayout.LayoutParams(dp(92), WRAP_CONTENT).apply { marginEnd = dp(10) }
    }
}

/** An artist's page; the member's own page is the Profile tab. */
class ArtistScreen(a: MainActivity, private val who: String, private val mine: Boolean = false) : Screen(a) {
    private class Info(val member: Member?, val songs: List<Song>, val friend: Friend?)
    private var info: Info? = null

    override fun shown() = refresh()
    private fun refresh() = load({ Info(Site.member(who), Site.songsBy(who), if (who == Site.me) null else Site.friendship(who)) }) { info = it }

    override fun render() {
        page.removeAllViews()
        page.addView(if (mine) heading("Profile", 30f) else back("Artist"))
        problem?.let { page.addView(notice(it), gap(18)); page.addView(second("Try again") { refresh() }, gap(10, WRAP_CONTENT)) }
        val i = info
        if (i == null) { if (busy) page.addView(loading("page")) } else if (i.member == null) page.addView(text("This member's page is not available.", 16f, R.color.text_soft), gap(24))
        else person(i, i.member)
        if (mine) {
            page.addView(second("Privacy policy") { a.open(Uri.parse("${BuildConfig.SERVER_URL}/privacy"), null) }, gap(36))
            page.addView(second("Disconnect this phone") { a.confirmDisconnect() }, gap(10))
        }
    }

    private fun person(i: Info, m: Member) {
        val plays = i.songs.filter { it.artistId == who }.sumOf { it.plays }
        page.addView(row().apply {
            addView(face(Site.url("avatars", m.avatar), 104))
            addView(column().apply {
                addView(text(m.name, 26f, bold = true).apply { maxLines = 2 })
                addView(text(m.type.replaceFirstChar { it.uppercase() }, 14f, R.color.orange, bold = true), gap(2))
                addView(text("${i.songs.size} songs · ${java.text.NumberFormat.getIntegerInstance().format(plays)} plays", 14f, R.color.text_soft), gap(4))
            }, wide().apply { marginStart = dp(18) })
        }, gap(18))
        m.bio?.let { page.addView(text(it, 15f, R.color.text_soft), gap(16)) }
        page.addView(row().apply {
            if (i.songs.isNotEmpty()) addView(primary("Play all") { Music.play(a, i.songs, 0) }.apply { minHeight = dp(50) }, wide().apply { marginEnd = dp(10) })
            when {
                mine -> addView(second("Upload a song") { a.openTab("Upload") }, wide())
                who == a.store.userId -> {}
                i.friend == null -> addView(second("Add friend") { act({ Site.addFriend(who) }) { refresh() } }, wide())
                i.friend.status == "accepted" -> addView(second("Message") { a.openScreen(ThreadScreen(a, m, i.friend.linkId)) }, wide())
                i.friend.askedByMe -> addView(second("Request sent") {}.apply { isEnabled = false }, wide())
                else -> addView(second("Accept friend") { act({ Site.acceptFriend(i.friend.linkId) }) { refresh() } }, wide())
            }
        }, gap(18))
        page.addView(heading("Songs"), gap(28))
        if (i.songs.isEmpty()) page.addView(text(if (mine) "Songs you publish appear here." else "No songs yet.", 15f, R.color.text_soft), gap(8))
        i.songs.forEachIndexed { n, s ->
            if (s.album != null && s.album != i.songs.getOrNull(n - 1)?.album) page.addView(text(s.album, 14f, R.color.orange, bold = true), gap(12))
            page.addView(songRow(s, null) { Music.play(a, i.songs, n) }, gap(if (n == 0) 8 else 0))
        }
    }
}

/** The full player. */
class PlayerScreen(a: MainActivity) : Screen(a) {
    companion object {
        fun toggle() {
            val p = Music.player ?: return
            if (p.playWhenReady && p.playbackState != Player.STATE_ENDED) { p.pause(); return }
            if (p.playbackState == Player.STATE_ENDED) p.seekTo(0)
            if (p.playbackState == Player.STATE_IDLE) p.prepare()
            p.play()
        }
    }

    private lateinit var artBox: LinearLayout
    private var title: TextView? = null
    private var artist: TextView? = null
    private var button: ImageView? = null
    private var showing: String? = null
    private var dragging = false
    private val bar = SeekBar(a)
    private val at = text("0:00", 13f, R.color.text_soft)
    private val length = text("0:00", 13f, R.color.text_soft)
    private val handler = Handler(Looper.getMainLooper())
    private val tick = object : Runnable { override fun run() { time(); handler.postDelayed(this, 500) } }

    init {
        bar.contentDescription = "Song position"
        bar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(b: SeekBar, value: Int, byHand: Boolean) { if (byHand) at.text = clock(value.toLong()) }
            override fun onStartTrackingTouch(b: SeekBar) { dragging = true }
            override fun onStopTrackingTouch(b: SeekBar) { dragging = false; Music.player?.seekTo(b.progress.toLong()) }
        })
        page.addView(back("Now playing"))
        val side = minOf(a.resources.configuration.screenWidthDp - 40, a.resources.configuration.screenHeightDp - 420, 420).coerceAtLeast(140)
        page.addView(column().apply { gravity = Gravity.CENTER_HORIZONTAL; tag = side; artBox = this }, gap(16))
        page.addView(heading("", 26f).apply { maxLines = 2 }.also { title = it }, gap(26))
        page.addView(text("", 17f, R.color.orange).apply { minHeight = dp(48); gravity = Gravity.CENTER_VERTICAL }.also { artist = it }, gap(0, WRAP_CONTENT))
        page.addView(bar, gap(14))
        page.addView(row().apply { addView(at, wide()); addView(length) }, gap(2))
        page.addView(row().apply {
            gravity = Gravity.CENTER
            addView(icon(R.drawable.ic_prev, "Previous", inner = 14) { Music.player?.seekToPrevious() }, LinearLayout.LayoutParams(dp(60), dp(60)))
            addView(icon(R.drawable.ic_play, "Play", R.color.on_orange, R.color.orange, 20) { toggle() }.also { button = it }, LinearLayout.LayoutParams(dp(76), dp(76)).apply { marginStart = dp(26); marginEnd = dp(26) })
            addView(icon(R.drawable.ic_next, "Next", inner = 14) { Music.player?.seekToNext() }, LinearLayout.LayoutParams(dp(60), dp(60)))
        }, gap(20))
        page.addView(text("Songs played from start to end count as a play.", 13f, R.color.text_soft).apply { gravity = Gravity.CENTER }, gap(22))
    }

    override fun render() = update()
    override fun shown() { handler.removeCallbacks(tick); handler.post(tick) }
    override fun hidden() = handler.removeCallbacks(tick)

    fun update() {
        val p = Music.player ?: return
        val item = p.currentMediaItem ?: return
        val d = item.mediaMetadata
        if (showing != item.mediaId) {
            showing = item.mediaId
            artBox.removeAllViews()
            artBox.addView(picture(d.artworkUri?.toString(), artBox.tag as Int, 20))
            title?.text = d.title
            artist?.text = d.artist
            artist?.contentDescription = "Open ${d.artist}"
            artist?.setOnClickListener { d.extras?.getString("artistId")?.let { a.openScreen(ArtistScreen(a, it)) } }
        }
        val playing = p.playWhenReady && p.playbackState != Player.STATE_ENDED
        button?.setImageResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play)
        button?.contentDescription = if (playing) "Pause" else "Play"
        time()
    }

    private fun time() {
        val p = Music.player ?: return
        val total = p.duration.coerceAtLeast(0)
        bar.max = total.toInt()
        length.text = clock(total)
        if (!dragging) { bar.progress = p.currentPosition.toInt(); at.text = clock(p.currentPosition) }
    }
    private fun clock(ms: Long) = "%d:%02d".format(ms / 60_000, ms / 1000 % 60)
}
