// Helpers for AI Coach universal logging (meals + moods).
// Always produces a confirmable summary before saving so nothing gets mis-logged silently.
import { MOOD_CHIPS, MOOD_LABELS, saveMoodForDay } from "@/lib/journalExtras";
import { logEntry } from "@/actions/log";
import { actionCtx, dataChanged } from "@/state/app";
import type { Mood } from "@/queries/log";

const CHIP_TO_MOOD: Record<string, Mood> = {
  Relaxed: "CALM",
  Joyful: "HAPPY",
  Focused: "CONTENT",
  Tired: "FATIGUED",
  Stressed: "STRESSED",
  Anxious: "ANXIOUS",
  Irritable: "IRRITATED",
};

export async function syncMoodToStore(level: number, tags: string[], day: string): Promise<void> {
  const valence = level <= 1 ? "UNPLEASANT" : level >= 3 ? "PLEASANT" : "BASELINE";
  const moods: Mood[] = tags.map((t) => CHIP_TO_MOOD[t]).filter((m): m is Mood => !!m);
  if (moods.length === 0) {
    moods.push(level <= 1 ? "FATIGUED" : level >= 3 ? "CONTENT" : "CALM");
  }
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  await logEntry(actionCtx(), {
    kind: "mood",
    valence,
    moods,
    ...(day < todayStr ? { at: `${day}T12:00` } : {}),
  }).catch(() => {});
  dataChanged();
}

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
  await Promise.all([
    saveMoodForDay(log.day, { level: log.level, tags: log.tags }),
    syncMoodToStore(log.level, log.tags, log.day),
  ]);
}

export function formatMoodSummary(log: PendingMoodLog): string {
  const label = MOOD_LABELS[log.level] ?? "Okay";
  return log.tags.length > 0 ? `${label} · ${log.tags.join(", ")}` : label;
}

/**
 * Lightweight local detector for food/meal mentions sent to AI Coach
 * (e.g., "I ate a Burger King Chicken Whopper", "had 2 boiled eggs", "lunch: dal chawal").
 */
export function detectFoodLog(text: string): { label: string } | null {
  const trimmed = text.trim();
  const match =
    trimmed.match(/\b(?:i\s+ate|i\s+had|just\s+ate|just\s+had|ate|eating|had\s+for\s+(?:breakfast|lunch|dinner|snack))\s+(?:a\s+|an\s+|some\s+)?(.+)/i) ??
    trimmed.match(/^(?:breakfast|lunch|dinner|snack|meal)\s*[:\-]\s*(.+)/i);
  if (!match || !match[1]) return null;
  const label = match[1].replace(/[.!?]+$/, "").trim().slice(0, 60);
  if (label.length < 2) return null;
  return { label };
}
