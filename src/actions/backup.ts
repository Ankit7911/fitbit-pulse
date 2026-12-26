// Full backup & restore compatible with Pulse 1.1.0 format AND legacy Fitbit backup format.
// Single-pass JSON parsing (no double-parse lag) and supports both:
//   - Pulse 1.1.0: { app: "pulse", kind: "backup", version, createdAt, profile, journal, tags, logs, workouts, coach, settings }
//   - Legacy Fitbit: { version, exportedAt, profile, behaviours, entries }
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { QueryCtx } from "@/queries/ctx";
import { todayOf } from "@/queries/common";
import { rescore } from "@/state/app";
import type { ActionResult } from "./journal";

export const BACKUP_VERSION = 1;

export const BACKUP_SETTINGS = [
  "pulse.theme",
  "pulse.language",
  "pulse.goals",
  "pulse.weeklyPlan",
  "pulse.nutrition.targets",
  "pulse.dashboard",
  "pulse.home.layout",
  "pulse.journal.hidden",
  "pulse.background.settings",
  "pulse.breathe.log",
  "pulse.workout.log",
  "pulse.breathe.haptics",
  "pulse.workout.haptics",
  "pulse.workout.hrAlert",
  "pulse.telemetry",
] as const;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** Creates a Pulse 1.1.0-compatible JSON backup and opens the Android share sheet. */
export async function shareFullBackup(ctx: QueryCtx): Promise<ActionResult> {
  try {
    const profile = await ctx.store.getProfile();
    const journal = await ctx.store.allJournal();
    const tags = await ctx.store.journalTags();
    const logs = await ctx.store.loggedEntries(0, 50_000).catch(() => []);
    const rawSettings = await AsyncStorage.multiGet([...BACKUP_SETTINGS]).catch(() => [] as [string, string | null][]);
    const settings = Object.fromEntries(rawSettings.flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));

    const payload = {
      app: "pulse",
      kind: "backup",
      version: BACKUP_VERSION,
      createdAt: Date.now(),
      profile: profile ? { ...profile, photo: null } : null,
      journal,
      tags,
      logs: logs.filter((l) => l.source === "pulse"),
      workouts: [],
      coach: { chats: [], memories: [] },
      settings,
    };

    const name = `fitbit-backup-${todayOf(ctx)}.json`;
    const [{ File, Paths }, Sharing] = await Promise.all([import("expo-file-system"), import("expo-sharing")]);
    if (!(await Sharing.isAvailableAsync())) return { ok: false, error: "Sharing is unavailable on this device." };
    const out = new File(Paths.cache, name);
    out.create({ overwrite: true });
    out.write(JSON.stringify(payload, null, 2));
    await Sharing.shareAsync(out.uri, { mimeType: "application/json", dialogTitle: name });
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Could not create backup file." };
  }
}

/**
 * Restores a backup JSON string (single parse pass) from either Pulse 1.1.0 format
 * or the legacy Fitbit backup format. Returns the number of journal entries restored.
 */
