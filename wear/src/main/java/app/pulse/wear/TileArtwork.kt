package app.pulse.wear

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.text.TextPaint
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

object TileArtwork {
  private const val SIZE = 480
  private const val BG_INNER = 0xFF0E141C.toInt()
  private const val BG_OUTER = 0xFF050709.toInt()
  private const val TRACK = 0xFF232A33.toInt()
  private const val CARD_FILL = 0xFF141A22.toInt()
  private const val CARD_BORDER = 0xFF26313E.toInt()
  private const val FG = 0xFFFFFFFF.toInt()
  private const val MUTED = 0xFF8C97A4.toInt()
  private const val SLEEP_BLUE = 0xFF7CA9FA.toInt()
  private const val STRAIN_BLUE = 0xFF0095FF.toInt()
  private const val REC_GREEN = 0xFF16C75A.toInt()
  private const val REC_YELLOW = 0xFFF5C518.toInt()
  private const val REC_RED = 0xFFF23030.toInt()
  private const val HEART_RED = 0xFFFF3B4E.toInt()

  private val boldFace = Typeface.create("sans-serif-condensed", Typeface.BOLD)
  private val mediumFace = Typeface.create("sans-serif", Typeface.BOLD)

  fun render(snapshot: JSONObject?, liveHr: Pair<Int, Long>?, page: Int): Bitmap {
    val bmp = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val w = SIZE.toFloat()
    val h = SIZE.toFloat()

    // Circular watch background with subtle center glow
    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      shader = RadialGradient(w / 2f, h * 0.42f, w * 0.56f, BG_INNER, BG_OUTER, Shader.TileMode.CLAMP)
    }
    c.drawRect(0f, 0f, w, h, bgPaint)

    drawHeader(c, w)

    if (page == 1) {
      drawSecondaryPage(c, snapshot, liveHr, w)
    } else {
      drawPrimaryPage(c, snapshot, liveHr, w)
    }

