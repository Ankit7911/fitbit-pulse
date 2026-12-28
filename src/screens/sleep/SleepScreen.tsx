// Sleep `/sleep` (spec §7.4), ported from pulse src/app/(app)/sleep/page.tsx. Left out: the Sleep Stress card
// (`FEATURES.sleepStress`, off).
import { useCoachSetup } from "@/coach/session";
import { coachReady } from "@/coach/providers";
import { ActivityCoach } from "../coach/ActivityCoach";
import { Fragment, useEffect, useState } from "react";
import { View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Trans, useTranslation } from "react-i18next";
import { clock, DAY, formatDay, hmm } from "@/lib/format";
import { addDays } from "@/lib/time";
import { trendHref, stepDay } from "@/lib/url";
import type { QueryCtx } from "@/queries/common";
import { getSleepExtras, type SleepExtras } from "@/queries/mobileExtras";
import { getSleep } from "@/queries/sleep";
import { getWeeklyTrends, type TrendViewKey, type TrendViewVM } from "@/queries/trendView";
import type { KeyStat, SleepVM } from "@/queries/types";
import { BedDouble, Bell, Clock, Gauge, Moon } from "lucide-react-native";
import { Press } from "@/ui/Press";
import { toast } from "@/ui/Toast";
import { Card, INSET_ROW } from "@/ui/Card";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";
import { InsightCard } from "@/ui/metrics/InsightCard";
import { CAPTION, LABEL } from "@/ui/metrics/primitives";
import { BAR_CORNERS } from "@/ui/radius";
import { ReasonPlaceholder } from "@/ui/metrics/ReasonPlaceholder";
import { ScoreDial } from "@/ui/metrics/ScoreDial";
import { ShareButton } from "@/ui/share/ShareButton";
import { SleepStages } from "@/ui/metrics/SleepStages";
import { DetailShell } from "@/ui/shells/DetailShell";
import { useSelectedDay } from "@/ui/shells/DateSwitcher";
import type { InfoContent } from "@/ui/shells/InfoButton";
import { ActionLink, SectionShell } from "@/ui/shells/SectionShell";
import { useShellCalendar } from "@/ui/shells/ShellStatus";
import { Text } from "@/ui/Text";
import { SLEEP_INFO, TONIGHT_INFO } from "../_lib/info";
import { ScreenError } from "../ScreenError";
import { preloadWhenIdle, useScreen } from "../useScreen";
import { cardInfoFor } from "./cardInfoFor";
import { HoursVsNeed, SleepConsistency, SleepEfficiency } from "./SleepCards";
import { WeeklyTrends } from "../trends/WeeklyTrends";
import { SLEEP_BODY_SKELETON, SleepSkeleton } from "./SleepSkeleton";

/** Weekly Trends: the three the page leads with; the rest are a tap away in Trends. */
export const SLEEP_WEEKLY: readonly TrendViewKey[] = ["sleep", "hours_need", "consistency"];

const STATUS_LEGEND = [
  ["bg-warning", "poor"],
  ["bg-foreground-secondary", "sufficient"],
  ["bg-optimal", "optimal"],
] as const;

/** The page's (i): the score's explainer, then the Poor / Sufficient / Optimal bands the dial's colour shows. */
const SLEEP_PAGE_INFO: InfoContent = {
  get title() {
    return SLEEP_INFO.title;
  },
  get body() {
    return (
      <>
        {SLEEP_INFO.body}
        <StatusLegend />
      </>
    );
  },
};

function StatusLegend() {
  const { t } = useTranslation("sleep");
  return (
    <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
      {STATUS_LEGEND.map(([swatch, word]) => (
        <View key={word} className="flex-row items-center gap-1.5">
          <View accessibilityElementsHidden className={cn("h-1 w-4 rounded-sm", swatch)} />
          <Text className="text-xs font-medium leading-4 text-foreground-secondary">{t(`status.${word}`)}</Text>
        </View>
      ))}
    </View>
  );
}

