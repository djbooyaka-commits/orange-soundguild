package com.orangesoundguild.tracker

import android.graphics.Bitmap
import android.net.Uri
import android.provider.OpenableColumns
import android.text.InputFilter
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import android.widget.TextView
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread

/** Publishes one song to the member's Orange Sound Guild page. */
class UploadScreen(a: MainActivity) : Screen(a) {
    private val genres = listOf("Electronic", "House", "Tech House", "Drum and Bass", "Afro House", "Afrobeats", "Amapiano", "Indie", "Lo-fi", "Ambient", "Jazz", "Techno", "Psytrance", "Hip-hop", "Other")
    private class Audio(val uri: Uri, val name: String, val type: String, val size: Long)
    private var account: String? = null
    private var audio: Audio? = null
    private var cover: ByteArray? = null
    private var genre: String? = null
    private var sending = false
    private var button: TextView? = null
    private val title = field("Song title").apply { filters = arrayOf(InputFilter.LengthFilter(80)); layoutParams = gap(8) }

    override fun shown() { if (account == null) load({ Site.member(Site.me)?.type ?: "fan" }) { account = it } }

    override fun render() {
        page.removeAllViews()
        page.addView(heading("Upload a song", 30f))
        problem?.let { page.addView(notice(it), gap(18)); if (account == null) page.addView(second("Try again") { shown() }, gap(10, WRAP_CONTENT)) }
        if (account == null) { if (busy) page.addView(loading("your account")); return }
        if (account != "artist" && account != "pioneer") {
            page.addView(text("Uploading is for Artist and Pioneer accounts. Yours is a ${account!!.replaceFirstChar { it.uppercase() }} account.", 16f, R.color.text_soft), gap(16))
            return
        }
        page.addView(row().apply {
            val art = cover
            addView(picture(null, 108, 16).apply {
                if (art != null) Images.decode(art, dp(108))?.let { setPadding(0, 0, 0, 0); imageTintList = null; scaleType = android.widget.ImageView.ScaleType.CENTER_CROP; setImageBitmap(it) }
            })
            addView(column().apply {
                addView(second(if (art == null) "Choose cover" else "Change cover") { chooseCover() })
                addView(text("Optional picture", 13f, R.color.text_soft).apply { gravity = Gravity.CENTER }, gap(6))
            }, wide().apply { marginStart = dp(16) })
        }, gap(22))
        page.addView(heading("Audio file", 16f), gap(24))
        page.addView(second(audio?.let { "${it.name} · ${"%.1f".format(it.size / 1_048_576.0)} MB" } ?: "Choose audio file") { chooseAudio() }, gap(8))
        page.addView(text("MP3, M4A, AAC or OGG. For WAV or FLAC, use the website, which converts it for you.", 13f, R.color.text_soft), gap(6))
        page.addView(heading("Title", 16f), gap(24))
        page.addView(title)
        page.addView(heading("Genre", 16f), gap(24))
        page.addView(shelf(genres.map { g -> chip(g, g == genre) { genre = g; keepPlace() } }), edge(8))
        page.addView(primary(if (sending) "Publishing…" else "Publish") { publish() }.apply { isEnabled = !sending; alpha = if (sending) 0.6f else 1f }.also { button = it }, gap(32))
        page.addView(text(if (sending) "Keep the app open until this finishes." else "Your song appears on your page and in New releases.", 13f, R.color.text_soft), gap(10))
    }

    /** Redraws without sending the genre list back to its start. */
    private fun keepPlace() {
        fun shelf() = (0 until page.childCount).map { page.getChildAt(it) }.filterIsInstance<android.widget.HorizontalScrollView>().firstOrNull()
        val x = shelf()?.scrollX ?: 0
        render()
        shelf()?.let { it.post { it.scrollTo(x, 0) } }
    }

    private fun chooseAudio() { if (!sending) a.pick("audio/*") { uri ->
        var name = "song.mp3"; var size = 0L
        a.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { if (it.moveToFirst()) { name = it.getString(0) ?: name; size = if (it.isNull(1)) 0 else it.getLong(1) } }
        val ext = name.substringAfterLast('.', "").lowercase()
        val type = TYPES[ext] ?: a.contentResolver.getType(uri)?.takeIf { it in TYPES.values }
        if (type == null) { a.say("Choose an MP3, M4A, AAC or OGG file. Use the website for WAV or FLAC."); return@pick }
        audio = Audio(uri, name, type, size)
        if (title.text.isBlank()) title.setText(name.substringBeforeLast('.').replace(Regex("[_-]+"), " ").trim())
        render()
    } }

    private fun chooseCover() { if (!sending) a.pick("image/*") { uri ->
        thread {
            val jpg = runCatching {
                val bmp = Images.decode(a.contentResolver.openInputStream(uri)!!.use { it.readBytes() }, 1200)!!
                val scale = minOf(1f, 1200f / maxOf(bmp.width, bmp.height))
                val small = Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt().coerceAtLeast(1), (bmp.height * scale).toInt().coerceAtLeast(1), true)
                ByteArrayOutputStream().also { small.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
            }.getOrNull()
            a.runOnUiThread { if (jpg == null) a.say("That picture could not be opened") else { cover = jpg; render() } }
        }
    } }

    private fun publish() {
        val file = audio; val name = title.text.toString().trim(); val style = genre
        if (sending) return
        if (file == null) { a.say("Choose an audio file"); return }
        if (name.isEmpty()) { a.say("Add a title"); return }
        if (style == null) { a.say("Choose a genre"); return }
        sending = true
        problem = null
        val art = cover
        render()
        thread {
            val copy = File(a.cacheDir, "upload-${System.nanoTime()}")
            val result = runCatching {
                (a.contentResolver.openInputStream(file.uri) ?: throw IOException("Unreadable file")).use { from -> copy.outputStream().use { from.copyTo(it) } }
                if (copy.length() == 0L) throw RefusedException("That audio file is empty.")
                var last = -1
                Site.upload(name, style, copy, file.name, file.type, art) { p -> if (p != last) { last = p; a.runOnUiThread { button?.text = if (p < 100) "Uploading $p%" else "Finishing…" } } }
            }
            copy.delete()
            a.runOnUiThread {
                if (a.isDestroyed) return@runOnUiThread
                sending = false
                result.onSuccess {
                    audio = null; cover = null; genre = null; title.setText("")
                    render()
                    a.say("“$name” is published")
                    a.openTab("Profile")
                }.onFailure { problem = a.explain(it); render(); (root as? android.widget.ScrollView)?.smoothScrollTo(0, 0) }
            }
        }
    }

    companion object {
        val TYPES = mapOf("mp3" to "audio/mpeg", "m4a" to "audio/mp4", "aac" to "audio/aac", "ogg" to "audio/ogg", "oga" to "audio/ogg", "opus" to "audio/opus")
    }
}
