// Nutrition `/nutrition` (spec §7.22): halo's src/screens/nutrition/NutritionScreen.tsx in Pulse's kit. Today's
// calories, protein, carbs and fat against the targets (protein 1.6 g per kg, calories at the 14-day burn, fat 30 %),
// the 7- and 30-day daily averages, a month of daily protein and calories, and today's food: Pulse's entries to edit or
// delete, Fitbit's (read from Health Connect) read-only. Opened from the Health hub and the Journal's food sheet.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { Camera, Pencil, Plus, Sparkles, Star, Trash2, Utensils, type LucideIcon } from "lucide-react-native";
import { i18n } from "@/i18n/config";
import { deleteLogEntry, setFoodSeparate } from "@/actions/log";
import { DATA_COLORS } from "@/lib/bands";
import { CALORIE_GOAL_LABELS, isNetOnTarget, useCalorieGoal, type CalorieGoalMode } from "@/lib/calorieGoal";
import { clock, DAY, formatDay, FORMATS } from "@/lib/format";
import { addDays } from "@/lib/time";
import { stepDay } from "@/lib/url";
import { mealKey, toggleStarMeal, useStarredMeals } from "@/nutrition/favorites";
import { estimateMicronutrients } from "@/nutrition/micronutrients";
import { TARGET_KEYS, TARGET_LIMITS } from "@/nutrition/targets";
import { loadDays, type QueryCtx } from "@/queries/common";
import { getNutrition, type Averages, type FoodItem, type NutritionVM } from "@/queries/nutrition";
import { getNutritionImpact, type NutritionImpactVM } from "@/queries/nutritionImpact";
import { ErrorView } from "@/screens/health/ErrorView";
import { ConfirmDialog } from "@/screens/settings/controls";
import { preloadWhenIdle, useScreen } from "@/screens/useScreen";
import { actionCtx, dataChanged } from "@/state/app";
import { useNutritionTargets } from "@/state/nutrition";
import { AnimatedBar } from "@/ui/AnimatedBar";
import { Button } from "@/ui/Button";
import { CalorieBalanceChart, ZONE_TOKEN } from "@/ui/charts/CalorieBalanceChart";
import { ColumnChart } from "@/ui/charts/ColumnChart";
import { cn } from "@/ui/cn";
import { haptic } from "@/ui/haptics";
import { Icon } from "@/ui/Icon";
import { KeyStatRow } from "@/ui/metrics/KeyStatRow";
import { CAPTION } from "@/ui/metrics/primitives";
import { Press } from "@/ui/Press";
import { Segmented } from "@/ui/Segmented";
import { useSelectedDay } from "@/ui/shells/DateSwitcher";
import { DetailShell } from "@/ui/shells/DetailShell";
import { useTheme } from "@/ui/theme";
import { EmptyState } from "@/ui/shells/EmptyState";
import { ScrollAnchor } from "@/ui/shells/ScreenScroll";
import { SectionShell } from "@/ui/shells/SectionShell";
import { useShellCalendar } from "@/ui/shells/ShellStatus";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { toast } from "@/ui/Toast";
import { foodHref } from "./FoodPage";
import { Today } from "./NutritionHero";
import { push } from "@/ui/navigate";

const grouped = (v: number) => FORMATS.grouped(v);
const grams = (v: number) => FORMATS.int(v);
const show = (v: number | null, f: (x: number) => string) => (v === null ? "--" : f(v));
const metric = (v: number | null) => (v === null ? { value: null, reason: "no_data" as const, provisional: false } : { value: v, reason: null, provisional: false });


const VIA_ICON: Record<NonNullable<FoodItem["via"]>, LucideIcon> = { photo: Camera, text: Sparkles, manual: Utensils };

/** "320 kcal · 11 g protein · 40 g carbs · 9 g fat" for one food. */
const numbersOf = (f: FoodItem) =>
  [
    i18n.t("nutrition:numbers.kcal", { value: grouped(f.kcal) }),
    f.protein !== null && i18n.t("nutrition:numbers.protein", { value: grams(f.protein) }),
    f.carbs !== null && i18n.t("nutrition:numbers.carbs", { value: grams(f.carbs) }),
    f.fat !== null && i18n.t("nutrition:numbers.fat", { value: grams(f.fat) }),
  ]
    .filter(Boolean)
    .join(" · ");

