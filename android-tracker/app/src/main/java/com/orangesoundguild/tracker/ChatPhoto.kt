package com.orangesoundguild.tracker

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.ByteArrayOutputStream
import java.io.InputStream

/** Bounded local conversion: no broad photo permission and no upload until Send. */
object ChatPhoto {
    private const val MAX_BYTES = 16 * 1024 * 1024
    fun prepare(input: InputStream): ByteArray {
        val output = ByteArrayOutputStream()
        val chunk = ByteArray(8192)
        while (output.size() <= MAX_BYTES) {
            val n = input.read(chunk, 0, minOf(chunk.size, MAX_BYTES + 1 - output.size()))
            if (n < 0) break
            output.write(chunk, 0, n)
        }
        val bytes = output.toByteArray()
        require(bytes.size <= MAX_BYTES) { "Choose a photo smaller than 16 MB." }
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        require(bounds.outWidth > 0 && bounds.outHeight > 0) { "That photo could not be opened." }
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 2400) sample *= 2
        val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: throw IllegalArgumentException("That photo could not be opened.")
        try {
            val scale = minOf(1f, 1600f / maxOf(bitmap.width, bitmap.height))
            val small = Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt().coerceAtLeast(1), (bitmap.height * scale).toInt().coerceAtLeast(1), true)
            val orientation = runCatching { android.media.ExifInterface(bytes.inputStream()).getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, 1) }.getOrDefault(1)
            val matrix = android.graphics.Matrix().apply {
                when (orientation) {
                    2 -> setScale(-1f, 1f)
                    3 -> setRotate(180f)
                    4 -> setScale(1f, -1f)
                    5 -> { setRotate(90f); postScale(-1f, 1f) }
                    6 -> setRotate(90f)
                    7 -> { setRotate(-90f); postScale(-1f, 1f) }
                    8 -> setRotate(-90f)
                }
            }
            val upright = if (matrix.isIdentity) small else Bitmap.createBitmap(small, 0, 0, small.width, small.height, matrix, true)
            try { return ByteArrayOutputStream().also { upright.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray() }
            finally { if (upright !== small) upright.recycle(); if (small !== bitmap) small.recycle() }
        } finally { bitmap.recycle() }
    }
}
