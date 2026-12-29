package app.pulse.wear

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.RangedValueComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService
import org.json.JSONObject

object PulseComplicationUpdater {
    private val SERVICES = listOf(
        RecoveryComplicationService::class.java,
        SleepComplicationService::class.java,
        StrainComplicationService::class.java,
        HeartRateComplicationService::class.java,
        EnergyBankComplicationService::class.java,
        StepsComplicationService::class.java,
        CaloriesComplicationService::class.java,
    )

    fun requestAll(ctx: Context) {
        for (cls in SERVICES) {
            try {
                ComplicationDataSourceUpdateRequester
                    .create(ctx, ComponentName(ctx, cls))
                    .requestUpdateAll()
            } catch (_: Throwable) {
            }
        }
    }
}

abstract class BasePulseComplicationService : SuspendingComplicationDataSourceService() {
    protected data class ComplicationReading(
        val shortText: String,
        val longText: String,
        val title: String,
        val rangedValue: Float,
        val rangedMin: Float,
        val rangedMax: Float,
    )

    protected abstract fun readCurrent(ctx: Context): ComplicationReading
    protected abstract fun previewReading(): ComplicationReading

    override fun getPreviewData(type: ComplicationType): ComplicationData? {
        return buildComplication(type, previewReading(), tapAction = null)
    }

    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData? {
        val tapIntent = PendingIntent.getActivity(
            this,
            request.complicationInstanceId,
            Intent(this, WearHomeActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return buildComplication(request.complicationType, readCurrent(this), tapIntent)
    }

    private fun buildComplication(
        type: ComplicationType,
        reading: ComplicationReading,
        tapAction: PendingIntent?,
    ): ComplicationData? {
        val desc = PlainComplicationText.Builder("${reading.title}: ${reading.longText}").build()
        val title = PlainComplicationText.Builder(reading.title).build()
        return when (type) {
            ComplicationType.RANGED_VALUE -> {
                val safeMax = reading.rangedMax.coerceAtLeast(reading.rangedMin + 1f)
                val safeVal = reading.rangedValue.coerceIn(reading.rangedMin, safeMax)
                RangedValueComplicationData.Builder(
                    value = safeVal,
                    min = reading.rangedMin,
                    max = safeMax,
                    contentDescription = desc,
                )
                    .setText(PlainComplicationText.Builder(reading.shortText).build())
                    .setTitle(title)
                    .setTapAction(tapAction)
                    .build()
            }
            ComplicationType.SHORT_TEXT -> {
                ShortTextComplicationData.Builder(
                    text = PlainComplicationText.Builder(reading.shortText).build(),
                    contentDescription = desc,
                )
                    .setTitle(title)
                    .setTapAction(tapAction)
                    .build()
            }
            ComplicationType.LONG_TEXT -> {
                LongTextComplicationData.Builder(
                    text = PlainComplicationText.Builder(reading.longText).build(),
                    contentDescription = desc,
                )
                    .setTitle(title)
                    .setTapAction(tapAction)
                    .build()
            }
            else -> null
        }
    }

    protected fun parseMetricsMap(snapshot: JSONObject?): Map<String, JSONObject> {
        val arr = snapshot?.optJSONArray("metrics") ?: return emptyMap()
        val map = HashMap<String, JSONObject>(arr.length())
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val key = item.optString("key", "")
            if (key.isNotEmpty()) map[key] = item
        }
        return map
    }

    protected fun metricFloat(obj: JSONObject?): Float? {
        if (obj == null || obj.isNull("value")) return null
        val d = obj.optDouble("value", Double.NaN)
        return if (d.isNaN()) null else d.toFloat()
    }

    protected fun metricDisplay(obj: JSONObject?, suffix: String = ""): String {
        if (obj == null) return "--"
        val raw = obj.optString("display", "").trim()
        if (raw.isEmpty() || raw == "--" || raw == "null") return "--"
        return if (suffix.isNotEmpty() && !raw.endsWith(suffix)) "$raw$suffix" else raw
    }
}

class RecoveryComplicationService : BasePulseComplicationService() {
    override fun previewReading() = ComplicationReading(
        shortText = "45%",
        longText = "Recovery 45%",
        title = "REC",
        rangedValue = 45f,
        rangedMin = 0f,
        rangedMax = 100f,
    )

    override fun readCurrent(ctx: Context): ComplicationReading {
        val snap = WearCache.readSnapshot(ctx)
        val rec = parseMetricsMap(snap)["recovery"]
        val v = metricFloat(rec) ?: 0f
        val disp = metricDisplay(rec, "%")
        return ComplicationReading(
            shortText = disp,
            longText = "Recovery $disp",
            title = "REC",
            rangedValue = v,
            rangedMin = 0f,
            rangedMax = 100f,
        )
    }
}

class SleepComplicationService : BasePulseComplicationService() {
    override fun previewReading() = ComplicationReading(
        shortText = "93%",
        longText = "Sleep 93% (7:43 h)",
        title = "SLEEP",
        rangedValue = 93f,
        rangedMin = 0f,
        rangedMax = 100f,
    )

