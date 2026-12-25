import AsyncStorage from "@react-native-async-storage/async-storage";
import { generateText } from "ai";
import { activeMemories } from "@/coach/memory";
import { deviceModel } from "@/coach/session";
import type { Store } from "@/data/store";
import { formatLogStrain } from "@/lib/strainScale";
import { addDays, localDay, localMinutes } from "@/lib/time";
import { foodEntry } from "@/queries/food";
import { parseTime } from "./decide";
import { notificationPermission, sendNow } from "./notify";
import { readSettings, type BackgroundSettings } from "./settings";

const MARKER_KEY = "pulse.nutrition.nudge.markers";

type NutritionMarkers = {
  warnDay: string | null;
  warnTier: "threshold" | "over" | null;
  eveningDay: string | null;
};

const EMPTY_MARKERS: NutritionMarkers = { warnDay: null, warnTier: null, eveningDay: null };

async function readMarkers(): Promise<NutritionMarkers> {
  try {
    const raw = await AsyncStorage.getItem(MARKER_KEY);
    return raw ? { ...EMPTY_MARKERS, ...(JSON.parse(raw) as Partial<NutritionMarkers>) } : EMPTY_MARKERS;
  } catch {
    return EMPTY_MARKERS;
  }
}

async function writeMarkers(m: NutritionMarkers): Promise<void> {
  await AsyncStorage.setItem(MARKER_KEY, JSON.stringify(m)).catch(() => {});
}

export type NutritionContext = {
  today: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  foodsToday: string[];
  staples: { name: string; count: number; avgKcal: number; avgProtein: number }[];
  avgDailyKcal: number | null;
  avgDailyProtein: number | null;
  recovery: number | null;
  strainDisplay: string | null;
  memories: string[];
};

