package com.orangesoundguild.tracker

import android.app.AlertDialog
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.text.InputFilter
import android.text.InputType
import android.text.util.Linkify
import android.text.method.LinkMovementMethod
import android.widget.ImageView
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import android.widget.ScrollView
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlin.concurrent.thread

/** Today's messages show a time, older ones a date. */
fun whenSent(iso: String): String = runCatching {
    val t = OffsetDateTime.parse(iso).atZoneSameInstant(ZoneId.systemDefault())
    if (t.toLocalDate() == LocalDate.now()) t.format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)) else t.format(DateTimeFormatter.ofPattern("d MMM"))
}.getOrDefault("")

class ChatScreen(a: MainActivity) : Screen(a) {
    private var friends: List<Friend>? = null
    private val handler = Handler(Looper.getMainLooper())
    private val again = object : Runnable { override fun run() { refresh(); handler.postDelayed(this, 45_000) } }

    override fun shown() { handler.removeCallbacks(again); handler.post(again) }
    override fun hidden() = handler.removeCallbacks(again)
    private fun refresh() = load({ Site.friends() }) { friends = it }

    override fun render() {
        page.removeAllViews()
        page.addView(heading("Chat", 30f))
        problem?.let { page.addView(notice(it), gap(18)); page.addView(second("Try again") { refresh() }, gap(10, WRAP_CONTENT)) }
        val all = friends
        if (all == null) { if (busy) page.addView(loading("messages")); return }
        val asking = all.filter { it.status == "pending" && !it.askedByMe }
        if (asking.isNotEmpty()) page.addView(heading("Friend requests", 18f), gap(22))
        asking.forEach { f ->
            page.addView(row().apply {
                addView(face(Site.url("avatars", f.member.avatar), 48))
                addView(line(f.member.name, 16f, bold = true), wide().apply { marginStart = dp(14) })
                addView(button("Accept", R.color.orange, R.color.on_orange) { act({ Site.acceptFriend(f.linkId) }) { refresh() } }, LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)))
                addView(quiet("Decline") { act({ Site.removeFriend(f.linkId) }) { refresh() } })
            }, gap(12))
        }
        val talking = all.filter { it.status == "accepted" }
        if (talking.isEmpty()) {
            page.addView(heading("No friends to message yet", 18f), gap(32))
            page.addView(text("Open an artist's page and tap Add friend. Once they accept, you can message each other.", 15f, R.color.text_soft), gap(6))
            page.addView(primary("Find artists") { a.openTab("Discover") }, gap(20))
        }
        talking.forEach { f ->
            page.addView(row().apply {
                background = ripple(R.color.background, 12)
                setPadding(0, dp(10), 0, dp(10))
                addView(face(Site.url("avatars", f.member.avatar), 56))
                addView(column().apply {
                    addView(line(f.member.name, 16f, bold = true))
                    addView(line(f.last?.let { (if (it.from == a.store.userId) "You: " else "") + (it.body?.replace('\n', ' ') ?: "Sent a file") } ?: "Say hello", 14f, if (f.unread > 0) R.color.text else R.color.text_soft))
                }, wide().apply { marginStart = dp(14); marginEnd = dp(10) })
                addView(column().apply {
                    gravity = Gravity.END
                    f.last?.let { addView(text(whenSent(it.at), 12f, R.color.text_soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT)) }
                    if (f.unread > 0) addView(text("${f.unread}", 12f, R.color.on_orange, bold = true).apply {
                        background = rounded(R.color.orange, 12); gravity = Gravity.CENTER; minWidth = dp(24); setPadding(dp(7), dp(3), dp(7), dp(3))
                        contentDescription = "${f.unread} unread"
                    }, gap(4, WRAP_CONTENT))
                })
                isFocusable = true
                setOnClickListener { a.openScreen(ThreadScreen(a, f.member, f.linkId)) }
            }, gap(2))
        }
        val waiting = all.filter { it.status == "pending" && it.askedByMe }
        if (waiting.isNotEmpty()) page.addView(text("Waiting for: " + waiting.joinToString { it.member.name }, 14f, R.color.text_soft), gap(24))
    }
}

