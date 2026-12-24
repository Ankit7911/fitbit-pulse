// Import journal answers exported from Pulse (More → Your data → Journal → JSON).
import type { QueryCtx } from "@/queries/ctx";
import type { ActionResult } from "./journal";

type ExportedEntry = {
  day?: unknown;
  behaviour?: unknown;
  tag?: unknown;
  answer?: unknown;
  value?: unknown;
};

type ExportedBehaviour = {
  tag?: unknown;
  label?: unknown;
  custom?: unknown;
  hidden?: unknown;
  removed?: unknown;
};

type ExportedJournal = {
  behaviours?: ExportedBehaviour[];
  entries?: ExportedEntry[];
};

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Parse and import a Pulse journal JSON string into SQLite. Returns the number of entries imported. */
export async function importJournalJson(ctx: QueryCtx, raw: string): Promise<ActionResult<number>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Invalid JSON file. Choose a journal JSON exported from Pulse." };
  }

  const obj = parsed as ExportedJournal;
  const entries = Array.isArray(parsed) ? (parsed as ExportedEntry[]) : Array.isArray(obj?.entries) ? obj.entries : null;
  if (!entries) {
    return { ok: false, error: "No journal entries found in this file." };
  }

  // Restore any missing custom behaviours first so labels match the exported file.
  const exportedBehaviours = Array.isArray(obj?.behaviours) ? obj.behaviours : [];
  if (exportedBehaviours.length > 0) {
    await ctx.store.editJournalTags((rows) => {
      const existing = new Set(rows.map((r) => r.tag));
      let nextPos = rows.reduce((m, r) => Math.max(m, r.position), 0) + 1;
      const insert = [];
      for (const b of exportedBehaviours) {
        if (typeof b?.tag !== "string" || !b.tag || existing.has(b.tag)) continue;
        insert.push({
          tag: b.tag,
          label: typeof b.label === "string" && b.label.trim() ? b.label.trim() : b.tag,
          isDefault: b.custom === false,
          hidden: b.hidden === true,
          removed: b.removed === true,
          position: nextPos++,
        });
      }
      return { insert, result: undefined };
    }).catch(() => {});
  }

  let imported = 0;
  for (const e of entries) {
    const day = typeof e?.day === "string" ? e.day : null;
    const tag = typeof e?.behaviour === "string" ? e.behaviour : typeof e?.tag === "string" ? e.tag : null;
    const rawVal = e?.answer !== undefined ? e.answer : e?.value;
    const value = typeof rawVal === "number" ? rawVal : typeof rawVal === "boolean" ? Number(rawVal) : Number(rawVal);
    if (!day || !DAY_RE.test(day) || !tag || !Number.isFinite(value)) continue;
    await ctx.store.setJournal({ day, tag, value });
    imported++;
  }

  if (imported === 0) {
    return { ok: false, error: "No valid journal entries were found in this file." };
  }
  return { ok: true, data: imported };
}

/** Opens the Android file picker for a Pulse journal JSON export and imports it. */
export async function pickAndImportJournal(ctx: QueryCtx): Promise<ActionResult<number | null>> {
  try {
    const { File } = await import("expo-file-system");
    const picked = await File.pickFileAsync({ mimeTypes: ["application/json", "text/plain", "*/*"] });
    const file = Array.isArray(picked) ? picked[0] : picked;
    if (!file) return { ok: true, data: null };
    let text = "";
    try {
      text = await file.text();
    } catch {
      // Android content:// URIs from WhatsApp/Files sometimes reject File.text(); fall back to fetch(uri).
      const resp = await fetch(file.uri);
      text = await resp.text();
    }
    return await importJournalJson(ctx, text);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/cancel/i.test(msg)) return { ok: true, data: null };
    return { ok: false, error: `Could not read file: ${msg.slice(0, 80)}` };
  }
}
