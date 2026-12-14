package com.cognitiveguard

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import java.io.File
import java.io.RandomAccessFile
import java.util.UUID
import kotlin.math.ceil
import kotlin.math.roundToInt

private object PhotoLimits {
    const val BYTES = 10L * 1024 * 1024
    const val MIN_SIDE = 128
    const val MAX_SIDE = 8192
    const val MAX_PIXELS = 40_000_000L
    const val PREVIEW_SIDE = 1536
    const val AVATAR_SIDE = 512
    const val MAX_ZOOM = 3.0
}

internal class ProfilePhotoException(message: String) : Exception(message)

internal class ProfilePhotoStore(private val context: Context) {
    private val directory = File(context.noBackupFilesDir, "profile-avatars")
    private val token = Regex("[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}")
    private val finalName = Regex("avatar-${token.pattern}\\.jpg")

    private fun file(name: String): File {
        if (!directory.isDirectory && !directory.mkdirs()) throw ProfilePhotoException("Profile image storage is unavailable.")
        return File(directory, name)
    }

    private fun managed(prefix: String, id: String): File {
        if (!token.matches(id)) throw ProfilePhotoException("Select a profile picture again.")
        return file("$prefix-$id.jpg")
    }

    fun url(name: String?): String? = name?.takeIf(finalName::matches)?.let {
        File(directory, it).takeIf { image -> image.isFile }?.let { image -> Uri.fromFile(image).toString() }
    }

    fun removeAvatar(name: String?) {
        if (name != null && finalName.matches(name)) File(directory, name).delete()
    }

    fun cleanOrphans(savedName: String?) {
        val staleBefore = System.currentTimeMillis() - 2 * 60 * 60 * 1000L
        directory.listFiles()?.forEach {
            if (it.name != savedName && it.lastModified() < staleBefore &&
                (finalName.matches(it.name) || it.name.startsWith("preview-") ||
                    it.name.startsWith("draft-") || it.name.startsWith("source-"))) it.delete()
        }
    }

