package com.orangesoundguild.tracker

import android.content.Context
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap

class Member(val id: String, val name: String, val avatar: String?, val bio: String?, val type: String)
class Song(val id: String, val artistId: String, val title: String, val artist: String, val avatar: String?, val genre: String,
           val audio: String, val cover: String?, val plays: Int, val album: String?)
class Friend(val linkId: String, val member: Member, val status: String, val askedByMe: Boolean, val last: Message?, val unread: Int)
class Message(val id: String, val from: String, val to: String, val body: String?, val file: String?, val at: String, val read: Boolean)

/** The site's own explanation, safe to show. */
class RefusedException(message: String) : IOException(message)

/**
 * The member's own session on this phone. Every read and write runs with exactly the access
 * that member has on the website. Call from a background thread.
 */
object Site {
    private lateinit var store: Store
    private val signed = ConcurrentHashMap<String, Pair<String, Long>>()

    fun init(context: Context) { store = Store(context.applicationContext) }
    val ready get() = store.refreshToken != null && store.userId != null && store.key != null
    val me get() = store.userId ?: throw NotConnectedException()

    // ---- Session ----

    fun connect(code: String, verifier: String) {
        val o = JSONObject(send("POST", "${BuildConfig.SERVER_URL}/api/public/phone-app",
            JSONObject().put("action", "connect").put("code", code).put("verifier", verifier).toString().toByteArray()))
        store.key = o.getString("trackerKey")
        store.userId = o.getString("userId")
        store.username = o.text("username")
        saveTokens(o.getString("accessToken"), o.getString("refreshToken"), o.getLong("expiresIn"))
        store.verifier = null
    }

    private fun saveTokens(access: String, refresh: String, seconds: Long) {
        store.accessUntil = (System.currentTimeMillis() + seconds * 1000).toString()
        store.accessToken = access
        store.refreshToken = refresh
    }

    /** One renewal at a time: each renewal token works once. */
    @Synchronized private fun token(): String {
        val refresh = store.refreshToken ?: throw NotConnectedException()
        val until = store.accessUntil?.toLongOrNull() ?: 0
        store.accessToken?.takeIf { until - System.currentTimeMillis() > 60_000 }?.let { return it }
        val o = try { renew(refresh) } catch (e: RefusedException) { throw NotConnectedException() }
        // Disconnected while renewing: do not bring the session back.
        if (store.refreshToken != refresh) throw NotConnectedException()
        saveTokens(o.getString("access_token"), o.getString("refresh_token"), o.getLong("expires_in"))
        return o.getString("access_token")
    }

    private fun renew(refresh: String) = JSONObject(send("POST", "${BuildConfig.BACKEND_URL}/auth/v1/token?grant_type=refresh_token",
        JSONObject().put("refresh_token", refresh).toString().toByteArray(), mapOf("apikey" to BuildConfig.BACKEND_KEY)))

    /** Forgets this phone at once, then closes its session on the server. */
    fun disconnect() {
        val refresh = store.refreshToken
        val fresh = store.accessToken.takeIf { (store.accessUntil?.toLongOrNull() ?: 0) - System.currentTimeMillis() > 60_000 }
        store.disconnect()
        signed.clear()
        if (refresh != null) kotlin.concurrent.thread {
            // Closing needs a current token, so an idle phone renews once more first.
            runCatching { val token = fresh ?: renew(refresh).getString("access_token"); send("POST", "${BuildConfig.BACKEND_URL}/auth/v1/logout?scope=local", null, mapOf("apikey" to BuildConfig.BACKEND_KEY, "authorization" to "Bearer $token")) }
        }
    }

    // ---- Music ----

    private const val SONG = "id,user_id,title,genre,audio_url,cover_art_url,plays_count,album,profiles!tracks_user_id_fkey(username,avatar_url)"

    fun newest(limit: Int, offset: Int = 0) = songs("order" to "created_at.desc,id.desc", "limit" to "$limit", "offset" to "$offset")
    fun mostPlayed(limit: Int) = songs("order" to "plays_count.desc,id.desc", "limit" to "$limit")
    fun searchSongs(words: String) = songs("title" to "ilike.*${plain(words)}*", "order" to "plays_count.desc,id.desc", "limit" to "30")
    fun songsBy(artist: String): List<Song> {
        val shared = list("track_collaborators", "select" to "track_id", "user_id" to "eq.$artist", "limit" to "200").map { it.getString("track_id") }
        val who = if (shared.isEmpty()) "(user_id.eq.$artist)" else "(user_id.eq.$artist,id.in.(${shared.joinToString(",")}))"
        return songs("or" to who, "order" to "created_at.desc,id.desc", "limit" to "200")
    }

