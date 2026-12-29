package app.pulse.wear

import android.content.Context
import org.json.JSONObject

object WearCache {
  private const val PREFS = "pulse_wear_cache"
  private const val KEY_JSON = "snapshot_json"
  private const val KEY_LIVE_BPM = "live_bpm"
  private const val KEY_LIVE_TS = "live_ts"
  private const val KEY_PAGE = "tile_page"

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun saveSnapshot(ctx: Context, json: String) {
    prefs(ctx).edit().putString(KEY_JSON, json).apply()
  }

  fun readSnapshot(ctx: Context): JSONObject? {
    val raw = prefs(ctx).getString(KEY_JSON, null) ?: return null
    if (raw.isBlank()) return null
    return try {
      JSONObject(raw)
    } catch (_: Throwable) {
      null
    }
  }

  fun saveLiveHr(ctx: Context, bpm: Int, tsSec: Long) {
    prefs(ctx).edit().putInt(KEY_LIVE_BPM, bpm).putLong(KEY_LIVE_TS, tsSec).apply()
  }

  fun readLiveHr(ctx: Context): Pair<Int, Long>? {
    val p = prefs(ctx)
    val bpm = p.getInt(KEY_LIVE_BPM, 0)
    val ts = p.getLong(KEY_LIVE_TS, 0L)
    if (bpm <= 0 || ts <= 0L) return null
    // Expire stale live HR after 90 seconds
    if (System.currentTimeMillis() / 1000L - ts > 90L) return null
    return bpm to ts
  }

  fun getPage(ctx: Context): Int = prefs(ctx).getInt(KEY_PAGE, 0)

  fun togglePage(ctx: Context): Int {
    val next = if (getPage(ctx) == 0) 1 else 0
    prefs(ctx).edit().putInt(KEY_PAGE, next).apply()
    return next
  }
}
