import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

export type CalorieGoalMode = "cut" | "maintain" | "gain";

const KEY = "pulse.nutrition.calorieGoalMode";
const listeners = new Set<(mode: CalorieGoalMode) => void>();
let cached: CalorieGoalMode = "cut";

export async function getCalorieGoal(): Promise<CalorieGoalMode> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw === "cut" || raw === "maintain" || raw === "gain") cached = raw;
  } catch {}
  return cached;
}

export async function setCalorieGoal(mode: CalorieGoalMode): Promise<void> {
  cached = mode;
  for (const fn of listeners) fn(mode);
  await AsyncStorage.setItem(KEY, mode).catch(() => {});
}

export function useCalorieGoal(): [CalorieGoalMode, (mode: CalorieGoalMode) => void] {
  const [mode, setMode] = useState<CalorieGoalMode>(cached);
  useEffect(() => {
    let live = true;
    listeners.add(setMode);
    void getCalorieGoal().then((m) => {
      if (live) setMode(m);
    });
    return () => {
      live = false;
      listeners.delete(setMode);
    };
  }, []);
  const update = useCallback((m: CalorieGoalMode) => {
    void setCalorieGoal(m);
  }, []);
  return [mode, update];
}

export function isNetOnTarget(net: number | null, mode: CalorieGoalMode): boolean {
  if (net === null) return false;
  if (mode === "cut") return net <= 50;
  if (mode === "maintain") return Math.abs(net) <= 200;
  return net >= 0 && net <= 500;
}

export const CALORIE_GOAL_LABELS: Record<CalorieGoalMode, string> = {
  cut: "Deficit",
  maintain: "Maintain",
  gain: "Surplus",
};
