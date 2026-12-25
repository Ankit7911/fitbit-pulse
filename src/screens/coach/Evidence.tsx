// Tool results as kit cards (spec §7.21 Messages), ported from pulse src/app/(app)/coach/Evidence.tsx and Coach.tsx's
// DayCard: get_day as three MiniRings with contributors, the other tools as compact KeyStatRow cards, each followed by
// an "Open" link to the screen it read. Dates show as the person reads them ("Nov 23"), never as the tool's ISO day.
import { DAY, formatDay } from "@/lib/format";
import { useState, type ReactNode } from "react";
import { TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Check, Pencil } from "lucide-react-native";
import type { CoachOutputs } from "@/coach/tools";
import { deviceModel } from "@/coach/session";
import { estimateFood } from "@/nutrition/estimate";
import { i18n } from "@/i18n/config";
import { logFoods } from "@/actions/log";
import type { Meal } from "@/queries/log";
import { mealAt } from "@/screens/log/form";
import { actionCtx, dataChanged } from "@/state/app";
import { checkPostMealNutritionNudge } from "@/background/nutritionNudge";
import { normalizeReason, reasonCopy, type Metric } from "@/lib/reasons";
import { cn } from "@/ui/cn";
import { Card } from "@/ui/Card";
import { haptic } from "@/ui/haptics";
import { Icon } from "@/ui/Icon";
import { push } from "@/ui/navigate";
import { Press } from "@/ui/Press";
import { Text } from "@/ui/Text";
import { toast } from "@/ui/Toast";
import { useTheme } from "@/ui/theme";
import { ZoneBars } from "@/ui/charts/ZoneBars";
import { KeyStatRow } from "@/ui/metrics/KeyStatRow";
import { MiniRing, type MiniRingVariant } from "@/ui/metrics/MiniRing";
import { Sparkline } from "@/ui/metrics/Sparkline";
import { zoneBars } from "@/screens/_lib/view";

const NOTE = "text-[13px] leading-5 text-muted-foreground";

function metric(m: { value: number | null; reason?: string | null; provisional?: boolean }): Metric<number> {
  return { value: m.value, reason: m.value === null ? normalizeReason(m.reason) : null, provisional: m.provisional ?? false } as Metric<number>;
}

/** A tool's ISO day ("2026-11-23") or month ("2026-11") as "Nov 23"; anything else as it came. */
const day = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? formatDay(s, DAY.monthDay) : /^\d{4}-\d{2}$/.test(s) ? formatDay(s, DAY.monthYear) : s);

/** "Open", under the card: the card above already names what it opens, so the link doesn't repeat it (the label does). */
function BasedOn({ href, children, bare }: { href: string; children: string; /** No card above: the link names its screen. */ bare?: boolean }) {
  const { t } = useTranslation("coach");
  return (
    <Press accessibilityRole="link" accessibilityLabel={t("evidence.openLabel", { what: children })} onPress={() => push(href)} className="min-h-10 flex-row items-center gap-1.5 self-start">
      <Text className="text-xs leading-4 text-coach-text">{bare ? children : t("evidence.open")}</Text>
      <Icon icon={ArrowUpRight} size={14} tone="coach-text" />
    </Press>
  );
}

function EvidenceCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="px-4 py-3">
      <Text className="mb-1 text-xs font-semibold text-foreground-secondary">{title}</Text>
      {children}
    </Card>
  );
}

type DayDigest = CoachOutputs["get_day"];

function Ring({ label, variant, m, unit }: { label: string; variant: MiniRingVariant; m: { value: number | null; reason: string | null }; unit?: string }) {
  return (
    <View className="flex-1 items-center gap-1.5 rounded-xl bg-secondary p-3">
      <MiniRing variant={variant} value={m.value} />
      <Text className={cn("font-numeric font-semibold", m.value === null ? "text-sm text-foreground-secondary" : "text-2xl")}>{m.value === null ? reasonCopy(m.reason).short : `${m.value}${unit ?? ""}`}</Text>
      <Text className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{label}</Text>
    </View>
  );
}

