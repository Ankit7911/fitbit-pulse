import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { InteractionManager } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { i18n } from "@/i18n/config";
import type { QueryCtx } from "@/queries/ctx";
import { dataChanged, dataVersion, queryCtx, useDataVersion } from "@/state/app";
import { useScreenReady } from "../ui/shells/useScreenReady";
import { keepEqual } from "./keepEqual";

export { dataChanged, useDataVersion };

/** The query context, read as a load starts: the app state's Store, profile and sync state, and the clock. */
const ctxOf = async (): Promise<QueryCtx> => queryCtx();

type Entry = { data: unknown; version: number; at: number; lng: string };
const cache = new Map<string, Entry>();
const loading = new Map<string, { p: Promise<void>; version: number }>();
const cacheListeners = new Set<() => void>();

/** Today / rolling screens stay fresh for 5 minutes; historical days stay fresh for 60 minutes (or until dataChanged). */
const FRESH_MS = 5 * 60_000;
const HISTORICAL_FRESH_MS = 60 * 60_000;
const MAX_ENTRIES = 250;
const DISK_PREFIX = "pulse.screenCache.v1.";
const PERSIST_IDS = new Set(["home", "sleep", "strain", "recovery", "nutrition"]);

const subscribeCache = (l: () => void) => {
  cacheListeners.add(l);
  return () => cacheListeners.delete(l);
};

const emitCache = () => {
  for (const l of cacheListeners) l();
};

const sameLanguage = (e: Entry | undefined): e is Entry => !!e && e.lng === i18n.language;
const fresh = (e: Entry | undefined, ttl = FRESH_MS): e is Entry =>
  sameLanguage(e) && e.version === dataVersion() && Date.now() - e.at < ttl;

const shouldPersist = (key: ScreenKey) => PERSIST_IDS.has(key[0]);

function load(k: string, query: (ctx: QueryCtx) => Promise<unknown>, persist = false): Promise<void> {
  const started = dataVersion();
  const lng = i18n.language;
  const running = loading.get(k);
  if (running?.version === started) return running.p;
  const at = performance.now();
  const p: Promise<void> = ctxOf()
    .then(query)
    .then((data) => {
      if (__DEV__) console.info(`[screen] ${k} loaded ms=${Math.round(performance.now() - at)}`);
      const prev = cache.get(k);
      if (prev && prev.version > started && prev.lng === lng) return;
      const entry: Entry = { data: keepEqual(prev?.data, data), version: started, at: Date.now(), lng };
      cache.delete(k);
      cache.set(k, entry);
      if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
      emitCache();
      if (persist) {
        try {
          const json = JSON.stringify(entry);
          if (json.length < 400_000) {
            void AsyncStorage.setItem(`${DISK_PREFIX}${k}`, json).catch(() => {});
          }
        } catch {}
      }
    })
    .finally(() => loading.get(k)?.p === p && loading.delete(k));
  loading.set(k, { p, version: started });
  return p;
}

const cacheKey = (key: readonly unknown[]) => JSON.stringify(key);

/** Loads a screen's result ahead of its navigation, so the screen opens with content. A fresh result is kept. */
export function prefetch<T>(query: (ctx: QueryCtx) => Promise<T>, key: ScreenKey): Promise<void> {
  const k = cacheKey(key);
  const ttl = typeof key[1] === "string" ? HISTORICAL_FRESH_MS : FRESH_MS;
  return fresh(cache.get(k), ttl) ? Promise.resolve() : load(k, query, shouldPersist(key));
}

/** A screen one tap away: its query and key. */
export type Preload = { query: (ctx: QueryCtx) => Promise<unknown>; key: ScreenKey };

/** Loads each item's data, one item per idle moment of the JS thread, so a tap or a scroll never waits on them. Returns a cancel. */
export function preloadWhenIdle(items: Preload[], delayMs = 150): () => void {
  let cancelled = false;
  let idle: number | undefined;
  const next = (i: number) => {
    if (cancelled || i >= items.length) return;
    idle = requestIdleCallback(() => {
      const { query, key } = items[i];
      prefetch(query, key)
        .catch(() => {})
        .finally(() => next(i + 1));
    });
  };
  const timer = setTimeout(() => next(0), delayMs);
  return () => {
    cancelled = true;
    clearTimeout(timer);
    if (idle !== undefined) cancelIdleCallback(idle);
  };
}

/** A screen's id, then the parameters its query depends on. The id keeps two screens with the same parameters apart. */
export type ScreenKey = readonly [string, ...unknown[]];

export type ScreenState<T> = { data?: T; error?: Error; loading: boolean; reload: () => void };

export type UseScreenOptions = {
  /** Show the result as soon as it is read, without waiting for the opening transition to end. */
  eager?: boolean;
  /** Keep showing the previous key's data while a new key loads, preventing skeleton flashes on day swipes. */
  keepPrevious?: boolean;
  /** Wait for current animations/interactions to finish before running a cold SQLite query. */
  defer?: boolean;
  /** Custom freshness TTL in ms (defaults to 5m, or 60m when key[1] is a date string). */
  ttlMs?: number;
};

/**
 * Cached screen query hook with in-memory LRU, optional AsyncStorage persistence, and smooth day-swipe support.
 */
export function useScreen<T>(query: (ctx: QueryCtx) => Promise<T>, key: ScreenKey, opts?: UseScreenOptions): ScreenState<T> {
  const k = cacheKey(key);
  const persist = shouldPersist(key);
  const ttl = opts?.ttlMs ?? (typeof key[1] === "string" ? HISTORICAL_FRESH_MS : FRESH_MS);
  const ready = useScreenReady();
  const v = useDataVersion(ready);
  const entry = useSyncExternalStore(subscribeCache, () => cache.get(k));

  const [settled, setSettled] = useState(() => !!opts?.eager || cache.has(k));
  if (!settled && ready && entry) setSettled(true);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<{ k: string; error: Error }>();
  const lastShownRef = useRef<T | undefined>(undefined);

  const reload = useCallback(() => {
    const e = cache.get(k);
    if (e) e.at = 0;
    setTick((t) => t + 1);
  }, [k]);

  useEffect(() => {
    if (fresh(cache.get(k), ttl)) return;
    let live = true;
    let interactionHandle: { cancel: () => void } | null = null;

    const run = () => {
      if (!live) return;
      load(k, query, persist).catch((e: unknown) => live && setError({ k, error: e instanceof Error ? e : new Error(String(e)) }));
    };

    const start = () => {
      if (opts?.defer && !cache.has(k)) {
        interactionHandle = InteractionManager.runAfterInteractions(run);
      } else {
        run();
      }
    };

    if (persist && !cache.has(k)) {
      AsyncStorage.getItem(`${DISK_PREFIX}${k}`)
        .then((raw) => {
          if (!live || !raw || cache.has(k)) return;
          const parsed = JSON.parse(raw) as Entry;
          if (parsed && sameLanguage(parsed) && Date.now() - parsed.at < 24 * 60 * 60_000) {
            cache.set(k, { ...parsed, version: dataVersion() });
            emitCache();
          }
        })
        .catch(() => {})
        .finally(start);
    } else {
      start();
    }

    return () => {
      live = false;
      interactionHandle?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, v, ready, tick, ttl, persist]);

  const current = sameLanguage(entry) && settled ? (entry.data as T) : undefined;
  if (current !== undefined) lastShownRef.current = current;
  const shown = current ?? (opts?.keepPrevious ? lastShownRef.current : undefined);

  return { data: shown, error: error?.k === k ? error.error : undefined, loading: !fresh(entry, ttl), reload };
}