    private fun copyBounded(uri: Uri, target: File) {
        if (uri.scheme != "content") throw ProfilePhotoException("Please choose a picture from the system picker.")
        val resolver = context.contentResolver
        val source = resolver.openInputStream(uri) ?: throw ProfilePhotoException("This image could not be opened.")
        source.use { input ->
            target.outputStream().use { output ->
                val buffer = ByteArray(16_384)
                var size = 0L
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    size += count
                    if (size > PhotoLimits.BYTES) throw ProfilePhotoException("Your image must be 10 MB or smaller.")
                    output.write(buffer, 0, count)
                }
                if (size == 0L) throw ProfilePhotoException("This image is empty. Please choose another picture.")
            }
        }
    }

    private fun format(file: File): String {
        RandomAccessFile(file, "r").use { input ->
            if (input.length() < 12) throw ProfilePhotoException("This image could not be opened.")
            val header = ByteArray(12).also(input::readFully)
            fun ascii(offset: Int, size: Int) = String(header, offset, size, Charsets.US_ASCII)
            val png = header.copyOfRange(0, 8).contentEquals(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10))
            val webp = ascii(0, 4) == "RIFF" && ascii(8, 4) == "WEBP"
            if ((header[0].toInt() and 255) == 255 && (header[1].toInt() and 255) == 216) {
                input.seek(2)
                while (input.filePointer + 4 <= input.length()) {
                    if (input.readUnsignedByte() != 255) break
                    var marker = input.readUnsignedByte()
                    while (marker == 255) marker = input.readUnsignedByte()
                    if (marker == 0xda || marker == 0xd9) break
                    val size = input.readUnsignedShort()
                    val end = input.filePointer + size - 2
                    if (size < 2 || end > input.length()) break
                    if (marker == 0xe2 && size >= 6 && input.readInt() == 0x4d504600) {
                        throw ProfilePhotoException("Please choose a still image with one frame.")
                    }
                    input.seek(end)
                }
                return "image/jpeg"
            }
            if (!png && !webp) throw ProfilePhotoException("Please select a JPG, PNG or WebP image.")
            input.seek(if (png) 8 else 12)
            while (input.filePointer + 8 <= input.length()) {
                val type: Int
                val size = if (png) {
                    val length = input.readInt().toLong() and 0xffffffffL
                    type = input.readInt()
                    length
                } else {
                    type = input.readInt()
                    Integer.reverseBytes(input.readInt()).toLong() and 0xffffffffL
                }
                if (type == 0x6163544c || type == 0x414e494d || type == 0x414e4d46) {
                    throw ProfilePhotoException("Please choose a still image with one frame.")
                }
                val end = input.filePointer + size + if (png) 4 else (size and 1)
                if (end > input.length()) throw ProfilePhotoException("This image is damaged. Please choose another picture.")
                input.seek(end)
            }
            return if (png) "image/png" else "image/webp"
        }
    }

    private fun dimensions(width: Int, height: Int) {
        if (width <= 0 || height <= 0) throw ProfilePhotoException("This image could not be opened. Please choose another picture.")
        if (minOf(width, height) < PhotoLimits.MIN_SIDE) throw ProfilePhotoException("Please select an image at least 128 × 128 pixels.")
        if (maxOf(width, height) > PhotoLimits.MAX_SIDE || width.toLong() * height > PhotoLimits.MAX_PIXELS) {
            throw ProfilePhotoException("This image is too large to process safely.")
        }
    }

    private fun decode(source: File, mime: String): Bitmap {
        if (Build.VERSION.SDK_INT >= 28) {
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(source)) { decoder, info, _ ->
                if (info.isAnimated) throw ProfilePhotoException("Please choose a still image with one frame.")
                if (info.mimeType != mime) throw ProfilePhotoException("Please select a JPG, PNG or WebP image.")
                val size = info.size
                dimensions(size.width, size.height)
                val ratio = minOf(1.0, PhotoLimits.PREVIEW_SIDE.toDouble() / maxOf(size.width, size.height))
                decoder.setTargetSize(
                    (size.width * ratio).roundToInt().coerceAtLeast(1),
                    (size.height * ratio).roundToInt().coerceAtLeast(1)
                )
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
                decoder.setOnPartialImageListener { false }
            }
        }
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(source.path, bounds)
        dimensions(bounds.outWidth, bounds.outHeight)
        if (bounds.outMimeType != mime) throw ProfilePhotoException("Please select a JPG, PNG or WebP image.")
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / sample > PhotoLimits.PREVIEW_SIDE) sample *= 2
        val bitmap = BitmapFactory.decodeFile(source.path, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: throw ProfilePhotoException("This image could not be opened.")
        if (mime != "image/jpeg") return bitmap
        val orientation = ExifInterface(source.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)
        val matrix = Matrix().apply {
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
        if (matrix.isIdentity) return bitmap
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true).also {
            if (it !== bitmap) bitmap.recycle()
        }
    }

    private fun encode(bitmap: Bitmap, target: File): Unit {
        try {
            target.outputStream().use {
                if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 88, it)) throw ProfilePhotoException("Could not prepare this picture.")
            }
        } catch (error: Exception) {
            target.delete()
            throw error
        }
    }

    fun prepare(uri: Uri): WritableMap {
        val id = UUID.randomUUID().toString()
        val source = file("source-$id.tmp")
        val preview = managed("preview", id)
        try {
            copyBounded(uri, source)
            val decoded = decode(source, format(source))
            try {
                val clean = Bitmap.createBitmap(decoded.width, decoded.height, Bitmap.Config.ARGB_8888)
                try {
                    Canvas(clean).apply {
                        drawColor(Color.WHITE)
                        drawBitmap(decoded, 0f, 0f, null)
                    }
                    encode(clean, preview)
                } finally {
                    clean.recycle()
                }
                return Arguments.createMap().apply {
                    putString("id", id)
                    putString("uri", Uri.fromFile(preview).toString())
                    putInt("width", decoded.width)
                    putInt("height", decoded.height)
                    putDouble("maxZoom", PhotoLimits.MAX_ZOOM)
                }
            } finally {
                decoded.recycle()
            }
        } finally {
            source.delete()
        }
    }

    fun crop(id: String, centerX: Double, centerY: Double, zoom: Double): WritableMap {
        if (!zoom.isFinite() || zoom !in 1.0..PhotoLimits.MAX_ZOOM ||
            !centerX.isFinite() || centerX !in 0.0..1.0 || !centerY.isFinite() || centerY !in 0.0..1.0) {
            throw ProfilePhotoException("Choose a valid photo crop.")
        }
        val input = managed("preview", id)
        val bitmap = BitmapFactory.decodeFile(input.path) ?: throw ProfilePhotoException("This preview expired. Choose the picture again.")
        val croppedId = UUID.randomUUID().toString()
        val draft = managed("draft", croppedId)
        try {
            val side = ceil(minOf(bitmap.width, bitmap.height) / zoom).toInt().coerceAtLeast(1)
            val left = (centerX * bitmap.width - side / 2.0).roundToInt().coerceIn(0, bitmap.width - side)
            val top = (centerY * bitmap.height - side / 2.0).roundToInt().coerceIn(0, bitmap.height - side)
            val outputSize = minOf(PhotoLimits.AVATAR_SIDE, side)
            val square = Bitmap.createBitmap(outputSize, outputSize, Bitmap.Config.ARGB_8888)
            try {
                Canvas(square).drawBitmap(
                    bitmap, Rect(left, top, left + side, top + side),
                    Rect(0, 0, outputSize, outputSize), Paint(Paint.FILTER_BITMAP_FLAG)
                )
                encode(square, draft)
            } finally {
                square.recycle()
            }
            return Arguments.createMap().apply {
                putString("id", croppedId)
                putString("uri", Uri.fromFile(draft).toString())
            }
        } finally {
            bitmap.recycle()
        }
    }

    fun discard(id: String) {
        if (!token.matches(id)) return
        File(directory, "preview-$id.jpg").delete()
        File(directory, "draft-$id.jpg").delete()
    }

    fun publishDraft(id: String): String {
        val draft = managed("draft", id)
        if (!draft.isFile) throw ProfilePhotoException("The picture expired. Please select it again.")
        val next = managed("avatar", UUID.randomUUID().toString())
        try {
            draft.inputStream().use { input ->
                next.outputStream().use { output ->
                    input.copyTo(output)
                    output.fd.sync()
                }
            }
        } catch (error: Exception) {
            next.delete()
            throw error
        }
        return next.name
    }
}
