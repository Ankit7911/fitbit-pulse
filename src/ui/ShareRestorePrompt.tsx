// Global Share-sheet backup receiver: when another app (like Pulse) shares a JSON backup
// to Fitbit via Android ACTION_SEND, shows a clean confirmation dialog to restore it.
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { restoreBackupFromText } from "@/actions/backup";
import { ConfirmDialog } from "@/screens/settings/controls";
import { dataChanged, queryCtx } from "@/state/app";
import { toast } from "@/ui/Toast";
import { consumeSharedJson } from "../../modules/pulse-widgets";

export function ShareRestorePrompt() {
  const [sharedJson, setSharedJson] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    let active = true;
    const check = () => {
      void consumeSharedJson()
        .then((text) => {
          if (active && text && text.trim().startsWith("{")) {
            setSharedJson(text);
          }
        })
        .catch(() => {});
    };
    check();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") check();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  const onConfirm = async () => {
    if (!sharedJson || restoring) return;
    setRestoring(true);
    const r = await restoreBackupFromText(queryCtx(), sharedJson).catch(() => ({ ok: false as const, error: "Could not restore backup." }));
    setRestoring(false);
    setSharedJson(null);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    dataChanged();
    toast.success(`Restored backup (${r.data} journal entries)`);
  };

  return (
    <ConfirmDialog
      open={sharedJson !== null}
      title="Restore shared backup?"
      description="A backup file was shared to Fitbit. Restore your profile, behaviours, journal history, and settings from it?"
      confirmLabel="Restore"
      pendingLabel="Restoring…"
      pending={restoring}
      onCancel={() => !restoring && setSharedJson(null)}
      onConfirm={() => void onConfirm()}
    />
  );
}