export async function buildNutritionContext(store: Store, timeZone: string, now = Math.floor(Date.now() / 1000)): Promise<NutritionContext> {
  const today = localDay(now, timeZone);
  const fromTs = now - 14 * 86400;
  const [entries, rows, memRows] = await Promise.all([
    store.loggedEntries(fromTs, 400).catch(() => []),
    store.scoresIn({ from: addDays(today, -1), to: today }).catch(() => []),
    store.coachMemories().catch(() => []),
  ]);

  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  const foodsToday: string[] = [];
  const daily = new Map<string, { kcal: number; protein: number }>();
  const stapleMap = new Map<string, { name: string; count: number; kcalSum: number; proteinSum: number }>();

  for (const r of entries) {
    const fe = foodEntry(r);
    if (!fe) continue;
    const fd = fe.data;
    const day = localDay(r.ts, timeZone);
    const d = daily.get(day) ?? { kcal: 0, protein: 0 };
    d.kcal += fd.kcal;
    d.protein += fd.protein ?? 0;
    daily.set(day, d);

    if (day === today) {
      kcal += fd.kcal;
      protein += fd.protein ?? 0;
      carbs += fd.carbs ?? 0;
      fat += fd.fat ?? 0;
      if (fd.name) foodsToday.push(fd.name);
    }

    if (fd.name) {
      const key = fd.name.trim().toLowerCase();
      if (key) {
        const prev = stapleMap.get(key) ?? { name: fd.name.trim(), count: 0, kcalSum: 0, proteinSum: 0 };
        prev.count += 1;
        prev.kcalSum += fd.kcal;
        prev.proteinSum += fd.protein ?? 0;
        stapleMap.set(key, prev);
      }
    }
  }

  const staples = [...stapleMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map((s) => ({
      name: s.name,
      count: s.count,
      avgKcal: Math.round(s.kcalSum / s.count),
      avgProtein: Math.round(s.proteinSum / s.count),
    }));

  const pastDays = [...daily.entries()].filter(([d]) => d < today);
  const avgDailyKcal = pastDays.length ? Math.round(pastDays.reduce((s, [, v]) => s + v.kcal, 0) / pastDays.length) : null;
  const avgDailyProtein = pastDays.length ? Math.round(pastDays.reduce((s, [, v]) => s + v.protein, 0) / pastDays.length) : null;

  const todayRow = rows.find((r) => r.day === today);
  const recovery = todayRow?.recovery?.value ?? null;
  const strainRaw = todayRow?.strain?.effort ?? todayRow?.strain?.engine?.strain?.value ?? null;
  const strainDisplay = strainRaw != null ? formatLogStrain(strainRaw) : null;
  const memories = activeMemories(memRows, today).slice(0, 6).map((m) => m.text);

  return {
    today,
    kcal: Math.round(kcal),
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
    foodsToday: foodsToday.slice(0, 10),
    staples,
    avgDailyKcal,
    avgDailyProtein,
    recovery,
    strainDisplay,
    memories,
  };
}

function fallbackCopy(ctx: NutritionContext, s: BackgroundSettings, kind: "calorie_warn" | "evening_check" | "test"): { title: string; body: string } {
  const remainingKcal = Math.max(0, s.nutritionCalorieTarget - ctx.kcal);
  const proteinGap = Math.max(0, s.nutritionProteinTarget - ctx.protein);

  if (kind === "calorie_warn") {
    if (ctx.kcal >= s.nutritionCalorieTarget) {
      return {
        title: "Calorie target reached",
        body: `You're at ${ctx.kcal} / ${s.nutritionCalorieTarget} kcal today. Keep your next meal light.`,
      };
    }
    return {
      title: "Calorie heads-up",
      body: `You've had ${ctx.kcal} kcal (${remainingKcal} kcal left today). Keep dinner light and protein-focused.`,
    };
  }

  if (proteinGap > 15) {
    const highProStaple = ctx.staples.slice().sort((a, b) => b.avgProtein - a.avgProtein)[0];
    const hint = highProStaple && highProStaple.avgProtein >= 8 ? ` Try adding ${highProStaple.name} (${highProStaple.avgProtein}g protein).` : "";
    return {
      title: "Protein check-in",
      body: `You're ${proteinGap}g short of your ${s.nutritionProteinTarget}g protein goal (${ctx.kcal} / ${s.nutritionCalorieTarget} kcal).${hint}`,
    };
  }

  return {
    title: "Daily nutrition summary",
    body: `Today: ${ctx.kcal} / ${s.nutritionCalorieTarget} kcal · ${ctx.protein}g / ${s.nutritionProteinTarget}g protein.${ctx.recovery != null ? ` Recovery ${Math.round(ctx.recovery)}%.` : ""}`,
  };
}

export async function composeNutritionNudge(
  ctx: NutritionContext,
  s: BackgroundSettings,
  kind: "calorie_warn" | "evening_check" | "test",
): Promise<{ title: string; body: string }> {
  const fb = fallbackCopy(ctx, s, kind);
  try {
    const coach = await deviceModel();
    if (!coach) return fb;

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 12_000);
    try {
      const prompt = [
        `Write a concise, helpful mobile push notification body (max 150 characters, 1-2 short sentences, no emojis, no quotes) for a fitness & nutrition app user.`,
        `Type: ${kind === "calorie_warn" ? "Post-meal calorie threshold warning" : kind === "evening_check" ? "Evening nutrition & recovery coaching nudge" : "Test nutrition nudge preview"}`,
        `Today's intake: ${ctx.kcal} / ${s.nutritionCalorieTarget} kcal, Protein ${ctx.protein}g / ${s.nutritionProteinTarget}g, Carbs ${ctx.carbs}g, Fat ${ctx.fat}g.`,
        ctx.foodsToday.length ? `Foods logged today: ${ctx.foodsToday.join(", ")}.` : `No foods logged yet today.`,
        ctx.staples.length ? `User's frequent staple foods (learned from history): ${ctx.staples.map((x) => `${x.name} (${x.avgKcal} kcal, ${x.avgProtein}g P)`).join("; ")}.` : "",
        ctx.avgDailyKcal != null ? `14-day baseline: ${ctx.avgDailyKcal} kcal/day, ${ctx.avgDailyProtein ?? 0}g protein/day.` : "",
        ctx.recovery != null || ctx.strainDisplay ? `Today's body state: Recovery ${ctx.recovery != null ? `${Math.round(ctx.recovery)}%` : "unknown"}, Strain ${ctx.strainDisplay ?? "unknown"}.` : "",
        s.nutritionFocus.trim() ? `User's personal rule: "${s.nutritionFocus.trim()}".` : "",
        ctx.memories.length ? `Coach memory facts: ${ctx.memories.join(" | ")}.` : "",
        `Suggest realistic next steps using their staple foods if helpful.`,
      ]
        .filter(Boolean)
        .join("\n");

      const { text } = await generateText({
        model: coach.model,
        prompt,
        maxOutputTokens: 90,
        maxRetries: 0,
        abortSignal: ac.signal,
      });
      const clean = text.trim().replace(/^["']|["']$/g, "").slice(0, 180);
      if (!clean) return fb;
      return { title: fb.title, body: clean };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return fb;
  }
}

export async function checkPostMealNutritionNudge(store: Store | null, timeZone: string, now = Math.floor(Date.now() / 1000)): Promise<void> {
  try {
    if (!store) return;
    const s = await readSettings();
    if (!s.nutritionNudges || (await notificationPermission()) !== "granted") return;

    const ctx = await buildNutritionContext(store, timeZone, now);
    const warnAt = Math.round((s.nutritionCalorieTarget * s.nutritionWarnPct) / 100);
    if (ctx.kcal < warnAt) return;

    const tier: "threshold" | "over" = ctx.kcal >= s.nutritionCalorieTarget ? "over" : "threshold";
    const m = await readMarkers();
    if (m.warnDay === ctx.today && (m.warnTier === "over" || m.warnTier === tier)) return;

    const payload = await composeNutritionNudge(ctx, s, "calorie_warn");
    if (await sendNow({ ...payload, url: "pulse://nutrition" })) {
      await writeMarkers({ ...m, warnDay: ctx.today, warnTier: tier });
    }
  } catch {
    // Non-fatal background check
  }
}

export async function checkEveningNutritionNudge(store: Store | null, timeZone: string, now = Math.floor(Date.now() / 1000)): Promise<boolean> {
  try {
    if (!store) return false;
    const s = await readSettings();
    if (!s.nutritionNudges || (await notificationPermission()) !== "granted") return false;

    const t = parseTime(s.nutritionCheckTime);
    if (!t) return false;
    const nowMin = localMinutes(now, timeZone);
    if (nowMin < t.hour * 60 + t.minute) return false;

    const today = localDay(now, timeZone);
    const m = await readMarkers();
    if (m.eveningDay === today) return false;

    const ctx = await buildNutritionContext(store, timeZone, now);
    // Only nudge if they logged something today and protein is < 85% of target or calories crossed target
    const lowProtein = ctx.protein < Math.round(s.nutritionProteinTarget * 0.85);
    const overCal = ctx.kcal >= s.nutritionCalorieTarget;
    if (ctx.kcal === 0 || (!lowProtein && !overCal)) return false;

    const payload = await composeNutritionNudge(ctx, s, "evening_check");
    if (await sendNow({ ...payload, url: "pulse://nutrition" })) {
      await writeMarkers({ ...m, eveningDay: today });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function sendTestNutritionNudge(store: Store | null, timeZone: string, now = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!store) return false;
  const s = await readSettings();
  const ctx = await buildNutritionContext(store, timeZone, now);
  const payload = await composeNutritionNudge(ctx, s, "test");
  return sendNow({ ...payload, url: "pulse://nutrition" });
}
