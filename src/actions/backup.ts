// Full backup & restore (profile, behaviours, and journal entries) in a single JSON file.
import type { QueryCtx } from "@/queries/ctx";
import { todayOf } from "@/queries/common";
import { journalBehaviours, journalTable, toObjects } from "@/queries/settings";
import type { ActionResult } from "./journal";
import { importJournalJson } from "./journalImport";

/** Creates a full JSON backup and opens the Android share sheet. */
export async function shareFullBackup(ctx: QueryCtx): Promise<ActionResult> {
  try {
    const [table, tags, profile] = await Promise.all([journalTable(ctx), journalBehaviours(ctx), ctx.store.getProfile()]);
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      timeZone: ctx.timeZone,
      profile,
      behaviours: tags,
      entries: toObjects(table),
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

/** Picks and restores a full backup JSON file (profile + behaviours + journal entries). */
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

    const parsed = JSON.parse(text) as { profile?: unknown };
    if (parsed && typeof parsed.profile === "object" && parsed.profile !== null) {
      await ctx.store.setProfile(parsed.profile as Parameters<typeof ctx.store.setProfile>[0]).catch(() => {});
    }
    return await importJournalJson(ctx, text);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/cancel/i.test(msg)) return { ok: true, data: null };
    return { ok: false, error: `Could not restore backup: ${msg.slice(0, 100)}` };
  }
}