export async function restoreBackupFromText(ctx: QueryCtx, text: string): Promise<ActionResult<number>> {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!isObj(parsed)) return { ok: false, error: "Invalid backup file." };

    // 1. Profile
    if (isObj(parsed.profile)) {
      await ctx.store.setProfile(parsed.profile as Parameters<typeof ctx.store.setProfile>[0]).catch(() => {});
    }

    // 2. Tags / behaviours (Pulse 1.1.0 uses `tags`, legacy uses `behaviours`)
    const rawTags = arr(parsed.tags ?? parsed.behaviours);
    const tagRows: { tag: string; label: string; group: string; isDefault: boolean; hidden: boolean; position: number }[] = [];
    for (const item of rawTags) {
      if (!isObj(item)) continue;
      const tag = typeof item.tag === "string" ? item.tag : null;
      const label = typeof item.label === "string" ? item.label : tag;
      if (!tag || !label) continue;
      tagRows.push({
        tag,
        label,
        group: typeof item.group === "string" ? item.group : "custom",
        isDefault: Boolean(item.isDefault),
        hidden: Boolean(item.hidden),
        position: typeof item.position === "number" ? item.position : tagRows.length,
      });
    }
    if (tagRows.length > 0) {
      await ctx.store.insertJournalTags(tagRows).catch(() => {});
    }

    // 3. Journal entries (Pulse 1.1.0 uses `journal`, legacy uses `entries`)
    const rawEntries = arr(parsed.journal ?? parsed.entries);
    let restored = 0;
    for (const item of rawEntries) {
      if (!isObj(item)) continue;
      const day = typeof item.day === "string" ? item.day : null;
      const tag = typeof item.tag === "string" ? item.tag : null;
      const value = typeof item.value === "number" ? item.value : null;
      if (!day || !tag || value === null) continue;
      try {
        await ctx.store.setJournal({ day, tag, value });
        restored += 1;
      } catch {
        // continue restoring other entries
      }
    }

    // 4. Logged entries (nutrition, water, weight, mood, spo2)
    const rawLogs = arr(parsed.logs);
    const logRows: Parameters<typeof ctx.store.addLoggedEntries>[0] = [];
    for (const item of rawLogs) {
      if (!isObj(item)) continue;
      if (
        typeof item.id === "string" &&
        typeof item.type === "string" &&
        typeof item.ts === "number" &&
        typeof item.day === "string" &&
        typeof item.createdAt === "number"
      ) {
        logRows.push({
          id: item.id,
          type: item.type,
          ts: item.ts,
          day: item.day,
          data: item.data ?? null,
          createdAt: item.createdAt,
          source: item.source === "health_connect" ? "health_connect" : "pulse",
        });
      }
    }
    if (logRows.length > 0) {
      await ctx.store.addLoggedEntries(logRows).catch(() => {});
      restored += logRows.length;
    }

    // 5. Settings (Pulse 1.1.0 format)
    if (isObj(parsed.settings)) {
      const pairs: [string, string][] = [];
      for (const k of BACKUP_SETTINGS) {
        const v = parsed.settings[k];
        if (typeof v === "string") pairs.push([k, v]);
      }
      if (pairs.length > 0) {
        await AsyncStorage.multiSet(pairs).catch(() => {});
      }
    }

    // 6. Force re-score so imported profile/data recalculates with current Option B Strain
    await ctx.store.putCheckpoint(null).catch(() => {});
    void rescore().catch(() => {});

    return { ok: true, data: restored };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Could not restore backup: ${msg.slice(0, 100)}` };
  }
}

/** Picks and restores a Pulse 1.1.0 or legacy Fitbit backup JSON file. */
export async function pickAndRestoreBackup(ctx: QueryCtx): Promise<ActionResult<number | null>> {
  try {
    const { File, Paths } = await import("expo-file-system");
    const picked = await File.pickFileAsync({ mimeTypes: ["application/json", "text/plain", "*/*"] });
    if ("canceled" in picked && picked.canceled) return { ok: true, data: null };
    const rawFile = "result" in picked ? picked.result : picked;
    const file = Array.isArray(rawFile) ? rawFile[0] : rawFile;
    if (!file) return { ok: true, data: null };

    let text = "";
    try {
      text = await file.text();
    } catch {
      try {
        const dest = new File(Paths.cache, "backup-restore-tmp.json");
        await file.copy(dest, { overwrite: true });
        text = await dest.text();
        try {
          dest.delete();
        } catch {}
      } catch {
        const legacy = await import("expo-file-system/legacy");
        text = await legacy.readAsStringAsync(file.uri);
      }
    }

    return await restoreBackupFromText(ctx, text);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/cancel/i.test(msg)) return { ok: true, data: null };
    return { ok: false, error: `Could not restore backup: ${msg.slice(0, 100)}` };
  }
}