/** The page's query and key; Home prefetches them, so Sleep opens with content. */
export const sleepQuery = (d: string) => async (ctx: QueryCtx) => {
  const [sleep, weekly] = await Promise.all([getSleep(d, ctx), getWeeklyTrends(SLEEP_WEEKLY, d, ctx)]);
  const extras = await getSleepExtras(d, ctx, sleep.stages);
  const vm: SleepPageVM = { ...sleep, ...extras };
  return { vm, weekly };
};

/** halo's SleepVM with Pulse's Restorative Sleep row and Sleep Efficiency card (src/queries/mobileExtras.ts). */
type SleepPageVM = Omit<SleepVM, "restorative"> & SleepExtras;
export const sleepKey = (d: string) => ["sleep", d] as const;

export function SleepScreen() {
  const [d] = useSelectedDay();
  const { today, firstDay, timeZone } = useShellCalendar();
  const { data, error, reload } = useScreen(sleepQuery(d), sleepKey(d), { keepPrevious: true, defer: true });
  useEffect(() => {
    if (!today) return;
    const items = [addDays(d, -1), addDays(d, 1)]
      .filter((day) => day && day <= today && (!firstDay || day >= firstDay))
      .map((day) => ({ query: sleepQuery(day), key: sleepKey(day) }));
    return preloadWhenIdle(items, 200);
  }, [d, today, firstDay]);
  const shown = data && timeZone ? data : undefined;
  if (error && !shown) return <ScreenError error={error} retry={async () => { reload(); }} />;
  return shown && timeZone ? <Sleep vm={shown.vm} weekly={shown.weekly} timeZone={timeZone} /> : <SleepSkeleton />;
}

const SLEEP_STATUS_ICON: Record<string, typeof Moon> = {
  hours: Moon,
  consistency: Clock,
  efficiency: BedDouble,
};

function SleepSummaryCard({ items }: { items: KeyStat[] }) {
  const { t } = useTranslation("sleep");
  const statusOf = (v: number | null): "poor" | "sufficient" | "optimal" | null =>
    v === null ? null : v >= 85 ? "optimal" : v >= 70 ? "sufficient" : "poor";
  const lit = {
    poor: "bg-warning",
    sufficient: "bg-foreground/75",
    optimal: "bg-optimal",
  } as const;
  return (
    <Card className="gap-0 px-4 py-1">
      <View>
        {items.map((k, i) => {
          const val = k.metric.value;
          const st = k.status ?? statusOf(val);
          const Glyph = SLEEP_STATUS_ICON[k.key] ?? Gauge;
          return (
            <Fragment key={k.key}>
              {i > 0 && <View className="h-px bg-border" />}
              <View className="min-h-[48px] flex-row items-center gap-3 py-2.5">
                <Icon icon={Glyph} size={16} tone="muted-foreground" strokeWidth={1.75} />
                <Text numberOfLines={1} className={cn(LABEL, "min-w-0 flex-1")}>
                  {k.label}
                </Text>
                <View className="flex-row items-center gap-1" accessibilityElementsHidden>
                  {(["poor", "sufficient", "optimal"] as const).map((tier) => (
                    <View key={tier} className={cn("h-1 w-4", BAR_CORNERS, st === tier ? lit[tier] : "bg-dial-track")} />
                  ))}
                </View>
                <Text className="w-12 text-right font-numeric text-base font-bold leading-5 tabular-nums text-foreground">
                  {val === null ? "—" : `${Math.round(val)}%`}
                </Text>
              </View>
            </Fragment>
          );
        })}
      </View>
      <View className={cn(INSET_ROW, "mb-2 mt-1 flex-row items-center gap-4 py-2")}>
        <View className="flex-row items-center gap-1.5">
          <View className={cn("h-1 w-3 bg-warning", BAR_CORNERS)} />
          <Text className="text-[11px] font-medium text-muted-foreground">{t("status.poor", { defaultValue: "Poor" })}</Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <View className={cn("h-1 w-3 bg-foreground/75", BAR_CORNERS)} />
          <Text className="text-[11px] font-medium text-muted-foreground">{t("status.sufficient", { defaultValue: "Sufficient" })}</Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <View className={cn("h-1 w-3 bg-optimal", BAR_CORNERS)} />
          <Text className="text-[11px] font-medium text-muted-foreground">{t("status.optimal", { defaultValue: "Optimal" })}</Text>
        </View>
      </View>
    </Card>
  );
}

