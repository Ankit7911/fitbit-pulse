// Optional AI-written daily insight card for Home (enabled in Settings › Coach › AI daily insights).
// Refreshes every 2.5 hours for today so it reflects current health and nutrition status without spamming the API key.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { generateText } from "ai";
import type { HomeInsightItem } from "@/screens/home/HomeInsight";
import { deviceModel } from "./session";
import { coachSetup } from "./storage";

const CACHE_PREFIX = "pulse.coach.dailyInsight.";
const REFRESH_INTERVAL_MS = 2.5 * 60 * 60 * 1000;

type CachedInsight = { day: string; title: string; body: string; generatedAt?: number };

/**
 * Returns a cached or newly generated AI daily insight card for `day` when the user opted in via
 * Settings › Coach › AI daily insights. Refreshes every ~2.5 hours for today and includes nutrition values.
 */
export async function getAiDailyInsight(
  day: string,
  fallbackItems: HomeInsightItem[],
  nutritionContext?: string | null,
  isToday = true,
): Promise<HomeInsightItem | null> {
  try {
    const setup = await coachSetup();
    if (!setup.aiDailyInsights || !setup.consent || !setup.provider || !setup.model) return null;

    const cacheKey = `${CACHE_PREFIX}${day}`;
    const raw = await AsyncStorage.getItem(cacheKey).catch(() => null);
    if (raw) {
      const cached = JSON.parse(raw) as Partial<CachedInsight>;
      const validText = cached.day === day && typeof cached.title === "string" && typeof cached.body === "string" && cached.body.trim();
      const fresh = !isToday || (typeof cached.generatedAt === "number" && Date.now() - cached.generatedAt < REFRESH_INTERVAL_MS);
      if (validText && fresh) {
        return { key: "ai-daily", title: cached.title!, body: cached.body!, href: "/coach", generatedAt: cached.generatedAt };
      }
    }

    const coachModel = await deviceModel();
    if (!coachModel) return null;

    const summary = fallbackItems.map((i) => `- ${i.title}: ${i.body}`).join("\n");
    if (!summary && !nutritionContext) return null;

    const promptParts = [`Date: ${day}`];
    if (summary) promptParts.push(`Today's biometrics:\n${summary}`);
    if (nutritionContext) promptParts.push(`Today's nutrition:\n${nutritionContext}`);

    const res = await generateText({
      model: coachModel.model,
      maxOutputTokens: 160,
      maxRetries: 0,
      instructions:
        "You are a concise, supportive fitness & nutrition coach. Given today's biometrics and nutrition summary, reply with strict JSON: {\"title\": \"3-5 word headline\", \"body\": \"1-2 crisp, specific sentences covering current health status and nutrition using these exact numbers\"}. Keep it very short. No markdown.",
      prompt: promptParts.join("\n\n"),
    });

    const cleaned = res.text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const parsed = JSON.parse(cleaned) as Partial<{ title: string; body: string }>;
    const title = typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim() : "Today's AI insight";
    const body = typeof parsed.body === "string" && parsed.body.trim() ? parsed.body.trim() : "";
    if (!body) return null;

    const generatedAt = Date.now();
    const payload: CachedInsight = { day, title, body, generatedAt };
    await AsyncStorage.setItem(cacheKey, JSON.stringify(payload)).catch(() => {});
    return { key: "ai-daily", title, body, href: "/coach", generatedAt };
  } catch {
    return null;
  }
}