/** One food: how it was logged, name and portion, numbers, time and source; edit and delete for Pulse's own. */
function FoodRow({ f, timeZone, onDelete, onSeparate }: { f: FoodItem; timeZone: string; onDelete: () => void; onSeparate: (on: boolean) => void }) {
  const { t: tr } = useTranslation("nutrition");
  const { c } = useTheme();
  const starredList = useStarredMeals();
  const isStarred = starredList.some(
    (s) => mealKey(s) === mealKey({ name: f.title, portion: f.portion ?? undefined, kcal: f.kcal }),
  );
  const mine = f.source === "pulse";
  const from = !mine ? tr("row.fitbit") : f.duplicateOf ? tr("row.duplicate") : f.separate ? tr("row.separate") : f.via === "photo" ? tr("row.photo") : f.via === "text" ? tr("row.description") : null;
  const time = clock(f.ts * 1000, timeZone);
  return (
    <View className="flex-row items-start gap-3 py-2.5">
      <View className="mt-0.5">
        <Icon icon={mine ? VIA_ICON[f.via ?? "manual"] : Utensils} size={18} tone="foreground-secondary" />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className={cn("text-[15px] font-semibold leading-5", f.duplicateOf && "text-muted-foreground")}>
          {f.title}
          {f.portion ? <Text className="font-normal text-muted-foreground">{`  ${f.portion}`}</Text> : null}
        </Text>
        <Text className={cn("text-sm leading-5 tabular-nums", f.duplicateOf && "text-muted-foreground line-through")}>{numbersOf(f)}</Text>
        <Text className={cn(CAPTION, "tabular-nums")}>{from ? `${time} · ${from}` : time}</Text>
        {!!f.duplicateOf && <RowLink label={tr("row.countToo")} onPress={() => onSeparate(true)} />}
        {f.separate && !f.duplicateOf && <RowLink label={tr("row.undo")} onPress={() => onSeparate(false)} />}
      </View>
      <View className="flex-row">
        <Press
          activeBg="bg-fill-hover"
          accessibilityRole="button"
          accessibilityLabel={isStarred ? `Unstar ${f.title}` : `Star ${f.title}`}
          onPress={() => {
            haptic.select();
            void toggleStarMeal({
              name: f.title,
              portion: f.portion ?? undefined,
              kcal: f.kcal,
              protein: f.protein ?? null,
              carbs: f.carbs ?? null,
              fat: f.fat ?? null,
              fiber: f.fiber ?? null,
              meal: f.meal && f.meal !== "UNKNOWN" ? f.meal : undefined,
            });
          }}
          className="size-11 items-center justify-center rounded-full"
        >
          <Star size={17} color={isStarred ? c.warning : c["muted-foreground"]} fill={isStarred ? c.warning : "none"} strokeWidth={1.85} />
        </Press>
        {mine && (
          <>
            <Press activeBg="bg-fill-hover" accessibilityRole="button" accessibilityLabel={tr("row.edit", { title: f.title })} onPress={() => push(foodHref({ edit: f.id }))} className="size-11 items-center justify-center rounded-full">
              <Icon icon={Pencil} size={17} tone="muted-foreground" />
            </Press>
            <Press activeBg="bg-fill-hover" accessibilityRole="button" accessibilityLabel={tr("row.delete", { title: f.title })} onPress={onDelete} className="size-11 items-center justify-center rounded-full">
              <Icon icon={Trash2} size={17} tone="muted-foreground" />
            </Press>
          </>
        )}
      </View>
    </View>
  );
}

function RowLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Press accessibilityRole="button" onPress={onPress} hitSlop={{ top: 12, bottom: 12, left: 4, right: 12 }} className="mt-1 self-start">
      <Text className="text-sm font-semibold leading-5 underline">{label}</Text>
    </Press>
  );
}

