package com.orangesoundguild.tracker

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/**
 * Proof that the app finishing a connection is the one that started it. Only the challenge
 * goes through the browser, so a code seen by another app is useless without the verifier.
 */
object Connect {
    private val b64 = Base64.getUrlEncoder().withoutPadding()

    fun newVerifier(): String = b64.encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) })

    fun challenge(verifier: String): String =
        b64.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))
}
