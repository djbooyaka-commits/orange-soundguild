package com.orangesoundguild.tracker

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Handler
import android.os.Looper
import android.text.TextUtils
import android.util.LruCache
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.view.ViewCompat
import java.net.URL
import java.util.concurrent.Executors
import kotlin.concurrent.thread

/** Loads artwork off the main thread and keeps recent pictures in memory. */
object Images {
    private val memory = object : LruCache<String, Bitmap>((Runtime.getRuntime().maxMemory() / 8).toInt()) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount
    }
    private val pool = Executors.newFixedThreadPool(4)
    private val main = Handler(Looper.getMainLooper())

    fun into(view: ImageView, url: String?, side: Int, crop: Boolean = true) {
        view.tag = url
        if (url == null) return
        val key = "${url.substringBefore('?')}@$side"
        memory.get(key)?.let { show(view, it, crop); return }
        pool.execute {
            val bmp = runCatching {
                val bytes = URL(url).openConnection().apply { connectTimeout = 15_000; readTimeout = 20_000 }.getInputStream().use { it.readBytes() }
                decode(bytes, side)
            }.getOrNull() ?: return@execute
            memory.put(key, bmp)
            main.post { if (view.tag == url) show(view, bmp, crop) }
        }
    }

    fun decode(bytes: ByteArray, side: Int): Bitmap? {
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
        var sample = 1
        while (minOf(size.outWidth, size.outHeight) / (sample * 2) >= side) sample *= 2
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
    }

    private fun show(view: ImageView, bmp: Bitmap, crop: Boolean) {
        view.setPadding(0, 0, 0, 0)
        view.imageTintList = null
        view.scaleType = if (crop) ImageView.ScaleType.CENTER_CROP else ImageView.ScaleType.FIT_CENTER
        view.setImageBitmap(bmp)
    }
}

