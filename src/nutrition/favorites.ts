import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import type { Meal } from "@/queries/log";

export type StarredMeal = {
  id: string;
  name: string;
  portion?: string;
  kcal: number;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber?: number | null;
  meal?: Meal;
  starredAt: number;
};

export type StarMealInput = Omit<StarredMeal, "id" | "starredAt">;

const KEY = "pulse.nutrition.favorites.v1";

let cache: StarredMeal[] | null = null;
const listeners = new Set<(items: StarredMeal[]) => void>();

function notify(items: StarredMeal[]) {
  cache = items;
  for (const fn of listeners) fn(items);
}

export function mealKey(m: Pick<StarMealInput, "name" | "portion" | "kcal">): string {
  const n = m.name.trim().toLowerCase();
  const p = (m.portion ?? "").trim().toLowerCase();
  return `${n}|${p}|${Math.round(m.kcal)}`;
}

export async function getStarredMeals(): Promise<StarredMeal[]> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as StarredMeal[]) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    cache = list;
    return list;
  } catch {
    return [];
  }
}

async function save(items: StarredMeal[]): Promise<void> {
  notify(items);
  await AsyncStorage.setItem(KEY, JSON.stringify(items)).catch(() => {});
}

export async function toggleStarMeal(input: StarMealInput): Promise<{ starred: boolean; items: StarredMeal[] }> {
  const current = await getStarredMeals();
  const target = mealKey(input);
  const exists = current.some((it) => mealKey(it) === target);
  const next = exists
    ? current.filter((it) => mealKey(it) !== target)
    : [{ ...input, id: target, starredAt: Date.now() }, ...current].slice(0, 60);
  await save(next);
  return { starred: !exists, items: next };
}

export function useStarredMeals(): StarredMeal[] {
  const [items, setItems] = useState<StarredMeal[]>(() => cache ?? []);
  useEffect(() => {
    let live = true;
    listeners.add(setItems);
    void getStarredMeals().then((res) => {
      if (live) setItems(res);
    });
    return () => {
      live = false;
      listeners.delete(setItems);
    };
  }, []);
  return items;
}
