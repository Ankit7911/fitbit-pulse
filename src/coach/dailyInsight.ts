// Optional AI-written daily insight card for Home (enabled in Settings › Coach › AI daily insights).
// Runs at most once per day and caches the result in AsyncStorage so it never spams the user's API key.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { generateText } from "ai";
import type { HomeInsightItem } from "@/screens/home/HomeInsight";
import { deviceModel } from "./session";
import { coachSetup } from "./storage";

const CACHE_PREFIX = "pulse.coach.dailyInsight.";

type CachedInsight = { day: string; title: string; body: string };

/**
 * Returns a cached or newly generated AI daily insight card for `day` when the user opted in via
 * Settings › Coach › AI daily insights. Returns null when disabled, unconfigured, or offline.
 */
export async function getAiDailyInsight(day: string, fallbackItems: HomeInsightItem[]): Promise<HomeInsightItem | null> {
  try {
    const setup = await coachSetup();
    if (!setup.aiDailyInsights || !setup.consent || !setup.provider || !setup.model) return null;

    const cacheKey = `${CACHE_PREFIX}${day}`;
    const raw = await AsyncStorage.getItem(cacheKey).catch(() => null);
    if (raw) {
      const cached = JSON.parse(raw) as Partial<CachedInsight>;
      if (cached.day === day && typeof cached.title === "string" && typeof cached.body === "string" && cached.body.trim()) {
        return { key: "ai-daily", title: cached.title, body: cached.body, href: "/coach" };
      }
    }

    const coachModel = await deviceModel();
    if (!coachModel) return null;

    const summary = fallbackItems.map((i) => `- ${i.title}: ${i.body}`).join("\n");
    if (!summary) return null;

    const res = await generateText({
      model: coachModel.model,
      maxOutputTokens: 160,
      maxRetries: 0,
      instructions:
        "You are a concise, supportive fitness coach. Given today's biometrics summary, reply with strict JSON: {\"title\": \"3-5 word headline\", \"body\": \"1-2 crisp, specific sentences of actionable advice using these exact numbers\"}. No markdown.",
      prompt: `Date: ${day}\nToday's summary:\n${summary}`,
    });

    const cleaned = res.text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const parsed = JSON.parse(cleaned) as Partial<{ title: string; body: string }>;
    const title = typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim() : "Today's AI insight";
    const body = typeof parsed.body === "string" && parsed.body.trim() ? parsed.body.trim() : "";
    if (!body) return null;

    const payload: CachedInsight = { day, title, body };
    await AsyncStorage.setItem(cacheKey, JSON.stringify(payload)).catch(() => {});
    return { key: "ai-daily", title, body, href: "/coach" };
  } catch {
    return null;
  }
}
