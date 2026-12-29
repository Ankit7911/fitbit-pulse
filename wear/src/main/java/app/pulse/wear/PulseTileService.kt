package app.pulse.wear

import android.graphics.Bitmap
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import java.io.ByteArrayOutputStream

class PulseTileService : TileService() {
  private val resourcesVersion: String
    get() = "v_${System.currentTimeMillis() / 1000L}"

  override fun onTileRequest(requestParams: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> {
    if (requestParams.currentState.lastClickableId == "toggle_page") {
      WearCache.togglePage(this)
    }

    val ver = resourcesVersion
    val layout = LayoutElementBuilders.Box.Builder()
      .setWidth(DimensionBuilders.expand())
      .setHeight(DimensionBuilders.expand())
      .setModifiers(
        ModifiersBuilders.Modifiers.Builder()
          .setClickable(
            ModifiersBuilders.Clickable.Builder()
              .setId("toggle_page")
              .setOnClick(ActionBuilders.LoadAction.Builder().build())
              .build(),
          )
          .build(),
      )
      .addContent(
        LayoutElementBuilders.Image.Builder()
          .setResourceId("tile_art")
          .setWidth(DimensionBuilders.expand())
          .setHeight(DimensionBuilders.expand())
          .setContentScaleMode(LayoutElementBuilders.CONTENT_SCALE_MODE_FIT)
          .build(),
      )
      .build()

    val timeline = TimelineBuilders.Timeline.Builder()
      .addTimelineEntry(
        TimelineBuilders.TimelineEntry.Builder()
          .setLayout(LayoutElementBuilders.Layout.Builder().setRoot(layout).build())
          .build(),
      )
      .build()

    return Futures.immediateFuture(
      TileBuilders.Tile.Builder()
        .setResourcesVersion(ver)
        .setFreshnessIntervalMillis(60_000L)
        .setTileTimeline(timeline)
        .build(),
    )
  }

  override fun onTileResourcesRequest(requestParams: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> {
    val snapshot = WearCache.readSnapshot(this)
    val liveHr = WearCache.readLiveHr(this)
    val page = WearCache.getPage(this)
    val bmp = TileArtwork.render(snapshot, liveHr, page)
    val bytes = ByteArrayOutputStream().apply { bmp.compress(Bitmap.CompressFormat.PNG, 100, this) }.toByteArray()

    val imageRes = ResourceBuilders.ImageResource.Builder()
      .setInlineResource(
        ResourceBuilders.InlineImageResource.Builder()
          .setData(bytes)
          .setWidthPx(bmp.width)
          .setHeightPx(bmp.height)
          .setFormat(ResourceBuilders.IMAGE_FORMAT_UNDEFINED)
          .build(),
      )
      .build()

    return Futures.immediateFuture(
      ResourceBuilders.Resources.Builder()
        .setVersion(requestParams.version)
        .addIdToImageMapping("tile_art", imageRes)
        .build(),
    )
  }
}
