package app.pulse.widgets

import android.content.Context
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable

internal object WearSync {
  private const val PATH_SNAPSHOT = "/pulse/snapshot"
  private const val PATH_LIVE_HR = "/pulse/live_hr"

  fun pushSnapshot(context: Context, snapshot: String) {
    try {
      val req = PutDataMapRequest.create(PATH_SNAPSHOT).apply {
        dataMap.putString("json", snapshot)
        dataMap.putLong("ts", System.currentTimeMillis())
        setUrgent()
      }
      Wearable.getDataClient(context).putDataItem(req.asPutDataRequest())
    } catch (_: Throwable) {}
  }

  fun pushLiveHr(context: Context, bpm: Int, tsSec: Long) {
    try {
      val req = PutDataMapRequest.create(PATH_LIVE_HR).apply {
        dataMap.putInt("bpm", bpm)
        dataMap.putLong("ts", tsSec)
        dataMap.putLong("sentAt", System.currentTimeMillis())
        setUrgent()
      }
      Wearable.getDataClient(context).putDataItem(req.asPutDataRequest())
    } catch (_: Throwable) {}
  }

  fun clearLiveHr(context: Context) {
    try {
      val req = PutDataMapRequest.create(PATH_LIVE_HR).apply {
        dataMap.putInt("bpm", 0)
        dataMap.putLong("ts", 0L)
        dataMap.putLong("sentAt", System.currentTimeMillis())
        setUrgent()
      }
      Wearable.getDataClient(context).putDataItem(req.asPutDataRequest())
    } catch (_: Throwable) {}
  }

  fun clearSnapshot(context: Context) {
    try {
      val req = PutDataMapRequest.create(PATH_SNAPSHOT).apply {
        dataMap.putString("json", "")
        dataMap.putLong("ts", System.currentTimeMillis())
      }
      Wearable.getDataClient(context).putDataItem(req.asPutDataRequest())
    } catch (_: Throwable) {}
  }
}
