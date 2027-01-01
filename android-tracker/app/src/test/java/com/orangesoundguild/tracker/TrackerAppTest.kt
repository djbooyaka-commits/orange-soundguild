package com.orangesoundguild.tracker

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class TrackerAppTest {
    private fun views(v: View): List<View> = listOf(v) + ((v as? ViewGroup)?.let { g -> (0 until g.childCount).flatMap { views(g.getChildAt(it)) } } ?: emptyList())
    private fun MainActivity.button(label: String) = views(window.decorView).filterIsInstance<Button>().first { it.text.toString() == label }

    /** Saves the screen for a person to look at when SCREEN_DIR is set. */
    private fun MainActivity.save(name: String) {
        val dir = System.getenv("SCREEN_DIR") ?: return
        val v = window.decorView
        v.measure(View.MeasureSpec.makeMeasureSpec(780, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(1688, View.MeasureSpec.EXACTLY))
        v.layout(0, 0, 780, 1688)
        val bmp = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
        v.draw(Canvas(bmp))
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @org.junit.Before fun resetTracking() { System.setProperty("https.proxyHost", "127.0.0.1"); System.setProperty("https.proxyPort", "1"); /* tests never reach the live site */ shadowOf(RuntimeEnvironment.getApplication()).declareComponentUnbindable(android.content.ComponentName(RuntimeEnvironment.getApplication(), MusicService::class.java)); TrackerState.clear(); Site.init(RuntimeEnvironment.getApplication()); Store(RuntimeEnvironment.getApplication()).disconnect() }

    private fun member() = Store(RuntimeEnvironment.getApplication()).apply {
        key = "test-key"; userId = "me"; username = "tester"; refreshToken = "r"; accessToken = "t"; accessUntil = "${Long.MAX_VALUE}"
    }
    private fun set(o: Any, name: String, value: Any?) = o.javaClass.getDeclaredField(name).apply { isAccessible = true }.set(o, value)
    private fun MainActivity.screen() = MainActivity::class.java.getDeclaredField("current").apply { isAccessible = true }.get(this) as Screen
    private fun MainActivity.draw(name: String) { screen().hidden(); screen().render(); shadowOf(mainLooper).idle(); save(name) }
    private fun app(): MainActivity { member(); return Robolectric.buildActivity(MainActivity::class.java).setup().get() }

    @Test fun selectBeforeStartAndNoAccessDoesNotStartListening() {
        val a = app()
        a.openTab("Tracker")
        val list = listOf(RoomPlaylist("1", "My playlist", "My room", 0, "spotify", "https://open.spotify.com/playlist/1"))
        (a.screen() as TrackerScreen).playlists = list
        a.screen().render()
        a.button("Select").performClick()
        assertEquals("1", TrackerState.picks()["spotify"]!!.id)
        a.button("Start tracking").performClick()
        assertFalse(TrackerState.enabled)
        val dialog = org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog()
        assertNotNull(dialog)
        assertTrue(org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().isShowing)
        a.save("music-access")
    }

    // Same published example the website's test uses, so both sides must agree.
    @Test fun challengeMatchesTheWebsite() =
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", Connect.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))

    @Test fun connectOpensTheSiteWithoutTheSecret() {
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        a.save("welcome")
        a.button("Connect my account").performClick()
        val opened = shadowOf(a).nextStartedActivity.data!!
        val verifier = Store(a).verifier!!
        assertEquals("/connect-phone", opened.path)
        assertEquals(Connect.challenge(verifier), opened.getQueryParameter("challenge"))
        assertFalse(opened.toString().contains(verifier))
    }

    @Test fun aLinkThisPhoneDidNotAskForIsIgnored() {
        val link = Intent(Intent.ACTION_VIEW, Uri.parse("osgtracker://connect?code=someone-elses-code"))
        val a = Robolectric.buildActivity(MainActivity::class.java, link).setup().get()
        assertNull(Store(a).key)
        assertTrue(a.button("Connect my account").isEnabled)
    }

    @Test fun playlistsOpenInTheirOwnMusicApp() {
        val list = Api.parsePlaylists(JSONObject("""{"playlists":[
          {"id":"1","name":"Orange Sound Guild Top Picks of the Week","room":"Big L.FM","points":256,"platform":"spotify","url":"https://open.spotify.com/playlist/1"},
          {"id":"2","name":"Late Night","room":"Night Room","points":0,"platform":"youtube","url":"https://music.youtube.com/playlist?list=2"},
          {"id":"3","name":"Hi-Fi","room":"Night Room","points":12,"platform":"tidal","url":"https://tidal.com/playlist/3"}]}"""))
        assertEquals(listOf("com.spotify.music", "com.google.android.apps.youtube.music", "com.aspiro.tidal"), list.map { MusicApps.forPlaylist(it)!!.packageName })

        val a = app()
        a.openTab("Tracker")
        (a.screen() as TrackerScreen).playlists = list
        a.screen().render()
        shadowOf(a.mainLooper).idle()
        a.save("home")
        a.button("Open").performClick()
        assertEquals("com.spotify.music", shadowOf(a).nextStartedActivity.`package`)
        a.button("Tidal").performClick()
        assertEquals(1, views(a.window.decorView).filterIsInstance<Button>().count { it.text == "Open" })
    }

    private fun song(n: Int, title: String, artist: String) = Site.parseSong(JSONObject("""{"id":"$n","user_id":"u$n","title":"$title","genre":"House","audio_url":"a","plays_count":${900 - n * 70},"profiles":{"username":"$artist"}}"""), if (n == 2) listOf("Kaya", "kaya") else emptyList())

    @Test fun songsCreditEveryArtistOnce() = assertEquals("Lena & Kaya", song(2, "x", "Lena").artist)

    @Test fun uploadNamesAreSafe() {
        assertEquals("My_song__1_.mp3", Site.safeName("My song (1).mp3"))
        assertEquals("audio-file.mp3", Site.safeName("音楽"))
    }

    /** Only songs heard from start to end count, the same as on the website. */
    @Test fun onlyFullPlaysCount() {
        val p = PlayCounter()
        p.begin(0); assertTrue(p.finish()); assertFalse("counted twice", p.finish())
        p.begin(0); p.moved(30_000, 170_000); assertFalse("skipped ahead", p.finish())
        p.begin(0); p.moved(60_000, 20_000); p.moved(40_000, 60_000); assertTrue("went back only", p.finish())
        p.begin(90_000); assertFalse("started late", p.finish())
        p.begin(0); p.moved(30_000, 170_000); assertTrue("starting over is a new play", p.moved(171_000, 0)); assertTrue(p.finish())
        assertTrue("replay after the end", p.moved(180_000, 0)); assertTrue(p.finish())
    }

    @Test fun anOlderConnectionIsAskedToConnectAgain() {
        Store(RuntimeEnvironment.getApplication()).key = "from-0.2"
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        assertTrue(a.button("Connect my account").isEnabled)
    }

    @Test fun trackingGreenOnlyWhenConnectedAndStopsAcrossTabs() {
        val a = app()
        a.openTab("Tracker")
        TrackerState.choose(RoomPlaylist("1", "My playlist", "My room", 0, "spotify", "https://open.spotify.com/playlist/1"))
        TrackerState.start(); TrackerState.connected = true
        a.screen().render()
        val status = views(a.window.decorView).filterIsInstance<android.widget.TextView>().first { it.text.toString().startsWith("● Tracking ON") }
        assertEquals(a.getColor(R.color.tracking_green), status.currentTextColor)
        a.save("tracking-on")
        a.openTab("Chat"); a.updateTrackingIndicator()
        assertTrue(views(a.window.decorView).any { it.contentDescription?.toString() == "Tracker tab, tracking ON" })
        TrackerState.stop(); a.updateTrackingIndicator()
        assertFalse(views(a.window.decorView).any { it.contentDescription?.toString() == "Tracker tab, tracking ON" })
        a.openTab("Tracker"); a.screen().render(); a.save("tracking-off")
    }

    @Test fun chatLinksOpenAndPhotoPickerPreviewsWithoutSending() {
        val a = app()
        val m = Member("u1", "Lena", null, null, "artist")
        a.openScreen(ThreadScreen(a, m, "l1"))
        a.screen().hidden()
        set(a.screen(), "messages", listOf(Message("1", "u1", "me", "Visit https://orangesoundguild.com/discover", null, java.time.OffsetDateTime.now().toString(), true)))
        a.screen().render()
        val text = views(a.window.decorView).filterIsInstance<android.widget.TextView>().first { it.text.toString().startsWith("Visit https:") }
        val spans = (text.text as android.text.Spanned).getSpans(0, text.text.length, android.text.style.URLSpan::class.java)
        assertEquals(1, spans.size)
        spans[0].onClick(text)
        assertEquals("https://orangesoundguild.com/discover", shadowOf(a).nextStartedActivity.data.toString())
        views(a.window.decorView).first { it.contentDescription == "Attach photo" }.performClick()
        assertEquals("image/*", shadowOf(a).nextStartedActivity.type)
        val bitmap = Bitmap.createBitmap(80, 60, Bitmap.Config.ARGB_8888)
        val bytes = java.io.ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
        val photo = ChatPhoto.prepare(bytes.inputStream())
        assertEquals(80, android.graphics.BitmapFactory.decodeByteArray(photo, 0, photo.size).width)
        set(a.screen(), "photo", photo)
        ThreadScreen::class.java.getDeclaredMethod("showPreview").apply { isAccessible = true }.invoke(a.screen())
        assertTrue(views(a.window.decorView).any { it.contentDescription == "Selected photo" })
        a.save("chat-photo-link")
        a.button("Remove photo").performClick()
        assertFalse(views(a.window.decorView).any { it.contentDescription == "Selected photo" })
    }

    @Test fun phonePhotoOrientationIsPreserved() {
        val f = File.createTempFile("phone-photo", ".jpg", RuntimeEnvironment.getApplication().cacheDir)
        try {
            val bitmap = Bitmap.createBitmap(80, 60, Bitmap.Config.ARGB_8888)
            f.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 90, it) }
            android.media.ExifInterface(f.path).apply {
                setAttribute(android.media.ExifInterface.TAG_ORIENTATION, "6"); saveAttributes()
            }
            val photo = f.inputStream().use { ChatPhoto.prepare(it) }
            val upright = android.graphics.BitmapFactory.decodeByteArray(photo, 0, photo.size)
            assertEquals(60, upright.width); assertEquals(80, upright.height)
        } finally { f.delete() }
    }

    @Test fun unreadableAndOversizedPhotosAreRejected() {
        assertThrows(IllegalArgumentException::class.java) { ChatPhoto.prepare(byteArrayOf(1, 2).inputStream()) }
        assertThrows(IllegalArgumentException::class.java) { ChatPhoto.prepare(ByteArray(16 * 1024 * 1024 + 1).inputStream()) }
    }

    @Test fun screensDrawAndBackReturns() {
        val a = app()
        val songs = listOf(song(1, "Midnight Drive", "Lena"), song(2, "Orange Skies", "Lena"), song(3, "A very long song title that has to be cut short", "The Night Shift Collective"))
        val home = Class.forName("com.orangesoundguild.tracker.DiscoverScreen\$Home").declaredConstructors[0].apply { isAccessible = true }.newInstance(songs, songs)
        a.screen().hidden(); set(a.screen(), "home", home); a.draw("discover")
        val discover = a.screen()
        val m = Member("u1", "Lena", null, "Late night house from Manila.", "artist")
        a.openScreen(ArtistScreen(a, "u1"))
        set(a.screen(), "info", Class.forName("com.orangesoundguild.tracker.ArtistScreen\$Info").declaredConstructors[0].apply { isAccessible = true }.newInstance(m, songs, null))
        a.draw("artist")
        assertTrue(a.button("Add friend").isEnabled)
        a.goBack()
        assertSame(discover, a.screen())
        a.openTab("Chat")
        fun msg(id: String, from: String, body: String) = Message(id, from, if (from == "me") "u1" else "me", body, null, java.time.OffsetDateTime.now().toString(), true)
        set(a.screen(), "friends", listOf(Friend("l1", m, "accepted", true, msg("9", "u1", "Loved the new track!"), 2), Friend("l2", Member("u5", "Marco", null, null, "fan"), "pending", false, null, 0)))
        a.draw("chat")
        a.openScreen(ThreadScreen(a, m, "l1"))
        set(a.screen(), "messages", listOf(msg("1", "u1", "Hey! Loved the new track. Are you putting it in the room this week?"), msg("2", "me", "Yes, Monday."), msg("3", "me", "I'll send you the link")))
        a.draw("thread")
        a.openTab("Upload")
        set(a.screen(), "account", "fan"); a.draw("upload-fan")
        assertTrue(views(a.window.decorView).filterIsInstance<Button>().none { it.text == "Publish" })
        set(a.screen(), "account", "artist"); a.draw("upload")
        a.button("Publish").performClick()
        assertEquals("Choose an audio file", org.robolectric.shadows.ShadowToast.getTextOfLatestToast())
        a.openScreen(PlayerScreen(a)); a.draw("player")
    }
}
