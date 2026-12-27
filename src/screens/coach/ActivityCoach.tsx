import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { View } from "react-native"
import Animated, { Easing, LinearTransition, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated"
import { ChevronUp } from "lucide-react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { EcgMark } from "@/ui/brand"
import { cn } from "@/ui/cn"
import { Glass } from "@/ui/Glass"
import { Gradient } from "@/ui/Gradient"
import { haptic } from "@/ui/haptics"
import { Icon } from "@/ui/Icon"
import { DURATION, EASE } from "@/ui/motion"
import { Text } from "@/ui/Text"
import { useTheme } from "@/ui/theme"
import { deviceActivityGlance } from "@/coach/session"
import { generateId } from "ai"
import { push } from "@/ui/navigate"
import { Press } from "@/ui/Press";
import { RADIUS } from "@/ui/radius";

import type { CoachActivity } from "@/coach/activity";
import type { CoachSetup } from "@/coach/storage";
import { coachReady } from "@/coach/providers";
import { useDataVersion } from "../useScreen";

function CoachGlyph() {
  const { c } = useTheme()
  return (
    <View accessibilityElementsHidden className="size-7 shrink-0 overflow-hidden rounded-full p-px">
      <Gradient from={c["insight-from"]} to={c["insight-to"]} angle="xy" />
      <View className="flex-1 items-center justify-center rounded-full bg-background">
        <EcgMark height={11} tone="foreground" />
      </View>
    </View>
  )
}

type State = { text: string | null; failed: boolean }

export function ActivityCoach({ activity, question, setup }: { activity: CoachActivity; question: string; setup: CoachSetup | undefined }) {
  const version = useDataVersion();
  const { i18n } = useTranslation("coach");
  if (!coachReady(setup)) return null;
  return <Glance key={JSON.stringify([activity, version, i18n.language, setup])} activity={activity} question={question} auto={setup?.autoAnalysis ?? true} />;
}

function Glance({ activity, question, auto }: { activity: CoachActivity; question: string; auto: boolean }) {
  const { t } = useTranslation("coach");
  const ask = t("activity.ask");
  const { kind, id } = activity;
  const [s, setS] = useState<State>({ text: null, failed: false });
  const [expanded, setExpanded] = useState(false);
  const pulse = useSharedValue(1);
  const loading = !s.text && auto && !s.failed;

  useEffect(() => {
    if (!loading) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(withTiming(0.45, { duration: 750, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [loading, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: withTiming(expanded ? "180deg" : "0deg", { duration: DURATION.fast, easing: EASE.standard }) }],
  }), [expanded]);

  useEffect(() => {
    if (!auto) return;
    let live = true;
    deviceActivityGlance({ kind, id }).then(
      // No text is no answer: the pill would draw blank, so it falls back to the ask copy instead.
      (text) => live && setS({ text: text?.trim() || null, failed: !text?.trim() }),
      () => live && setS({ text: null, failed: true }),
    );
    return () => { live = false; };
  }, [kind, id, auto]);
  const inset = useSafeAreaInsets().bottom
  return (
    <Animated.View
      layout={LinearTransition.duration(DURATION.base)}
      pointerEvents="box-none"
      className="absolute left-4 right-4"
      style={{ bottom: Math.max(inset + 12, 24) }}
    >
      <Glass radius={RADIUS["4xl"]} className="min-h-14 flex-row items-center gap-3 py-2 pl-2 pr-3">
        <Press
          activeScale={0.98}
          accessibilityRole="link"
          accessibilityLabel={s.text ? t("activity.spokenText", { text: s.text }) : loading ? t("activity.spokenAnalyzing") : ask}
          onPress={() => {
            haptic.tap();
            const params = new URLSearchParams({ q: question, send: "1", [activity.kind]: activity.id, n: generateId() })
            if (s.text) params.set("preview", s.text)
            push(`/coach?${params}`)
          }}
          hitSlop={{ top: 8, bottom: 8, left: 8 }}
          className="min-w-0 flex-1 flex-row items-center gap-3"
        >
          <CoachGlyph />
          <Animated.View style={loading ? pulseStyle : undefined} className="min-w-0 flex-1">
            <Text accessibilityElementsHidden className={cn("text-[15px] font-medium leading-5", s.text || !auto || s.failed ? "text-foreground" : "text-foreground-secondary")} numberOfLines={expanded ? undefined : s.text ? 2 : undefined}>
              {s.text ?? (auto && !s.failed ? t("activity.analyzing") : ask)}
            </Text>
          </Animated.View>
        </Press>
        {!!s.text && (
          // Its own target: the text opens the chat, the caret shows the whole take in place.
          <Press
            activeScale={0.9}
            accessibilityRole="button"
            accessibilityLabel={expanded ? t("activity.collapse") : t("activity.expand")}
            accessibilityState={{ expanded }}
            hitSlop={{ top: 18, bottom: 18, left: 14, right: 14 }}
            onPress={() => {
              haptic.tap();
              setExpanded((v) => !v);
            }}
          >
            <Animated.View style={chevronStyle}>
              <Icon icon={ChevronUp} size={20} tone="foreground-secondary" strokeWidth={2} />
            </Animated.View>
          </Press>
        )}
      </Glass>
    </Animated.View>
  )
}
