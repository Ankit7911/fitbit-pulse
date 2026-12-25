// Lightweight in-app updater that checks the public GitHub Releases API for new APKs.
// No extra apps (like Obtainium) and no zip extraction needed: tapping "Update" opens
// the direct APK download URL from the latest GitHub Release.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";

export const REPO = "Ankit7911/fitbit-pulse";
const LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const LAST_CHECK_KEY = "fitbitpulse.updater.lastSeenTag";
const DISMISSED_TAG_KEY = "fitbitpulse.updater.dismissedTag";

export type AvailableUpdate = {
  tag: string;
  title: string;
  notes: string;
  apkUrl: string;
  pageUrl: string;
};

/** Checks GitHub Releases for a newer APK than the one last seen/dismissed. */
export async function checkForAppUpdate(): Promise<AvailableUpdate | null> {
  try {
    const res = await fetch(LATEST_RELEASE_URL, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const tag = data.tag_name;
    if (!tag) return null;

    const apk = data.assets?.find((a) => a.name?.endsWith(".apk"))?.browser_download_url;
    if (!apk) return null;

    const [lastSeen, dismissed] = await Promise.all([
      AsyncStorage.getItem(LAST_CHECK_KEY),
      AsyncStorage.getItem(DISMISSED_TAG_KEY),
    ]);
    if (dismissed === tag) return null;

    // First run baseline: record the current tag silently so we don't nag on the same version.
    if (!lastSeen) {
      await AsyncStorage.setItem(LAST_CHECK_KEY, tag);
      return null;
    }
    if (lastSeen === tag) return null;

    return {
      tag,
      title: data.name || `Update ${tag}`,
      notes: (data.body || "A new APK build is ready to install.").trim().slice(0, 200),
      apkUrl: apk,
      pageUrl: data.html_url || `https://github.com/${REPO}/releases/latest`,
    };
  } catch {
    return null;
  }
}

export async function dismissAppUpdate(tag: string): Promise<void> {
  await AsyncStorage.setItem(DISMISSED_TAG_KEY, tag).catch(() => {});
}

export async function openAppUpdateDownload(update: AvailableUpdate): Promise<void> {
  await AsyncStorage.setItem(LAST_CHECK_KEY, update.tag).catch(() => {});
  await Linking.openURL(update.apkUrl);
}
