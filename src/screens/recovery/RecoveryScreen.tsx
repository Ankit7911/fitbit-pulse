// Recovery `/recovery?d=` (spec §7.2, §11 R34): the ring, today's inputs against the last 30 days, behaviours, trends.
// Ported from pulse src/app/(app)/recovery/{page,loading}.tsx.
import { useEffect } from "react"
import { View } from "react-native"
import { useLocalSearchParams } from "expo-router"
import { useTranslation } from "react-i18next"
import { coachReady } from "@/coach/providers"
import { useCoachSetup } from "@/coach/session"
import { i18n } from "@/i18n/config"
import { ActivityCoach } from "@/screens/coach/ActivityCoach"
import { dayHref, parseDay, stepDay, trendHref } from "@/lib/url"
import { DAY, formatDay } from "@/lib/format"
import { addDays } from "@/lib/time"
import { ShareButton } from "@/ui/share/ShareButton"
import { getRecoveryExtras } from "@/queries/mobileExtras"
import { getRecovery } from "@/queries/recovery"
import { getWeeklyTrends, type TrendViewKey } from "@/queries/trendView"
import { type QueryCtx, todayOf } from "@/queries/common"
import { Card } from "@/ui/Card"
import { Text } from "@/ui/Text"
import { InsightCard } from "@/ui/metrics/InsightCard"
import { KeyStatRow } from "@/ui/metrics/KeyStatRow"
import { ScoreDial } from "@/ui/metrics/ScoreDial"
import { useSelectedDay } from "@/ui/shells/DateSwitcher"
import { DetailShell } from "@/ui/shells/DetailShell"
import { useShellCalendar } from "@/ui/shells/ShellStatus"
import { RECOVERY_INFO } from "@/screens/_lib/info"
import { statProps, TodayVsLegend } from "@/screens/_lib/view"
import { WeeklyTrends, WeeklyTrendsSkeleton } from "@/screens/trends/WeeklyTrends"
import { preloadWhenIdle, useScreen } from "@/screens/useScreen"
import { HrvStatusCard } from "@/screens/health/HrvStatusCard"
import { BehaviorInsights } from "./BehaviorInsights"
import { DialDetailSkeleton, Divided, ScreenError } from "./shared"

/** Weekly Trends: Recovery and HRV as captured (recovery-12..15), then the other contributors in row order. */
const WEEKLY: readonly TrendViewKey[] = ["recovery", "hrv", "rhr", "resp", "sleep"]

/** The page's query and key, by the route's `d` (none or empty: today); Home prefetches them. */
export const recoveryQuery = (raw?: string) => async (ctx: QueryCtx) => {
  const today = todayOf(ctx)
  const { d } = parseDay(raw, today)
  const [vm, extras, weekly] = await Promise.all([getRecovery(d, ctx), getRecoveryExtras(d, ctx), getWeeklyTrends(WEEKLY, d, ctx)])
  return { d, today, vm, extras, weekly }
}
export const recoveryKey = (raw?: string) => ["recovery", raw || null] as const

