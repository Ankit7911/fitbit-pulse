package app.pulse.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.RemoteViews

class PulseCoachWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("pulse://coach"))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0
    val pending = PendingIntent.getActivity(context, 991, intent, flags)
    ids.forEach { id ->
      val views = RemoteViews(context.packageName, R.layout.pulse_widget_coach)
      views.setOnClickPendingIntent(R.id.widget_coach_root, pending)
      manager.updateAppWidget(id, views)
    }
  }
}