    drawPageDots(c, page, w)
    return bmp
  }

  private fun drawHeader(c: Canvas, w: Float) {
    // Crisp ECG / Pulse mark at top center
    val cx = w / 2f
    val y = 52f
    val p = Path().apply {
      moveTo(cx - 17f, y)
      lineTo(cx - 9f, y)
      lineTo(cx - 5f, y + 8f)
      lineTo(cx + 1f, y - 10f)
      lineTo(cx + 6f, y + 6f)
      lineTo(cx + 10f, y)
      lineTo(cx + 17f, y)
    }
    val markP = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 2.6f
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
      color = FG
    }
    c.drawPath(p, markP)

    val todayP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      color = FG
      textSize = 15f
      typeface = mediumFace
      letterSpacing = 0.24f
      textAlign = Paint.Align.CENTER
    }
    c.drawText("TODAY", cx, 84f, todayP)
  }

  private fun drawPrimaryPage(c: Canvas, snapshot: JSONObject?, liveHr: Pair<Int, Long>?, w: Float) {
    val metrics = snapshot?.optJSONObject("metrics")
    val sleep = metrics?.optJSONObject("sleep")
    val recovery = metrics?.optJSONObject("recovery")
    val strain = metrics?.optJSONObject("strain")
    val hr = metrics?.optJSONObject("heart_rate")

    val ringY = 182f
    val ringR = 56f
    val xs = floatArrayOf(102f, 240f, 378f)

    // 1. Sleep Ring
    val sleepVal = metricDisplay(sleep, "%")
    val sleepProg = metricProgress(sleep)
    drawRing(c, xs[0], ringY, ringR, sleepProg, SLEEP_BLUE, sleepVal.first, sleepVal.second, "SLEEP", icon = "moon", targetLow = Double.NaN, targetHigh = Double.NaN)

    // 2. Recovery Ring
    val recVal = metricDisplay(recovery, "%")
    val recProg = metricProgress(recovery)
    val recNum = recovery?.optDouble("value", Double.NaN) ?: Double.NaN
    val recColor = when {
      !recNum.isFinite() -> REC_GREEN
      recNum >= 67.0 -> REC_GREEN
      recNum >= 34.0 -> REC_YELLOW
      else -> REC_RED
    }
    drawRing(c, xs[1], ringY, ringR, recProg, recColor, recVal.first, recVal.second, "RECOVERY", icon = "pulse", targetLow = Double.NaN, targetHigh = Double.NaN)

    // 3. Strain Ring
    val strainVal = metricDisplay(strain, "")
    val strainProg = metricProgress(strain)
    val tLow = strain?.optDouble("targetLow", Double.NaN) ?: Double.NaN
    val tHigh = strain?.optDouble("targetHigh", Double.NaN) ?: Double.NaN
    drawRing(c, xs[2], ringY, ringR, strainProg, STRAIN_BLUE, strainVal.first, strainVal.second, "STRAIN", icon = "dumbbell", targetLow = tLow, targetHigh = tHigh)

    // Bottom Heart Rate Pill Card
    drawHeartRatePill(c, hr, liveHr, w)
  }

  private fun drawRing(
    c: Canvas,
    cx: Float,
    cy: Float,
    r: Float,
    progress: Float,
    ringColor: Int,
    value: String,
    unit: String,
    label: String,
    icon: String,
    targetLow: Double,
    targetHigh: Double,
  ) {
    val strokeW = 10.5f
    val trackP = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = strokeW
      setColor(TRACK)
    }
    val oval = RectF(cx - r, cy - r, cx + r, cy + r)
    c.drawArc(oval, -90f, 360f, false, trackP)

    if (targetLow.isFinite() && targetHigh.isFinite() && targetHigh >= targetLow) {
      val startDeg = -90f + 360f * (targetLow.coerceIn(0.0, 100.0).toFloat() / 100f)
      val sweepDeg = 360f * ((targetHigh.coerceIn(0.0, 100.0) - targetLow.coerceIn(0.0, 100.0)).toFloat() / 100f)
      val rangeP = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = strokeW
        setColor(FG)
        alpha = 65
      }
      if (sweepDeg > 0f) c.drawArc(oval, startDeg, sweepDeg, false, rangeP)
    }

    if (progress > 0f) {
      val sweep = 360f * (progress.coerceIn(0f, 100f) / 100f)
      val rOut = r + strokeW / 2f
      val rIn = r - strokeW / 2f
      val corner = min(3.2f, strokeW * 0.30f)
      val a0 = -90f
      val a1 = a0 + sweep
      val daOut = min(sweep * 0.45f, Math.toDegrees((corner / rOut).toDouble()).toFloat())
      val daIn = min(sweep * 0.45f, Math.toDegrees((corner / rIn).toDouble()).toFloat())
      fun px(rad: Float, deg: Float) = cx + rad * cos(Math.toRadians(deg.toDouble())).toFloat()
      fun py(rad: Float, deg: Float) = cy + rad * sin(Math.toRadians(deg.toDouble())).toFloat()
      val ovalOut = RectF(cx - rOut, cy - rOut, cx + rOut, cy + rOut)
      val ovalIn = RectF(cx - rIn, cy - rIn, cx + rIn, cy + rIn)
      val arcPath = Path().apply {
        moveTo(px(rIn + corner, a0), py(rIn + corner, a0))
        lineTo(px(rOut - corner, a0), py(rOut - corner, a0))
        quadTo(px(rOut, a0), py(rOut, a0), px(rOut, a0 + daOut), py(rOut, a0 + daOut))
        arcTo(ovalOut, a0 + daOut, (sweep - 2f * daOut).coerceAtLeast(0f), false)
        quadTo(px(rOut, a1), py(rOut, a1), px(rOut - corner, a1), py(rOut - corner, a1))
        lineTo(px(rIn + corner, a1), py(rIn + corner, a1))
        quadTo(px(rIn, a1), py(rIn, a1), px(rIn, a1 - daIn), py(rIn, a1 - daIn))
        arcTo(ovalIn, a1 - daIn, -(sweep - 2f * daIn).coerceAtLeast(0f), false)
        quadTo(px(rIn, a0), py(rIn, a0), px(rIn + corner, a0), py(rIn + corner, a0))
        close()
      }
      val fillP = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; setColor(ringColor) }
      c.drawPath(arcPath, fillP)
    }

    if (targetLow.isFinite()) {
      val tMid = if (targetHigh.isFinite()) (targetLow + targetHigh) / 2.0 else targetLow
      val rad = Math.toRadians(-90.0 + 360.0 * (tMid.coerceIn(0.0, 100.0) / 100.0))
      val tickP = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 3.5f
        setColor(FG)
      }
      c.drawLine(
        (cx + (r - strokeW / 2f - 1f) * cos(rad)).toFloat(),
        (cy + (r - strokeW / 2f - 1f) * sin(rad)).toFloat(),
        (cx + (r + strokeW / 2f + 1f) * cos(rad)).toFloat(),
        (cy + (r + strokeW / 2f + 1f) * sin(rad)).toFloat(),
        tickP,
      )
    }

    // Small icon inside top of ring
    drawMiniIcon(c, icon, cx, cy - 26f)

    // Value + Unit centered
    val valP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      this.color = if (value == "--") MUTED else FG
      textSize = 31f
      typeface = boldFace
    }
    val unitP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      this.color = if (value == "--") MUTED else FG
      textSize = 18f
      typeface = mediumFace
    }
    val vw = valP.measureText(value)
    val uw = if (unit.isNotEmpty() && value != "--") unitP.measureText(unit) + 1.5f else 0f
    val startX = cx - (vw + uw) / 2f
    val bounds = Rect().also { valP.getTextBounds("0", 0, 1, it) }
    val baseY = cy + 6f - (bounds.top + bounds.bottom) / 2f
    c.drawText(value, startX, baseY, valP)
    if (uw > 0f) c.drawText(unit, startX + vw + 1.5f, baseY, unitP)

    // Label below value inside ring
    val lblP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      this.color = MUTED
      textSize = 11f
      typeface = mediumFace
      letterSpacing = 0.08f
      textAlign = Paint.Align.CENTER
    }
    c.drawText(label, cx, cy + 31f, lblP)
  }

  private fun drawMiniIcon(c: Canvas, kind: String, cx: Float, cy: Float) {
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = 0xFFB8C2CE.toInt()
      style = Paint.Style.FILL
    }
    when (kind) {
      "moon" -> {
        val path = Path().apply {
          addCircle(cx, cy, 7.5f, Path.Direction.CW)
        }
        val cut = Path().apply {
          addCircle(cx + 3.2f, cy - 2.2f, 6.2f, Path.Direction.CW)
        }
        path.op(cut, Path.Op.DIFFERENCE)
        c.drawPath(path, p)
      }
      "pulse" -> {
        val stroke = Paint(p).apply {
          style = Paint.Style.STROKE
          strokeWidth = 2.0f
          strokeCap = Paint.Cap.ROUND
          strokeJoin = Paint.Join.ROUND
        }
        val path = Path().apply {
          moveTo(cx - 8f, cy)
          lineTo(cx - 4f, cy)
          lineTo(cx - 1.5f, cy + 4.5f)
          lineTo(cx + 1.5f, cy - 5.5f)
          lineTo(cx + 4f, cy + 3f)
          lineTo(cx + 6f, cy)
          lineTo(cx + 8f, cy)
        }
        c.drawPath(path, stroke)
      }
      "dumbbell" -> {
        c.drawRoundRect(RectF(cx - 9f, cy - 4.5f, cx - 5.5f, cy + 4.5f), 1.5f, 1.5f, p)
        c.drawRoundRect(RectF(cx + 5.5f, cy - 4.5f, cx + 9f, cy + 4.5f), 1.5f, 1.5f, p)
        c.drawRect(cx - 5.5f, cy - 1.5f, cx + 5.5f, cy + 1.5f, p)
      }
    }
  }

  private fun drawHeartRatePill(c: Canvas, hr: JSONObject?, liveHr: Pair<Int, Long>?, w: Float) {
    val rect = RectF(66f, 286f, w - 66f, 388f)
    val radius = 44f
    c.drawRoundRect(rect, radius, radius, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = CARD_FILL })
    c.drawRoundRect(
      rect,
      radius,
      radius,
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.5f
        color = CARD_BORDER
      },
    )

    // Red heart on left
    val hx = rect.left + 32f
    val hy = rect.centerY()
    drawHeart(c, hx, hy, 18f, HEART_RED)

    // HEART RATE label + BPM value
    val textLeft = hx + 26f
    val titleP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      color = MUTED
      textSize = 11.5f
      typeface = mediumFace
      letterSpacing = 0.12f
    }
    c.drawText("HEART RATE", textLeft, rect.top + 35f, titleP)

    val liveBpm = liveHr?.first
    val storedValid = hr != null && !hr.isNull("value") && hr.optDouble("value", Double.NaN).isFinite()
    val bpmText = when {
      liveBpm != null && liveBpm > 0 -> liveBpm.toString()
      storedValid -> hr!!.optString("display", "--")
      else -> "--"
    }
    val bpmP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      color = if (bpmText == "--") MUTED else FG
      textSize = 36f
      typeface = boldFace
    }
    val unitP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      color = MUTED
      textSize = 17f
      typeface = mediumFace
    }
    val baseY = rect.top + 76f
    c.drawText(bpmText, textLeft, baseY, bpmP)
    val bw = bpmP.measureText(bpmText)
    if (bpmText != "--") c.drawText(" bpm", textLeft + bw, baseY, unitP)

    // Glowing blue sparkline on right half of pill
    val sx0 = rect.left + 178f
    val sx1 = rect.right - 26f
    val sy0 = rect.top + 28f
    val sy1 = rect.bottom - 24f
    val samples = extractSamples(hr?.optJSONArray("samples"), liveBpm)
    if (samples.size >= 2) {
      val minV = samples.minOrNull() ?: 50f
      val maxV = max(minV + 10f, samples.maxOrNull() ?: 100f)
      val lineP = Path()
      val fillP = Path()
      var lastX = sx0
      var lastY = sy1
      samples.forEachIndexed { i, v ->
        val x = sx0 + (sx1 - sx0) * (i.toFloat() / (samples.size - 1))
        val norm = ((v - minV) / (maxV - minV)).coerceIn(0f, 1f)
        val y = sy1 - norm * (sy1 - sy0)
        if (i == 0) {
          lineP.moveTo(x, y)
          fillP.moveTo(x, sy1)
          fillP.lineTo(x, y)
        } else {
          val midX = (lastX + x) / 2f
          lineP.cubicTo(midX, lastY, midX, y, x, y)
          fillP.cubicTo(midX, lastY, midX, y, x, y)
        }
        lastX = x
        lastY = y
      }
      fillP.lineTo(lastX, sy1)
      fillP.close()

      val shade = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = LinearGradient(0f, sy0, 0f, sy1, 0x55189EFF, 0x00189EFF, Shader.TileMode.CLAMP)
      }
      c.drawPath(fillP, shade)

      val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 2.6f
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
        color = STRAIN_BLUE
      }
      c.drawPath(lineP, stroke)

      // White endpoint dot
      c.drawCircle(lastX, lastY, 4.5f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = FG })
    }
  }

  private fun drawSecondaryPage(c: Canvas, snapshot: JSONObject?, liveHr: Pair<Int, Long>?, w: Float) {
    val metrics = snapshot?.optJSONObject("metrics")
    val steps = metrics?.optJSONObject("steps")?.optString("display", "--") ?: "--"
    val cals = metrics?.optJSONObject("calories")?.optString("display", "--") ?: "--"
    val strain = metrics?.optJSONObject("strain")
    val tLow = strain?.optDouble("targetLow", Double.NaN) ?: Double.NaN
    val tHigh = strain?.optDouble("targetHigh", Double.NaN) ?: Double.NaN
    val targetStr = if (tLow.isFinite() && tHigh.isFinite()) {
      "${String.format(Locale.US, "%.1f", tLow * 0.21)}–${String.format(Locale.US, "%.1f", tHigh * 0.21)}"
    } else "--"

    val syncTs = snapshot?.optLong("lastSyncTs", 0L) ?: 0L
    val syncLabel = if (syncTs > 0L) {
      "Synced ${SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(syncTs * 1000L))}"
    } else if (liveHr != null) {
      "Live Bluetooth"
    } else {
      "Open app on phone to sync"
    }

    drawStatBox(c, RectF(74f, 126f, w / 2f - 6f, 232f), "STEPS", steps, "")
    drawStatBox(c, RectF(w / 2f + 6f, 126f, w - 74f, 232f), "CALORIES", cals, "kcal")
    drawStatBox(c, RectF(74f, 246f, w - 74f, 344f), "STRAIN TARGET", targetStr, "")

    val syncP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      color = MUTED
      textSize = 13f
      typeface = mediumFace
      textAlign = Paint.Align.CENTER
    }
    c.drawText(syncLabel, w / 2f, 384f, syncP)
  }

  private fun drawStatBox(c: Canvas, rect: RectF, label: String, value: String, unit: String) {
    c.drawRoundRect(rect, 22f, 22f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = CARD_FILL })
    c.drawRoundRect(
      rect,
      22f,
      22f,
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.2f
        color = CARD_BORDER
      },
    )
    val lblP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      color = MUTED
      textSize = 11f
      typeface = mediumFace
      letterSpacing = 0.1f
      textAlign = Paint.Align.CENTER
    }
    c.drawText(label, rect.centerX(), rect.top + 30f, lblP)

    val valP = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
      color = if (value == "--") MUTED else FG
      textSize = 30f
      typeface = boldFace
      textAlign = Paint.Align.CENTER
    }
    val text = if (unit.isNotEmpty() && value != "--") "$value $unit" else value
    c.drawText(text, rect.centerX(), rect.top + 74f, valP)
  }

  private fun drawPageDots(c: Canvas, page: Int, w: Float) {
    val cy = 428f
    val r = 4.5f
    c.drawCircle(w / 2f - 10f, cy, r, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = if (page == 0) FG else TRACK })
    c.drawCircle(w / 2f + 10f, cy, r, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = if (page == 1) FG else TRACK })
  }

  private fun drawHeart(c: Canvas, cx: Float, cy: Float, size: Float, heartColor: Int) {
    val r = size / 2f
    val p = Path().apply {
      moveTo(cx, cy + r * 0.85f)
      cubicTo(cx - r * 1.4f, cy + r * 0.05f, cx - r * 1.1f, cy - r * 0.95f, cx, cy - r * 0.3f)
      cubicTo(cx + r * 1.1f, cy - r * 0.95f, cx + r * 1.4f, cy + r * 0.05f, cx, cy + r * 0.85f)
      close()
    }
    c.drawPath(p, Paint(Paint.ANTI_ALIAS_FLAG).apply { setColor(heartColor); style = Paint.Style.FILL })
  }

  private fun metricDisplay(m: JSONObject?, defaultUnit: String): Pair<String, String> {
    if (m == null || m.isNull("value") || !m.optDouble("value", Double.NaN).isFinite()) return "--" to ""
    val d = m.optString("display", "--")
    val u = m.optString("unit", defaultUnit)
    return d to u
  }

  private fun metricProgress(m: JSONObject?): Float {
    if (m == null || m.isNull("value") || !m.optDouble("value", Double.NaN).isFinite()) return 0f
    val p = m.optDouble("progress", Double.NaN)
    return if (p.isFinite()) p.toFloat() else 0f
  }

  private fun extractSamples(arr: JSONArray?, liveBpm: Int?): List<Float> {
    val list = mutableListOf<Float>()
    if (arr != null) {
      for (i in 0 until arr.length()) {
        val v = arr.optDouble(i, Double.NaN)
        if (v.isFinite() && v > 0) list.add(v.toFloat())
      }
    }
    if (liveBpm != null && liveBpm > 0) {
      list.add(liveBpm.toFloat())
    }
    if (list.size > 16) return list.takeLast(16)
    if (list.size == 1) return listOf(list[0], list[0])
    return list
  }
}
