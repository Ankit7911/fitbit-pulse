package app.pulse.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PulseWidgetsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PulseWidgets")
    Function("hasWidgets") {
      val ctx = context()
      val manager = AppWidgetManager.getInstance(ctx)
      listOf(PulseWidgetProvider::class.java, PulseSmallWidgetProvider::class.java, PulseCompactWidgetProvider::class.java, PulseMediumWidgetProvider::class.java, PulseLargeWidgetProvider::class.java).any { manager.getAppWidgetIds(ComponentName(ctx, it)).isNotEmpty() }
    }
    AsyncFunction("epoch") { WidgetCache.epoch(context()) }
    AsyncFunction("publish") { snapshot: String, epoch: Double ->
      val ctx = context()
      if (WidgetCache.write(ctx, snapshot, epoch.toLong())) {
        updateAllWidgets(ctx)
        WearSync.pushSnapshot(ctx, snapshot)
      }
    }
    AsyncFunction("clear") { val ctx = context(); WidgetCache.clear(ctx); updateAllWidgets(ctx); WearSync.clearSnapshot(ctx) }
    AsyncFunction("publishLiveHr") { bpm: Double, ts: Double ->
      val ctx = context()
      val value = bpm.toInt()
      val at = ts.toLong()
      if (value > 0 && at > 0L) {
        WidgetCache.writeLiveHr(ctx, value, at)
        updateAllWidgets(ctx)
        WearSync.pushLiveHr(ctx, value, at)
      }
    }
    AsyncFunction("clearLiveHr") {
      val ctx = context()
      WidgetCache.clearLiveHr(ctx)
      updateAllWidgets(ctx)
      WearSync.clearLiveHr(ctx)
    }
    Function("isPinSupported") { Build.VERSION.SDK_INT >= 26 && AppWidgetManager.getInstance(context()).isRequestPinAppWidgetSupported }
    Function("requestPin") { size: String ->
      val ctx = context()
      val provider = when (size) {
        "small" -> PulseSmallWidgetProvider::class.java
        "medium" -> PulseMediumWidgetProvider::class.java
        "large" -> PulseLargeWidgetProvider::class.java
        else -> throw IllegalArgumentException("Unknown widget size")
      }
      val manager = AppWidgetManager.getInstance(ctx)
      Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported && manager.requestPinAppWidget(ComponentName(ctx, provider), null, null)
    }
    AsyncFunction("consumeSharedJson") {
      val activity = appContext.currentActivity ?: return@AsyncFunction null
      val intent = activity.intent ?: return@AsyncFunction null
      val action = intent.action ?: return@AsyncFunction null
      if (action != Intent.ACTION_SEND && action != Intent.ACTION_VIEW) return@AsyncFunction null
      @Suppress("DEPRECATION")
      val uri: Uri? = if (action == Intent.ACTION_SEND) {
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else intent.getParcelableExtra(Intent.EXTRA_STREAM)
      } else {
        intent.data
      }
      if (uri == null) return@AsyncFunction null
      intent.removeExtra(Intent.EXTRA_STREAM)
      intent.data = null
      intent.action = Intent.ACTION_MAIN
      val ctx = context()
      ctx.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
    }
  }
  private fun context(): Context = appContext.reactContext?.applicationContext ?: throw IllegalStateException("App context unavailable")
}
