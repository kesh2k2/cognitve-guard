package com.cognitiveguard

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PointF
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.graphics.drawable.Drawable
import android.text.Layout
import android.text.StaticLayout
import android.text.TextUtils
import android.text.TextPaint
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.max
import kotlin.math.min
import kotlin.math.hypot

internal class ReportPdfRenderer(
    private val logo: (Boolean) -> Drawable?,
    private val check: () -> Unit,
) {
    companion object {
        const val WIDTH = 595
        const val HEIGHT = 842
        const val LEFT = 36f
        const val BODY = WIDTH - LEFT * 2
        const val BOTTOM = HEIGHT - 53f
        val ink = Color.rgb(24, 32, 36)
        val secondary = Color.rgb(61, 72, 74)
        val rule = Color.rgb(199, 204, 204)

        fun render(context: Context, json: String, output: OutputStream, check: () -> Unit): Int {
            require(json.length in 2..ReportLimits.maxJsonChars) { "Report model is too large." }
            val renderer = ReportPdfRenderer({ mono ->
                context.getDrawable(if (mono) R.drawable.cognitiveguard_launcher_monochrome
                    else R.drawable.cognitiveguard_launcher_foreground)
            }, check)
            return renderer.render(JSONObject(json), output)
        }
    }

    private data class Palette(val id: String, val primary: Int, val strong: Int, val light: Int, val glow: Int)
    private lateinit var palette: Palette
    private lateinit var period: String
    private lateinit var title: String
    private lateinit var pdf: PdfDocument
    private lateinit var page: PdfDocument.Page
    private val canvas: Canvas get() = page.canvas
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val mapIcons = mutableListOf<Bitmap>()
    private var pageNumber = 0
    private var open = false
    private var y = 0f

    fun render(model: JSONObject, output: OutputStream): Int {
        require(model.getInt("schema") == 1)
        title = model.text("title", 60)
        require(title == "Personal Wellbeing Report" || title == "Detailed Digital Behaviour Report")
        val dates = model.getJSONObject("dates")
        val start = dates.text("startDate", 10)
        val end = dates.text("endDate", 10)
        require(start.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) &&
            end.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) && start <= end)
        period = if (start == end) start else "$start to $end"
        palette = palette(model.optJSONObject("theme"))
        val blocks = model.getJSONArray("blocks")
        require(blocks.length() in 1..ReportLimits.maxBlocks)
        pdf = PdfDocument()
        try {
            newPage()
            cover(model)
            var rowCount = 0
            for (index in 0 until blocks.length()) {
                check()
                val block = blocks.getJSONObject(index)
                val heading = block.text("title", 300)
                when (block.text("kind", 20)) {
                    "note" -> {
                        val text = block.text("text", 12000)
                        heading(heading, 30f)
                        paragraph(text, 10.5f)
                    }
                    "table" -> {
                        val rows = block.getJSONArray("rows")
                        rowCount += rows.length()
                        require(rowCount <= ReportLimits.maxRows) { "Too many report rows. Choose a shorter observation period." }
                        table(heading, block.getJSONArray("headers"), rows)
                    }
                    "bars" -> bars(heading, block.getJSONArray("values"), block.text("unit", 16) == "duration")
                    "heatmap" -> heatmap(heading, block.getJSONArray("rows"))
                    "network" -> network(heading, block, showIcons = model.optString("appIdentity") == "named")
                    else -> error("Unknown report section")
                }
                y += 12f
            }
            check()
            finishPage()
            pdf.writeTo(output)
            check()
            return pageNumber
        } finally {
            if (open) finishPage()
            pdf.close()
            mapIcons.forEach(Bitmap::recycle)
            mapIcons.clear()
        }
    }

    private fun JSONObject.text(key: String, limit: Int): String {
        val value = get(key)
        require(value is String && value.length <= limit && !value.contains('\u0000')) { "Invalid report text." }
        return value
    }

    private fun palette(raw: JSONObject?): Palette {
        val fallback = Palette("emerald", 0xff1f7a4d.toInt(), 0xff145c38.toInt(), 0xffe8f5ee.toInt(), 0xff72d1a1.toInt())
        if (raw == null || raw.optInt("version") != 1 || raw.optString("id") !in ReportLimits.themeIds) return fallback
        val tokens = listOf("primary", "strong", "light", "glow").map(raw::optString)
        if (tokens.any { !ReportLimits.validColor(it) }) return fallback
        val values = tokens.map(Color::parseColor)
        fun luma(color: Int) = (299 * Color.red(color) + 587 * Color.green(color) + 114 * Color.blue(color)) / 1000
        if (luma(values[1]) > 135 || luma(values[2]) < 210) return fallback
        return Palette(raw.getString("id"), values[0], values[1], values[2], values[3])
    }

    private fun cover(model: JSONObject) {
        val zone = model.text("zone", 80)
        val formatter = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).apply {
            timeZone = TimeZone.getTimeZone(zone)
        }
        val recorded = model.getLong("snapshotAt")
        val generated = model.getLong("generatedAt")
        require(recorded > 0 && generated >= recorded)
        rect(LEFT, y, LEFT + BODY, y + 92f, palette.light)
        rect(LEFT, y, LEFT + 5f, y + 92f, palette.primary)
        rect(LEFT + 5f, y + 89f, LEFT + BODY, y + 92f, palette.glow)
        brand(LEFT + 8f, y + 1f, 83)
        string("CognitiveGuard", LEFT + 91f, y + 22f, 12f, palette.strong, true)
        textLayout(title, BODY - 110, 20f, ink, true).drawAt(LEFT + 91f, y + 29f)
        string(period, LEFT + 91f, y + 78f, 11f, secondary)
        y += 105f
        paragraph("Observation zone: $zone • Snapshot: ${formatter.format(Date(recorded))} • Generated: ${formatter.format(Date(generated))}", 9f, secondary)
        paragraph("Report schema 1 • CognitiveGuard ${model.text("appVersion", 32)}", 9f, secondary)
        paragraph(model.text("privacy", 500), 9f, secondary)
        if (model.has("profileName")) paragraph("Prepared for ${model.text("profileName", 36)}", 10f, ink)
        y += 9f
    }

    private fun brand(x: Float, top: Float, size: Int) {
        logo(palette.id == "monochrome")?.apply {
            setBounds(x.toInt(), top.toInt(), x.toInt() + size, top.toInt() + size)
            if (palette.id == "monochrome") setTint(ink)
            draw(canvas)
        }
    }

    private fun newPage() {
        check()
        if (open) finishPage()
        pageNumber = ReportLimits.checkedPage(pageNumber + 1)
        page = pdf.startPage(PdfDocument.PageInfo.Builder(WIDTH, HEIGHT, pageNumber).create())
        open = true
        canvas.drawColor(Color.WHITE)
        if (pageNumber > 1) {
            brand(LEFT - 5f, 19f, 34)
            string("CognitiveGuard", LEFT + 29, 40f, 11f, palette.strong, true)
            string(period, WIDTH - 179f, 40f, 9f, secondary)
            rect(LEFT, 54f, WIDTH - LEFT, 55.5f, palette.primary)
        }
        y = if (pageNumber == 1) LEFT else 66f
    }

    private fun finishPage() {
        rect(LEFT, HEIGHT - 37f, WIDTH - LEFT, HEIGHT - 36f, rule)
        string("CognitiveGuard  •  $period", LEFT, HEIGHT - 20f, 8.5f, secondary)
        val footer = "Page $pageNumber"
        string(footer, WIDTH - LEFT - 42f, HEIGHT - 20f, 8.5f, secondary)
        pdf.finishPage(page)
        open = false
    }

    private fun reserve(height: Float) {
        if (y + height > BOTTOM) newPage()
    }

    private fun heading(value: String, nextHeight: Float = 0f) {
        val text = textLayout(value, BODY - 12, 14f, palette.strong, true)
        reserve(text.height + nextHeight + 10f)
        rect(LEFT, y + 2, LEFT + 3, y + text.height + 2f, palette.primary)
        text.drawAt(LEFT + 10, y)
        y += text.height + 9f
    }

    private fun paragraph(value: String, size: Float, color: Int = ink) {
        val wrapped = textLayout(value, BODY, size, color)
        var first = 0
        while (first < wrapped.lineCount) {
            reserve((wrapped.getLineBottom(first) - wrapped.getLineTop(first)).toFloat())
            val last = fittingLines(wrapped, first, BOTTOM - y)
            val height = segmentHeight(wrapped, first, last)
            wrapped.segment(LEFT, y, first, height)
            first = last
            y += height + 4f
        }
    }

    private fun table(title: String, headers: JSONArray, rows: JSONArray) {
        val cols = headers.length()
        require(cols in 1..8)
        val start = FloatArray(cols + 1) { index ->
            if (cols < 5) LEFT + BODY * index / cols
            else if (index == 0) LEFT else LEFT + BODY * (0.29f + 0.71f * (index - 1) / (cols - 1))
        }
        val head = List(cols) { index ->
            val value = headers.get(index) as? String ?: error("Invalid column")
            require(value.length <= 100)
            textLayout(value, start[index + 1] - start[index] - 10, 8.5f, palette.strong, true)
        }
        val headerHeight = head.maxOf { it.height } + 12f
        fun drawHeader() {
            rect(LEFT, y, LEFT + BODY, y + headerHeight, palette.light)
            for ((index, cell) in head.withIndex()) cell.drawAt(start[index] + 5f, y + 6f)
            y += headerHeight
        }
        heading(title, headerHeight + min(2, rows.length()) * 24f)
        drawHeader()
        for (index in 0 until rows.length()) {
            check()
            val source = rows.getJSONArray(index)
            require(source.length() <= cols)
            val cells = List(cols) { column ->
                val value = source.opt(column)?.let { it as? String ?: error("Invalid cell") } ?: ""
                require(value.length <= 4000 && !value.contains('\u0000'))
                textLayout(value, start[column + 1] - start[column] - 10, 9f, ink)
            }
            val fullHeight = cells.maxOf { it.height } + 11
            if (y + fullHeight > BOTTOM && fullHeight <= BOTTOM - 66 - headerHeight) {
                newPage()
                heading(title, headerHeight + 43f)
                drawHeader()
            }
            val lines = IntArray(cols)
            while (cells.indices.any { lines[it] < cells[it].lineCount }) {
                if (y + 30 > BOTTOM) {
                    newPage()
                    heading(title, headerHeight + 43f)
                    drawHeader()
                }
                val end = cells.mapIndexed { col, cell -> fittingLines(cell, lines[col], BOTTOM - y - 11) }
                val height = cells.indices.maxOf { segmentHeight(cells[it], lines[it], end[it]) } + 11
                if (index % 2 == 0) rect(LEFT, y, LEFT + BODY, y + height, Color.rgb(247, 248, 248))
                for ((col, cell) in cells.withIndex()) {
                    val first = lines[col]
                    if (end[col] > first) cell.segment(start[col] + 5, y + 5, first, segmentHeight(cell, first, end[col]))
                    lines[col] = end[col]
                }
                y += height
            }
        }
    }

    private fun bars(title: String, source: JSONArray, durations: Boolean) {
        require(source.length() <= 31)
        val data = List(source.length()) { source.getJSONObject(it) }
        val peak = max(1.0, data.maxOfOrNull { it.optDouble("value", 0.0).safeNumber() } ?: 0.0)
        heading(title, 45f)
        for (item in data) {
            val name = textLayout(item.text("label", 600), 140f, 9f, ink)
            val row = max(19f, name.height + 6f)
            if (y + row > BOTTOM) { newPage(); heading(title, row) }
            name.drawAt(LEFT, y)
            val value = item.optDouble("value", Double.NaN)
            val state = item.optString("state")
            val x = LEFT + 150
            if (value.isFinite()) {
                require(value >= 0)
                rect(x, y + 2f, x + 239, y + 11f, palette.light)
                if (value > 0) rect(x, y + 2f, x + 239 * (value / peak).toFloat(), y + 11f, palette.primary)
                val qualifier = when (state) {
                    "partial" -> " • partial"
                    "missing" -> " • coverage unknown"
                    else -> ""
                }
                string((if (durations) duration(value.toLong()) else value.toLong().toString()) + qualifier,
                    x + 245f, y + 11f, 8f, secondary)
            } else string("Unavailable", x + 248f, y + 11f, 8f, secondary)
            y += row
        }
    }

    private fun heatmap(title: String, rows: JSONArray) {
        require(rows.length() <= 30)
        val hours = (0 until rows.length()).map { rows.getJSONObject(it).getJSONArray("values") }
        require(hours.all { it.length() == 24 })
        val peak = hours.maxOfOrNull { row -> (0..23).maxOf { row.getJSONObject(it).getLong("value") } } ?: 0L
        heading(title, 48f + 13 * rows.length())
        val left = LEFT + 65
        val cell = (BODY - 65) / 24f
        for (hour in 0..23) if (hour % 2 == 0) string(hour.toString(), left + hour * cell + 2, y + 10, 8f, secondary)
        y += 13
        for ((index, values) in hours.withIndex()) {
            string(rows.getJSONObject(index).text("label", 10), LEFT, y + 10f, 8f, secondary)
            for (hour in 0..23) {
                val reading = values.getJSONObject(hour)
                val value = reading.getLong("value")
                require(value >= 0)
                val x = left + cell * hour
                val color = when (ReportLimits.heatLevel(value, peak)) {
                    0 -> Color.WHITE
                    1 -> palette.light
                    2 -> palette.glow
                    3 -> palette.primary
                    else -> palette.strong
                }
                rect(x, y, x + cell - 1, y + 12, rule)
                rect(x + 0.6f, y + 0.6f, x + cell - 1.6f, y + 11.4f, color)
                val marker = when (reading.text("state", 12)) {
                    "partial" -> "/"
                    "missing" -> "?"
                    "unelapsed" -> "–"
                    "observed" -> if (value == 0L) "0" else ""
                    else -> error("Invalid coverage")
                }
                if (marker.isNotEmpty()) string(marker, x + 3f, y + 9.6f, 8f, if (color == palette.strong || color == palette.primary) Color.WHITE else ink)
            }
            y += 13f
        }
        y += 6f
        paragraph("Darker = more use   •   0 observed zero   •   / partial   •   ? missing   •   – unelapsed or skipped local hour", 8.5f, secondary)
    }

    private data class MapLine(
        val from: PointF,
        val control: PointF,
        val to: PointF,
        val label: PointF,
        val weight: Int,
        val stroke: Float,
        val directions: List<Boolean>,
    ) {
        fun at(t: Float): PointF {
            val s = 1 - t
            return PointF(
                s * s * from.x + 2 * s * t * control.x + t * t * to.x,
                s * s * from.y + 2 * s * t * control.y + t * t * to.y,
            )
        }
    }

    private data class MapApp(val point: PointF, val label: String, val icon: Bitmap?)
    private data class MapLabel(val layout: StaticLayout, val bounds: RectF, val abbreviated: Boolean)
    private data class BadgePosition(val anchor: PointF, val center: PointF)

    private fun network(title: String, block: JSONObject, showIcons: Boolean) {
        val nodes = block.getJSONArray("nodes")
        val edges = block.getJSONArray("edges")
        val width = block.getDouble("width")
        val height = block.getDouble("height")
        require(nodes.length() in 2..6 && edges.length() in 1..8 && width in 1.0..1000.0 && height in 1.0..1000.0)
        val scale = min((BODY - 54) / width, 375.0 / height).toFloat()
        val pictureHeight = height.toFloat() * scale + 48f
        heading("App Switching Map", pictureHeight + 86f)
        paragraph(title, 10f, secondary)
        val frame = RectF(LEFT, y + 5, LEFT + BODY, y + pictureHeight)
        val x0 = LEFT + (BODY - width.toFloat() * scale) / 2
        val y0 = frame.top + 27f
        fun point(json: JSONObject, margin: Double = 0.0): PointF {
            val x = json.getDouble("x")
            val dy = json.getDouble("y")
            require(x in -margin..(width + margin) && dy in -margin..(height + margin))
            return PointF(x0 + x.toFloat() * scale, y0 + dy.toFloat() * scale)
        }

        val apps = List(nodes.length()) { index ->
            val source = nodes.getJSONObject(index)
            MapApp(point(source), source.text("label", 600),
                if (showIcons) decodeMapIcon(source.optString("icon")) else null)
        }
        val lines = List(edges.length()) { index ->
            val source = edges.getJSONObject(index)
            val a = source.getInt("from")
            val b = source.getInt("to")
            require(a in apps.indices && b in apps.indices && a != b)
            val weight = source.getInt("weight")
            MapLine(apps[a].point, point(source.getJSONObject("control"), 100.0), apps[b].point,
                point(source.getJSONObject("label")), weight, ReportLimits.edgeStroke(source.getDouble("width")),
                ReportLimits.edgeDirections(weight, source.getInt("aToB"), source.getInt("bToA")))
        }
        val labels = apps.map { app ->
            val labelWidth = 112f
            val full = textLayout(app.label, labelWidth, 10f, ink, true, Layout.Alignment.ALIGN_CENTER)
            val abbreviated = full.lineCount > 2
            val layout = if (abbreviated) textLayout(
                app.label, labelWidth, 10f, ink, true, Layout.Alignment.ALIGN_CENTER, 2
            ) else full
            val left = app.point.x - labelWidth / 2
            val top = app.point.y + 24f
            MapLabel(layout, RectF(left, top, left + labelWidth, top + layout.height), abbreviated)
        }
        val occupied = mutableListOf<RectF>()
        for ((index, app) in apps.withIndex()) {
            occupied.add(mapBounds(app.point, 46f, 46f))
            occupied.add(RectF(labels[index].bounds).apply { inset(-2f, -1f) })
            if (labels[index].abbreviated)
                occupied.add(mapBounds(PointF(app.point.x + 18, app.point.y - 17), 21f, 17f))
        }

        paint.color = palette.light
        canvas.drawRoundRect(frame, 12f, 12f, paint)
        for (line in lines) {
            val path = Path().apply {
                moveTo(line.from.x, line.from.y)
                quadTo(line.control.x, line.control.y, line.to.x, line.to.y)
            }
            paint.color = palette.primary
            paint.strokeWidth = line.stroke
            paint.strokeCap = Paint.Cap.ROUND
            paint.style = Paint.Style.STROKE
            canvas.drawPath(path, paint)
            paint.style = Paint.Style.FILL
        }

        for (line in lines) {
            for (forward in line.directions) {
                val options = if (forward) listOf(0.73f, 0.67f, 0.78f, 0.62f)
                    else listOf(0.27f, 0.33f, 0.22f, 0.38f)
                val t = options.minBy { candidate ->
                    val bounds = mapBounds(line.at(candidate), 20f, 20f)
                    occupied.count { RectF.intersects(it, bounds) }
                }
                val tip = line.at(t)
                occupied.add(mapBounds(tip, 21f, 21f))
                mapArrow(tip, line.at(t + if (forward) -0.025f else 0.025f))
            }
        }

        for (line in lines) {
            val value = line.weight.toString()
            val badgeWidth = max(25f, 12f + value.length * 6.5f)
            val candidates = buildList {
                add(BadgePosition(line.label, line.label))
                for (t in listOf(0.50f, 0.43f, 0.57f, 0.36f, 0.64f)) {
                    val point = line.at(t)
                    add(BadgePosition(point, point))
                    for (offset in listOf(16f, -16f, 28f, -28f, 42f, -42f)) {
                        add(BadgePosition(point, PointF(point.x, point.y + offset)))
                        add(BadgePosition(point, PointF(point.x + offset, point.y)))
                    }
                }
            }
            val otherLines = lines.filter { it != line }.flatMap { other -> (1..15).map { other.at(it / 16f) } }
            val position = candidates.minBy { option ->
                val box = mapBounds(option.center, badgeWidth, 19f)
                val outOfFrame = if (frame.contains(box)) 0 else 10_000
                outOfFrame + occupied.count { RectF.intersects(it, box) } * 1000 +
                    otherLines.count { box.contains(it.x, it.y) } * 4 +
                    if (option.anchor == option.center) 0 else 2
            }
            if (position.center != position.anchor) {
                paint.color = palette.strong
                paint.strokeWidth = 0.8f
                canvas.drawLine(position.anchor.x, position.anchor.y, position.center.x, position.center.y, paint)
            }
            val bounds = mapBounds(position.center, badgeWidth, 18f)
            occupied.add(RectF(bounds).apply { inset(-2f, -1f) })
            mapBadge(bounds, value)
        }

        for ((index, app) in apps.withIndex()) {
            val center = app.point
            val iconBox = mapBounds(center, 39f, 39f)
            paint.color = Color.WHITE
            canvas.drawRoundRect(iconBox, 12f, 12f, paint)
            paint.color = palette.strong
            paint.strokeWidth = 1.15f
            paint.style = Paint.Style.STROKE
            canvas.drawRoundRect(iconBox, 12f, 12f, paint)
            paint.style = Paint.Style.FILL
            if (app.icon != null) {
                val bounds = mapBounds(center, 30f, 30f)
                paint.isFilterBitmap = true
                canvas.drawBitmap(app.icon, null, bounds, paint)
                paint.isFilterBitmap = false
            } else {
                val codePoint = app.label.takeIf { it.isNotBlank() }?.codePointAt(0)
                val initial = codePoint?.let { String(Character.toChars(it)) } ?: "•"
                textLayout(initial, 33f, 15f, palette.strong, true, Layout.Alignment.ALIGN_CENTER)
                    .drawAt(center.x - 16.5f, center.y - 8f)
            }
            val label = labels[index]
            paint.color = palette.light
            canvas.drawRoundRect(label.bounds, 3f, 3f, paint)
            label.layout.drawAt(label.bounds.left, label.bounds.top)
            if (label.abbreviated) mapBadge(mapBounds(PointF(center.x + 18, center.y - 17), 21f, 15f), "${index + 1}")
        }

        y = frame.bottom + 10f
        paragraph("Line width shows switch volume. The badge gives the pair total. One arrow shows one recorded direction. Two arrows show switches in both directions.", 10f, secondary)
        for ((index, app) in apps.withIndex()) {
            if (labels[index].abbreviated) paragraph("${index + 1}. ${app.label}", 10f)
        }
    }

    private fun mapBounds(center: PointF, width: Float, height: Float) =
        RectF(center.x - width / 2, center.y - height / 2, center.x + width / 2, center.y + height / 2)

    private fun mapBadge(bounds: RectF, text: String) {
        paint.color = Color.WHITE
        canvas.drawRoundRect(bounds, 7f, 7f, paint)
        paint.strokeWidth = 0.85f
        paint.style = Paint.Style.STROKE
        paint.color = palette.strong
        canvas.drawRoundRect(bounds, 7f, 7f, paint)
        paint.style = Paint.Style.FILL
        textLayout(text, bounds.width(), 10f, palette.strong, true, Layout.Alignment.ALIGN_CENTER)
            .drawAt(bounds.left, bounds.centerY() - 5.5f)
    }

    private fun mapArrow(tip: PointF, tail: PointF) {
        val dx = tip.x - tail.x
        val dy = tip.y - tail.y
        val length = hypot(dx.toDouble(), dy.toDouble()).toFloat()
        if (length <= 0f) return
        val x = dx / length
        val y = dy / length
        val arrow = Path().apply {
            moveTo(tip.x + 2 * x, tip.y + 2 * y)
            lineTo(tip.x - 8 * x + 4.8f * y, tip.y - 8 * y - 4.8f * x)
            lineTo(tip.x - 8 * x - 4.8f * y, tip.y - 8 * y + 4.8f * x)
            close()
        }
        paint.style = Paint.Style.STROKE
        paint.strokeJoin = Paint.Join.ROUND
        paint.strokeWidth = 2f
        paint.color = Color.WHITE
        canvas.drawPath(arrow, paint)
        paint.style = Paint.Style.FILL
        paint.color = palette.strong
        canvas.drawPath(arrow, paint)
    }

    private fun decodeMapIcon(source: String): Bitmap? {
        val encoded = ReportLimits.iconData(source) ?: return null
        val bytes = try { Base64.decode(encoded, Base64.NO_WRAP) } catch (_: IllegalArgumentException) { return null }
        val probe = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, probe)
        if (probe.outMimeType != "image/png" || !ReportLimits.safeIconDimensions(probe.outWidth, probe.outHeight))
            return null
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.also(mapIcons::add)
    }

    private fun rect(left: Float, top: Float, right: Float, bottom: Float, color: Int) {
        paint.color = color
        canvas.drawRect(left, top, right, bottom, paint)
    }

    private fun string(value: String, x: Float, baseline: Float, size: Float, color: Int, bold: Boolean = false) {
        paint.textSize = size
        paint.typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        paint.color = color
        canvas.drawText(value, x, baseline, paint)
    }

    private fun textLayout(value: String, width: Float, size: Float, color: Int, bold: Boolean = false,
        alignment: Layout.Alignment = Layout.Alignment.ALIGN_NORMAL, maxLines: Int = Int.MAX_VALUE): StaticLayout {
        val textPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            this.color = color
            textSize = size
            typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        }
        val builder = StaticLayout.Builder.obtain(value, 0, value.length, textPaint, width.toInt().coerceAtLeast(1))
            .setAlignment(alignment).setIncludePad(false)
        if (maxLines != Int.MAX_VALUE) builder.setMaxLines(maxLines).setEllipsize(TextUtils.TruncateAt.END)
        return builder.build()
    }

    private fun StaticLayout.drawAt(x: Float, top: Float) {
        canvas.save()
        canvas.translate(x, top)
        draw(canvas)
        canvas.restore()
    }

    private fun StaticLayout.segment(x: Float, top: Float, first: Int, height: Float) {
        canvas.save()
        canvas.clipRect(x, top, x + width, top + height)
        drawAt(x, top - getLineTop(first))
        canvas.restore()
    }

    private fun fittingLines(layout: StaticLayout, first: Int, available: Float): Int {
        if (first >= layout.lineCount) return first
        var end = first + 1
        while (end < layout.lineCount && segmentHeight(layout, first, end + 1) <= available) end++
        return end
    }

    private fun segmentHeight(layout: StaticLayout, first: Int, end: Int) =
        if (end <= first) 0f else (layout.getLineBottom(end - 1) - layout.getLineTop(first)).toFloat()

    private fun Double.safeNumber() = if (isFinite()) this else 0.0

    private fun duration(ms: Long): String {
        val seconds = ms / 1000
        if (ms > 0 && seconds == 0L) return "<1s"
        return listOf(seconds / 3600 to "h", seconds / 60 % 60 to "m", seconds % 60 to "s")
            .filter { it.first > 0 }.joinToString(" ") { "${it.first}${it.second}" }.ifEmpty { "0s" }
    }
}
