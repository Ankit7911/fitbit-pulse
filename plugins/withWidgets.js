// Only declarations belong in the generated app manifest. All widget code/resources live in the local Expo module.
const { withAndroidManifest } = require("expo/config-plugins");
const BASE = "app.pulse.widgets";
const PROVIDERS = ["Small", "Compact", "Medium", "Large"];

function addWidgetDeclarations(manifest) {
  const app = manifest.manifest?.application?.[0];
  if (!app) throw new Error("[withWidgets] Android application is missing");
  app.receiver ??= [];
  const providerName = `${BASE}.PulseWidgetProvider`;
  const providerEntry = {
    $: { "android:name": providerName, "android:exported": "false", "android:label": "@string/pulse_widget_unified" },
    "intent-filter": [{ action: [{ $: { "android:name": "android.appwidget.action.APPWIDGET_UPDATE" } }] }],
    "meta-data": [{ $: { "android:name": "android.appwidget.provider", "android:resource": "@xml/pulse_widget_unified_info" } }],
  };
  // Remove legacy separate size providers so only unified + Coach widgets appear in the Android picker.
  app.receiver = app.receiver.filter((r) => !PROVIDERS.some((size) => r.$["android:name"] === `${BASE}.Pulse${size}WidgetProvider`));
  const pIdx = app.receiver.findIndex((r) => r.$["android:name"] === providerName);
  if (pIdx < 0) app.receiver.push(providerEntry); else app.receiver[pIdx] = providerEntry;
  const coachName = `${BASE}.PulseCoachWidgetProvider`;
  const coachEntry = {
    $: { "android:name": coachName, "android:exported": "false", "android:label": "@string/pulse_widget_coach" },
    "intent-filter": [{ action: [{ $: { "android:name": "android.appwidget.action.APPWIDGET_UPDATE" } }] }],
    "meta-data": [{ $: { "android:name": "android.appwidget.provider", "android:resource": "@xml/pulse_widget_coach_info" } }],
  };
  const cIdx = app.receiver.findIndex((r) => r.$["android:name"] === coachName);
  if (cIdx < 0) app.receiver.push(coachEntry); else app.receiver[cIdx] = coachEntry;
  app.activity ??= [];
  const name = `${BASE}.WidgetConfigureActivity`;
  const entry = {
    $: { "android:name": name, "android:exported": "true", "android:label": "@string/pulse_widget_configure", "android:theme": "@style/PulseWidgetConfigure",
      // Its own empty affinity: ⋮ opens just this screen, and Save returns to the home screen, not into Pulse's task.
      "android:taskAffinity": "", "android:excludeFromRecents": "true" },
    "intent-filter": [{ action: [{ $: { "android:name": "android.appwidget.action.APPWIDGET_CONFIGURE" } }] }],
  };
  const index = app.activity.findIndex((a) => a.$["android:name"] === name);
  if (index < 0) app.activity.push(entry); else app.activity[index] = entry;
  return manifest;
}
module.exports = (config) => withAndroidManifest(config, (c) => { addWidgetDeclarations(c.modResults); return c; });
module.exports.addWidgetDeclarations = addWidgetDeclarations;
