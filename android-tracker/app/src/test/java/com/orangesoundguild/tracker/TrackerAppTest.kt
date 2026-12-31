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
        val bmp = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
        v.draw(Canvas(bmp))
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @org.junit.Before fun resetTracking() { TrackerState.clear(); Store(RuntimeEnvironment.getApplication()).disconnect() }

    @Test fun selectBeforeStartAndNoAccessDoesNotStartListening() {
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        Store(a).key = "test-key"
        val list = listOf(RoomPlaylist("1", "My playlist", "My room", 0, "spotify", "https://open.spotify.com/playlist/1"))
        MainActivity::class.java.getDeclaredField("playlists").apply { isAccessible = true }.set(a, list)
        MainActivity::class.java.getDeclaredMethod("render").apply { isAccessible = true }.invoke(a)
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

        Store(RuntimeEnvironment.getApplication()).username = "tester"
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        Store(a).key = "k"
        MainActivity::class.java.getDeclaredField("playlists").apply { isAccessible = true }.set(a, list)
        MainActivity::class.java.getDeclaredMethod("render").apply { isAccessible = true }.invoke(a)
        shadowOf(a.mainLooper).idle()
        a.save("home")
        a.button("Open").performClick()
        assertEquals("com.spotify.music", shadowOf(a).nextStartedActivity.`package`)
        a.button("Tidal").performClick()
        assertEquals(1, views(a.window.decorView).filterIsInstance<Button>().count { it.text == "Open" })
    }
}
