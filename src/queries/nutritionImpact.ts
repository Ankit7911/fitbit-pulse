// Computes how daily nutrition (Calories, Protein, Carbs, Fat) correlates with
// next-day Recovery (%), HRV (ms), RHR (bpm), and Sleep (%) over the last 60 days.
import { addDays } from "@/lib/url";
import { finite, loadDays, meanSd, todayOf, type QueryCtx } from "./common";

export type NutritionImpactRow = {
  key: "protein" | "calories_in" | "carbs" | "fat";
  label: string;
  unit: string;
  days: number;
  median: number;
  recoveryDelta: number | null;
  hrvDelta: number | null;
  rhrDelta: number | null;
  sleepDelta: number | null;
};

export type NutritionImpactVM = {
  loggedDays: number;
  minDays: number;
  rows: NutritionImpactRow[];
};

const MACROS: { key: NutritionImpactRow["key"]; label: string; unit: string }[] = [
  { key: "protein", label: "Protein", unit: "g" },
  { key: "calories_in", label: "Calories", unit: "kcal" },
  { key: "carbs", label: "Carbs", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
];

const MIN_DAYS = 6;

export async function getNutritionImpact(ctx: QueryCtx): Promise<NutritionImpactVM> {
  const today = todayOf(ctx);
  const from = addDays(today, -60);
  const rows = await loadDays(ctx, from, today);

  const pairs: { day: string; extra: Record<string, number>; nextRec: number | null; nextHrv: number | null; nextRhr: number | null; nextSleep: number | null }[] = [];
  for (const [day, row] of rows) {
    if (day >= today) continue;
    const cal = row.extra.calories_in;
    const pro = row.extra.protein;
    if (!finite(cal) && !finite(pro)) continue;
    const next = rows.get(addDays(day, 1));
    if (!next) continue;
    pairs.push({
      day,
      extra: row.extra as Record<string, number>,
      nextRec: finite(next.recovery?.value) ? next.recovery!.value! : null,
      nextHrv: finite(next.recovery?.inputs.hrv) ? next.recovery!.inputs.hrv! : null,
      nextRhr: finite(next.recovery?.inputs.rhr) ? next.recovery!.inputs.rhr! : null,
      nextSleep: finite(next.sleep?.performance) ? next.sleep!.performance! : null,
    });
  }

  if (pairs.length < MIN_DAYS) {
    return { loggedDays: pairs.length, minDays: MIN_DAYS, rows: [] };
  }

  const out: NutritionImpactRow[] = [];
  for (const m of MACROS) {
    const valid = pairs.filter((p) => finite(p.extra[m.key]));
    if (valid.length < MIN_DAYS) continue;
    const sorted = [...valid].sort((a, b) => a.extra[m.key]! - b.extra[m.key]!);
    const median = sorted[Math.floor(sorted.length / 2)]!.extra[m.key]!;
    const high = valid.filter((p) => p.extra[m.key]! >= median);
    const low = valid.filter((p) => p.extra[m.key]! < median);
    if (high.length < 2 || low.length < 2) continue;

    const delta = (pick: (p: (typeof valid)[number]) => number | null, digits = 1): number | null => {
      const h = high.map(pick).filter((v): v is number => v !== null);
      const l = low.map(pick).filter((v): v is number => v !== null);
      if (h.length < 2 || l.length < 2) return null;
      const hm = meanSd(h).mean;
      const lm = meanSd(l).mean;
      if (hm === null || lm === null) return null;
      const mult = Math.pow(10, digits);
      return Math.round((hm - lm) * mult) / mult;
    };

    out.push({
      key: m.key,
      label: m.label,
      unit: m.unit,
      days: valid.length,
      median: Math.round(median),
      recoveryDelta: delta((p) => p.nextRec, 0),
      hrvDelta: delta((p) => p.nextHrv, 1),
      rhrDelta: delta((p) => p.nextRhr, 1),
      sleepDelta: delta((p) => p.nextSleep, 0),
    });
  }

  return { loggedDays: pairs.length, minDays: MIN_DAYS, rows: out };
}