function Sleep({ vm, weekly, timeZone }: { vm: SleepPageVM; weekly: TrendViewVM[]; timeZone: string }) {
  const { t } = useTranslation("sleep");
  const { t: coachT } = useTranslation("coach");
  const setup = useCoachSetup();
  const coach = coachReady(setup) && vm.hours.value !== null;
  const [, setDay] = useSelectedDay();
  const { today, firstDay } = useShellCalendar();
  const d = vm.day;
  const onSwipe = (dir: -1 | 1) => {
    const next = stepDay(d, dir, today, firstDay);
    if (next !== d) setDay(next);
  };
  const p = vm.performance;
  const dial = (
    <ScoreDial
      variant="sleep"
      size="lg"
      value={p.value}
      reason={p.reason}
      nightsLeft={p.nightsLeft}
      provisional={p.provisional}
      tags={p.tags}
      status={p.value === null ? undefined : p.value >= 85 ? "optimal" : p.value >= 70 ? "sufficient" : "poor"}
    />
  );
  return (
    <View className="flex-1">
      <DetailShell
        title={t("title")}
        floatingAction={!coach}
        bodySkeleton={SLEEP_BODY_SKELETON}
        info={SLEEP_PAGE_INFO}
        dateSwitcher={{ mode: "day", placement: "header", steppers: true }}
        onSwipe={onSwipe}
        notch
        share={p.value !== null && <ShareButton title={t("title")} date={formatDay(d, DAY.short)}>{dial}</ShareButton>}
        hero={dial}
        summary={vm.summary.length > 0 ? <SleepSummaryCard items={vm.summary} /> : undefined}
        insight={vm.insight ? <InsightCard body={vm.insight} action={{ label: t("insight.explore"), href: trendHref("sleep", { d, today }) }} /> : undefined}
        primary={
          <SectionShell variant="card" title={t("cards.lastNight")} aside={t("cards.vsPrior30")} info={cardInfoFor("Last night’s sleep", t("cards.lastNight"))}>
            <SleepStages hours={vm.hours} hr={vm.nightHr} data={vm.stages} restorative={vm.restorative} />
          </SectionShell>
        }
        secondary={[
          <SectionShell key="need" variant="card" title={t("cards.hoursVsNeeded")} info={cardInfoFor("Hours vs. needed", t("cards.hoursVsNeeded"))}>
            <HoursVsNeed vm={vm} />
          </SectionShell>,
          <SectionShell key="consistency" variant="card" title={t("cards.consistency")} info={cardInfoFor("Sleep consistency", t("cards.consistency"))}>
            <SleepConsistency vm={vm} />
          </SectionShell>,
          <SectionShell key="efficiency" variant="card" title={t("cards.efficiency")} info={cardInfoFor("Sleep efficiency", t("cards.efficiency"))}>
            <SleepEfficiency vm={vm} />
          </SectionShell>,
          <SectionShell key="planner" id="planner" variant="card" title={t("cards.tonight")} info={TONIGHT_INFO}>
            <Planner vm={vm} timeZone={timeZone} />
          </SectionShell>,
        ]}
        footer={
          <View className="gap-3">
            <WeeklyTrends cards={weekly} d={d} today={today} />
            <View className="items-center">
              <ActionLink label={t("seeAllTrends")} href="/trends" />
            </View>
          </View>
        }
      />
      {coach && <ActivityCoach activity={{ kind: "sleep", id: d }} question={coachT("sleep.question", { day: d })} setup={setup} />}
    </View>
  );
}

const WINDDOWN_KEY = "pulse.sleep.winddown";

