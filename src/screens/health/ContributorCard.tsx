// A Healthspan group (Sleep, Strain, Fitness): one row per factor that opens in place (health-03), showing how the
// factor stands ("Outperforming") with the evidence behind its (i), the target for your age and VIEW TREND. `?contributor=` opens a row on
// arrival. Ported from pulse src/app/(app)/health/healthspan/ContributorCard.tsx (Radix Accordion, type "multiple").
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import Animated, { FadeIn, FadeOut, LinearTransition, useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated";
import { ChevronDown, CircleGauge, Dumbbell, Footprints, Heart, Moon, PersonStanding, Timer, Triangle } from "lucide-react-native";
import { i18n } from "@/i18n/config";
import { formatValue, isSymbolUnit, NBSP, type FormatKey, unitLabel } from "@/lib/format";
import type { HealthspanContributor } from "@/queries/types";
import { Card } from "@/ui/Card";
import { cn } from "@/ui/cn";
import { haptic } from "@/ui/haptics";
import { Icon } from "@/ui/Icon";
import { ContributorRow } from "@/ui/metrics/ContributorRow";
import { InfoButton } from "@/ui/shells/InfoButton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { trendHref } from "@/lib/url";
import { TextLink } from "./CardButton";
import { factorTitle } from "./factor";
import { Press } from "@/ui/Press";
import { DURATION } from "@/ui/motion";

const glyph = (g: Parameters<typeof Icon>[0]["icon"]): ReactNode => <Icon icon={g} size={20} tone="muted-foreground" strokeWidth={1.75} />;
/** Each factor's Trend View (halo's contributors carry no link). */
const HS_TREND: Record<string, string> = {
  sleepHours: "hours",
  sri: "consistency",
  cardio: "zones13",
  strength: "strength",
  steps: "steps",
  vo2max: "vo2max",
  restingHr: "rhr",
  leanMass: "lean_mass",
};

const ICON: Record<string, ReactNode> = {
  sleepHours: glyph(Moon),
  sri: glyph(Moon),
  cardio: glyph(Timer),
  strength: glyph(Dumbbell),
  steps: glyph(Footprints),
  vo2max: glyph(CircleGauge),
  restingHr: glyph(Heart),
  leanMass: glyph(PersonStanding),
};

const SHOW: Record<string, { format: FormatKey; unit?: string; scale?: number }> = {
  sleepHours: { format: "duration", scale: 60 },
  sri: { format: "int", unit: "%" },
  cardio: { format: "duration" },
  strength: { format: "duration" },
  steps: { format: "grouped" },
  vo2max: { format: "decimal1", unit: "ml/kg/min" },
  restingHr: { format: "int", unit: "bpm" },
  // Lean mass as a share of body weight, the engine’s term (health.ts HS_META), not kilograms.
  leanMass: { format: "decimal1", unit: "%" },
};

const withUnit = (text: string, unit?: string) => (unit ? `${text}${isSymbolUnit(unit) ? "" : NBSP}${unitLabel(unit)}` : text);

function Chevron({ open }: { open: boolean }) {
  const reduced = useReducedMotion();
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: reduced ? (open ? "180deg" : "0deg") : withTiming(open ? "180deg" : "0deg", { duration: DURATION.base }) }] }), [open, reduced]);
  return (
    <Animated.View style={style} className="mt-3.5">
      <Icon icon={ChevronDown} size={20} tone="muted-foreground" strokeWidth={2} />
    </Animated.View>
  );
}

/** A factor's (i): why it counts, its reading's detail (lean mass) and the source. */
const evidence = (c: HealthspanContributor) => ({
  title: c.label,
  body: [c.explanation, c.metric.value !== null ? c.caption : null, i18n.t("health:contributor.source", { source: c.source })].filter(Boolean).join("\n\n"),
});