export function RecoveryScreen() {
  const { t } = useTranslation("recovery")
  const { d: raw } = useLocalSearchParams<{ d?: string }>()
  const [, setDay] = useSelectedDay()
  const { today: shellToday, firstDay } = useShellCalendar()
  const setup = useCoachSetup()
  const coach = coachReady(setup)
  const { data, error, reload } = useScreen(recoveryQuery(raw), recoveryKey(raw), { keepPrevious: true, defer: true })
  const activeDay = data?.d ?? (raw || shellToday)
  useEffect(() => {
    if (!shellToday || !activeDay) return
    const items = [addDays(activeDay, -1), addDays(activeDay, 1)]
      .filter((day) => day && day <= shellToday && (!firstDay || day >= firstDay))
      .map((day) => {
        const arg = day === shellToday ? undefined : day
        return { query: recoveryQuery(arg), key: recoveryKey(arg) }
      })
    return preloadWhenIdle(items, 200)
  }, [activeDay, shellToday, firstDay])

  if (!data) return error ? <ScreenError title={t("title")} retry={reload} /> : <RecoverySkeleton />
  const { d, today, vm, extras, weekly } = data
  const onSwipe = (dir: -1 | 1) => {
    const next = stepDay(d, dir, today, firstDay)
    if (next !== d) setDay(next)
  }
  const r = vm.recovery
  const dial = <ScoreDial variant="recovery" size="lg" value={r.value} reason={r.reason} nightsLeft={r.nightsLeft} provisional={r.provisional} tags={r.tags} />

  return (
    <View className="flex-1">
      <DetailShell
        title={t("title")}
        bodySkeleton={<WeeklySkeleton />}
        info={RECOVERY_INFO}
        dateSwitcher={{ mode: "day", placement: "header", steppers: true }}
        onSwipe={onSwipe}
        notch
        floatingAction={coach}
        share={r.value !== null && <ShareButton title={t("title")} date={formatDay(d, DAY.short)}>{dial}</ShareButton>}
        hero={dial}
        summary={
          <Card className="gap-0 px-4 py-1">
            <Divided>
              {extras.summary.map((k) => (
                <KeyStatRow key={k.key} variant="row" {...statProps(k, { d, today })} />
              ))}
            </Divided>
            <TodayVsLegend period={t("legendPeriod")} />
          </Card>
        }
        insight={vm.insight ? <InsightCard body={vm.insight} action={{ label: t("exploreInsights"), href: trendHref("recovery", { d, today }) }} /> : null}
        primary={<BehaviorInsights chips={extras.behaviors} href={dayHref("/journal/insights", d, today)} />}
        secondary={[
          r.value !== null && <ReadinessCard key="readiness" score={r.value} />,
          <HrvStatusCard key="hrv" d={d} />,
        ]}
        footer={<WeeklyTrends cards={weekly} d={d} today={today} />}
      />
      {coach && (
        <ActivityCoach
          activity={{ kind: "recovery", id: d }}
          question={`How is my recovery (${r.value !== null ? `${Math.round(r.value)}%` : "today"}) looking for ${d}?`}
          setup={setup}
        />
      )}
    </View>
  )
}

function ReadinessCard({ score }: { score: number }) {
  const pct = Math.round(score)
  const tier =
    pct >= 67
      ? {
          title: "Prime for high strain",
          badge: "Green · Peak",
          tone: "text-optimal-text",
          body: "Your body is well recovered. Great day for Zone 4–5 intervals, a tempo run, or heavy strength work.",
        }
      : pct >= 34
        ? {
            title: "Moderate training day",
            badge: "Yellow · Steady",
            tone: "text-warning-text",
            body: "Aim for steady Zone 2–3 aerobic work, mobility, or moderate strength rather than max-effort sets.",
          }
        : {
            title: "Prioritize active recovery",
            badge: "Red · Rest",
            tone: "text-recovery-red-text",
            body: "Keep effort light (walking, stretching, hydration) and aim for an earlier bedtime tonight.",
          }
  return (
    <Card className="gap-1.5 p-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Training Readiness</Text>
        <Text className={`text-xs font-bold ${tier.tone}`}>{tier.badge}</Text>
      </View>
      <Text className="text-base font-bold text-foreground">{tier.title}</Text>
      <Text className="text-sm leading-5 text-foreground-secondary">{tier.body}</Text>
    </Card>
  )
}

function WeeklySkeleton() {
  const { t } = useTranslation("recovery")
  return <WeeklyTrendsSkeleton titles={WEEKLY.map((k) => t(`weeklyTitle.${k as "recovery"}`))} />
}

/** The route's loading state: the shell with each section's own box (pulse's RecoverySkeleton). */
function RecoverySkeleton() {
  const { t } = useTranslation("recovery")
  return (
    <DialDetailSkeleton
      title={t("title")}
      dial="recovery"
      labels={(["hrv", "rhr", "resp", "sleep"] as const).map((k) => i18n.t(`metrics:label.${k}`))}
      legend={t("legendSkeleton")}
      footer={<WeeklySkeleton />}
      bodySkeleton={<WeeklySkeleton />}
    />
  )
}
