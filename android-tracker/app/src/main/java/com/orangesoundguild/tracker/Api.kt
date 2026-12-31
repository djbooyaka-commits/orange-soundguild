package com.orangesoundguild.tracker

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

class RoomPlaylist(val id: String, val name: String, val room: String, val points: Int, val platform: String, val url: String)
class NotConnectedException : IOException("Not connected")
class ServerException(message: String) : IOException(message)

/** Talks only to the site's tracker address. Call from a background thread. */
object Api {
    fun finishConnect(code: String, verifier: String): Pair<String, String?> {
        val o = post(JSONObject().put("action", "connect").put("code", code).put("verifier", verifier))
        return o.getString("key") to o.optString("username").takeIf { it.isNotEmpty() && !o.isNull("username") }
    }

    fun playlists(key: String): List<RoomPlaylist> =
        parsePlaylists(post(JSONObject().put("action", "playlists").put("key", key).put("youtubeReady", true)))

    fun parsePlaylists(o: JSONObject): List<RoomPlaylist> {
        val list = o.getJSONArray("playlists")
        return (0 until list.length()).map { list.getJSONObject(it) }.map {
            RoomPlaylist(it.getString("id"), it.getString("name"), it.optString("room"), it.optInt("points"), it.getString("platform"), it.getString("url"))
        }
    }

    private fun post(body: JSONObject): JSONObject {
        val c = URL("${BuildConfig.SERVER_URL}/api/public/web-tracker").openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"
            c.connectTimeout = 15_000
            c.readTimeout = 20_000
            c.instanceFollowRedirects = false
            c.doOutput = true
            c.setRequestProperty("content-type", "application/json")
            c.outputStream.use { it.write(body.toString().toByteArray()) }
            val status = c.responseCode
            if (status == 401) throw NotConnectedException()
            if (status != 200) throw ServerException("Server answered $status")
            return try {
                JSONObject(c.inputStream.bufferedReader().use { it.readText() })
            } catch (e: org.json.JSONException) {
                throw ServerException("Unexpected answer")
            }
        } finally {
            c.disconnect()
        }
    }
}