    private fun songs(vararg query: Pair<String, String>) = list("tracks", "select" to SONG, *query).let { rows ->
        val names = if (rows.isEmpty()) emptyMap() else sharedWith(rows.map { it.getString("id") })
        rows.map { parseSong(it, names[it.getString("id")].orEmpty()) }
    }
        .also { s -> sign(s.map { "covers" to it.cover } + s.map { "avatars" to it.avatar }) }

    /** The other artists credited on each song, in credit order. */
    private fun sharedWith(songs: List<String>): Map<String, List<String>> {
        val rows = list("track_collaborators", "select" to "track_id,user_id", "track_id" to "in.(${songs.joinToString(",")})", "order" to "position", "limit" to "1000")
        if (rows.isEmpty()) return emptyMap()
        val names = list("profiles", "select" to "id,username", "id" to "in.(${rows.map { it.getString("user_id") }.distinct().joinToString(",")})").associate { it.getString("id") to it.text("username") }
        return rows.groupBy({ it.getString("track_id") }, { names[it.getString("user_id")] }).mapValues { it.value.filterNotNull() }
    }

    fun parseSong(o: JSONObject, others: List<String>): Song {
        val owner = o.optJSONObject("profiles")
        return Song(o.getString("id"), o.getString("user_id"), o.getString("title"),
            (listOf(owner?.text("username") ?: "Artist") + others).distinctBy { it.lowercase() }.joinToString(" & "),
            owner?.text("avatar_url"), o.optString("genre"), o.getString("audio_url"), o.text("cover_art_url"), o.optInt("plays_count"), o.text("album"))
    }

    fun member(id: String) = members("id" to "eq.$id").firstOrNull()
    fun searchMembers(words: String) = members("username" to "ilike.*${plain(words)}*", "order" to "username", "limit" to "12")
    private fun members(vararg query: Pair<String, String>) = list("profiles", "select" to "id,username,avatar_url,bio,account_type", *query)
        .map { Member(it.getString("id"), it.text("username") ?: "Member", it.text("avatar_url"), it.text("bio"), it.optString("account_type")) }
        .also { m -> sign(m.map { "avatars" to it.avatar }) }

    /** Letters the search language treats specially are left out of what a member typed. */
    private fun plain(words: String) = words.trim().take(60).replace(Regex("[*%\\\\]"), "")

    /** Fetches viewing addresses for media the lists are about to show. */
    fun sign(items: List<Pair<String, String?>>) {
        val now = System.currentTimeMillis()
        items.mapNotNull { (b, p) -> p?.takeIf { it.isNotEmpty() }?.let { b to it } }.distinct()
            .filter { (signed["${it.first}/${it.second}"]?.second ?: 0) < now }
            .chunked(100).forEach { part ->
                val asked = JSONArray().apply { part.forEach { (b, p) -> put(JSONObject().put("bucket", b).put("path", p)) } }
                app(JSONObject().put("action", "sign").put("items", asked)).getJSONArray("results").objects().forEach { r ->
                    r.text("url")?.let { signed["${r.getString("bucket")}/${r.getString("path")}"] = it to now + 20 * 3_600_000L }
                }
            }
    }
    fun url(bucket: String, path: String?): String? = path?.let { signed["$bucket/$it"]?.first }

    fun playStart(song: String): String? = app(JSONObject().put("action", "play_start").put("trackId", song)).text("ticket")
    fun recordPlay(song: String) { rest("POST", "rpc/record_track_play", JSONObject().put("p_track_id", song)) }
    /** The server's reason for not crediting room points, or null. */
    fun playComplete(song: String, ticket: String): String? =
        app(JSONObject().put("action", "play_complete").put("trackId", song).put("ticket", ticket)).text("reason")

    // ---- Friends and messages ----

    private const val MESSAGE = "id,sender_id,recipient_id,body,image_url,created_at,read_at"

