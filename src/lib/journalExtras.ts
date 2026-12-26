// Lightweight local storage for Journal enhancements:
// - 5-level scale habit mode (works for both new and existing Yes/No habits)
// - Daily Mood check-in (5-step level + optional mood tags)
// - Smart Auto-Prefill (activates after >= 5 logged days using overall average/majority)
import AsyncStorage from "@react-native-async-storage/async-storage";

export const SCALE_LABELS = ["No", "Some", "A lot"] as const;
export const MOOD_LABELS = ["Awful", "Low", "Okay", "Good", "Great"] as const;
export const MOOD_CHIPS = ["Relaxed", "Joyful", "Focused", "Tired", "Stressed", "Anxious", "Irritable"] as const;

export const MIN_PREFILL_DAYS = 3;

const SCALE_TAGS_KEY = "fitbitpulse.journal.scaleTags";
const SCALE_ENTRIES_KEY = "fitbitpulse.journal.scaleEntries";
const MOOD_KEY = "fitbitpulse.journal.moods";
const HISTORY_KEY = "fitbitpulse.journal.yesNoHistory";

export type MoodEntry = {
  level: number; // 0..4
  tags: string[];
};

export type ScaleEntries = Record<string, Record<string, number>>; // day -> tag -> 0..4
export type MoodEntries = Record<string, MoodEntry>; // day -> { level, tags }
export type YesNoHistory = Record<string, Record<string, number>>; // day -> tag -> 0|1

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function getScaleTags(): Promise<string[]> {
  return readJson<string[]>(SCALE_TAGS_KEY, []);
}

export async function toggleScaleTag(tag: string): Promise<string[]> {
  const current = new Set(await getScaleTags());
  if (current.has(tag)) current.delete(tag);
  else current.add(tag);
  const next = Array.from(current);
  await AsyncStorage.setItem(SCALE_TAGS_KEY, JSON.stringify(next));
  return next;
}

export async function getScaleEntries(): Promise<ScaleEntries> {
  return readJson<ScaleEntries>(SCALE_ENTRIES_KEY, {});
}

export async function saveDayScaleEntries(day: string, entries: Record<string, number>): Promise<void> {
  const all = await getScaleEntries();
  all[day] = { ...(all[day] ?? {}), ...entries };
  await AsyncStorage.setItem(SCALE_ENTRIES_KEY, JSON.stringify(all));
}

export async function getMoodEntries(): Promise<MoodEntries> {
  return readJson<MoodEntries>(MOOD_KEY, {});
}

export async function getMoodForDay(day: string): Promise<MoodEntry | null> {
  const all = await getMoodEntries();
  return all[day] ?? null;
}

export async function saveMoodForDay(day: string, entry: MoodEntry): Promise<void> {
  const all = await getMoodEntries();
  all[day] = entry;
  await AsyncStorage.setItem(MOOD_KEY, JSON.stringify(all));
}

export async function recordYesNoHistory(day: string, entries: Record<string, number>): Promise<void> {
  const all = await readJson<YesNoHistory>(HISTORY_KEY, {});
  const nextDay: Record<string, number> = { ...(all[day] ?? {}) };
  for (const [tag, v] of Object.entries(entries)) {
    if (v === 0 || v === 1) nextDay[tag] = v;
  }
  all[day] = nextDay;
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(all));
}

/**
 * Computes smart auto-prefill suggestions using the overall average/majority
 * across all logged entries (both SQLite journal history and local extras).
 */
export async function getSmartPrefills(
  excludeDay: string,
  store?: { allJournal: () => Promise<{ day: string; tag: string; value: number }[]> } | null,
): Promise<{
  yesNo: Record<string, number>;
  scale: Record<string, number>;
}> {
  const [ynHistory, scaleAll, dbJournal] = await Promise.all([
    readJson<YesNoHistory>(HISTORY_KEY, {}),
    getScaleEntries(),
    store ? store.allJournal().catch(() => []) : Promise.resolve([]),
  ]);

  const ynByDay = new Map<string, Map<string, number>>();
  for (const row of dbJournal) {
    if (row.day === excludeDay) continue;
    if (row.value !== 0 && row.value !== 1) continue;
    let m = ynByDay.get(row.day);
    if (!m) ynByDay.set(row.day, (m = new Map()));
    m.set(row.tag, row.value);
  }
  for (const [day, map] of Object.entries(ynHistory)) {
    if (day === excludeDay) continue;
    let m = ynByDay.get(day);
    if (!m) ynByDay.set(day, (m = new Map()));
    for (const [tag, v] of Object.entries(map)) {
      if (v === 0 || v === 1) m.set(tag, v);
    }
  }

  const ynBuckets: Record<string, { sum: number; count: number }> = {};
  for (const m of ynByDay.values()) {
    for (const [tag, v] of m) {
      if (!ynBuckets[tag]) ynBuckets[tag] = { sum: 0, count: 0 };
      ynBuckets[tag].sum += v;
      ynBuckets[tag].count += 1;
    }
  }
  const yesNo: Record<string, number> = {};
  for (const [tag, { sum, count }] of Object.entries(ynBuckets)) {
    if (count >= MIN_PREFILL_DAYS) {
      yesNo[tag] = sum / count >= 0.5 ? 1 : 0;
    }
  }

  const scaleBuckets: Record<string, { sum: number; count: number }> = {};
  for (const [day, map] of Object.entries(scaleAll)) {
    if (day === excludeDay) continue;
    for (const [tag, v] of Object.entries(map)) {
      if (!scaleBuckets[tag]) scaleBuckets[tag] = { sum: 0, count: 0 };
      scaleBuckets[tag].sum += v;
      scaleBuckets[tag].count += 1;
    }
  }
  const scale: Record<string, number> = {};
  for (const [tag, { sum, count }] of Object.entries(scaleBuckets)) {
    if (count >= MIN_PREFILL_DAYS) {
      scale[tag] = Math.max(0, Math.min(1, Math.round((sum / count) * 2) / 2));
    }
  }

  return { yesNo, scale };
}
