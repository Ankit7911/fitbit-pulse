package app.pulse.wear

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object TileArtwork {
    private const val SIZE = 480
    private const val CENTER = SIZE / 2f

    private val BG_COLOR = Color.BLACK
    private val TRACK_COLOR = Color.parseColor("#18202B")
    private val DIVIDER_COLOR = Color.parseColor("#222831")
    private val PILL_BG = Color.parseColor("#10141A")
    private val PILL_BORDER = Color.parseColor("#252C37")
    private val TEXT_PRIMARY = Color.WHITE
    private val TEXT_SECONDARY = Color.parseColor("#9BA3AE")
    private val TEXT_MUTED = Color.parseColor("#6E7784")

    private val RECOVERY_GREEN = Color.parseColor("#16C75A")
    private val RECOVERY_YELLOW = Color.parseColor("#F5C518")
    private val RECOVERY_RED = Color.parseColor("#F23030")
    private val SLEEP_BLUE = Color.parseColor("#7CA9FA")
    private val STRAIN_BLUE = Color.parseColor("#0095FF")
    private val HEART_RED = Color.parseColor("#F23030")
    private val STEPS_TEAL = Color.parseColor("#2DD4BF")
    private val CALORIES_ORANGE = Color.parseColor("#FB923C")
    private val ENERGY_GREEN = Color.parseColor("#22C55E")

    fun render(snapshot: JSONObject?, liveHr: Pair<Int, Long>?, page: Int): Bitmap {
        val bitmap = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(BG_COLOR)

        val metrics = parseMetricsMap(snapshot)
        if (page == 1) {
            renderSecondaryPage(canvas, snapshot, metrics)
        } else {
            renderPrimaryPage(canvas, metrics, liveHr)
        }
        drawPageDots(canvas, activePage = if (page == 1) 1 else 0)
        return bitmap
    }

    private fun parseMetricsMap(snapshot: JSONObject?): Map<String, JSONObject> {
        val arr = snapshot?.optJSONArray("metrics") ?: return emptyMap()
        val map = HashMap<String, JSONObject>(arr.length())
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val key = item.optString("key", "")
            if (key.isNotEmpty()) {
                map[key] = item
            }
        }
        return map
    }

    private fun renderPrimaryPage(
        canvas: Canvas,
        metrics: Map<String, JSONObject>,
        liveHr: Pair<Int, Long>?,
    ) {
        val sleepObj = metrics["sleep"]
        val sleepVal = metricNumber(sleepObj)
        val sleepDisplay = metricDisplay(sleepObj, suffix = "%")
        val sleepProgress = metricProgress(sleepObj, fallback = sleepVal?.div(100f))

        val strainObj = metrics["strain"]
        val strainVal = metricNumber(strainObj)
        val strainDisplay = metricDisplay(strainObj, suffix = "")
        val strainProgress = metricProgress(strainObj, fallback = strainVal?.div(21f))

        val recObj = metrics["recovery"]
        val recVal = metricNumber(recObj)
        val recDisplay = metricDisplay(recObj, suffix = "%")
        val recProgress = metricProgress(recObj, fallback = recVal?.div(100f))
        val recColor = recoveryColor(recVal?.toInt())

        // 3 thin concentric 360-degree circumference rings
        drawConcentricRing(canvas, radius = 224f, stroke = 6.5f, progress = sleepProgress, ringColor = SLEEP_BLUE)
        drawConcentricRing(canvas, radius = 208f, stroke = 6.5f, progress = strainProgress, ringColor = STRAIN_BLUE)
        drawConcentricRing(canvas, radius = 192f, stroke = 6.5f, progress = recProgress, ringColor = recColor)

        val headerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 15f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.16f
            textAlign = Paint.Align.CENTER
        }
        canvas.drawText("TODAY", CENTER, 86f, headerPaint)

        val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 14f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.10f
            textAlign = Paint.Align.LEFT
        }
        val valuePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_PRIMARY)
            textSize = 46f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }
        val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 20f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
            textAlign = Paint.Align.LEFT
        }
        val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(DIVIDER_COLOR)
            strokeWidth = 1.5f
        }

        // Row 1: SLEEP
        drawMoonIcon(canvas, cx = 132f, cy = 142f, radius = 14f, iconColor = SLEEP_BLUE)
        canvas.drawText("SLEEP", 174f, 122f, labelPaint)
        canvas.drawText(sleepDisplay, 174f, 166f, valuePaint)

        canvas.drawLine(114f, 180f, SIZE - 114f, 180f, dividerPaint)

        // Row 2: STRAIN
        drawDumbbellIcon(canvas, cx = 132f, cy = 224f, iconColor = STRAIN_BLUE)
        canvas.drawText("STRAIN", 174f, 204f, labelPaint)
        canvas.drawText(strainDisplay, 174f, 248f, valuePaint)
        val strainW = valuePaint.measureText(strainDisplay)
        canvas.drawText(" / 21.0", 174f + strainW, 246f, subPaint)

        canvas.drawLine(114f, 262f, SIZE - 114f, 262f, dividerPaint)

        // Row 3: RECOVERY
        drawPulseIcon(canvas, cx = 132f, cy = 306f, iconColor = recColor)
        canvas.drawText("RECOVERY", 174f, 286f, labelPaint)
        canvas.drawText(recDisplay, 174f, 330f, valuePaint)

        // Bottom compact Heart Rate: small heart icon + number only
        val hrObj = metrics["heart_rate"]
        val liveBpm = liveHr?.first?.takeIf { it > 0 }
        val hrText = liveBpm?.toString() ?: metricDisplay(hrObj, suffix = "")

        val hrPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_PRIMARY)
            textSize = 28f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }
        val hrW = hrPaint.measureText(hrText)
        val heartW = 16f
        val gap = 8f
        val contentW = heartW + gap + hrW
        val pillW = (contentW + 32f).coerceAtLeast(92f)
        val pillH = 38f
        val pillLeft = CENTER - pillW / 2f
        val pillTop = 350f
        val pillRect = RectF(pillLeft, pillTop, pillLeft + pillW, pillTop + pillH)

        val pillFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(PILL_BG)
            style = Paint.Style.FILL
        }
        val pillStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(PILL_BORDER)
            style = Paint.Style.STROKE
            strokeWidth = 1.5f
        }
        canvas.drawRoundRect(pillRect, pillH / 2f, pillH / 2f, pillFillPaint)
        canvas.drawRoundRect(pillRect, pillH / 2f, pillH / 2f, pillStrokePaint)

        val contentStartX = CENTER - contentW / 2f
        drawHeartIcon(canvas, cx = contentStartX + 8f, cy = pillTop + pillH / 2f, heartColor = HEART_RED)
        canvas.drawText(hrText, contentStartX + heartW + gap, pillTop + 28f, hrPaint)
    }

    private fun renderSecondaryPage(
        canvas: Canvas,
        snapshot: JSONObject?,
        metrics: Map<String, JSONObject>,
    ) {
        val stepsObj = metrics["steps"]
        val stepsVal = metricNumber(stepsObj)
        val stepsDisplay = metricDisplay(stepsObj, suffix = "")
        val stepsProgress = metricProgress(stepsObj, fallback = stepsVal?.div(10000f))

        val calObj = metrics["calories"]
        val calVal = metricNumber(calObj)
        val calDisplay = metricDisplay(calObj, suffix = "")
        val calProgress = metricProgress(calObj, fallback = calVal?.div(2500f))

        val ebRaw = if (snapshot != null && snapshot.has("energyBank") && !snapshot.isNull("energyBank")) {
            snapshot.optInt("energyBank", -1)
        } else {
            -1
        }
        val ebDisplay = if (ebRaw >= 0) "$ebRaw%" else "--"
        val ebProgress = if (ebRaw >= 0) (ebRaw / 100f).coerceIn(0f, 1f) else 0f

        drawConcentricRing(canvas, radius = 224f, stroke = 6.5f, progress = stepsProgress, ringColor = STEPS_TEAL)
        drawConcentricRing(canvas, radius = 208f, stroke = 6.5f, progress = calProgress, ringColor = CALORIES_ORANGE)
        drawConcentricRing(canvas, radius = 192f, stroke = 6.5f, progress = ebProgress, ringColor = ENERGY_GREEN)

        val headerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 15f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.14f
            textAlign = Paint.Align.CENTER
        }
        canvas.drawText("DAILY STATS", CENTER, 86f, headerPaint)

        val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(DIVIDER_COLOR)
            strokeWidth = 1.5f
        }

        drawSecondaryRow(
            canvas = canvas,
            top = 108f,
            label = "STEPS",
            value = stepsDisplay,
            unit = "",
            dotColor = STEPS_TEAL,
        )
        canvas.drawLine(114f, 184f, SIZE - 114f, 184f, dividerPaint)

        drawSecondaryRow(
            canvas = canvas,
            top = 194f,
            label = "CALORIES",
            value = calDisplay,
            unit = if (calDisplay == "--") "" else " kcal",
            dotColor = CALORIES_ORANGE,
        )
        canvas.drawLine(114f, 270f, SIZE - 114f, 270f, dividerPaint)

        drawSecondaryRow(
            canvas = canvas,
            top = 280f,
            label = "ENERGY BANK",
            value = ebDisplay,
            unit = "",
            dotColor = ENERGY_GREEN,
        )

        val syncTs = snapshot?.optLong("lastSyncTs", 0L) ?: 0L
        val syncText = if (syncTs > 0L) {
            val fmt = SimpleDateFormat("h:mm a", Locale.getDefault())
            "Synced ${fmt.format(Date(syncTs))}"
        } else {
            "Waiting for phone sync"
        }
        val syncPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_MUTED)
            textSize = 14f
            textAlign = Paint.Align.CENTER
        }
        canvas.drawText(syncText, CENTER, 384f, syncPaint)
    }

    private fun drawSecondaryRow(
        canvas: Canvas,
        top: Float,
        label: String,
        value: String,
        unit: String,
        dotColor: Int,
    ) {
        val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(dotColor)
        }
        canvas.drawCircle(132f, top + 38f, 7f, dotPaint)

        val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 14f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.08f
            textAlign = Paint.Align.LEFT
        }
        canvas.drawText(label, 158f, top + 16f, labelPaint)

        val valPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_PRIMARY)
            textSize = 42f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }
        canvas.drawText(value, 158f, top + 60f, valPaint)

        if (unit.isNotEmpty()) {
            val unitPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                setColor(TEXT_SECONDARY)
                textSize = 18f
                textAlign = Paint.Align.LEFT
            }
            val valW = valPaint.measureText(value)
            canvas.drawText(unit, 158f + valW, top + 58f, unitPaint)
        }
    }

    private fun drawConcentricRing(
        canvas: Canvas,
        radius: Float,
        stroke: Float,
        progress: Float,
        ringColor: Int,
    ) {
        val rect = RectF(CENTER - radius, CENTER - radius, CENTER + radius, CENTER + radius)
        val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TRACK_COLOR)
            style = Paint.Style.STROKE
            strokeWidth = stroke
        }
        canvas.drawOval(rect, trackPaint)

        val clamped = progress.coerceIn(0f, 1f)
        if (clamped > 0f) {
            val sweep = (360f * clamped).coerceAtLeast(4f)
            val arcPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                setColor(ringColor)
                style = Paint.Style.STROKE
                strokeWidth = stroke
                strokeCap = Paint.Cap.ROUND
            }
            canvas.drawArc(rect, -90f, sweep, false, arcPaint)
        }
    }

    private fun drawMoonIcon(canvas: Canvas, cx: Float, cy: Float, radius: Float, iconColor: Int) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(iconColor)
        }
        canvas.drawCircle(cx, cy, radius, paint)
        val cutoutPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(BG_COLOR)
        }
        canvas.drawCircle(cx + radius * 0.45f, cy - radius * 0.25f, radius * 0.85f, cutoutPaint)
    }

    private fun drawDumbbellIcon(canvas: Canvas, cx: Float, cy: Float, iconColor: Int) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(iconColor)
        }
        // Center bar
        canvas.drawRoundRect(RectF(cx - 13f, cy - 2.5f, cx + 13f, cy + 2.5f), 2f, 2f, paint)
        // Outer & inner plates
        canvas.drawRoundRect(RectF(cx - 16f, cy - 6f, cx - 12f, cy + 6f), 2f, 2f, paint)
        canvas.drawRoundRect(RectF(cx - 11f, cy - 9f, cx - 6f, cy + 9f), 2f, 2f, paint)
        canvas.drawRoundRect(RectF(cx + 6f, cy - 9f, cx + 11f, cy + 9f), 2f, 2f, paint)
        canvas.drawRoundRect(RectF(cx + 12f, cy - 6f, cx + 16f, cy + 6f), 2f, 2f, paint)
    }

    private fun drawPulseIcon(canvas: Canvas, cx: Float, cy: Float, iconColor: Int) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(iconColor)
            style = Paint.Style.STROKE
            strokeWidth = 3.6f
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }
        val pts = floatArrayOf(
            cx - 15f, cy,
            cx - 7f, cy,
            cx - 3f, cy - 10f,
            cx + 3f, cy + 10f,
            cx + 7f, cy,
            cx + 15f, cy,
        )
        for (i in 0 until pts.size - 2 step 2) {
            canvas.drawLine(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], paint)
        }
    }

    private fun drawHeartIcon(canvas: Canvas, cx: Float, cy: Float, heartColor: Int) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(heartColor)
        }
        val r = 4.2f
        canvas.drawCircle(cx - r * 0.85f, cy - 1.5f, r, paint)
        canvas.drawCircle(cx + r * 0.85f, cy - 1.5f, r, paint)
        canvas.save()
        canvas.rotate(45f, cx, cy + 1.2f)
        canvas.drawRect(cx - r * 1.15f, cy - r * 1.15f + 1.2f, cx + r * 1.15f, cy + r * 1.15f + 1.2f, paint)
        canvas.restore()
    }

    private fun drawPageDots(canvas: Canvas, activePage: Int) {
        val activePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_PRIMARY)
        }
        val inactivePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(Color.parseColor("#3A424D"))
        }
        val y = 408f
        canvas.drawCircle(CENTER - 8f, y, 3.5f, if (activePage == 0) activePaint else inactivePaint)
        canvas.drawCircle(CENTER + 8f, y, 3.5f, if (activePage == 1) activePaint else inactivePaint)
    }

    private fun recoveryColor(pct: Int?): Int {
        if (pct == null) return RECOVERY_GREEN
        return when {
            pct >= 67 -> RECOVERY_GREEN
            pct >= 34 -> RECOVERY_YELLOW
            else -> RECOVERY_RED
        }
    }

    private fun metricNumber(obj: JSONObject?): Float? {
        if (obj == null || obj.isNull("value")) return null
        val d = obj.optDouble("value", Double.NaN)
        return if (d.isNaN()) null else d.toFloat()
    }

    private fun metricProgress(obj: JSONObject?, fallback: Float?): Float {
        if (obj != null && !obj.isNull("progress")) {
            val d = obj.optDouble("progress", Double.NaN)
            if (!d.isNaN()) {
                // WidgetSnapshot exports progress on a 0..100 scale
                return (d.toFloat() / 100f).coerceIn(0f, 1f)
            }
        }
        return (fallback ?: 0f).coerceIn(0f, 1f)
    }

    private fun metricDisplay(obj: JSONObject?, suffix: String): String {
        if (obj == null) return "--"
        val raw = obj.optString("display", "").trim()
        if (raw.isEmpty() || raw == "--" || raw == "null") return "--"
        return if (suffix.isNotEmpty() && !raw.endsWith(suffix)) "$raw$suffix" else raw
    }
}