    fun friends(): List<Friend> {
        val me = me
        val links = list("friendships", "select" to "id,requester_id,addressee_id,status", "or" to "(requester_id.eq.$me,addressee_id.eq.$me)", "status" to "in.(pending,accepted)", "limit" to "300")
        if (links.isEmpty()) return emptyList()
        val other = links.associateWith { if (it.getString("requester_id") == me) it.getString("addressee_id") else it.getString("requester_id") }
        val people = members("id" to "in.(${other.values.distinct().joinToString(",")})").associateBy { it.id }
        val recent = messages("or" to "(sender_id.eq.$me,recipient_id.eq.$me)", "order" to "created_at.desc", "limit" to "300")
        val unread = list("direct_messages", "select" to "sender_id", "recipient_id" to "eq.$me", "read_at" to "is.null", "limit" to "1000").groupingBy { it.getString("sender_id") }.eachCount()
        return links.mapNotNull { l ->
            val who = people[other[l]] ?: return@mapNotNull null
            Friend(l.getString("id"), who, l.getString("status"), l.getString("requester_id") == me, recent.firstOrNull { it.from == who.id || it.to == who.id }, unread[who.id] ?: 0)
        }.sortedWith(compareByDescending<Friend> { it.unread > 0 }.thenByDescending { it.last?.at.orEmpty() }.thenBy { it.member.name.lowercase() })
    }

    fun friendship(other: String): Friend? {
        val me = me
        val l = list("friendships", "select" to "id,requester_id,status", "or" to "(and(requester_id.eq.$me,addressee_id.eq.$other),and(requester_id.eq.$other,addressee_id.eq.$me))", "limit" to "1").firstOrNull() ?: return null
        return Friend(l.getString("id"), Member(other, "", null, null, ""), l.getString("status"), l.getString("requester_id") == me, null, 0)
    }

    fun addFriend(other: String) { rest("POST", "friendships", JSONObject().put("requester_id", me).put("addressee_id", other)) }
    fun acceptFriend(link: String) { rest("PATCH", "friendships?id=eq.$link", JSONObject().put("status", "accepted")) }
    fun removeFriend(link: String) { rest("DELETE", "friendships?id=eq.$link", null) }

    /** Oldest first. With [after], only messages newer than that one. */
    fun thread(other: String, after: String? = null): List<Message> {
        val me = me
        val pair = "or" to "(and(sender_id.eq.$me,recipient_id.eq.$other),and(sender_id.eq.$other,recipient_id.eq.$me))"
        val found = if (after == null) messages(pair, "order" to "created_at.desc", "limit" to "100") else messages(pair, "created_at" to "gt.$after", "order" to "created_at.desc", "limit" to "100")
        found.forEach { m -> m.file?.let { runCatching { signChatFile(it) } } }
        if (found.any { it.to == me && !it.read }) {
            rest("PATCH", "direct_messages?" + query("recipient_id" to "eq.$me", "sender_id" to "eq.$other", "read_at" to "is.null", "created_at" to "lte.${found.first().at}"),
                JSONObject().put("read_at", java.time.Instant.now().toString()))
        }
        return found.reversed()
    }

    fun sendMessage(other: String, body: String, photo: ByteArray? = null) {
        require(body.isNotBlank() || photo != null) { "Add a message or photo" }
        val path = photo?.let { "$me/${java.util.UUID.randomUUID()}.jpg" }
        if (photo != null) backend("POST", "/storage/v1/object/chat-images/$path", photo, "image/jpeg")
        try {
            rest("POST", "direct_messages", JSONObject().put("sender_id", me).put("recipient_id", other)
                .put("body", body.ifBlank { null } ?: JSONObject.NULL).put("image_url", path ?: JSONObject.NULL))
        } catch (e: IOException) {
            // Only clean up a definite refusal: a lost response may still have saved the message.
            if (e is RefusedException && path != null) runCatching { backend("DELETE", "/storage/v1/object/chat-images/$path", null) }
            throw e
        }
    }
    fun deleteMessage(id: String) { rest("DELETE", "direct_messages?id=eq.$id", null) }

    private fun messages(vararg query: Pair<String, String>) = list("direct_messages", "select" to MESSAGE, *query)
        .map { Message(it.getString("id"), it.getString("sender_id"), it.getString("recipient_id"), it.text("body"), it.text("image_url"), it.getString("created_at"), !it.isNull("read_at")) }

    private fun signChatFile(path: String) {
        val key = "chat-images/$path"
        if ((signed[key]?.second ?: 0) > System.currentTimeMillis()) return
        val o = JSONObject(backend("POST", "/storage/v1/object/sign/chat-images/${safePath(path)}", JSONObject().put("expiresIn", 86_400).toString().toByteArray()))
        signed[key] = "${BuildConfig.BACKEND_URL}/storage/v1${o.getString("signedURL")}" to System.currentTimeMillis() + 20 * 3_600_000L
    }

    // ---- Upload ----

