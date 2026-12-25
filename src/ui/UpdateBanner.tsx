// In-app update banner that checks GitHub Releases on launch and shows a 1-tap Update button.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Download, X } from "lucide-react-native";
import {
  type AvailableUpdate,
  checkForAppUpdate,
  dismissAppUpdate,
  openAppUpdateDownload,
} from "@/lib/appUpdater";
import { CARD_CLASS, CardFill, useCardStyle } from "@/ui/Card";
import { haptic } from "@/ui/haptics";
import { Icon } from "@/ui/Icon";
import { Press } from "@/ui/Press";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";

export function UpdateBanner() {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const { c } = useTheme();
  const shadow = useCardStyle();

  useEffect(() => {
    let live = true;
    void checkForAppUpdate().then((u) => {
      if (live && u) setUpdate(u);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!update) return null;

  return (
    <View className={`${CARD_CLASS} mb-3 flex-row items-center gap-3 px-4 py-3`} style={shadow}>
      <CardFill />
      <View className="min-w-0 flex-1">
        <Text className="text-xs font-bold uppercase tracking-[0.08em] text-foreground">
          Update available · {update.tag}
        </Text>
        <Text numberOfLines={2} className="mt-0.5 text-xs leading-4 text-muted-foreground">
          {update.notes}
        </Text>
      </View>
      <Press
        activeScale={0.96}
        accessibilityRole="button"
        accessibilityLabel="Download update"
        onPress={() => {
          haptic.tap();
          const current = update;
          setUpdate(null);
          void openAppUpdateDownload(current);
        }}
        className="flex-row items-center gap-1.5 rounded-lg px-3 py-2"
        style={{ backgroundColor: c["answer-yes"] }}
      >
        <Icon icon={Download} size={14} tone="on-color" />
        <Text className="text-xs font-bold uppercase tracking-[0.08em]" style={{ color: c["on-color"] }}>
          Update
        </Text>
      </Press>
      <Press
        activeScale={0.9}
        accessibilityRole="button"
        accessibilityLabel="Dismiss update"
        onPress={() => {
          haptic.select();
          void dismissAppUpdate(update.tag);
          setUpdate(null);
        }}
        className="p-1"
      >
        <Icon icon={X} size={16} tone="muted-foreground" />
      </Press>
    </View>
  );
}