function Planner({ vm, timeZone }: { vm: Pick<SleepVM, "planner" | "hoursVsNeed">; timeZone: string }) {
  const { t } = useTranslation("sleep");
  const [windDownOn, setWindDownOn] = useState(false);
  useEffect(() => {
    void AsyncStorage.getItem(WINDDOWN_KEY)
      .then((v) => setWindDownOn(v === "1"))
      .catch(() => {});
  }, []);
  const m = vm.planner;
  if (m.value === null)
    return <ReasonPlaceholder reason={m.reason} nightsLeft={m.nightsLeft} size="md" copy={m.reason === "calibrating" ? t("planner.calibrating") : undefined} />;
  const plan = m.value;
  const needInfo = vm.hoursVsNeed.value;
  const debtMin = needInfo ? Math.max(0, Math.round(needInfo.needMin - needInfo.asleepMin)) : 0;
  const primaryBed = plan.plans[0]?.bedtimeAt;
  const toggleWindDown = async () => {
    const next = !windDownOn;
    setWindDownOn(next);
    await AsyncStorage.setItem(WINDDOWN_KEY, next ? "1" : "0").catch(() => {});
    if (!next) {
      await Notifications.cancelScheduledNotificationAsync("sleep-winddown").catch(() => {});
      toast.success("Wind-down reminder turned off");
      return;
    }
    if (!primaryBed) return;
    const triggerMs = primaryBed - 30 * 60_000;
    if (triggerMs <= Date.now()) {
      toast.success("Wind-down reminder enabled for tomorrow night");
      return;
    }
    await Notifications.scheduleNotificationAsync({
      identifier: "sleep-winddown",
      content: {
        title: "Time to wind down",
        body: `Target bedtime is ${clock(primaryBed, timeZone)} — 30 minutes left to hit your ${hmm(plan.needMin)} sleep need.`,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(triggerMs) },
    }).catch(() => {});
    toast.success(`Wind-down reminder set for ${clock(triggerMs, timeZone)}`);
  };
  const row = (label: string, caption: string, time: string) => (
    <View key={label} className="min-h-[52px] flex-row items-center gap-3 py-2">
      <View className="min-w-0 flex-1">
        <Text className={cn(LABEL, "truncate")}>{label}</Text>
        <Text className={cn(CAPTION, "mt-0.5 truncate")}>{caption}</Text>
      </View>
      <Text className="font-numeric text-xl font-bold leading-6 tabular-nums">{time}</Text>
    </View>
  );
  const rows = [...plan.plans.map((q) => row(t(`planner.plan.${q.key === "get_by" ? "getBy" : q.key}`), t("planner.shareOfNeed", { pct: Math.round(q.share * 100) }), clock(q.bedtimeAt, timeZone))), row(t("planner.typicalWake"), t(plan.weekdayWake ? "planner.weekdayWake" : "planner.weekendWake"), clock(plan.wakeAt, timeZone))];
  return (
    <View className="gap-3">
      {needInfo && (
        <View className="flex-row items-center justify-between rounded-xl bg-inset px-3 py-2">
          <Text className="text-xs font-medium text-muted-foreground">Sleep debt</Text>
          <Text className={cn("font-numeric text-xs font-bold tabular-nums", debtMin > 45 ? "text-warning-text" : "text-optimal-text")}>
            {debtMin > 0 ? hmm(debtMin) : "None (caught up)"}
          </Text>
        </View>
      )}
      <View>
        {rows.map((r, i) => (
          <Fragment key={i}>
            {i > 0 && <View className="h-px bg-border" />}
            {r}
          </Fragment>
        ))}
      </View>
      <View className="flex-row items-center justify-between gap-2">
        <Text className={cn(CAPTION, "flex-1")}>
          <Trans t={t} i18nKey="planner.needTonight" values={{ value: hmm(plan.needMin) }} components={{ n: <Text className="font-numeric tabular-nums" /> }} />
        </Text>
        <Press
          activeScale={0.96}
          accessibilityRole="switch"
          accessibilityState={{ checked: windDownOn }}
          onPress={() => void toggleWindDown()}
          className={cn("flex-row items-center gap-1.5 rounded-full border px-3 py-1.5", windDownOn ? "border-optimal/50 bg-optimal/15" : "border-border bg-secondary")}
        >
          <Icon icon={Bell} size={12} tone={windDownOn ? "optimal-text" : "muted-foreground"} />
          <Text className={cn("text-[11px] font-semibold", windDownOn ? "text-optimal-text" : "text-muted-foreground")}>
            {windDownOn ? "30m reminder on" : "Remind 30m before"}
          </Text>
        </Press>
      </View>
    </View>
  );
}

