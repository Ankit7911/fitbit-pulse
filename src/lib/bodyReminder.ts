// Gentle 14-day reminder to log Weight & Body Fat % inside Daily Insights.
// Never shown as a warning banner — just a calm, dismissible insight card.
import AsyncStorage from "@react-native-async-storage/async-storage";

const LAST_LOGGED_KEY = "fitbitpulse.body.lastLoggedAt";
const SNOOZE_KEY = "fitbitpulse.body.reminderSnoozedUntil";
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const SNOOZE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export async function markBodyMetricsLogged(atMs: number = Date.now()): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_LOGGED_KEY, String(atMs));
    await AsyncStorage.removeItem(SNOOZE_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function snoozeBodyReminder(): Promise<void> {
  try {
    await AsyncStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS_MS));
  } catch {
    // ignore storage errors
  }
}

/**
 * Returns a calm Daily Insights reminder item if neither weight nor body fat %
 * has been logged in 14+ days (and the reminder isn't snoozed).
 */
export async function getBodyReminderItem(): Promise<{ key: string; title: string; body: string; href: string } | null> {
  try {
    const [lastRaw, snoozeRaw] = await Promise.all([
      AsyncStorage.getItem(LAST_LOGGED_KEY),
      AsyncStorage.getItem(SNOOZE_KEY),
    ]);
    const now = Date.now();
    const snoozeUntil = snoozeRaw ? Number(snoozeRaw) : 0;
    if (snoozeUntil > now) return null;

    if (!lastRaw) {
      // Initialize baseline so first install doesn't immediately nag.
      await AsyncStorage.setItem(LAST_LOGGED_KEY, String(now));
      return null;
    }
    const lastMs = Number(lastRaw);
    if (!Number.isFinite(lastMs) || now - lastMs < FOURTEEN_DAYS_MS) return null;

    const days = Math.floor((now - lastMs) / (24 * 60 * 60 * 1000));
    return {
      key: "body-reminder-14d",
      title: "Quick body check-in",
      body: `It's been ${days} days since your last weight & body fat update — tap when you're ready to log.`,
      href: "/health",
    };
  } catch {
    return null;
  }
}