/** The app's building blocks, so every screen looks the same. */
open class Ui(protected val c: Context) {
    fun column() = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL }
    fun row() = LinearLayout(c).apply { gravity = Gravity.CENTER_VERTICAL }
    fun dp(n: Int) = (n * c.resources.displayMetrics.density).toInt()
    fun color(id: Int) = c.getColor(id)
    fun gap(top: Int, width: Int = MATCH_PARENT) = LinearLayout.LayoutParams(width, WRAP_CONTENT).apply { topMargin = dp(top) }
    fun wide() = LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f)
    fun rounded(fill: Int, radius: Int) = GradientDrawable().apply { setColor(color(fill)); cornerRadius = dp(radius).toFloat() }
    fun ripple(fill: Int, radius: Int) = RippleDrawable(ColorStateList.valueOf(0x22FFFFFF), rounded(fill, radius), null)

    fun text(value: String, size: Float, ink: Int = R.color.text, bold: Boolean = false) = TextView(c).apply {
        text = value
        textSize = size
        setTextColor(color(ink))
        if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
    }
    fun line(value: String, size: Float, ink: Int = R.color.text, bold: Boolean = false) = text(value, size, ink, bold).apply { isSingleLine = true; ellipsize = TextUtils.TruncateAt.END }
    fun heading(value: String, size: Float = 22f) = text(value, size, bold = true).apply { ViewCompat.setAccessibilityHeading(this, true) }

    fun notice(value: String) = text(value, 14f).apply {
        background = rounded(R.color.surface, 12).apply { setStroke(dp(1), color(R.color.line)) }
        setPadding(dp(14), dp(12), dp(14), dp(12))
    }
    fun loading(what: String) = ProgressBar(c).apply {
        contentDescription = "Loading $what"
        layoutParams = LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(48); gravity = Gravity.CENTER_HORIZONTAL }
    }

    fun button(label: String, fill: Int, ink: Int, tap: () -> Unit) = Button(c).apply {
        text = label
        isAllCaps = false
        textSize = 15f
        stateListAnimator = null
        minWidth = 0
        minimumWidth = 0
        setTextColor(color(ink))
        setPadding(dp(18), 0, dp(18), 0)
        background = ripple(fill, 24)
        setOnClickListener { tap() }
    }
    fun primary(label: String, tap: () -> Unit) = button(label, R.color.orange, R.color.on_orange, tap).apply { textSize = 17f; minHeight = dp(56) }
    fun second(label: String, tap: () -> Unit) = button(label, R.color.raised, R.color.text, tap).apply { minHeight = dp(48) }
    fun quiet(label: String, tap: () -> Unit) = button(label, R.color.background, R.color.text_soft, tap).apply { minHeight = dp(48) }

    fun icon(drawable: Int, label: String, ink: Int = R.color.text, fill: Int? = null, inner: Int = 12, tap: () -> Unit) = ImageView(c).apply {
        setImageResource(drawable)
        imageTintList = ColorStateList.valueOf(color(ink))
        contentDescription = label
        setPadding(dp(inner), dp(inner), dp(inner), dp(inner))
        background = if (fill != null) ripple(fill, 60) else RippleDrawable(ColorStateList.valueOf(0x22FFFFFF), null, rounded(R.color.text, 60))
        isFocusable = true
        setOnClickListener { tap() }
    }

    /** Artwork with a drawn stand-in until (or unless) a picture exists. */
    fun picture(url: String?, side: Int, radius: Int, standIn: Int = R.drawable.ic_song) = ImageView(c).apply {
        setImageResource(standIn)
        imageTintList = ColorStateList.valueOf(color(R.color.orange))
        val p = dp(side) * 3 / 10
        setPadding(p, p, p, p)
        background = rounded(R.color.raised, radius)
        clipToOutline = true
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        layoutParams = LinearLayout.LayoutParams(dp(side), dp(side))
        Images.into(this, url, dp(side))
    }
    fun face(url: String?, side: Int) = picture(url, side, side / 2, R.drawable.ic_person)

    fun field(hint: String, lines: Int = 1) = EditText(c).apply {
        this.hint = hint
        textSize = 16f
        setTextColor(color(R.color.text))
        setHintTextColor(color(R.color.text_soft))
        background = rounded(R.color.surface, 14).apply { setStroke(dp(1), color(R.color.line)) }
        setPadding(dp(16), dp(12), dp(16), dp(12))
        minHeight = dp(52)
        if (lines == 1) isSingleLine = true else maxLines = lines
    }

    fun chip(label: String, on: Boolean, tap: () -> Unit) =
        button(label, if (on) R.color.orange else R.color.surface, if (on) R.color.on_orange else R.color.text, tap).apply {
            isSelected = on
            layoutParams = LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)).apply { marginEnd = dp(8) }
        }
    fun shelf(items: List<View>) = HorizontalScrollView(c).apply {
        isHorizontalScrollBarEnabled = false
        clipToPadding = false
        // Runs to the edges of the screen, past the page's own margin.
        setPadding(dp(20), 0, dp(20), 0)
        addView(row().apply { gravity = Gravity.TOP; items.forEach { addView(it) } })
    }

    fun edge(top: Int) = gap(top).apply { marginStart = -dp(20); marginEnd = -dp(20) }

    fun songRow(s: Song, rank: Int?, tap: () -> Unit) = row().apply {
        background = ripple(R.color.background, 12)
        setPadding(0, dp(7), 0, dp(7))
        if (rank != null) addView(text("$rank", 16f, R.color.text_soft, bold = true).apply { gravity = Gravity.CENTER }, LinearLayout.LayoutParams(dp(34), WRAP_CONTENT))
        addView(picture(Site.url("covers", s.cover), 56, 10))
        addView(column().apply {
            addView(line(s.title, 16f, bold = true))
            addView(line(s.artist, 14f, R.color.text_soft))
        }, wide().apply { marginStart = dp(14); marginEnd = dp(10) })
        addView(text(count(s.plays), 13f, R.color.text_soft))
        contentDescription = "Play ${s.title} by ${s.artist}, ${s.plays} plays"
        isFocusable = true
        setOnClickListener { tap() }
    }

    private fun count(n: Int) = if (n >= 10_000) "${n / 1000}k" else java.text.NumberFormat.getIntegerInstance().format(n)
}

/** One full screen inside the app. */
abstract class Screen(protected val a: MainActivity) : Ui(a) {
    val page = column().apply { setPadding(dp(20), dp(20), dp(20), dp(28)); clipToPadding = false; clipChildren = false }
    open val root: View by lazy { scrolling(page) }
    protected var busy = false
    protected var problem: String? = null
    private var request = 0

    abstract fun render()
    open fun shown() {}
    open fun hidden() {}

    protected fun scrolling(content: View) = ScrollView(a).apply { isFillViewport = true; addView(content, MATCH_PARENT, WRAP_CONTENT) }
    protected fun back(title: String) = row().apply {
        addView(a.ui.icon(R.drawable.ic_back, "Back") { a.goBack() }, LinearLayout.LayoutParams(dp(48), dp(48)).apply { marginStart = -dp(12) })
        addView(line(title, 20f, bold = true), wide())
    }

    /** Runs [job] off the main thread; only the newest answer is shown. */
    protected fun <T> load(job: () -> T, done: (T) -> Unit) {
        val mine = ++request
        busy = true
        problem = null
        render()
        thread {
            val result = runCatching(job)
            a.runOnUiThread {
                if (mine != request || a.isDestroyed) return@runOnUiThread
                busy = false
                result.onSuccess(done).onFailure { problem = a.explain(it) }
                render()
            }
        }
    }

    /** A single tap action that must not be lost when the screen reloads. */
    protected fun act(job: () -> Unit, done: () -> Unit) = thread {
        val result = runCatching(job)
        a.runOnUiThread { if (!a.isDestroyed) result.onSuccess { done() }.onFailure { a.failed(it) } }
    }
}
