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

    private val BG_COLOR = Color.BLACK
    private val TRACK_COLOR = Color.parseColor("#232A33")
    private val DIVIDER_COLOR = Color.parseColor("#222831")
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
            renderPrimaryPage(canvas, snapshot, metrics, liveHr)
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
        snapshot: JSONObject?,
        metrics: Map<String, JSONObject>,
        liveHr: Pair<Int, Long>?,
    ) {
        val headerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 16f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.14f
            textAlign = Paint.Align.CENTER
        }
        canvas.drawText("TODAY", SIZE / 2f, 54f, headerPaint)

        // --- Upper: RECOVERY ---
        val recObj = metrics["recovery"]
        val recVal = metricNumber(recObj)
        val recDisplay = metricDisplay(recObj, suffix = "%")
        val recProgress = metricProgress(recObj, fallback = recVal?.div(100f))
        val recBarColor = recoveryColor(recVal?.toInt())

        drawVerticalPillBar(
            canvas = canvas,
            x = 132f,
            top = 86f,
            width = 18f,
            height = 68f,
            progress = recProgress,
            barColor = recBarColor,
        )

        val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 15f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.09f
            textAlign = Paint.Align.LEFT
        }
        canvas.drawText("RECOVERY", 166f, 105f, labelPaint)

        val recValuePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_PRIMARY)
            textSize = 54f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }
        canvas.drawText(recDisplay, 166f, 156f, recValuePaint)

        // Horizontal divider 1
        val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(DIVIDER_COLOR)
            strokeWidth = 1.5f
        }
        canvas.drawLine(46f, 176f, SIZE - 46f, 176f, dividerPaint)

        // Vertical divider between SLEEP and STRAIN
        canvas.drawLine(SIZE / 2f, 188f, SIZE / 2f, 308f, dividerPaint)

        // --- Middle Left: SLEEP ---
        val sleepObj = metrics["sleep"]
        val sleepVal = metricNumber(sleepObj)
        val sleepDisplay = metricDisplay(sleepObj, suffix = "%")
        val sleepProgress = metricProgress(sleepObj, fallback = sleepVal?.div(100f))
        val sleepDurationRaw = snapshot?.optString("sleepDuration", "")?.trim().orEmpty()
        val sleepDuration = if (sleepDurationRaw.isNotEmpty() && sleepDurationRaw != "null") {
            sleepDurationRaw
        } else {
            "--"
        }

        drawVerticalPillBar(
            canvas = canvas,
            x = 56f,
            top = 202f,
            width = 16f,
            height = 86f,
            progress = sleepProgress,
            barColor = SLEEP_BLUE,
        )
        drawMoonIcon(canvas, cx = 92f, cy = 212f, radius = 8f, iconColor = SLEEP_BLUE)

        val colLabelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 14f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.08f
            textAlign = Paint.Align.LEFT
        }
        canvas.drawText("SLEEP", 108f, 217f, colLabelPaint)

        val colValuePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_PRIMARY)
            textSize = 44f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }
        canvas.drawText(sleepDisplay, 86f, 266f, colValuePaint)

        val colSubPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 17f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
            textAlign = Paint.Align.LEFT
        }
        canvas.drawText(sleepDuration, 86f, 294f, colSubPaint)

        // --- Middle Right: STRAIN ---
        val strainObj = metrics["strain"]
        val strainVal = metricNumber(strainObj)
        val strainDisplay = metricDisplay(strainObj, suffix = "")
        val strainProgress = metricProgress(strainObj, fallback = strainVal?.div(21f))

        drawVerticalPillBar(
            canvas = canvas,
            x = 260f,
            top = 202f,
            width = 16f,
            height = 86f,
            progress = strainProgress,
            barColor = STRAIN_BLUE,
        )
        drawDumbbellIcon(canvas, cx = 296f, cy = 212f, iconColor = STRAIN_BLUE)
        canvas.drawText("STRAIN", 314f, 217f, colLabelPaint)
        canvas.drawText(strainDisplay, 290f, 266f, colValuePaint)
        canvas.drawText("/ 21.0", 290f, 294f, colSubPaint)

        // Horizontal divider 2
        canvas.drawLine(46f, 320f, SIZE - 46f, 320f, dividerPaint)

        // --- Bottom: HEART RATE ---
        val hrObj = metrics["heart_rate"]
        val liveBpm = liveHr?.first?.takeIf { it > 0 }
        val hrValueText = when {
            liveBpm != null -> liveBpm.toString()
            else -> metricDisplay(hrObj, suffix = "")
        }

        val hrLabelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 14f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.08f
            textAlign = Paint.Align.LEFT
        }
        val hrLabelText = "HEART RATE"
        val hrLabelWidth = hrLabelPaint.measureText(hrLabelText)
        val heartIconWidth = 18f
        val hrHeaderTotalW = heartIconWidth + 8f + hrLabelWidth
        val hrHeaderStartX = (SIZE - hrHeaderTotalW) / 2f
        drawHeartIcon(canvas, cx = hrHeaderStartX + 9f, cy = 348f, heartColor = HEART_RED)
        canvas.drawText(hrLabelText, hrHeaderStartX + heartIconWidth + 8f, 353f, hrLabelPaint)

        val hrValPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_PRIMARY)
            textSize = 42f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }
        val hrUnitPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 20f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
            textAlign = Paint.Align.LEFT
        }
        val valW = hrValPaint.measureText(hrValueText)
        val unitText = if (hrValueText == "--") "" else " bpm"
        val unitW = hrUnitPaint.measureText(unitText)
        val hrRowStartX = (SIZE - (valW + unitW)) / 2f
        canvas.drawText(hrValueText, hrRowStartX, 398f, hrValPaint)
        if (unitText.isNotEmpty()) {
            canvas.drawText(unitText, hrRowStartX + valW, 396f, hrUnitPaint)
        }
    }

    private fun renderSecondaryPage(
        canvas: Canvas,
        snapshot: JSONObject?,
        metrics: Map<String, JSONObject>,
    ) {
        val headerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 16f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.14f
            textAlign = Paint.Align.CENTER
        }
        canvas.drawText("DAILY STATS", SIZE / 2f, 54f, headerPaint)

        val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(DIVIDER_COLOR)
            strokeWidth = 1.5f
        }

        // Row 1: STEPS
        val stepsObj = metrics["steps"]
        val stepsVal = metricNumber(stepsObj)
        val stepsDisplay = metricDisplay(stepsObj, suffix = "")
        val stepsProgress = metricProgress(stepsObj, fallback = stepsVal?.div(10000f))
        drawSecondaryRow(
            canvas = canvas,
            top = 86f,
            label = "STEPS",
            value = stepsDisplay,
            unit = "",
            progress = stepsProgress,
            barColor = STEPS_TEAL,
        )

        canvas.drawLine(56f, 178f, SIZE - 56f, 178f, dividerPaint)

        // Row 2: CALORIES
        val calObj = metrics["calories"]
        val calVal = metricNumber(calObj)
        val calDisplay = metricDisplay(calObj, suffix = "")
        val calProgress = metricProgress(calObj, fallback = calVal?.div(2500f))
        drawSecondaryRow(
            canvas = canvas,
            top = 192f,
            label = "CALORIES",
            value = calDisplay,
            unit = if (calDisplay == "--") "" else " kcal",
            progress = calProgress,
            barColor = CALORIES_ORANGE,
        )

        canvas.drawLine(56f, 284f, SIZE - 56f, 284f, dividerPaint)

        // Row 3: ENERGY BANK
        val ebRaw = if (snapshot != null && snapshot.has("energyBank") && !snapshot.isNull("energyBank")) {
            snapshot.optInt("energyBank", -1)
        } else {
            -1
        }
        val ebDisplay = if (ebRaw >= 0) "$ebRaw%" else "--"
        val ebProgress = if (ebRaw >= 0) (ebRaw / 100f).coerceIn(0f, 1f) else 0f
        drawSecondaryRow(
            canvas = canvas,
            top = 298f,
            label = "ENERGY BANK",
            value = ebDisplay,
            unit = "",
            progress = ebProgress,
            barColor = ENERGY_GREEN,
        )

        // Synced timestamp
        val syncTs = snapshot?.optLong("lastSyncTs", 0L) ?: 0L
        val syncText = if (syncTs > 0L) {
            val fmt = SimpleDateFormat("h:mm a", Locale.getDefault())
            "Synced ${fmt.format(Date(syncTs))}"
        } else {
            "Waiting for phone sync"
        }
        val syncPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_MUTED)
            textSize = 15f
            textAlign = Paint.Align.CENTER
        }
        canvas.drawText(syncText, SIZE / 2f, 412f, syncPaint)
    }

    private fun drawSecondaryRow(
        canvas: Canvas,
        top: Float,
        label: String,
        value: String,
        unit: String,
        progress: Float,
        barColor: Int,
    ) {
        drawVerticalPillBar(
            canvas = canvas,
            x = 104f,
            top = top + 6f,
            width = 16f,
            height = 66f,
            progress = progress,
            barColor = barColor,
        )
        val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_SECONDARY)
            textSize = 14f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            letterSpacing = 0.08f
            textAlign = Paint.Align.LEFT
        }
        canvas.drawText(label, 138f, top + 22f, labelPaint)

        val valPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TEXT_PRIMARY)
            textSize = 42f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }
        canvas.drawText(value, 138f, top + 68f, valPaint)

        if (unit.isNotEmpty()) {
            val unitPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                setColor(TEXT_SECONDARY)
                textSize = 18f
                textAlign = Paint.Align.LEFT
            }
            val valW = valPaint.measureText(value)
            canvas.drawText(unit, 138f + valW, top + 66f, unitPaint)
        }
    }

    private fun drawVerticalPillBar(
        canvas: Canvas,
        x: Float,
        top: Float,
        width: Float,
        height: Float,
        progress: Float,
        barColor: Int,
    ) {
        val radius = width / 2f
        val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            setColor(TRACK_COLOR)
        }
        canvas.drawRoundRect(
            RectF(x, top, x + width, top + height),
            radius,
            radius,
            trackPaint,
        )

        val clamped = progress.coerceIn(0f, 1f)
        if (clamped > 0f) {
            val fillH = maxOf(height * clamped, width)
            val fillTop = (top + height - fillH).coerceAtLeast(top)
            val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                setColor(barColor)
            }
            canvas.drawRoundRect(
                RectF(x, fillTop, x + width, top + height),
                radius,
                radius,
                fillPaint,
            )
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
        canvas.drawRoundRect(RectF(cx - 8f, cy - 2f, cx + 8f, cy + 2f), 1.5f, 1.5f, paint)
        // Left & right weights
        canvas.drawRoundRect(RectF(cx - 10f, cy - 6f, cx - 6f, cy + 6f), 1.5f, 1.5f, paint)
        canvas.drawRoundRect(RectF(cx + 6f, cy - 6f, cx + 10f, cy + 6f), 1.5f, 1.5f, paint)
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
        val y = 446f
        canvas.drawCircle(232f, y, 4f, if (activePage == 0) activePaint else inactivePaint)
        canvas.drawCircle(248f, y, 4f, if (activePage == 1) activePaint else inactivePaint)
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
            if (!d.isNaN()) return d.toFloat().coerceIn(0f, 1f)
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