/** One period's daily averages: a flat tile on the card, calories big, the macros as a caption row, then the days logged. */
function AverageTile({ title, a }: { title: string; a: Averages }) {
  const { t: tr } = useTranslation("nutrition");
  const macros = [tr("numbers.protein", { value: show(a.protein, grams) }), tr("numbers.carbs", { value: show(a.carbs, grams) }), tr("numbers.fat", { value: show(a.fat, grams) })].join(" · ");
  const days = tr("averages.days", { days: a.days, span: a.span });
  return (
    <View accessible accessibilityLabel={`${title}: ${a.days === 0 ? tr("averages.none") : `${tr("numbers.kcal", { value: show(a.kcal, grouped) })}, ${macros}, ${days}`}`} className="min-w-0 flex-1 gap-2 rounded-xl bg-inset p-3">
      <Text className="text-[10px] font-bold uppercase leading-3 tracking-[0.1em] text-foreground-secondary">{title}</Text>
      {a.days === 0 ? (
        <Text className={CAPTION}>{tr("averages.none")}</Text>
      ) : (
        <>
          <Text className="font-numeric text-[30px] font-bold leading-9 tracking-[-0.01em] tabular-nums">
            {show(a.kcal, grouped)}
            <Text className="text-sm font-medium leading-5">{` ${tr("unit.kcal")}`}</Text>
          </Text>
          <Text className={cn(CAPTION, "tabular-nums")}>{macros}</Text>
          <Text className={cn(CAPTION, "tabular-nums")}>{days}</Text>
        </>
      )}
    </View>
  );
}

/** Any of the last seven days with calories in or out. */
const hasDays = (vm: NutritionVM) => vm.balance.days.some((d) => d.kcalIn !== null || d.kcalOut !== null);
/** The balance card has something to show: today's calories in or out, or a day of the last seven. */
const hasBalance = (vm: NutritionVM) => vm.balance.kcalIn.value !== null || vm.balance.kcalOut.value !== null || hasDays(vm);

