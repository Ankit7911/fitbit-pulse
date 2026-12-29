package app.pulse.wear

import android.app.Activity
import android.os.Bundle
import android.widget.ImageView
import androidx.wear.tiles.TileService
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable

class WearHomeActivity : Activity() {
  private lateinit var imageView: ImageView

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    imageView = ImageView(this).apply {
      scaleType = ImageView.ScaleType.FIT_CENTER
      setBackgroundColor(0xFF050709.toInt())
      setOnClickListener {
        WearCache.togglePage(this@WearHomeActivity)
        render()
        TileService.getUpdater(this@WearHomeActivity).requestUpdate(PulseTileService::class.java)
      }
    }
    setContentView(imageView)
    render()
  }

  override fun onResume() {
    super.onResume()
    // Pull latest snapshot from DataLayer when opened directly on the watch
    try {
      Wearable.getDataClient(this).dataItems.addOnSuccessListener { items ->
        var changed = false
        for (item in items) {
          val path = item.uri.path ?: continue
          val map = DataMapItem.fromDataItem(item).dataMap
          if (path == "/pulse/snapshot") {
            WearCache.saveSnapshot(this, map.getString("json") ?: "")
            changed = true
          } else if (path == "/pulse/live_hr") {
            WearCache.saveLiveHr(this, map.getInt("bpm", 0), map.getLong("ts", 0L))
            changed = true
          }
        }
        items.release()
        if (changed) {
          render()
          TileService.getUpdater(this).requestUpdate(PulseTileService::class.java)
        }
      }
    } catch (_: Throwable) {}
  }

  private fun render() {
    imageView.setImageBitmap(TileArtwork.render(WearCache.readSnapshot(this), WearCache.readLiveHr(this), WearCache.getPage(this)))
  }
}
