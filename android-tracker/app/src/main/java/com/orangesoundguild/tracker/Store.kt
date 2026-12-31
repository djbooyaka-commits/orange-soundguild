package com.orangesoundguild.tracker

import android.content.Context

/** Private to this app and excluded from backups. */
class Store(context: Context) {
    private val prefs = context.getSharedPreferences("tracker", Context.MODE_PRIVATE)

    var key: String? by Text("key")
    var username: String? by Text("username")
    /** Kept on disk because Android may close the app while the browser is open. */
    var verifier: String? by Text("verifier")

    var userId: String? by Text("user_id")
    var accessToken: String? by Text("access_token")
    var accessUntil: String? by Text("access_until")
    var refreshToken: String? by Text("refresh_token")

    fun disconnect() = prefs.edit().clear().apply()

    private inner class Text(private val name: String) {
        operator fun getValue(owner: Any?, property: Any?): String? = prefs.getString(name, null)
        operator fun setValue(owner: Any?, property: Any?, value: String?) = prefs.edit().putString(name, value).apply()
    }
}