    fun upload(title: String, genre: String, audio: File, audioName: String, audioType: String, cover: ByteArray?, progress: (Int) -> Unit) {
        val stamp = System.currentTimeMillis()
        val audioPath = "$me/$stamp-${safeName(audioName)}"
        val coverPath = cover?.let { "$me/$stamp-cover.jpg" }
        backendFile("audio", audioPath, audioType, audio, progress)
        try {
            if (cover != null) backend("POST", "/storage/v1/object/covers/$coverPath", cover, "image/jpeg")
            rest("POST", "tracks", JSONObject().put("user_id", me).put("title", title).put("genre", genre).put("audio_url", audioPath).put("cover_art_url", coverPath ?: JSONObject.NULL))
        } catch (e: IOException) {
            // Nothing was published, so do not leave its files behind.
            if (e is RefusedException) {
                runCatching { backend("DELETE", "/storage/v1/object/audio/$audioPath", null) }
                if (coverPath != null) runCatching { backend("DELETE", "/storage/v1/object/covers/$coverPath", null) }
            }
            throw e
        }
    }

    fun safeName(name: String): String {
        val clean = name.replace(Regex("[^a-zA-Z0-9._-]"), "_").trimStart('_').takeLast(100)
        val named = if (clean.any { it.isLetterOrDigit() }) clean else "audio-file"
        return if (named.contains(Regex("\\.[a-zA-Z0-9]+$"))) named else "$named.mp3"
    }

    // ---- Plumbing ----

    private fun query(vararg q: Pair<String, String>) = q.joinToString("&") { (k, v) -> "$k=${URLEncoder.encode(v, "UTF-8")}" }
    private fun safePath(path: String) = path.split("/").joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
    private fun list(table: String, vararg q: Pair<String, String>) = JSONArray(rest("GET", "$table?${query(*q)}", null)).objects()
    private fun rest(method: String, path: String, body: JSONObject?) = backend(method, "/rest/v1/$path", body?.toString()?.toByteArray())
    private fun auth() = mapOf("apikey" to BuildConfig.BACKEND_KEY, "authorization" to "Bearer ${token()}")
    private fun backend(method: String, path: String, body: ByteArray?, type: String = "application/json") = send(method, BuildConfig.BACKEND_URL + path, body, auth(), type)
    private fun app(body: JSONObject) = JSONObject(send("POST", "${BuildConfig.SERVER_URL}/api/public/phone-app", body.toString().toByteArray(), mapOf("authorization" to "Bearer ${token()}")))

    private fun backendFile(bucket: String, path: String, type: String, file: File, progress: (Int) -> Unit) {
        val c = open("POST", "${BuildConfig.BACKEND_URL}/storage/v1/object/$bucket/$path", auth(), type)
        try {
            c.doOutput = true
            c.readTimeout = 120_000
            c.setFixedLengthStreamingMode(file.length())
            var sent = 0L
            file.inputStream().use { from -> c.outputStream.use { to ->
                val part = ByteArray(64 * 1024)
                while (true) {
                    val n = from.read(part); if (n < 0) break
                    to.write(part, 0, n); sent += n
                    progress((sent * 100 / file.length().coerceAtLeast(1)).toInt())
                }
            } }
            answer(c)
        } finally { c.disconnect() }
    }

    private fun send(method: String, url: String, body: ByteArray?, headers: Map<String, String> = emptyMap(), type: String = "application/json"): String {
        // File storage refuses a request that names a content type but has no content.
        val c = open(method, url, headers, type.takeIf { body != null })
        try {
            if (body != null) { c.doOutput = true; c.outputStream.use { it.write(body) } }
            return answer(c)
        } finally { c.disconnect() }
    }

    private fun open(method: String, url: String, headers: Map<String, String>, type: String?) = (URL(url).openConnection() as HttpURLConnection).apply {
        requestMethod = method
        connectTimeout = 15_000
        readTimeout = 30_000
        instanceFollowRedirects = false
        if (type != null) setRequestProperty("content-type", type)
        headers.forEach { (k, v) -> setRequestProperty(k, v) }
    }

    private fun answer(c: HttpURLConnection): String {
        val status = c.responseCode
        if (status in 200..299) return c.inputStream.bufferedReader().use { it.readText() }
        val said = c.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
        if (status == 401) throw NotConnectedException()
        if (status >= 500) throw ServerException("Server answered $status")
        val message = try { JSONObject(said).let { it.text("message") ?: it.text("msg") ?: it.text("error") } } catch (_: JSONException) { null }
        throw RefusedException(message ?: "The site refused that ($status)")
    }
}

fun JSONObject.text(name: String): String? = if (isNull(name)) null else optString(name).takeIf { it.isNotEmpty() }
fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }
