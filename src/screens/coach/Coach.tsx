import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, Image, ScrollView, Share, TextInput, View } from "react-native";
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { DURATION, EASE } from "@/ui/motion";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { useChat } from "@ai-sdk/react";
import type { CoachActivity } from "@/coach/activity";
import type { UIMessage } from "ai";
import { Activity, ArrowUp, Camera, Check, ChevronRight, Dumbbell, Mic, Moon, NotebookPen, Pencil, Plus, RefreshCw, RotateCcw, Share2, Square, Star, X, type LucideIcon } from "lucide-react-native";
import type { CoachSuggestion as CoreSuggestion } from "@/core/algorithms/coachSuggestions";
import { plainText } from "@/coach/chats";
import { failureText } from "@/coach/failure";
import { i18n } from "@/i18n/config";
import { deviceModel, deviceTransport, useLastCaptured } from "@/coach/session";
import { clearCaptured, forgetMemories } from "@/coach/storage";
import { commitMoodLog, detectMoodLog, formatMoodSummary, type PendingMoodLog } from "@/coach/logging";
import { estimateFood, type FoodEstimate } from "@/nutrition/estimate";
import { mealKey, toggleStarMeal, useStarredMeals, type StarredMeal } from "@/nutrition/favorites";
import { takeMealPhoto } from "@/nutrition/photo";
import { logFoods } from "@/actions/log";
import type { Meal } from "@/queries/log";
import { mealAt } from "@/screens/log/form";
import { actionCtx, dataChanged } from "@/state/app";
import { checkPostMealNutritionNudge } from "@/background/nutritionNudge";
import { EcgMark } from "@/ui/brand";
import { cn } from "@/ui/cn";
import { Gradient } from "@/ui/Gradient";
import { haptic } from "@/ui/haptics";
import { Icon } from "@/ui/Icon";
import { useKeyboardInset } from "@/ui/keyboard";
import { Press } from "@/ui/Press";
import { Text } from "@/ui/Text";
import { toast } from "@/ui/Toast";
import { useTheme } from "@/ui/theme";
import { Evidence } from "./Evidence";
import { Prose } from "./Prose";
import { push } from "@/ui/navigate";

type Part = UIMessage["parts"][number];

type CoachSuggestion = { key: CoreSuggestion["key"]; text: string };
const SUGGESTION_ICONS: Record<CoachSuggestion["key"], LucideIcon> = { brief: Activity, recovery: Activity, training: Dumbbell, hrv: Activity, sleep: Moon, strain: Dumbbell, sync: RefreshCw };

/** The tools with a progress line (`coach:running.<tool>`); any other tool reads the default. */
const RUNNING = ["get_day", "get_sleep", "get_activity", "get_trend", "get_activities", "get_journal_impacts", "get_health", "get_report", "get_profile"];

/** The composer's least gap to the screen's bottom edge, and its gap above the keyboard. */
const COMPOSER_GAP = 12;

/** The sentence for a stream token or a pre-stream `Error(code)` (see coach/failure.ts). */
const errorText = (e: Error) => failureText(e.message);

export function CoachMark({ size }: { size: number }) {
  const { c } = useTheme();
  return (
    <View accessibilityElementsHidden className="overflow-hidden rounded-full p-px" style={{ width: size, height: size }}>
      <Gradient from={c["insight-from"]} to={c["insight-to"]} angle="xy" />
      <View className="flex-1 items-center justify-center rounded-full bg-background">
        <EcgMark height={Math.round(size * 0.34)} tone="foreground" />
      </View>
    </View>
  );
}

/** A caption with a coach-blue dot: tool progress, "Thinking…", a tool that failed. */
function Caption({ live, children }: { live?: boolean; children: string }) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!live) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(withTiming(0.35, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [live, pulse]);
  const dotStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <View className="min-h-6 flex-row items-center gap-2" accessibilityLiveRegion={live ? "polite" : "none"}>
      <Animated.View style={live ? dotStyle : undefined} className="size-1.5 rounded-full bg-coach" />
      <Text className="text-[13px] leading-[18px] text-muted-foreground">{children}</Text>
    </View>
  );
}

function PartView({ part }: { part: Part }) {
  const { t } = useTranslation("coach");
  if (part.type === "text") return part.text.trim() ? <Prose text={part.text} /> : null;
  if (!part.type.startsWith("tool-")) return null;
  const name = part.type.slice(5);
  const tool = part as Part & { state: string; output?: unknown };
  if (tool.state === "output-error") return <Caption>{t("chat.toolFailed")}</Caption>;
  if (tool.state !== "output-available") return <Caption live>{RUNNING.includes(name) ? i18n.t(`coach:running.${name}` as "coach:running.get_day") : t("running.default")}</Caption>;
  return <Evidence name={name} output={tool.output} />;
}