    override fun readCurrent(ctx: Context): ComplicationReading {
        val snap = WearCache.readSnapshot(ctx)
        val sleep = parseMetricsMap(snap)["sleep"]
        val v = metricFloat(sleep) ?: 0f
        val disp = metricDisplay(sleep, "%")
        val dur = snap?.optString("sleepDuration", "")?.trim().orEmpty()
        val longText = if (dur.isNotEmpty() && dur != "null") "Sleep $disp ($dur)" else "Sleep $disp"
        return ComplicationReading(
            shortText = disp,
            longText = longText,
            title = "SLEEP",
            rangedValue = v,
            rangedMin = 0f,
            rangedMax = 100f,
        )
    }
}

class StrainComplicationService : BasePulseComplicationService() {
    override fun previewReading() = ComplicationReading(
        shortText = "10.1",
        longText = "Strain 10.1 / 21.0",
        title = "STR",
        rangedValue = 10.1f,
        rangedMin = 0f,
        rangedMax = 21f,
    )

    override fun readCurrent(ctx: Context): ComplicationReading {
        val snap = WearCache.readSnapshot(ctx)
        val strain = parseMetricsMap(snap)["strain"]
        val disp = metricDisplay(strain)
        val strainNum = disp.toFloatOrNull() ?: 0f
        return ComplicationReading(
            shortText = disp,
            longText = "Strain $disp / 21.0",
            title = "STR",
            rangedValue = strainNum,
            rangedMin = 0f,
            rangedMax = 21f,
        )
    }
}

class HeartRateComplicationService : BasePulseComplicationService() {
    override fun previewReading() = ComplicationReading(
        shortText = "92",
        longText = "92 bpm",
        title = "HR",
        rangedValue = 92f,
        rangedMin = 40f,
        rangedMax = 200f,
    )

    override fun readCurrent(ctx: Context): ComplicationReading {
        val live = WearCache.readLiveHr(ctx)?.first?.takeIf { it > 0 }
        val snap = WearCache.readSnapshot(ctx)
        val hrObj = parseMetricsMap(snap)["heart_rate"]
        val disp = live?.toString() ?: metricDisplay(hrObj)
        val num = live?.toFloat() ?: metricFloat(hrObj) ?: 40f
        val longText = if (disp == "--") "Heart Rate --" else "$disp bpm"
        return ComplicationReading(
            shortText = disp,
            longText = longText,
            title = "HR",
            rangedValue = num,
            rangedMin = 40f,
            rangedMax = 200f,
        )
    }
}

class EnergyBankComplicationService : BasePulseComplicationService() {
    override fun previewReading() = ComplicationReading(
        shortText = "72%",
        longText = "Energy Bank 72%",
        title = "BANK",
        rangedValue = 72f,
        rangedMin = 0f,
        rangedMax = 100f,
    )

    override fun readCurrent(ctx: Context): ComplicationReading {
        val snap = WearCache.readSnapshot(ctx)
        val ebRaw = if (snap != null && snap.has("energyBank") && !snap.isNull("energyBank")) {
            snap.optInt("energyBank", -1)
        } else {
            -1
        }
        val disp = if (ebRaw >= 0) "$ebRaw%" else "--"
        return ComplicationReading(
            shortText = disp,
            longText = "Energy Bank $disp",
            title = "BANK",
            rangedValue = if (ebRaw >= 0) ebRaw.toFloat() else 0f,
            rangedMin = 0f,
            rangedMax = 100f,
        )
    }
}

class StepsComplicationService : BasePulseComplicationService() {
    override fun previewReading() = ComplicationReading(
        shortText = "6,420",
        longText = "6,420 steps",
        title = "STEPS",
        rangedValue = 6420f,
        rangedMin = 0f,
        rangedMax = 10000f,
    )

    override fun readCurrent(ctx: Context): ComplicationReading {
        val snap = WearCache.readSnapshot(ctx)
        val stepsObj = parseMetricsMap(snap)["steps"]
        val disp = metricDisplay(stepsObj)
        val num = metricFloat(stepsObj) ?: 0f
        return ComplicationReading(
            shortText = disp,
            longText = if (disp == "--") "Steps --" else "$disp steps",
            title = "STEPS",
            rangedValue = num,
            rangedMin = 0f,
            rangedMax = 10000f,
        )
    }
}

class CaloriesComplicationService : BasePulseComplicationService() {
    override fun previewReading() = ComplicationReading(
        shortText = "1,840",
        longText = "1,840 kcal",
        title = "KCAL",
        rangedValue = 1840f,
        rangedMin = 0f,
        rangedMax = 2500f,
    )

    override fun readCurrent(ctx: Context): ComplicationReading {
        val snap = WearCache.readSnapshot(ctx)
        val calObj = parseMetricsMap(snap)["calories"]
        val disp = metricDisplay(calObj)
        val num = metricFloat(calObj) ?: 0f
        return ComplicationReading(
            shortText = disp,
            longText = if (disp == "--") "Calories --" else "$disp kcal",
            title = "KCAL",
            rangedValue = num,
            rangedMin = 0f,
            rangedMax = 2500f,
        )
    }
}
