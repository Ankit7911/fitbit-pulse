// Helpers for AI Coach universal logging (meals + moods).
// Always produces a confirmable summary before saving so nothing gets mis-logged silently.
import { MOOD_CHIPS, MOOD_LABELS, saveMoodForDay } from "@/lib/journalExtras";

export type PendingFoodLog = {
  kind: "food";
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  note?: string;
  question?: string;
};

export type PendingMoodLog = {
  kind: "mood";
  level: number; // 0..4 (Awful..Great)
  tags: string[];
  day: string;
};

export type PendingCoachLog = PendingFoodLog | PendingMoodLog;

const LEVEL_WORDS: { level: number; words: string[] }[] = [
  { level: 0, words: ["awful", "terrible", "horrible", "miserable", "worst"] },
  { level: 1, words: ["low", "bad", "down", "sad", "rough", "drained"] },
  { level: 2, words: ["okay", "ok", "fine", "meh", "neutral", "average", "normal"] },
  { level: 3, words: ["good", "nice", "calm", "happy", "better", "solid"] },
  { level: 4, words: ["great", "amazing", "awesome", "fantastic", "energized", "joyful"] },
];

/**
 * Lightweight local detector for mood messages sent to AI Coach
 * (e.g., "today my mood was good and relaxed").
 * Returns a PendingMoodLog for confirmation, or null if not a mood message.
 */
export function detectMoodLog(text: string, day: string): PendingMoodLog | null {
  const lower = text.toLowerCase();
  const hasMoodCue = /\b(mood|feeling|felt|i feel|i'm feeling|im feeling)\b/.test(lower);
  if (!hasMoodCue) return null;

  let level = 2;
  let matchedLevel = false;
  for (const row of LEVEL_WORDS) {
    if (row.words.some((w) => new RegExp(`\\b${w}\\b`).test(lower))) {
      level = row.level;
      matchedLevel = true;
      break;
    }
  }

  const tags = MOOD_CHIPS.filter((chip) => new RegExp(`\\b${chip.toLowerCase()}\\b`).test(lower));
  if (!matchedLevel && tags.length === 0) return null;

  return { kind: "mood", level, tags, day };
}

export async function commitMoodLog(log: PendingMoodLog): Promise<void> {
  await saveMoodForDay(log.day, { level: log.level, tags: log.tags });
}

export function formatMoodSummary(log: PendingMoodLog): string {
  const label = MOOD_LABELS[log.level] ?? "Okay";
  return log.tags.length > 0 ? `${label} · ${log.tags.join(", ")}` : label;
}