function IconAction({ label, icon, onPress, disabled }: { label: string; icon: LucideIcon; onPress: () => void; disabled?: boolean }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} activeScale={0.96} className={cn("size-10 items-center justify-center rounded-xl opacity-65", disabled && "opacity-30")}>
      <Icon icon={icon} size={15} strokeWidth={1.75} tone="foreground-secondary" />
    </Press>
  );
}

function Pill({ label, onPress, disabled, primary, icon }: { label: string; onPress: () => void; disabled?: boolean; primary?: boolean; icon?: ReactNode }) {
  return (
    <Press accessibilityRole="button" onPress={onPress} disabled={disabled} className={cn("h-10 flex-row items-center gap-1.5 rounded-full px-4", primary ? "bg-primary" : "bg-secondary", disabled && "opacity-45")}>
      {icon}
      <Text className={cn("text-[13px] font-semibold", primary ? "text-primary-foreground" : "text-foreground")}>{label}</Text>
    </Press>
  );
}

function UserMessage({ m, busy, onEdit }: { m: UIMessage; busy: boolean; onEdit: (text: string) => void }) {
  const { t } = useTranslation("coach");
  const { c } = useTheme();
  const text = m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
  const [draft, setDraft] = useState<string | null>(null);
  if (draft !== null)
    return (
      <View className="ml-8 gap-2">
        <TextInput
          autoFocus
          multiline
          value={draft}
          onChangeText={setDraft}
          maxLength={2000}
          accessibilityLabel={t("chat.editLabel")}
          cursorColor={c.coach}
          className="max-h-60 min-h-11 rounded-2xl bg-secondary px-4 py-3 text-[15px] leading-6 text-foreground"
        />
        <View className="flex-row justify-end gap-2">
          <Pill label={t("actions.cancel", { ns: "common" })} onPress={() => setDraft(null)} />
          <Pill
            label={t("chat.saveAndSend")}
            primary
            disabled={busy || !draft.trim()}
            onPress={() => {
              const edited = draft.trim();
              setDraft(null);
              if (edited !== text.trim()) onEdit(edited);
            }}
          />
        </View>
      </View>
    );
  return (
    <View className="items-end pl-8">
      <Text selectable className="max-w-full rounded-2xl bg-secondary px-4 py-3 text-[15px] leading-6 text-foreground">
        {text}
      </Text>
      <Press accessibilityRole="button" accessibilityLabel={t("chat.editMessage")} disabled={busy} onPress={() => setDraft(text)} activeScale={0.96} className={cn("min-h-10 min-w-10 items-center justify-center px-2", busy && "opacity-30")}>
        <Text className="text-xs leading-4 text-muted-foreground">{t("chat.editMessage")}</Text>
      </Press>
    </View>
  );
}

function AssistantMessage({ m, done, onRegenerate }: { m: UIMessage; done: boolean; onRegenerate?: () => void }) {
  const { t } = useTranslation("coach");
  const text = plainText(m);
  return (
    <View className="min-w-0 gap-3">
      {m.parts.map((p, i) => (
        <PartView key={i} part={p} />
      ))}
      {done && (!!text || onRegenerate) && (
        <View className="flex-row gap-1">
          {!!text && <IconAction label={t("chat.shareAnswer")} icon={Share2} onPress={() => void Share.share({ message: text }).catch(() => {})} />}
          {onRegenerate && <IconAction label={t("chat.regenerate")} icon={RotateCcw} onPress={onRegenerate} />}
        </View>
      )}
    </View>
  );
}

/** What the coach just remembered from this chat: the fact, how many more came with it, Undo and a dismiss. */
function Remembered({ text, more, onUndo, onDismiss }: { text: string; more: number; onUndo: () => void; onDismiss: () => void }) {
  const { t } = useTranslation("coach");
  return (
    <View accessibilityLiveRegion="polite" className="mb-1.5 flex-row items-center gap-1 rounded-xl bg-secondary py-1 pl-3 pr-1">
      <Icon icon={NotebookPen} size={14} tone="coach-text" />
      <Text numberOfLines={2} className="flex-1 px-1.5 py-1 text-[13px] leading-[18px] text-foreground-secondary">
        {t("chat.remembered", { text }) + (more > 0 ? t("chat.rememberedMore", { count: more }) : "")}
      </Text>
      <Press accessibilityRole="button" accessibilityLabel={t("chat.rememberedLabel", { text })} onPress={onUndo} activeScale={0.96} className="min-h-10 justify-center rounded-lg px-2.5">
        <Text className="text-[13px] font-semibold text-coach-text">{t("chat.undo")}</Text>
      </Press>
      <Press accessibilityRole="button" accessibilityLabel={t("actions.close", { ns: "common" })} onPress={onDismiss} activeScale={0.96} className="size-10 items-center justify-center rounded-lg">
        <Icon icon={X} size={15} tone="muted-foreground" />
      </Press>
    </View>
  );
}

function Empty({ providerLabel, suggestions, today, onAsk }: { providerLabel: string; suggestions: CoachSuggestion[]; today: string; onAsk: (text: string) => void }) {
  const { t } = useTranslation("coach");
  return (
    <View className="flex-1 items-center justify-center py-8">
      <CoachMark size={48} />
      <Text accessibilityRole="header" className="mt-5 text-center text-[22px] font-bold leading-7">
        {t("chat.emptyTitle")}
      </Text>
      <Text className="mt-2 max-w-[360px] text-center text-[15px] leading-[22px] text-foreground-secondary">
        {t("chat.emptyBody", { provider: providerLabel })}
      </Text>
      <View className="mt-8 w-full gap-2">
        {suggestions.map((s) => (
          <Press key={s.key} accessibilityRole="button" onPress={() => onAsk(s.text)} className="min-h-14 flex-row items-center gap-3 rounded-2xl border border-border px-4 py-3">
            <Icon icon={SUGGESTION_ICONS[s.key]} size={20} tone="coach-text" />
            <Text className="flex-1 text-[15px] leading-5 text-foreground">{s.text}</Text>
            <Icon icon={ChevronRight} size={16} tone="muted-foreground" />
          </Press>
        ))}
      </View>
      <Press accessibilityRole="button" onPress={() => push(`/checkin?d=${today}`)} className="mt-3 h-10 flex-row items-center gap-2 rounded-full px-4">
        <Icon icon={NotebookPen} size={16} tone="foreground-secondary" />
        <Text className="text-[14px] font-medium text-foreground-secondary">{t("chat.checkIn")}</Text>
      </Press>
    </View>
  );
}

export type CoachProps = {
  id: string;
  initial: UIMessage[];
  /** Fills the composer without sending (`?q=`). */
  prefill: string;
  /** Sends `prefill` at once (`?brief=1`, `?send=1`). */
  auto: boolean;
  activity?: CoachActivity;
  providerLabel: string;
  suggestions: CoachSuggestion[];
  today: string;
  /** After the first answer of a new chat: the screen records the chat's id (`/coach?c=`). */
  onSaved: (id: string) => void;
};

export function Coach({ id, initial, prefill, auto, activity, providerLabel, suggestions, today, onSaved }: CoachProps) {
  const { t } = useTranslation("coach");
  const { c } = useTheme();
  const bottom = Math.max(useSafeAreaInsets().bottom, COMPOSER_GAP);
  const { ref: keyboardRef, onLayout: measureKeyboard, inset: keyboardInset } = useKeyboardInset();
  const [input, setInput] = useState(prefill);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const [transport] = useState(deviceTransport);
  const { messages, sendMessage, regenerate, status, stop } = useChat({
    id,
    messages: initial,
    transport,
    throttle: 50,
    onError: (e) => setError(errorText(e)),
    onFinish: ({ message }) => {
      const words = plainText(message);
      if (words) AccessibilityInfo.announceForAccessibility(words);
      if (initial.length === 0 || activity) onSaved(id);
    },
  });
  const busy = status === "submitted" || status === "streaming";
  useEffect(() => {
    requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
  }, [messages.length, status]);

  const inputRef = useRef<TextInput>(null);
  const [pendingMood, setPendingMood] = useState<PendingMoodLog | null>(null);
  const [pendingFood, setPendingFood] = useState<{ label: string; portion?: string; via: "photo" | "text"; meal: Meal; estimate?: FoodEstimate } | null>(null);
  const [editingFood, setEditingFood] = useState(false);
  const [editName, setEditName] = useState("");
  const [editKcal, setEditKcal] = useState("");
  const [editProtein, setEditProtein] = useState("");
  const [editCarbs, setEditCarbs] = useState("");
  const [editFat, setEditFat] = useState("");
  const [estimatingFood, setEstimatingFood] = useState(false);
  const [showLogMenu, setShowLogMenu] = useState(false);
  const [showStarred, setShowStarred] = useState(false);
  const starredMeals = useStarredMeals();
  const [pendingPhoto, setPendingPhoto] = useState<{ base64: string; mediaType: string } | null>(null);
  const [photoCaption, setPhotoCaption] = useState("");
  const [listening, setListening] = useState(false);
  const speechBaseRef = useRef("");

  useSpeechRecognitionEvent("result", (event) => {
    const transcript = event.results[0]?.transcript?.trim();
    if (!transcript) return;
    setInput(speechBaseRef.current ? `${speechBaseRef.current} ${transcript}` : transcript);
  });

  useSpeechRecognitionEvent("end", () => {
    setListening(false);
  });

  useSpeechRecognitionEvent("error", () => {
    setListening(false);
  });

  const toggleMic = async () => {
    haptic.select();
    if (listening) {
      ExpoSpeechRecognitionModule.stop();
      setListening(false);
      return;
    }
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) {
      toast.error("Microphone permission is needed for voice input.");
      return;
    }
    speechBaseRef.current = input.trim();
    setListening(true);
    ExpoSpeechRecognitionModule.start({ lang: "en-US", interimResults: true });
  };

  const defaultMeal = (): Meal => {
    const now = new Date();
    return mealAt(`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);
  };

  const syncEditFields = (label: string, est?: FoodEstimate) => {
    setEditName(label);
    setEditKcal(est ? String(est.totals.kcal) : "");
    setEditProtein(est ? String(est.totals.protein) : "");
    setEditCarbs(est ? String(est.totals.carbs) : "");
    setEditFat(est ? String(est.totals.fat) : "");
  };

  const runFoodEstimate = async (label: string, via: "photo" | "text", inputArg: Parameters<typeof estimateFood>[1], mealOverride?: Meal) => {
    const meal = mealOverride ?? defaultMeal();
    setEstimatingFood(true);
    setEditingFood(false);
    setPendingFood({ label, via, meal });
    syncEditFields(label);
    try {
      const coach = await deviceModel();
      if (!coach) return;
      const res = await estimateFood(coach.model, inputArg);
      if (res.ok && res.estimate.foods.length > 0) {
        const names = res.estimate.foods.map((f) => f.name).join(", ");
        const portion = res.estimate.foods.map((f) => f.portion).filter(Boolean).join(", ");
        setPendingFood({ label: names, portion: portion || undefined, via, meal, estimate: res.estimate });
        syncEditFields(names, res.estimate);
      }
    } catch {
      // Keep card open so user can Edit manually or tap Log
    } finally {
      setEstimatingFood(false);
    }
  };

  const snapMeal = async () => {
    if (estimatingFood) return;
    setShowLogMenu(false);
    const shot = await takeMealPhoto();
    if (!shot.ok) {
      if (shot.reason === "denied") toast.error("Camera permission is needed to snap a meal.");
      return;
    }
    setPendingPhoto(shot.photo);
    setPhotoCaption("");
  };

  const savePendingFood = async () => {
    if (!pendingFood) return;
    const est = pendingFood.estimate;
    const numOr = (s: string, fallback: number) => {
      const n = Number(s);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
    };
    const items =
      editingFood || !est || est.foods.length === 0
        ? [
            {
              name: (editName.trim() || pendingFood.label).slice(0, 80),
              portion: pendingFood.portion || undefined,
              kcal: numOr(editKcal, est?.totals.kcal ?? 0),
              protein: numOr(editProtein, est?.totals.protein ?? 0),
              carbs: numOr(editCarbs, est?.totals.carbs ?? 0),
              fat: numOr(editFat, est?.totals.fat ?? 0),
              fiber: est?.totals.fiber ?? 0,
            },
          ]
        : est.foods.map((f) => ({
            name: f.name,
            portion: f.portion || undefined,
            kcal: f.kcal,
            protein: f.protein,
            carbs: f.carbs,
            fat: f.fat,
            fiber: f.fiber,
          }));
    if (items[0]!.kcal <= 0 && !est) {
      setEditingFood(true);
      toast.success("Enter calories or tap Recalculate");
      return;
    }
    const r = await logFoods(actionCtx(), {
      meal: pendingFood.meal,
      via: pendingFood.via,
      items,
    }).catch(() => ({ ok: false as const }));
    setPendingFood(null);
    setEditingFood(false);
    if (!r.ok) {
      toast.error("Could not save meal — check values or try again.");
      return;
    }
    const totalKcal = items.reduce((s, i) => s + i.kcal, 0);
    dataChanged();
    const ctx = actionCtx();
    void checkPostMealNutritionNudge(ctx.store, ctx.timeZone);
    toast.success(`Logged ${totalKcal} kcal (${items.map((i) => i.name).join(", ")})`);
  };

  const quickLogStarred = async (s: StarredMeal) => {
    haptic.tap();
    const meal = s.meal ?? defaultMeal();
    const r = await logFoods(actionCtx(), {
      meal,
      via: "manual",
      items: [
        {
          name: s.name,
          portion: s.portion,
          kcal: s.kcal,
          protein: s.protein,
          carbs: s.carbs,
          fat: s.fat,
          fiber: s.fiber,
        },
      ],
    }).catch(() => ({ ok: false as const }));
    if (!r.ok) {
      toast.error("Could not log starred meal.");
      return;
    }
    setShowStarred(false);
    setShowLogMenu(false);
    dataChanged();
    const ctx = actionCtx();
    void checkPostMealNutritionNudge(ctx.store, ctx.timeZone);
    toast.success(`Logged ${Math.round(s.kcal)} kcal (${s.name})`);
  };

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setError(null);
    setInput("");
    setShowLogMenu(false);
    const isConfirm = /^(log(\s+it)?|save(\s+it)?|yes|yep|yeah|ok|okay|confirm|done)\.?$/i.test(t);
    if (isConfirm && pendingFood) {
      void savePendingFood();
      return;
    }
    if (isConfirm && pendingMood) {
      const current = pendingMood;
      setPendingMood(null);
      void commitMoodLog(current).then(() => toast.success(`Mood logged: ${formatMoodSummary(current)}`));
      return;
    }
    const mood = detectMoodLog(t, today);
    if (mood) setPendingMood(mood);
    void sendMessage({ text: t, ...(activity && { metadata: { activity } }) });
  };
  // An at-once question (`?brief=1`, `?send=1`) is asked once.
  const asked = useRef(false);
  useEffect(() => {
    if (!auto || asked.current) return;
    asked.current = true;
    send(prefill);
  });
  const again = (messageId?: string) => {
    if (busy) return;
    setError(null);
    void regenerate(messageId ? { messageId } : undefined);
  };
  const lastAnswer = messages.at(-1)?.role === "assistant" ? messages.at(-1)!.id : null;
  // The capture notice is global (session.ts); only this chat's own shows here.
  const captured = useLastCaptured();
  const notice = captured?.chatId === id ? captured : null;

  return (
    // The keyboard lifts the chat and the composer by however much of the screen it covers (src/ui/keyboard.ts).
    <View ref={keyboardRef} onLayout={measureKeyboard} style={{ flex: 1, paddingBottom: keyboardInset }}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" className="flex-1" contentContainerClassName="grow px-4 pb-6 pt-2">
        {messages.length === 0 ? (
          <Empty providerLabel={providerLabel} suggestions={suggestions} today={today} onAsk={send} />
        ) : (
          <View accessibilityLabel={t("chat.chatLabel")} className="mt-2 gap-6">
            {messages.map((m, i) =>
              m.role === "user" ? (
                <UserMessage key={m.id} m={m} busy={busy} onEdit={(text) => !busy && (setError(null), void sendMessage({ text, messageId: m.id, metadata: m.metadata }))} />
              ) : (
                <AssistantMessage key={m.id} m={m} done={!busy || i < messages.length - 1} onRegenerate={!busy && m.id === lastAnswer ? () => again(m.id) : undefined} />
              ),
            )}
            {status === "submitted" && (
              <Caption live>{t("chat.thinking")}</Caption>
            )}
          </View>
        )}
        {!!error && (
          <View accessibilityRole="alert" className="mt-6 flex-row items-center gap-3 rounded-xl border border-recovery-red/25 bg-recovery-red/12 py-2 pl-4 pr-2">
            <Text className="flex-1 py-1 text-[14px] leading-5 text-foreground">{error}</Text>
            <Pill label={t("chat.retry")} disabled={busy} onPress={() => again()} icon={<Icon icon={RotateCcw} size={16} />} />
          </View>
        )}
      </ScrollView>
      {/* The composer: a rounded field with Send (or Stop while answering), over the safe area. */}
      <View className="shrink-0 px-4 pt-2" style={{ paddingBottom: keyboardInset ? COMPOSER_GAP : bottom }}>
        {!!notice && (
          <Remembered
            text={notice.text}
            more={notice.ids.length - 1}
            onUndo={() => {
              // A failed Undo keeps the bar (the facts are still remembered) and says so.
              forgetMemories(notice.ids).then(clearCaptured, () => toast.error(t("memory.deleteFailed")));
            }}
            onDismiss={clearCaptured}
          />
        )}
        {pendingMood && (
          <View className="mb-2 flex-row items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2.5">
            <View className="min-w-0 flex-1">
              <Text className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Log Mood</Text>
              <Text numberOfLines={1} className="text-sm font-semibold text-foreground">{formatMoodSummary(pendingMood)}</Text>
            </View>
            <Press
              activeScale={0.95}
              accessibilityRole="button"
              accessibilityLabel="Save mood log"
              onPress={() => {
                haptic.tap();
                const current = pendingMood;
                setPendingMood(null);
                void commitMoodLog(current).then(() => toast.success(`Mood logged: ${formatMoodSummary(current)}`));
              }}
              className="flex-row items-center gap-1 rounded-lg px-3 py-1.5"
              style={{ backgroundColor: c["answer-yes"] }}
            >
              <Icon icon={Check} size={14} tone="on-color" />
              <Text className="text-xs font-bold uppercase tracking-[0.06em]" style={{ color: c["on-color"] }}>Save</Text>
            </Press>
            <Press activeScale={0.9} accessibilityRole="button" accessibilityLabel="Dismiss mood log" onPress={() => setPendingMood(null)} className="p-1">
              <Icon icon={X} size={16} tone="muted-foreground" />
            </Press>
          </View>
        )}
        {pendingFood && (
          <View className="mb-2 gap-3 rounded-2xl border border-border bg-card p-3.5">
            <View className="flex-row items-start justify-between gap-2">
              <View className="min-w-0 flex-1">
                <Text className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  {estimatingFood ? "ESTIMATING NUTRITION…" : "NUTRITION INFO"}
                </Text>
                <Text numberOfLines={2} className="mt-0.5 text-lg font-bold leading-6 text-foreground">
                  {pendingFood.label}
                </Text>
                {!!pendingFood.portion && (
                  <Text numberOfLines={1} className="text-xs text-muted-foreground">
                    Est. {pendingFood.portion}
                  </Text>
                )}
              </View>
              <View className="flex-row items-center gap-2">
                {pendingFood.estimate && (
                  <View className="flex-row items-baseline gap-1">
                    <Text className="font-numeric text-2xl font-bold text-foreground tabular-nums">
                      {editingFood && editKcal ? editKcal : pendingFood.estimate.totals.kcal}
                    </Text>
                    <Text className="text-xs font-medium text-muted-foreground">kcal</Text>
                  </View>
                )}
                <Press activeScale={0.9} accessibilityRole="button" accessibilityLabel="Dismiss food log" onPress={() => { setPendingFood(null); setEditingFood(false); }} className="p-1">
                  <Icon icon={X} size={16} tone="muted-foreground" />
                </Press>
              </View>
            </View>

            {pendingFood.estimate && !editingFood && (
              <View className="flex-row gap-2">
                {[
                  { label: "PROTEIN", val: `${pendingFood.estimate.totals.protein}g` },
                  { label: "CARBS", val: `${pendingFood.estimate.totals.carbs}g` },
                  { label: "FATS", val: `${pendingFood.estimate.totals.fat}g` },
                ].map((m) => (
                  <View key={m.label} className="flex-1 items-center rounded-xl bg-secondary py-2">
                    <Text className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{m.label}</Text>
                    <Text className="mt-0.5 font-numeric text-sm font-bold text-foreground tabular-nums">{m.val}</Text>
                  </View>
                ))}
              </View>
            )}

            {editingFood && (
              <View className="gap-2 rounded-xl bg-secondary/60 p-2.5">
                <View className="flex-row items-center gap-2">
                  <TextInput
                    value={editName}
                    onChangeText={setEditName}
                    placeholder="Food name"
                    placeholderTextColor={c["muted-foreground"]}
                    className="flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground"
                  />
                  <Press
                    activeScale={0.95}
                    accessibilityRole="button"
                    onPress={() => {
                      const q = editName.trim();
                      if (q) void runFoodEstimate(q, "text", { text: q }, pendingFood.meal);
                    }}
                    className="rounded-lg bg-primary px-2.5 py-2"
                  >
                    <Text className="text-[11px] font-bold uppercase tracking-[0.06em] text-primary-foreground">Recalc</Text>
                  </Press>
                </View>
                <View className="flex-row gap-1.5">
                  {[
                    { label: "kcal", val: editKcal, set: setEditKcal },
                    { label: "Pro (g)", val: editProtein, set: setEditProtein },
                    { label: "Carb (g)", val: editCarbs, set: setEditCarbs },
                    { label: "Fat (g)", val: editFat, set: setEditFat },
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
                const active = pendingFood.meal === mKey;
                const label = mKey.charAt(0) + mKey.slice(1).toLowerCase();
                return (
                  <Press
                    key={mKey}
                    activeScale={0.96}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      haptic.select();
                      setPendingFood((prev) => (prev ? { ...prev, meal: mKey } : prev));
                    }}
                    className="flex-1 items-center rounded-lg py-1.5"
                    style={{ backgroundColor: active ? c.foreground : c["fill-pressed"] }}
                  >
                    <Text className="text-[11px] font-semibold" style={{ color: active ? c.background : c["muted-foreground"] }}>
                      {label}
                    </Text>
                  </Press>
                );
              })}
            </View>

            {pendingFood.estimate?.note && !editingFood && (
              <Text numberOfLines={2} className="text-center text-xs italic text-muted-foreground">
                &ldquo;{pendingFood.estimate.note}&rdquo;
              </Text>
            )}

            <View className="flex-row gap-2">
              <Press
                activeScale={0.96}
                accessibilityRole="button"
                accessibilityLabel="Star this meal"
                onPress={() => {
                  haptic.select();
                  const name = editName.trim() || pendingFood.label;
                  const kcal = Math.round(Number(editKcal) || pendingFood.estimate?.totals.kcal || 0);
                  const protein = Number.isFinite(Number(editProtein)) ? Number(editProtein) : pendingFood.estimate?.totals.protein ?? null;
                  const carbs = Number.isFinite(Number(editCarbs)) ? Number(editCarbs) : pendingFood.estimate?.totals.carbs ?? null;
                  const fat = Number.isFinite(Number(editFat)) ? Number(editFat) : pendingFood.estimate?.totals.fat ?? null;
                  void toggleStarMeal({
                    name,
                    portion: pendingFood.portion,
                    kcal,
                    protein,
                    carbs,
                    fat,
                    meal: pendingFood.meal,
                  }).then(({ starred }) => {
                    toast.success(starred ? `Starred ${name}` : `Removed ${name} from starred`);
                  });
                }}
                className="items-center justify-center rounded-xl bg-secondary px-3 py-2.5"
              >
                {(() => {
                  const name = editName.trim() || pendingFood.label;
                  const kcal = Math.round(Number(editKcal) || pendingFood.estimate?.totals.kcal || 0);
                  const isStarred = starredMeals.some((s) => mealKey(s) === mealKey({ name, portion: pendingFood.portion, kcal }));
                  return <Star size={15} color={isStarred ? c.warning : c["secondary-foreground"]} fill={isStarred ? c.warning : "none"} strokeWidth={1.9} />;
                })()}
              </Press>
              <Press
                activeScale={0.96}
                accessibilityRole="button"
                accessibilityLabel="Edit food details"
                onPress={() => {
                  haptic.select();
                  setEditingFood((v) => !v);
                }}
                className="flex-row items-center justify-center gap-1.5 rounded-xl bg-secondary px-4 py-2.5"
              >
                <Icon icon={Pencil} size={14} tone="secondary-foreground" />
                <Text className="text-xs font-bold uppercase tracking-[0.06em] text-secondary-foreground">
                  {editingFood ? "Done" : "Edit"}
                </Text>
              </Press>
              <Press
                activeScale={0.96}
                accessibilityRole="button"
                accessibilityLabel="Log this Meal"
                onPress={() => {
                  haptic.tap();
                  void savePendingFood();
                }}
                className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5"
              >
                <Icon icon={Check} size={15} tone="primary-foreground" />
                <Text className="text-xs font-bold uppercase tracking-[0.06em] text-primary-foreground">
                  Log this Meal
                </Text>
              </Press>
            </View>
          </View>
        )}
        {pendingPhoto && (
          <View className="mb-2 flex-row items-center gap-2.5 rounded-2xl border border-border bg-card p-2.5">
            <Image
              source={{ uri: `data:${pendingPhoto.mediaType};base64,${pendingPhoto.base64}` }}
              className="size-12 rounded-xl bg-secondary"
            />
            <TextInput
              value={photoCaption}
              onChangeText={setPhotoCaption}
              placeholder="Add portion or dish details (optional)..."
              placeholderTextColor={c["muted-foreground"]}
              className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
            <Press
              activeScale={0.95}
              accessibilityRole="button"
              accessibilityLabel="Estimate meal"
              onPress={() => {
                haptic.tap();
                const photo = pendingPhoto;
                const cap = photoCaption.trim();
                setPendingPhoto(null);
                setPhotoCaption("");
                void runFoodEstimate(cap || "Meal photo", "photo", { image: photo, caption: cap || undefined });
              }}
              className="rounded-xl bg-primary px-3 py-2"
            >
              <Text className="text-xs font-bold text-primary-foreground">Estimate</Text>
            </Press>
            <Press
              activeScale={0.9}
              accessibilityRole="button"
              accessibilityLabel="Cancel photo"
              onPress={() => {
                setPendingPhoto(null);
                setPhotoCaption("");
              }}
              className="p-1"
            >
              <Icon icon={X} size={16} tone="muted-foreground" />
            </Press>
          </View>
        )}
        {showStarred && (
          <Animated.View entering={FadeIn.duration(DURATION.fast)} className="mb-2 gap-2 rounded-2xl border border-border bg-card p-3">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-1.5">
                <Star size={14} color={c.warning} fill={c.warning} />
                <Text className="text-xs font-bold uppercase tracking-[0.06em] text-foreground">Starred Meals</Text>
              </View>
              <Press activeScale={0.9} accessibilityRole="button" accessibilityLabel="Close starred meals" onPress={() => setShowStarred(false)} className="p-1">
                <Icon icon={X} size={15} tone="muted-foreground" />
              </Press>
            </View>
            {starredMeals.length === 0 ? (
              <Text className="text-xs text-muted-foreground">No starred meals yet. Tap the star icon on any meal in Nutrition history or chat to save it here.</Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {starredMeals.map((s) => (
                  <Press
                    key={s.id}
                    activeScale={0.96}
                    accessibilityRole="button"
                    accessibilityLabel={`Quick log ${s.name}`}
                    onPress={() => void quickLogStarred(s)}
                    className="max-w-[180px] gap-0.5 rounded-xl border border-border bg-background px-3 py-2"
                  >
                    <Text numberOfLines={1} className="text-xs font-semibold text-foreground">{s.name}</Text>
                    <Text numberOfLines={1} className="font-numeric text-[11px] text-muted-foreground">
                      {`${Math.round(s.kcal)} kcal${s.protein ? ` · ${Math.round(s.protein)}g P` : ""}`}
                    </Text>
                  </Press>
                ))}
              </ScrollView>
            )}
          </Animated.View>
        )}
        {showLogMenu && (
          <Animated.View entering={FadeIn.duration(DURATION.fast)} className="mb-2 flex-row gap-2">
            <Press activeScale={0.96} accessibilityRole="button" onPress={() => { haptic.select(); setShowLogMenu(false); setShowStarred((v) => !v); }} className="flex-1 flex-row items-center justify-center gap-1 rounded-xl border border-border bg-card py-2.5">
              <Star size={12} color={c.warning} fill={c.warning} />
              <Text numberOfLines={1} className="text-xs font-semibold text-foreground">Starred</Text>
            </Press>
            <Press activeScale={0.96} accessibilityRole="button" onPress={() => void snapMeal()} className="flex-1 items-center rounded-xl border border-border bg-card py-2.5">
              <Text numberOfLines={1} className="text-xs font-semibold text-foreground">Snap</Text>
            </Press>
            <Press activeScale={0.96} accessibilityRole="button" onPress={() => { haptic.tap(); setShowLogMenu(false); push("/nutrition"); }} className="flex-1 items-center rounded-xl border border-border bg-card py-2.5">
              <Text numberOfLines={1} className="text-xs font-semibold text-foreground">Nutrition</Text>
            </Press>
            <Press activeScale={0.96} accessibilityRole="button" onPress={() => { haptic.tap(); setShowLogMenu(false); setInput("Today my mood is "); inputRef.current?.focus(); }} className="flex-1 items-center rounded-xl border border-border bg-card py-2.5">
              <Text numberOfLines={1} className="text-xs font-semibold text-foreground">Mood</Text>
            </Press>
            <Press activeScale={0.96} accessibilityRole="button" onPress={() => { haptic.tap(); setShowLogMenu(false); push(`/checkin?d=${today}`); }} className="flex-1 items-center rounded-xl border border-border bg-card py-2.5">
              <Text numberOfLines={1} className="text-xs font-semibold text-foreground">Journal</Text>
            </Press>
          </Animated.View>
        )}
        <View className="flex-row items-end gap-1 rounded-[28px] border border-border bg-card p-1.5">
          <Press
            activeScale={0.94}
            accessibilityRole="button"
            accessibilityLabel="Quick log menu"
            onPress={() => {
              haptic.select();
              setShowLogMenu((v) => !v);
            }}
            className="size-10 items-center justify-center rounded-full bg-secondary"
          >
            <Animated.View style={{ transform: [{ rotate: showLogMenu ? "45deg" : "0deg" }] }}>
              <Icon icon={Plus} size={18} />
            </Animated.View>
          </Press>
          <Press
            activeScale={0.94}
            accessibilityRole="button"
            accessibilityLabel="Snap meal photo"
            onPress={() => void snapMeal()}
            className="size-10 items-center justify-center rounded-full bg-secondary"
          >
            <Icon icon={Camera} size={17} />
          </Press>
          <Press
            activeScale={0.94}
            accessibilityRole="button"
            accessibilityLabel={listening ? "Stop voice input" : "Voice dictate meal or mood"}
            onPress={() => void toggleMic()}
            className={cn("size-10 items-center justify-center rounded-full", listening ? "bg-primary" : "bg-secondary")}
          >
            <Icon icon={listening ? Square : Mic} size={listening ? 13 : 17} tone={listening ? "primary-foreground" : undefined} />
          </Press>
          <TextInput
            ref={inputRef}
            value={input}
            onChangeText={setInput}
            multiline
            maxLength={2000}
            placeholder={t("chat.placeholder")}
            placeholderTextColor={c["muted-foreground"]}
            accessibilityLabel={t("chat.askLabel")}
            submitBehavior="submit"
            returnKeyType="send"
            onSubmitEditing={() => send(input)}
            cursorColor={c.coach}
            className="max-h-40 min-h-10 min-w-0 flex-1 py-2 pl-1.5 text-[16px] leading-6 text-foreground"
          />
          {busy ? (
            <Press accessibilityRole="button" accessibilityLabel={t("chat.stop")} onPress={() => void stop()} className="size-10 items-center justify-center rounded-full bg-secondary">
              <Icon icon={Square} size={14} />
            </Press>
          ) : (
            <Press accessibilityRole="button" accessibilityLabel={t("chat.send")} disabled={!input.trim()} onPress={() => send(input)} className={cn("size-10 items-center justify-center rounded-full bg-primary", !input.trim() && "opacity-40")}>
              <Icon icon={ArrowUp} size={18} tone="primary-foreground" strokeWidth={2.25} />
            </Press>
          )}
        </View>
      </View>
    </View>
  );
}
