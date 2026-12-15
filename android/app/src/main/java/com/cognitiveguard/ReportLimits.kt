package com.cognitiveguard

import kotlin.math.min
import kotlin.math.sqrt

internal object ReportLimits {
    const val maxJsonChars = 6_000_000
    const val maxBlocks = 160
    const val maxRows = 15_000
    const val maxPages = 300
    const val shareLifetimeMs = 2 * 60 * 60 * 1000L
    const val maxIconChars = 65_536
    const val maxIconSide = 128
    const val iconPrefix = "data:image/png;base64,"
    val themeIds = setOf("emerald", "ocean", "lavender", "coral", "amber", "slate", "pastel", "monochrome")
    val color = Regex("#[0-9a-fA-F]{6}")
    val fileId = Regex("[a-f0-9-]{36}")

    fun validColor(value: String) = color.matches(value)
    fun edgeDirections(weight: Int, forward: Int, reverse: Int): List<Boolean> {
        require(weight > 0 && forward >= 0 && reverse >= 0 && forward.toLong() + reverse == weight.toLong())
        return buildList {
            if (forward > 0) add(true)
            if (reverse > 0) add(false)
        }
    }

    fun edgeStroke(layoutWidth: Double): Float {
        require(layoutWidth in 2.0..12.0)
        return layoutWidth.toFloat() * 0.45f
    }

    fun iconData(value: String): String? = value.takeIf {
        it.startsWith(iconPrefix) && it.length in (iconPrefix.length + 1)..maxIconChars
    }?.substring(iconPrefix.length)

    fun safeIconDimensions(width: Int, height: Int) = width in 1..maxIconSide && height in 1..maxIconSide
    fun expired(now: Long, created: Long) = now - created >= shareLifetimeMs
    fun checkedPage(page: Int): Int {
        require(page in 1..maxPages) { "PDF is too large. Select fewer sections or a shorter period." }
        return page
    }

    fun heatLevel(value: Long, peak: Long): Int =
        if (value <= 0 || peak <= 0) 0 else min(4, 1 + (4 * sqrt(value.toDouble() / peak)).toInt())
}