/** Calories in vs. out: detailed 3-tile breakdown, burn split, 7-day visual chart, and daily history rows. */
function Balance({ vm }: { vm: NutritionVM }) {
  const { t } = useTranslation("nutrition");
  const [goalMode, setGoalMode] = useCalorieGoal();
  const { goal, kcalIn, kcalOut, activeKcal, restingKcal, net, avgNet7, days } = vm.balance;
  const calIn = kcalIn.value;
  const calOut = kcalOut.value;
  const remainingGoal = calIn !== null ? Math.round(goal - calIn) : null;
  const data = days.map((d) => ({ label: formatDay(d.day, { weekday: "short" }), kcalIn: d.kcalIn, zone: d.zone, kcalOut: d.kcalOut }));
  const legend = [
    ...(["under", "in", "over"] as const).map((z) => ({ key: z, label: t(`balance.${z}`), bg: DATA_COLORS[ZONE_TOKEN[z]].bg })),
    { key: "out", label: t("balance.out"), bg: "bg-foreground/30" },
  ];
  const weeklyKg = avgNet7 !== null ? Math.abs((avgNet7 * 7) / 7700).toFixed(2) : null;
  const netOnTarget = isNetOnTarget(net, goalMode);
  const avgOnTarget = isNetOnTarget(avgNet7, goalMode);
  return (
    <View className="gap-4">
      <Segmented
        label="Calorie goal"
        value={goalMode}
        onChange={(v) => setGoalMode(v as CalorieGoalMode)}
        options={(["cut", "maintain", "gain"] as const).map((m) => ({ value: m, label: CALORIE_GOAL_LABELS[m] }))}
      />
      <View className="flex-row gap-2">
        <View className="flex-1 items-center rounded-lg bg-inset py-2.5">
          <Text numberOfLines={1} className="text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">Consumed</Text>
          <Text numberOfLines={1} className="mt-0.5 font-numeric text-base font-bold tabular-nums text-foreground">
            {calIn !== null ? `${grouped(calIn)}` : "—"}
          </Text>
          <Text className="text-[10px] text-muted-foreground">kcal</Text>
        </View>
        <View className="flex-1 items-center rounded-lg bg-inset py-2.5">
          <Text numberOfLines={1} className="text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">Burned</Text>
          <Text numberOfLines={1} className="mt-0.5 font-numeric text-base font-bold tabular-nums text-foreground">
            {calOut !== null ? `${grouped(calOut)}` : "—"}
          </Text>
          <Text className="text-[10px] text-muted-foreground">kcal</Text>
        </View>
        <View className="flex-1 items-center rounded-lg bg-inset py-2.5">
          <Text numberOfLines={1} className="text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
            {net === null ? "Net" : net <= 0 ? "Deficit" : "Surplus"}
          </Text>
          <Text numberOfLines={1} className={cn("mt-0.5 font-numeric text-base font-bold tabular-nums", net === null ? "text-foreground" : netOnTarget ? "text-optimal-text" : "text-warning-text")}>
            {net !== null ? `${grouped(Math.abs(net))}` : "—"}
          </Text>
          <Text className="text-[10px] text-muted-foreground">kcal</Text>
        </View>
      </View>

      <View className="gap-1.5 rounded-lg bg-inset p-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-xs font-medium text-muted-foreground">Daily target</Text>
          <Text className="font-numeric text-xs font-semibold tabular-nums text-foreground">{grouped(goal)} kcal</Text>
        </View>
        {remainingGoal !== null && (
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-medium text-muted-foreground">{remainingGoal >= 0 ? "Remaining vs. goal" : "Over goal"}</Text>
            <Text className={cn("font-numeric text-xs font-semibold tabular-nums", remainingGoal >= 0 ? "text-optimal-text" : "text-warning-text")}>
              {grouped(Math.abs(remainingGoal))} kcal
            </Text>
          </View>
        )}
        {restingKcal !== null && activeKcal !== null && (
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-medium text-muted-foreground">Burn breakdown</Text>
            <Text className="font-numeric text-xs font-semibold tabular-nums text-foreground">
              {grouped(restingKcal)} resting · {grouped(activeKcal)} active
            </Text>
          </View>
        )}
        {avgNet7 !== null && (
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-medium text-muted-foreground">7-day avg net</Text>
            <Text className={cn("font-numeric text-xs font-semibold tabular-nums", avgOnTarget ? "text-optimal-text" : "text-warning-text")}>
              {avgNet7 <= 0 ? `-${grouped(Math.abs(avgNet7))}` : `+${grouped(avgNet7)}`} kcal/day (~{weeklyKg} kg/wk)
            </Text>
          </View>
        )}
      </View>

      {hasDays(vm) && <CalorieBalanceChart summary={t("balance.chartSummary", { goal: grouped(goal) })} data={data} goal={goal} goalLabel={t("balance.goalPill")} />}
      <View className="flex-row flex-wrap gap-x-4 gap-y-1">
        {legend.map((l) => (
          <View key={l.key} className="flex-row items-center gap-1.5">
            <View className={cn("size-2.5 rounded-sm", l.bg)} />
            <Text className={CAPTION}>{l.label}</Text>
          </View>
        ))}
      </View>

      {hasDays(vm) && (
        <View className="gap-1.5 border-t border-border pt-3">
          <Text className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">7-Day History</Text>
          {[...days].reverse().map((d) => {
            if (d.kcalIn === null && d.kcalOut === null) return null;
            const dayOnTarget = isNetOnTarget(d.net, goalMode);
            return (
              <View key={d.day} className="flex-row items-center justify-between py-1">
                <Text className="w-20 text-xs font-medium text-foreground">{formatDay(d.day, { weekday: "short", day: "numeric" })}</Text>
                <Text className="flex-1 text-right font-numeric text-xs tabular-nums text-muted-foreground">
                  {d.kcalIn !== null ? `${grouped(d.kcalIn)} in` : "—"} · {d.kcalOut !== null ? `${grouped(Math.round(d.kcalOut))} out` : "—"}
                </Text>
                <Text
                  className={cn(
                    "w-20 text-right font-numeric text-xs font-semibold tabular-nums",
                    d.net === null ? "text-muted-foreground" : dayOnTarget ? "text-optimal-text" : "text-warning-text",
                  )}
                >
                  {d.net === null ? "—" : d.net <= 0 ? `-${grouped(Math.abs(d.net))}` : `+${grouped(d.net)}`}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

type ChartKey = "protein" | "kcal" | "carbs" | "fat";

function History({ vm }: { vm: NutritionVM }) {
  const { t: tr } = useTranslation("nutrition");
  const [key, setKey] = useState<ChartKey>("protein");
  const target = vm.targets[key].value;
  const data = vm.history.map((h) => ({ label: h.day.slice(8), title: formatDay(h.day, DAY.short), value: h[key], highlight: h.day === vm.today }));
  const summary = key === "kcal" ? tr("history.summaryCalories") : key === "protein" ? tr("history.summaryProtein") : `Daily ${key}`;
  return (
    <View className="gap-3">
      <Segmented
        label={tr("history.chart")}
        fill
        value={key}
        onChange={setKey}
        options={[
          { value: "protein", label: tr("history.protein") },
          { value: "kcal", label: tr("history.calories") },
          { value: "carbs", label: "Carbs" },
          { value: "fat", label: "Fat" },
        ]}
      />
      {data.some((d) => d.value !== null) ? (
        <ColumnChart summary={summary} data={data} format={key === "kcal" ? "grouped" : "int"} unit={key === "kcal" ? "kcal" : "g"} tickEvery={7} reference={{ y: target, label: tr("history.target") }} />
      ) : (
        <EmptyState body={tr("history.empty")} />
      )}
    </View>
  );
}

export function NutritionScreen() {
  const { t } = useTranslation("nutrition");
  const [d, setDay] = useSelectedDay();
  const { today, firstDay } = useShellCalendar();
  const { custom, ready } = useNutritionTargets();
  const nutritionQuery = (day: string) => async (ctx: QueryCtx) => {
    if (!ready) return null;
    const [vm, impact, rows] = await Promise.all([getNutrition(ctx, custom, day), getNutritionImpact(ctx), loadDays(ctx, day, day)]);
    const water = rows.get(day)?.extra.water ?? null;
    return { vm, impact, water };
  };
  const { data: screenData, error, reload } = useScreen(
    nutritionQuery(d),
    ["nutrition", d, custom, ready],
    { keepPrevious: true, defer: true },
  );
  useEffect(() => {
    if (!ready || !today) return;
    const items = [addDays(d, -1), addDays(d, 1)]
      .filter((day) => day && day <= today && (!firstDay || day >= firstDay))
      .map((day) => ({ query: nutritionQuery(day), key: ["nutrition", day, custom, ready] as const }));
    return preloadWhenIdle(items, 200);
  }, [d, today, firstDay, custom, ready]);
  const vm = screenData?.vm;
  const impact: NutritionImpactVM | undefined = screenData?.impact;
  const water = screenData?.water ?? null;
  const [remove, setRemove] = useState<FoodItem | null>(null);
  const [removing, setRemoving] = useState(false);

  const onSwipe = (dir: -1 | 1) => {
    const next = stepDay(d, dir, today, firstDay);
    if (next !== d) setDay(next);
  };

  if (!vm)
    return error ? (
      <ErrorView detail title={t("title")} retry={reload} />
    ) : (
      <DetailShell
        title={t("title")}
        dateSwitcher={{ mode: "day", placement: "header", steppers: true }}
        loading
        hero={<Skeleton className="h-64 w-full rounded-2xl" />}
        primary={<Skeleton className="h-12 w-full rounded-full" />}
        secondary={[<Skeleton key="b" className="h-44 w-full rounded-2xl" />]}
      />
    );

  const confirmRemove = async () => {
    if (!remove) return;
    setRemoving(true);
    const r = await deleteLogEntry(actionCtx(), { id: remove.id }).catch(() => ({ ok: false as const, error: "" }));
    setRemoving(false);
    setRemove(null);
    if (!r.ok) return toast.error(t("screen.deleteFailed"));
    toast.success(t("screen.deleted"));
    dataChanged();
  };
  const separate = async (f: FoodItem, on: boolean) => {
    const r = await setFoodSeparate(actionCtx(), { id: f.id, ts: f.ts, separate: on }).catch(() => ({ ok: false as const, error: "" }));
    if (!r.ok) return toast.error(t("screen.changeFailed"));
    toast.success(on ? t("screen.nowCounts", { title: f.title }) : t("screen.rematched", { title: f.title }));
    dataChanged();
  };

  const dayParam = d === today ? undefined : d;
  const waterPct = water !== null ? Math.min(100, Math.round((water / 2500) * 100)) : 0;
  const fiberVal = vm.totals.fiber;
  const fiberPct = fiberVal !== null ? Math.min(100, Math.round((fiberVal / 30) * 100)) : 0;

  return (
    <>
      <DetailShell
        title={t("title")}
        dateSwitcher={{ mode: "day", placement: "header", steppers: true }}
        onSwipe={onSwipe}
        info={{ title: t("info.title"), body: t("info.body") }}
        hero={<Today vm={vm} day={d} />}
        primary={
          <View className="gap-6">
            <Button onPress={() => push(foodHref({ d: dayParam }))}>
              <Icon icon={Plus} size={18} tone="primary-foreground" />
              <Text className="text-[15px] font-bold uppercase tracking-[0.1em] text-primary-foreground">{t("screen.addFood")}</Text>
            </Button>
            <SectionShell variant="section" title={t("screen.todaysFood")}>
              {!vm.meals.length && !vm.unlisted ? (
                <EmptyState body={t("screen.emptyToday")} />
              ) : (
                <View className="gap-3">
                  {vm.meals.map((g) => (
                    <SectionShell
                      key={g.meal}
                      variant="card"
                      title={g.label}
                      info={false}
                      aside={`${grouped(g.kcal)} kcal`}
                      action={{ label: "+ Add", href: foodHref({ d: dayParam, meal: g.meal }) }}
                    >
                      {g.items.map((f, i) => (
                        <View key={f.id} className={i > 0 ? "border-t border-border" : undefined}>
                          <FoodRow f={f} timeZone={vm.timeZone} onDelete={() => setRemove(f)} onSeparate={(on) => void separate(f, on)} />
                        </View>
                      ))}
                      {g.overlap && <Text className={cn(CAPTION, "mt-2")}>{t("screen.overlap", { meal: g.label })}</Text>}
                    </SectionShell>
                  ))}
                  {vm.unlisted && (
                    <SectionShell variant="card" title={t("screen.unlistedTitle")} info={{ title: t("screen.unlistedTitle"), body: t("screen.unlistedNote") }}>
                      <Text className="text-sm leading-5 tabular-nums">
                        {[vm.unlisted.kcal !== null && t("numbers.kcal", { value: grouped(vm.unlisted.kcal) }), vm.unlisted.protein !== null && t("numbers.protein", { value: grams(vm.unlisted.protein) }), vm.unlisted.carbs !== null && t("numbers.carbs", { value: grams(vm.unlisted.carbs) }), vm.unlisted.fat !== null && t("numbers.fat", { value: grams(vm.unlisted.fat) })].filter(Boolean).join(" · ")}
                      </Text>
                    </SectionShell>
                  )}
                </View>
              )}
            </SectionShell>
            <SectionShell
              variant="card"
              title={water !== null && water > 0 ? "Hydration & Fiber" : "Fiber"}
              info={false}
              action={{ label: "+ Water", href: dayParam ? `/log?kind=water&d=${dayParam}` : "/log?kind=water" }}
            >
              <View className="gap-3">
                {water !== null && water > 0 && (
                  <View className="gap-1">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-xs font-medium text-muted-foreground">Water</Text>
                      <Text className="font-numeric text-xs font-semibold tabular-nums text-foreground">
                        {`${grouped(water)} / 2,500 ml`}
                      </Text>
                    </View>
                    <AnimatedBar pct={waterPct} barClassName="bg-brand" trackClassName="h-2 w-full bg-secondary" />
                  </View>
                )}
                <View className="gap-1">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-medium text-muted-foreground">Fiber</Text>
                    <Text className="font-numeric text-xs font-semibold tabular-nums text-foreground">
                      {fiberVal !== null ? `${grams(fiberVal)} / 30 g` : "0 / 30 g"}
                    </Text>
                  </View>
                  <AnimatedBar pct={fiberPct} barClassName="bg-optimal" trackClassName="h-2 w-full bg-secondary" />
                </View>
              </View>
            </SectionShell>
            {(() => {
              const allFoods = vm.meals.flatMap((g) => g.items);
              const micros = estimateMicronutrients(allFoods);
              const hasMeals = allFoods.some((f) => !f.duplicateOf);
              return (
                <SectionShell
                  variant="card"
                  title="Vitamins & Minerals"
                  aside={hasMeals ? "Estimated from meals" : undefined}
                  info={{ title: "Vitamins & Minerals", body: "Daily Vitamin C, Vitamin D, Iron, Calcium, Potassium, and Magnesium estimated from the meals you logged today against standard daily targets." }}
                >
                  {!hasMeals ? (
                    <Text className="text-xs leading-4 text-muted-foreground">Log meals today to see your estimated Vitamin C, Vitamin D, Iron, Calcium, Potassium, and Magnesium intake.</Text>
                  ) : (
                    <View className="gap-2.5">
                      {micros.map((m) => (
                        <View key={m.key} className="gap-1">
                          <View className="flex-row items-center justify-between">
                            <Text className="text-xs font-medium text-muted-foreground">{m.label}</Text>
                            <Text className="font-numeric text-xs font-semibold tabular-nums text-foreground">
                              {`${m.value} / ${grouped(m.target)} ${m.unit} (${m.pct}%)`}
                            </Text>
                          </View>
                          <AnimatedBar
                            pct={m.pct}
                            barClassName={m.pct >= 75 ? "bg-optimal" : m.pct >= 40 ? "bg-brand" : "bg-warning"}
                            trackClassName="h-1.5 w-full bg-secondary"
                          />
                        </View>
                      ))}
                    </View>
                  )}
                </SectionShell>
              );
            })()}
          </View>
        }
        secondary={[
          // With no food and no burn, no balance card.
          hasBalance(vm) && (
            <ScrollAnchor key="balance" id="balance">
              <SectionShell variant="card" title={t("balance.title")} info={{ title: t("balance.title"), body: t("balance.note") }}>
                <Balance vm={vm} />
              </SectionShell>
            </ScrollAnchor>
          ),
          // Each target's basis is in the card's (i), not under its row.
          // Edit opens Settings › Goals at the nutrition targets; each row says whether it is the person's own or Pulse's.
          <SectionShell key="targets" variant="card" title={t("screen.targets")} info={{ title: t("screen.targets"), body: TARGET_KEYS.map((k) => `${t(`target.${k}`)}: ${vm.targets[k].basis}`).join("\n\n") }} action={{ label: t("screen.editTargets"), href: "/settings?s=goals&section=nutrition" }}>
            {TARGET_KEYS.map((k) => (
              <KeyStatRow key={k} variant="row" label={t(`target.${k}`)} caption={t(vm.targets[k].custom ? "screen.yours" : "screen.suggested")} metric={metric(vm.targets[k].value)} unit={TARGET_LIMITS[k].unit} format={k === "kcal" ? "grouped" : "int"} direction="none" />
            ))}
          </SectionShell>,
          vm.month.days > 0 && (
            <SectionShell key="averages" variant="card" title={t("averages.title")} info={{ title: t("averages.title"), body: t("averages.body") }}>
              <View className="flex-row gap-3">
                <AverageTile title={t("averages.last7")} a={vm.week} />
                <AverageTile title={t("averages.last30")} a={vm.month} />
              </View>
            </SectionShell>
          ),
          impact && (
            <SectionShell key="nutrition-impact" variant="card" title="Nutrition Impact" info={{ title: "Nutrition Impact", body: "Compares days above vs. below your median intake against next-morning Recovery, HRV, RHR, and Sleep." }}>
              {impact.rows.length === 0 ? (
                <Text className={CAPTION}>
                  Log meals on {Math.max(1, impact.minDays - impact.loggedDays)} more day{impact.minDays - impact.loggedDays === 1 ? "" : "s"} ({impact.loggedDays}/{impact.minDays}) to unlock how your nutrition impacts Recovery, HRV, RHR & Sleep.
                </Text>
              ) : (
                <View className="gap-3">
                  {impact.rows.map((r, i) => {
                    const fmt = (v: number | null, unit: string) => (v === null ? "--" : `${v > 0 ? "+" : ""}${v}${unit}`);
                    return (
                      <View key={r.key} className={cn("gap-1", i > 0 && "border-t border-border pt-3")}>
                        <View className="flex-row items-baseline justify-between gap-2">
                          <Text numberOfLines={1} className="min-w-0 flex-1 text-sm font-semibold text-foreground">{r.label}</Text>
                          <Text numberOfLines={1} className={CAPTION}>Higher (≥{r.median}{r.unit}) vs lower · {r.days}d</Text>
                        </View>
                        <Text className="text-xs leading-5 text-foreground-secondary tabular-nums">
                          Recovery {fmt(r.recoveryDelta, "%")} · HRV {fmt(r.hrvDelta, "ms")} · RHR {fmt(r.rhrDelta, " bpm")} · Sleep {fmt(r.sleepDelta, "%")}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </SectionShell>
          ),
          <SectionShell key="history" variant="card" title={t("history.title")} info={{ title: t("history.title"), body: t("history.note") }}>
            <History vm={vm} />
          </SectionShell>,
        ].filter((x) => !!x)}
      />
      <ConfirmDialog
        open={remove !== null}
        title={t("screen.deleteTitle")}
        description={remove ? t("screen.deleteBody", { food: remove.title, numbers: numbersOf(remove) }) : ""}
        confirmLabel={t("screen.delete")}
        pendingLabel={t("screen.deleting")}
        pending={removing}
        onCancel={() => !removing && setRemove(null)}
        onConfirm={() => void confirmRemove()}
      />
    </>
  );
}