class ThreadScreen(a: MainActivity, private val other: Member, private val linkId: String) : Screen(a) {
    private var messages: List<Message>? = null
    private var sending = false
    private var choosing = false
    private var photo: ByteArray? = null
    private val preview = column().apply { visibility = View.GONE }
    private lateinit var photoButton: View
    private lateinit var sendButton: View
    private val scroll = ScrollView(a).apply { isFillViewport = true; addView(page, MATCH_PARENT, WRAP_CONTENT) }
    private val box = field("Message ${other.name}", 5).apply {
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
        filters = arrayOf(InputFilter.LengthFilter(4000))
    }
    override val root: View = column().apply {
        setPadding(dp(16), dp(8), dp(16), dp(8))
        addView(row().apply {
            addView(back(other.name), wide())
            addView(quiet("Remove") { remove() }.apply { contentDescription = "Remove ${other.name} as a friend" })
        })
        addView(scroll, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        addView(preview)
        addView(row().apply {
            gravity = Gravity.BOTTOM
            photoButton = icon(R.drawable.ic_photo, "Attach photo", R.color.text_soft, inner = 14) { choosePhoto() }
            addView(photoButton, LinearLayout.LayoutParams(dp(48), dp(52)))
            addView(box, wide())
            sendButton = icon(R.drawable.ic_send, "Send", R.color.on_orange, R.color.orange, 14) { send() }
            addView(sendButton, LinearLayout.LayoutParams(dp(52), dp(52)).apply { marginStart = dp(8) })
        }, gap(8))
    }
    private val handler = Handler(Looper.getMainLooper())
    private var asking = false
    private var open = false
    private val again = object : Runnable { override fun run() { check(); handler.postDelayed(this, 8_000) } }

    init { page.setPadding(0, dp(8), 0, dp(8)); page.gravity = Gravity.BOTTOM }

    override fun shown() { open = true; handler.removeCallbacks(again); handler.post(again) }
    override fun hidden() { open = false; handler.removeCallbacks(again) }

    /** First all recent messages, then only new ones. */
    private fun check() {
        if (asking) return
        asking = true
        val had = messages
        thread {
            val result = runCatching { Site.thread(other.id, had?.lastOrNull()?.at) }
            a.runOnUiThread {
                asking = false
                if (a.isDestroyed || !open) return@runOnUiThread
                result.onSuccess { new ->
                    val first = messages == null || problem != null
                    problem = null
                    val now = messages.orEmpty()
                    val fresh = new.filter { n -> now.none { it.id == n.id } }
                    messages = now + fresh
                    if (fresh.isNotEmpty() || first) { render(); scroll.post { scroll.fullScroll(View.FOCUS_DOWN); box.takeIf { it.hasFocus() }?.requestFocus() } }
                }.onFailure { val said = a.explain(it); if (said != problem) { problem = said; render() } }
            }
        }
    }

    private fun controls() {
        box.isEnabled = !sending
        photoButton.isEnabled = !sending && !choosing
        sendButton.isEnabled = !sending && !choosing
        sendButton.alpha = if (sending || choosing) 0.5f else 1f
    }

    private fun showPreview() {
        preview.removeAllViews()
        preview.visibility = if (photo == null) View.GONE else View.VISIBLE
        photo?.let { bytes ->
            preview.addView(row().apply {
                addView(picture(null, 72, 10).apply {
                    Images.decode(bytes, dp(72))?.let { imageTintList = null; setPadding(0, 0, 0, 0); setImageBitmap(it) }
                    contentDescription = "Selected photo"
                })
                addView(text("Photo ready to send", 14f, R.color.text_soft), wide().apply { marginStart = dp(12) })
                addView(quiet("Remove photo") { if (!sending) { photo = null; showPreview() } }.apply { isEnabled = !sending })
            }, gap(8))
        }
    }

    private fun choosePhoto() {
        if (sending || choosing) return
        a.pick("image/*") { uri ->
            choosing = true; controls()
            thread {
                val result = runCatching {
                    (a.contentResolver.openInputStream(uri) ?: throw java.io.IOException("Unreadable photo")).use { ChatPhoto.prepare(it) }
                }
                a.runOnUiThread {
                    if (a.isDestroyed) return@runOnUiThread
                    choosing = false; controls()
                    result.onSuccess { photo = it; showPreview() }.onFailure { a.say(it.message ?: "That photo could not be opened") }
                }
            }
        }
    }

    private fun send() {
        val body = box.text.toString().trim()
        if ((body.isEmpty() && photo == null) || sending || choosing) return
        val attached = photo
        sending = true; controls(); showPreview()
        thread {
            val result = runCatching { Site.sendMessage(other.id, body, attached) }
            a.runOnUiThread {
                sending = false
                if (a.isDestroyed) return@runOnUiThread
                controls(); showPreview()
                result.onSuccess { if (box.text.toString().trim() == body) box.setText(""); photo = null; showPreview(); check() }
                    .onFailure { a.say(if (it is RefusedException) (it.message ?: "The photo or message could not be sent.") else a.explain(it)) }
            }
        }
    }

    private fun remove() {
        AlertDialog.Builder(a).setTitle("Remove ${other.name}?")
            .setMessage("You will no longer be friends, and neither of you can send new messages.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Remove") { _, _ -> act({ Site.removeFriend(linkId) }) { a.goBack() } }.show()
    }

    override fun render() {
        page.removeAllViews()
        problem?.let { page.addView(notice(it)) }
        val all = messages
        if (all == null) { if (problem == null) page.addView(loading("messages")); return }
        if (all.isEmpty()) page.addView(text("No messages yet. Say hello.", 15f, R.color.text_soft).apply { gravity = Gravity.CENTER })
        all.forEachIndexed { i, m ->
            val mine = m.from != other.id
            page.addView(column().apply {
                background = rounded(if (mine) R.color.mine else R.color.surface, 18)
                setPadding(dp(14), dp(10), dp(14), dp(8))
                m.file?.let { path ->
                    val url = Site.url("chat-images", path)
                    val video = path.substringAfterLast('.').lowercase() in setOf("mp4", "mov", "webm", "3gp", "m4v", "mkv")
                    if (video || url == null) addView(second(if (url == null) "File not available" else "Play video") { url?.let { a.open(Uri.parse(it), null) } })
                    else addView(picture(url, 220, 12).apply { contentDescription = "Open picture"; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES; setOnClickListener { a.openScreen(ChatPhotoScreen(a, url)) } })
                }
                m.body?.let { addView(text(it, 16f).apply {
                    maxWidth = dp(280)
                    setLinkTextColor(color(R.color.tracking_green))
                    Linkify.addLinks(this, Linkify.WEB_URLS)
                    movementMethod = LinkMovementMethod.getInstance()
                }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT)) }
                addView(text(whenSent(m.at), 11f, R.color.text_soft), gap(3, WRAP_CONTENT))
                if (mine) setOnLongClickListener { delete(m); true }
            }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply {
                gravity = if (mine) Gravity.END else Gravity.START
                topMargin = dp(if (i > 0 && all[i - 1].from == m.from) 4 else 12)
            })
        }
    }

    private fun delete(m: Message) {
        AlertDialog.Builder(a).setTitle("Delete this message?").setNegativeButton("Cancel", null)
            .setPositiveButton("Delete") { _, _ -> act({ Site.deleteMessage(m.id) }) { messages = messages?.filter { it.id != m.id }; render() } }.show()
    }
}

/** A private chat photo stays inside the app rather than opening a browser. */
class ChatPhotoScreen(a: MainActivity, private val url: String) : Screen(a) {
    override fun render() {
        page.removeAllViews()
        page.addView(back("Photo"))
        page.addView(ImageView(a).apply {
            contentDescription = "Chat photo"
            scaleType = ImageView.ScaleType.FIT_CENTER
            Images.into(this, url, 1600, crop = false)
        }, LinearLayout.LayoutParams(MATCH_PARENT, dp(520)))
    }
}
