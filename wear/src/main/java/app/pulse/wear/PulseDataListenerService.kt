package app.pulse.wear

import androidx.wear.tiles.TileService
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.WearableListenerService

class PulseDataListenerService : WearableListenerService() {
  override fun onDataChanged(dataEvents: DataEventBuffer) {
    var changed = false
    for (event in dataEvents) {
      if (event.type != DataEvent.TYPE_CHANGED) continue
      val path = event.dataItem.uri.path ?: continue
      val map = DataMapItem.fromDataItem(event.dataItem).dataMap
      if (path == "/pulse/snapshot") {
        val json = map.getString("json") ?: ""
        WearCache.saveSnapshot(this, json)
        changed = true
      } else if (path == "/pulse/live_hr") {
        val bpm = map.getInt("bpm", 0)
        val ts = map.getLong("ts", 0L)
        WearCache.saveLiveHr(this, bpm, ts)
        changed = true
      }
    }
    if (changed) {
      TileService.getUpdater(this).requestUpdate(PulseTileService::class.java)
      PulseComplicationUpdater.requestAll(this)
    }
  }
}
