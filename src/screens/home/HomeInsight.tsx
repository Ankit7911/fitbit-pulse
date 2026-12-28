// Home's coach card [latest-home-top-1], [latest-home-top-3]: an opaque card with a title and body that opens its screen, and the
// reference app's check-over-count pill at the right. With several cards a second card peeks out underneath. The tick
// dismisses the card shown (the count is what is left) and the stack goes once every card is dismissed; dismissals are
// kept on the phone for that day (AsyncStorage, a convenience: lost storage just shows them again). Ported from pulse
// (app)/_lib/HomeInsight.tsx. The web
// stacks every card in one grid cell so the box keeps the tallest card's height; here the active card is in the flow, the
// others sit on top of it, and the box takes the tallest measured height.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Check } from "lucide-react-native";
import { CARD_CLASS, CardFill, useCardStyle } from "@/ui/Card";
import { haptic } from "@/ui/haptics";
import { Icon } from "@/ui/Icon";
import { Text } from "@/ui/Text";
import { Press } from "@/ui/Press";
import { push } from "@/ui/navigate";
import { DURATION } from "@/ui/motion";
import { cn } from "@/ui/cn";
import { getAiDailyInsight } from "@/coach/dailyInsight";
import { useCoachSetup } from "@/coach/session";
import { getBodyReminderItem } from "@/lib/bodyReminder";

export type HomeInsightItem = { key: string; title: string; body: string; href: string; generatedAt?: number };

/** One card's text: it fades (150 ms) when it becomes the active one. */
function Slide({ active, onHeight, children, label }: { active: boolean; onHeight: (h: number) => void; children: ReactNode; label?: string }) {
  const opacity = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    opacity.value = withTiming(active ? 1 : 0, { duration: DURATION.fast });
  }, [active, opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      pointerEvents={active ? "auto" : "none"}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
      accessibilityLabel={label}
      style={[active ? undefined : { position: "absolute", top: 0, left: 0, right: 0 }, fade]}
    >
      {children}
    </Animated.View>
  );
}

/** `{ day, keys }`: the cards dismissed on `day`. */
const DISMISSED_KEY = "pulse.home.insights.dismissed";
type DismissState = { keys: string[]; aiDismissedAt?: number };
const dismissedMemory = new Map<string, DismissState>();

export function HomeInsight({
  day,
  items: all,
  nutritionContext,
  isToday = true,
  className,
}: {
  day: string;
  items: HomeInsightItem[];
  nutritionContext?: string | null;
  isToday?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("home");
  const [dismissState, setDismissState] = useState<DismissState>(() => dismissedMemory.get(day) ?? { keys: [] });
  const [heights, setHeights] = useState<number[]>([]);
  const [aiItem, setAiItem] = useState<HomeInsightItem | null>(null);
  const [bodyItem, setBodyItem] = useState<HomeInsightItem | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const setup = useCoachSetup();
  const aiEnabled = !!setup?.aiDailyInsights;
  const shadow = useCardStyle();
  useFocusEffect(
    useCallback(() => {
      setFocusTick((n) => n + 1);
    }, []),
  );
  useEffect(() => {
    let live = true;
    void getBodyReminderItem().then((res) => {
      if (live) setBodyItem(res);
    });
    return () => {
      live = false;
    };
  }, [day]);
  useEffect(() => {
    let live = true;
    if (!aiEnabled || all.length === 0) {
      setAiItem(null);
      return;
    }
    void getAiDailyInsight(day, all, nutritionContext, isToday).then((res) => {
      if (live) setAiItem(res);
    });
    return () => {
      live = false;
    };
  }, [aiEnabled, day, all.length, nutritionContext, isToday, focusTick]);
  useEffect(() => {
    let live = true;
    const cached = dismissedMemory.get(day);
    if (cached) setDismissState(cached);
    AsyncStorage.getItem(DISMISSED_KEY)
      .then((raw) => {
        const v = raw ? (JSON.parse(raw) as { day: string; keys?: string[]; aiDismissedAt?: number }) : null;
        const next: DismissState = v?.day === day ? { keys: v.keys ?? [], aiDismissedAt: v.aiDismissedAt } : { keys: [] };
        dismissedMemory.set(day, next);
        if (live) setDismissState(next);
      })
      .catch(() => {
        if (live && !cached) setDismissState({ keys: [] });
      });
    return () => {
      live = false;
    };
  }, [day]);
  const aiDismissed =
    dismissState.keys.includes("ai-daily") &&
    (!aiItem?.generatedAt || !dismissState.aiDismissedAt || aiItem.generatedAt <= dismissState.aiDismissedAt);
  const combined = [...(aiItem ? [aiItem] : []), ...all, ...(bodyItem ? [bodyItem] : [])];
  const items = combined.filter((it) => (it.key === "ai-daily" ? !aiDismissed : !dismissState.keys.includes(it.key)));
  const n = items.length;
  if (!n) return null;
  const several = n > 1;
  const at = 0;
  const tallest = Math.max(0, ...heights);
  const dismiss = () => {
    haptic.tap();
    const key = items[at].key;
    const keys = dismissState.keys.includes(key) ? dismissState.keys : [...dismissState.keys, key];
    const aiDismissedAt = key === "ai-daily" ? Date.now() : dismissState.aiDismissedAt;
    const next: DismissState = { keys, aiDismissedAt };
    dismissedMemory.set(day, next);
    setDismissState(next);
    setHeights([]);
    AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify({ day, ...next })).catch(() => {});
  };
  return (
    <Animated.View entering={FadeIn.duration(180)} accessibilityLabel={t("insights.label")} className={cn(className, several && "pb-2")}>
      {several && <View accessibilityElementsHidden className="absolute inset-x-5 bottom-0 h-8 rounded-b-2xl bg-card-peek" />}
      {/* The reference app's card: text inset 20 px, the counter pill 8 px from the top and right corner (spec §11 F6). */}
      <View className={`${CARD_CLASS} p-5 pr-12`} style={shadow}>
        <CardFill />
        <View style={{ minHeight: tallest }}>
          {items.map((it, k) => (
            <Slide
              key={it.key}
              active={k === at}
              onHeight={(h) => setHeights((hs) => (hs[k] === h ? hs : Object.assign([...hs], { [k]: h })))}
              label={several ? t("insights.position", { n: k + 1, total: n }) : undefined}
            >
              <Press accessibilityRole="link" activeOpacity={0.7} onPress={() => (haptic.tap(), push(it.href))} className="gap-0.5">
                <Text className="text-base font-medium leading-[22px]">{it.title}</Text>
                <Text className="text-[15px] leading-5 text-foreground-body">{it.body}</Text>
              </Press>
            </Slide>
          ))}
        </View>
        <Press
          activeScale={0.96}
          accessibilityRole="button"
          accessibilityLabel={t("insights.dismiss", { left: n })}
          onPress={dismiss}
          hitSlop={{ left: 10, right: 10, top: 2, bottom: 2 }}
          className="absolute right-2 top-2 h-12 w-6 items-center justify-center gap-1 rounded-lg bg-fill-hover"
        >
          <Icon icon={Check} size={16} tone="foreground" strokeWidth={2.25} />
          <Text className="font-numeric text-[13px] font-semibold leading-4 tabular-nums text-foreground-secondary">{n}</Text>
        </Press>
      </View>
    </Animated.View>
  );
}