export function ContributorCard({ title, items, showLegend }: { title: string; items: HealthspanContributor[]; showLegend?: boolean }) {
  const { contributor } = useLocalSearchParams<{ contributor?: string }>();
  const { t } = useTranslation("health");
  const { t: tUi } = useTranslation("ui");
  const { c } = useTheme();
  const [open, setOpen] = useState<string[]>(contributor ? [contributor] : []);
  const toggle = (key: string) => {
    haptic.toggle(!open.includes(key));
    setOpen((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));
  };
  return (
    <View className="gap-2.5">
      <View className="flex-row items-center justify-between gap-2 px-0.5">
        <Text className="text-[19px] font-bold leading-6 text-foreground">{title}</Text>
        {showLegend ? (
          <View className="flex-row items-center gap-2">
            <View className="flex-row items-center gap-1">
              <Triangle size={8} color={c.foreground} fill={c.foreground} strokeWidth={0} style={{ transform: [{ rotate: "180deg" }] }} />
              <Text className="text-[11px] font-medium text-foreground-secondary">{tUi("contributor.avg6m")}</Text>
            </View>
            <View className="h-3 w-px bg-border" />
            <View className="flex-row items-center gap-1">
              <Triangle size={8} color={c["muted-foreground"]} fill={c["muted-foreground"]} strokeWidth={0} />
              <Text className="text-[11px] font-medium text-foreground-secondary">{tUi("contributor.avg30d")}</Text>
            </View>
          </View>
        ) : (
          <InfoButton info={{ title: t("contributor.infoTitle", { title }), body: t("contributor.infoBody") }} label={title} variant="card" />
        )}
      </View>
      <Card className="px-4 py-1">
        <View>
          {items.map((item, i) => {
            const s = SHOW[item.key] ?? { format: "decimal1" as const };
            const k = s.scale ?? 1;
            const show = (v: number) => withUnit(formatValue(s.format, v * k), s.unit);
            const isOpen = open.includes(item.key);
            return (
              <Animated.View key={item.key} layout={LinearTransition.duration(DURATION.base)} className={cn(i > 0 && "border-t border-border")}>
                <Press activeBg="bg-accent" accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => toggle(item.key)} className="-mx-2 self-stretch rounded-lg px-2">
                  <View className="w-full flex-row items-start gap-1">
                    <View className="min-w-0 flex-1">
                      <ContributorRow
                        variant="healthspan"
                        icon={ICON[item.key]}
                        label={item.label}
                        metric={item.metric.value === null ? item.metric : { ...item.metric, value: item.metric.value * k }}
                        recent={null}
                        unit={s.unit}
                        format={s.format}
                        domain={[item.domain[0] * k, item.domain[1] * k]}
                        years={item.years}
                        higherIsBetter={item.higherIsBetter}
                        reasonCopy={item.metric.value === null ? item.caption : undefined}
                        className="w-full"
                      />
                    </View>
                    <Chevron open={isOpen} />
                  </View>
                </Press>
                {isOpen && (
                  <Animated.View entering={FadeIn.duration(DURATION.base)} exiting={FadeOut.duration(DURATION.fast)} className="gap-3 pb-5">
                    <View className="flex-row items-center justify-between gap-3">
                      <Text className="shrink text-[17px] font-semibold leading-6">{item.years !== null ? factorTitle(item.years) : item.label}</Text>
                      <InfoButton info={evidence(item)} label={item.label} variant="card" />
                    </View>
                    {item.metric.value !== null && <Text className="text-[15px] leading-[22px] text-foreground-secondary">{t("contributor.target", { value: show(item.target) })}</Text>}
                    {/* Lean body mass without body fat or height: where to add them. */}
                    {item.key === "leanMass" && item.metric.value === null && <TextLink href="/profile">{t("contributor.openProfile")}</TextLink>}
                    {!!HS_TREND[item.key] && <TextLink href={trendHref(HS_TREND[item.key])}>{t("contributor.viewTrend")}</TextLink>}
                  </Animated.View>
                )}
              </Animated.View>
            );
          })}
        </View>
      </Card>
    </View>
  );
}