/** get_day: Recovery, Sleep and Strain, then up to three contributors with their points. */
export function DayCard({ d }: { d: DayDigest }) {
  const { t } = useTranslation("coach");
  const moved = d.recovery.contributors.filter((c) => c.points !== null && c.points !== 0).slice(0, 3);
  return (
    <Card className="p-2">
      <View className="flex-row gap-2">
        <Ring label={t("evidence.ringRecovery")} variant="recovery" m={d.recovery} unit="%" />
        <Ring label={t("evidence.ringSleep")} variant="sleep" m={d.sleep.performance} unit="%" />
        <Ring label={t("evidence.ringStrain")} variant="strain" m={d.strain} />
      </View>
      {moved.length > 0 && (
        <View className="px-2 pb-1.5 pt-3">
          <Text className="text-xs font-medium text-muted-foreground">{t("evidence.moved")}</Text>
          {moved.map((c, i) => (
            <View key={c.label} className={cn("flex-row items-center justify-between gap-3 py-1.5", i > 0 && "border-t border-border")}>
              <Text className="text-sm text-foreground-secondary">{c.label}</Text>
              <Text className={cn("font-numeric text-sm font-semibold", c.points! > 0 ? "text-recovery-green" : "text-recovery-red-text")}>
                {t("evidence.points", { value: `${c.points! > 0 ? "+" : "−"}${Math.abs(c.points!)}` })}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

function CoachFoodCard({ d }: { d: CoachOutputs["log_food"] }) {
  const { c } = useTheme();
  const now = new Date();
  const fallbackMeal = mealAt(`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);
  const [meal, setMeal] = useState<Meal>(d.meal ?? fallbackMeal);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(d.name);
  const [kcal, setKcal] = useState(String(d.kcal));
  const [protein, setProtein] = useState(String(d.protein));
  const [carbs, setCarbs] = useState(String(d.carbs));
  const [fat, setFat] = useState(String(d.fat));
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

  const numOr = (s: string, fb: number) => {
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : fb;
  };
  const shownKcal = numOr(kcal, d.kcal);
  const shownPro = numOr(protein, d.protein);
  const shownCarb = numOr(carbs, d.carbs);
  const shownFat = numOr(fat, d.fat);

  const recalc = async () => {
    const q = name.trim();
    if (!q || recalculating || saving || saved) return;
    haptic.tap();
    setRecalculating(true);
    try {
      const coach = await deviceModel();
      if (!coach) {
        toast.error("AI model unavailable");
        return;
      }
      const res = await estimateFood(coach.model, { text: q });
      if (!res.ok || !res.estimate.foods.length) {
        toast.error("Could not estimate nutrition");
        return;
      }
      setKcal(String(Math.round(res.estimate.totals.kcal)));
      setProtein(String(Math.round(res.estimate.totals.protein)));
      setCarbs(String(Math.round(res.estimate.totals.carbs)));
      setFat(String(Math.round(res.estimate.totals.fat)));
      toast.success(`Updated macros for ${q}`);
    } catch {
      toast.error("Could not recalculate");
    } finally {
      setRecalculating(false);
    }
  };

  const save = async () => {
    if (saving || saved) return;
    setSaving(true);
    const r = await logFoods(actionCtx(), {
      meal,
      via: "text",
      items: [
        {
          name: (name.trim() || d.name).slice(0, 80),
          portion: d.portion || undefined,
          kcal: shownKcal,
          protein: shownPro,
          carbs: shownCarb,
          fat: shownFat,
          fiber: 0,
        },
      ],
    }).catch(() => ({ ok: false as const }));
    setSaving(false);
    if (!r.ok) {
      toast.error("Could not save meal");
      return;
    }
    setEditing(false);
    setSaved(true);
    dataChanged();
    const ctx = actionCtx();
    void checkPostMealNutritionNudge(ctx.store, ctx.timeZone);
    toast.success(`Logged ${shownKcal} kcal (${name.trim() || d.name})`);
  };

  return (
    <Card className="gap-3 p-3.5">
      <View className="flex-row items-start justify-between gap-2">
        <View className="min-w-0 flex-1">
          <Text className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">NUTRITION INFO</Text>
          <Text numberOfLines={2} className="mt-0.5 text-lg font-bold leading-6 text-foreground">
            {name.trim() || d.name}
          </Text>
          {!!d.portion && (
            <Text numberOfLines={1} className="text-xs text-muted-foreground">
              Est. {d.portion}
            </Text>
          )}
        </View>
        <View className="flex-row items-baseline gap-1">
          <Text className="font-numeric text-2xl font-bold text-foreground tabular-nums">{shownKcal}</Text>
          <Text className="text-xs font-medium text-muted-foreground">kcal</Text>
        </View>
      </View>

      {!editing ? (
        <View className="flex-row gap-2">
          {[
            { label: "PROTEIN", val: `${shownPro}g` },
            { label: "CARBS", val: `${shownCarb}g` },
            { label: "FATS", val: `${shownFat}g` },
          ].map((m) => (
            <View key={m.label} className="flex-1 items-center rounded-xl bg-secondary py-2">
              <Text className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{m.label}</Text>
              <Text className="mt-0.5 font-numeric text-sm font-bold text-foreground tabular-nums">{m.val}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View className="gap-2 rounded-xl bg-secondary p-2.5">
          <View className="flex-row items-center gap-1.5">
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Food name"
              placeholderTextColor={c["muted-foreground"]}
              className="flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground"
            />
            <Press
              activeScale={0.96}
              disabled={recalculating || !name.trim()}
              onPress={recalc}
              className={cn("rounded-lg border border-border bg-background px-2.5 py-1.5", (recalculating || !name.trim()) && "opacity-50")}
            >
              <Text className="text-xs font-semibold text-foreground">{recalculating ? "…" : "Recalc"}</Text>
            </Press>
          </View>
          <View className="flex-row gap-1.5">
            {[
              { label: "kcal", val: kcal, set: setKcal },
              { label: "Pro (g)", val: protein, set: setProtein },
              { label: "Carb (g)", val: carbs, set: setCarbs },
              { label: "Fat (g)", val: fat, set: setFat },
            ].map((f) => (
              <View key={f.label} className="flex-1 gap-0.5">
                <Text className="text-[10px] font-semibold text-muted-foreground">{f.label}</Text>
                <TextInput
                  value={f.val}
                  onChangeText={f.set}
                  keyboardType="numeric"
                  className="rounded-lg border border-border bg-background px-2 py-1 text-center font-numeric text-xs font-semibold text-foreground"
                />
              </View>
            ))}
          </View>
        </View>
      )}

      <View className="flex-row gap-1.5">
        {(["BREAKFAST", "LUNCH", "DINNER", "SNACK"] as const).map((mKey) => {
          const active = meal === mKey;
          const label = mKey.charAt(0) + mKey.slice(1).toLowerCase();
          return (
            <Press
              key={mKey}
              activeScale={0.96}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (saved) return;
                haptic.select();
                setMeal(mKey);
              }}
              className={cn("flex-1 items-center rounded-lg py-1.5", active ? "bg-foreground" : "bg-secondary")}
            >
              <Text className={cn("text-[11px] font-semibold", active ? "text-background" : "text-muted-foreground")}>{label}</Text>
            </Press>
          );
        })}
      </View>

      {!!d.note && !editing && (
        <Text numberOfLines={2} className="text-center text-xs italic text-muted-foreground">
          &ldquo;{d.note}&rdquo;
        </Text>
      )}

      <View className="flex-row gap-2">
        {!saved && (
          <Press
            activeScale={0.96}
            accessibilityRole="button"
            onPress={() => {
              haptic.select();
              setEditing((v) => !v);
            }}
            className="flex-row items-center justify-center gap-1.5 rounded-xl bg-secondary px-4 py-2.5"
          >
            <Icon icon={Pencil} size={14} tone="secondary-foreground" />
            <Text className="text-xs font-bold uppercase tracking-[0.06em] text-secondary-foreground">{editing ? "Done" : "Edit"}</Text>
          </Press>
        )}
        <Press
          activeScale={0.96}
          accessibilityRole="button"
          onPress={() => {
            haptic.tap();
            void save();
          }}
          className={cn("flex-1 flex-row items-center justify-center gap-1.5 rounded-xl py-2.5", saved ? "bg-secondary" : "bg-primary")}
        >
          <Icon icon={Check} size={15} tone={saved ? "secondary-foreground" : "primary-foreground"} />
          <Text className={cn("text-xs font-bold uppercase tracking-[0.06em]", saved ? "text-secondary-foreground" : "text-primary-foreground")}>
            {saved ? "Logged" : saving ? "Saving…" : "Log this Meal"}
          </Text>
        </Press>
      </View>
    </Card>
  );
}

export function Evidence({ name, output }: { name: string; output: unknown }) {
  const { t } = useTranslation("coach");
  if (!output || typeof output !== "object") return null;
  if (name === "log_food") {
    return (
      <View className="gap-2">
        <CoachFoodCard d={output as CoachOutputs["log_food"]} />
        <BasedOn href="/nutrition">Nutrition</BasedOn>
      </View>
    );
  }
  if (name === "get_day") {
    const d = output as DayDigest;
    // A chat saved before get_day returned nutrition has none (Sentry PULSE-MOBILE-40).
    const n = d.nutrition as DayDigest["nutrition"] | undefined;
    const logged = !!n && (n.kcal.value !== null || n.protein.value !== null || n.carbs.value !== null || n.fat.value !== null);
    // Readiness, Sleep and Strain always; the day's food too when any was logged, so a question about macros has its
    // evidence on screen without the card cluttering a readiness answer.
    return (
      <View className="gap-2">
        <DayCard d={d} />
        {logged && n && (
          <EvidenceCard title={t("evidence.nutritionTitle", { day: day(d.day) })}>
            {(["kcal", "protein", "carbs", "fat"] as const).map((k) => (
              <KeyStatRow key={k} variant="row" label={i18n.t(`nutrition:target.${k}`)} metric={metric(n[k])} unit={n[k].unit} format={k === "kcal" ? "grouped" : "int"} direction="none" />
            ))}
          </EvidenceCard>
        )}
        <BasedOn href={logged ? "/nutrition" : `/recovery?d=${d.day}`}>{logged ? t("evidence.nutritionTitle", { day: day(d.day) }) : t("evidence.dayTitle", { day: day(d.day) })}</BasedOn>
      </View>
    );
  }
  if (name === "get_trend") {
    const d = output as CoachOutputs["get_trend"];
    return (
      <View className="gap-2">
        <EvidenceCard title={t("evidence.trendTitle", { metric: d.metric, start: day(d.start), end: day(d.end) })}>
          <KeyStatRow variant="row" label={t("evidence.periodAverage")} metric={metric(d.average)} unit={d.unit ?? undefined} format="decimal1" direction="none" average={d.previous.average.value} averageLabel={t("evidence.previousPeriod")} caption={t("evidence.daysMeasured", { observed: d.observedDays, calendar: d.calendarDays })} />
          <Sparkline values={d.points.map((p) => p.value)} className="mt-2 h-14" />
        </EvidenceCard>
        <BasedOn href="/trends">{t("evidence.trendTitle", { metric: d.metric, start: day(d.start), end: day(d.end) })}</BasedOn>
      </View>
    );
  }
  if (name === "get_sleep") {
    const d = output as CoachOutputs["get_sleep"];
    const debt = d.details.find((v) => v.key === "debt");
    const time = (ms: number) => new Intl.DateTimeFormat(i18n.language, { timeZone: d.timeZone, hour: "numeric", minute: "2-digit" }).format(ms);
    const plan = d.planner.value;
    return (
      <View className="gap-2">
        <EvidenceCard title={t("evidence.sleepTitle", { day: day(d.day) })}>
          <KeyStatRow variant="row" label={t("evidence.timeAsleep")} metric={metric(d.asleepMinutes)} unit="min" format="int" direction="none" />
          {d.summary
            .filter((v) => v.key === "efficiency" || v.key === "consistency")
            .map((v) => (
              <KeyStatRow key={v.key} variant="row" label={v.label} metric={metric(v)} unit={v.unit ?? undefined} format="int" average={v.baseline} direction="up" />
            ))}
          {debt && <KeyStatRow variant="row" label={t("evidence.sleepDebt")} metric={metric(debt)} unit="min" format="int" direction="down" />}
          {plan && (
            <Text className={cn(NOTE, "mt-2 text-foreground-secondary")}>
              {t("evidence.plan", { wake: time(plan.wakeAt), plans: plan.plans.map((v) => t("evidence.planItem", { label: v.label.toLowerCase(), time: time(v.bedtimeAt) })).join("; ") })}
            </Text>
          )}
        </EvidenceCard>
        <BasedOn href={`/sleep?d=${d.day}`}>{t("evidence.plannerTitle", { day: day(d.day) })}</BasedOn>
      </View>
    );
  }
  if (name === "get_activities") {
    const d = output as CoachOutputs["get_activities"];
    return (
      <View className="gap-2">
        <EvidenceCard title={t("evidence.workoutsTitle", { start: day(d.start), end: day(d.end) })}>
          {d.workouts.length ? (
            d.workouts.slice(0, 5).map((v) => <KeyStatRow key={v.id} variant="row" label={v.name} metric={metric(v.strain)} unit="%" format="int" direction="none" caption={t("evidence.workoutCaption", { day: day(v.day), minutes: v.minutes })} href={`/activity/${encodeURIComponent(v.id)}`} />)
          ) : (
            <Text className={NOTE}>{t("evidence.noWorkouts")}</Text>
          )}
          {d.total > 5 && <Text className={cn(NOTE, "mt-2 text-xs")}>{t("evidence.showing", { total: d.total })}</Text>}
        </EvidenceCard>
        <BasedOn href="/activities">{t("evidence.recordedTitle", { start: day(d.start), end: day(d.end) })}</BasedOn>
      </View>
    );
  }
  if (name === "get_activity") {
    const a = (output as CoachOutputs["get_activity"]).workout;
    if (!a) return <Text className={NOTE}>{t("evidence.unavailable")}</Text>;
    return (
      <View className="gap-2">
        <EvidenceCard title={t("evidence.workoutTitle", { name: a.name, day: day(a.day) })}>
          <KeyStatRow variant="row" label={t("evidence.activityStrain")} metric={metric(a.strain)} unit="%" format="int" direction="none" />
          {a.stats.slice(0, 3).map((v) => (
            <KeyStatRow key={v.label} variant="row" label={v.label} metric={metric(v)} unit={v.unit ?? undefined} format="decimal1" average={v.baseline} direction="none" />
          ))}
          <ZoneBars variant="rows" data={zoneBars(a.zones)} note={a.zoneNote} />
        </EvidenceCard>
        <BasedOn href={`/activity/${encodeURIComponent(a.id)}`}>{t("evidence.workoutTitle", { name: a.name, day: day(a.day) })}</BasedOn>
      </View>
    );
  }
  if (name === "get_journal_impacts") {
    const d = output as CoachOutputs["get_journal_impacts"];
    return (
      <View className="gap-2">
        <EvidenceCard title={t("evidence.habitsTitle", { outcome: d.outcome })}>
          <Text className="text-xs leading-4 text-muted-foreground">{t("evidence.habitsNote")}</Text>
          {d.effects.slice(0, 3).map((v) => (
            <View key={v.behaviour}>
              <KeyStatRow variant="row" label={v.behaviour} metric={metric({ value: v.delta })} unit={d.unit} format="signed1" direction="none" caption={t("evidence.withWithout", { yes: v.yesDays, no: v.noDays })} />
              <Text className="pb-2 text-xs leading-4 text-muted-foreground">{t(v.effect === "none" ? "evidence.unclear" : "evidence.clear")}</Text>
            </View>
          ))}
          {!d.effects.length && <Text className={cn(NOTE, "mt-2")}>{t("evidence.noHabits")}</Text>}
        </EvidenceCard>
        <BasedOn href="/journal/insights">{t("evidence.insights")}</BasedOn>
      </View>
    );
  }
  if (name === "get_health") {
    const d = output as CoachOutputs["get_health"];
    return (
      <View className="gap-2">
        <EvidenceCard title={t("evidence.healthTitle", { day: day(d.day) })}>
          {d.vitals.map((v) => (
            <KeyStatRow key={v.vital} variant="row" label={v.vital} metric={metric(v)} unit={v.unit} format="decimal1" direction="none" caption={String(v.status).replaceAll("_", " ")} />
          ))}
        </EvidenceCard>
        <BasedOn href={`/health/monitor?d=${d.day}`}>{t("evidence.healthTitle", { day: day(d.day) })}</BasedOn>
      </View>
    );
  }
  if (name === "get_report") {
    const d = output as CoachOutputs["get_report"];
    if (!("scores" in d) || !d.scores) return <Text className={NOTE}>{t("evidence.noReport")}</Text>;
    return (
      <View className="gap-2">
        <EvidenceCard title={t(d.partial ? "evidence.reportPartial" : "evidence.reportTitle", { start: day(d.start), end: day(d.end) })}>
          {d.scores.map((v) => (
            <KeyStatRow key={v.score} variant="row" label={v.score} metric={metric(v)} format="decimal1" direction="none" />
          ))}
        </EvidenceCard>
        <BasedOn href={`/reports/${encodeURIComponent(d.period)}`}>{t("evidence.reportTitle", { start: day(d.start), end: day(d.end) })}</BasedOn>
      </View>
    );
  }
  if (name === "get_profile") return <BasedOn bare href="/settings?s=profile">{t("evidence.profile")}</BasedOn>;
  return null;
}
