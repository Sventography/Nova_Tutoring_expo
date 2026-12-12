// app/context/IslandContext.tsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DeviceEventEmitter } from "react-native";

import { supabase, SUPABASE_URL } from "../lib/supabase";
import { batchProfileRead } from "../_lib/profileReadBatch";
import { usesAuthoritativeIslandProgress, readAuthoritativeIslandProgress, isCurrentIslandLoad } from "../_lib/islandProgressAuthority";
import { useUser } from "./UserContext";
import type { CompanionActivityKey } from "../_lib/commonCompanionFriendship";

export type IslandMilestone = {
  id: string;
  level: number;
  title: string;
  shortTitle: string;
  description: string;
  icon: string;
};

export const ISLAND_MILESTONES: IslandMilestone[] = [
  /*
   * CENTRAL ISLAND
   *
   * The original island fills completely before any new land grows outward.
   * Locked names are hidden by the Island screen, but the IDs remain stable
   * so future quests, companions, and interactions can target each location.
   */
  {
    id: "study_grove",
    level: 1,
    title: "Study Grove",
    shortTitle: "Grove",
    description:
      "The first living patch of every Nova Island.",
    icon: "leaf-outline",
  },
  {
    id: "starlight_garden",
    level: 2,
    title: "Starlight Garden",
    shortTitle: "Garden",
    description:
      "A glowing garden that brightens as you keep learning.",
    icon: "flower-outline",
  },
  {
    id: "nova_library",
    level: 3,
    title: "Nova Library",
    shortTitle: "Library",
    description:
      "A luminous home for lessons, flashcards, and collections.",
    icon: "library-outline",
  },
  {
    id: "whisperwind_mill",
    level: 4,
    title: "Whisperwind Mill",
    shortTitle: "Windmill",
    description:
      "Its enchanted sails gather learning energy from the sky.",
    icon: "sync-circle-outline",
  },
  {
    id: "learning_falls",
    level: 5,
    title: "Learning Falls",
    shortTitle: "Waterfall",
    description:
      "A luminous waterfall powered by steady learning XP.",
    icon: "water-outline",
  },
  {
    id: "moonwell",
    level: 6,
    title: "Moonwell",
    shortTitle: "Well",
    description:
      "A wishing well whose water reflects distant constellations.",
    icon: "sparkles-outline",
  },
  {
    id: "sky_observatory",
    level: 7,
    title: "Sky Observatory",
    shortTitle: "Observatory",
    description:
      "A tower for goals, statistics, and discoveries among the stars.",
    icon: "planet-outline",
  },
  {
    id: "companion_habitat",
    level: 10,
    title: "Companion Habitat",
    shortTitle: "Habitat",
    description:
      "A living home where bonded companions can eventually roam.",
    icon: "paw-outline",
  },

  /*
   * OUTER REALMS
   *
   * These landmarks and their landmasses do not exist visually until the
   * required level is reached.
   */
  {
    id: "castle_reach",
    level: 12,
    title: "Castle Reach",
    shortTitle: "Castle",
    description:
      "A fortified dream-castle protected by a luminous moat and bridge.",
    icon: "business-outline",
  },
  {
    id: "starport_dock",
    level: 15,
    title: "Starport Dock",
    shortTitle: "Starport",
    description:
      "A sky-facing dock where a Nova spacecraft rests between journeys.",
    icon: "rocket-outline",
  },
  {
    id: "crystal_wilds",
    level: 18,
    title: "Crystal Wilds",
    shortTitle: "Crystals",
    description:
      "An untamed floating wilderness filled with singing crystals.",
    icon: "diamond-outline",
  },
  {
    id: "moon_temple",
    level: 21,
    title: "Moon Temple",
    shortTitle: "Temple",
    description:
      "A quiet celestial sanctuary built around an ancient moon gate.",
    icon: "moon-outline",
  },
];

type XpSource = "quiz" | "brainteasers" | "ask" | "login" | "other";

export const COMPANION_ACTIVITY_EVENT =
  "companion:activity";

export const ISLAND_ALIVE_SIGNAL_PREFIX =
  "@nova/islandAliveSignal.v1:";

function companionActivityForXpSource(
  source: XpSource
): CompanionActivityKey | null {
  if (source === "quiz") return "quiz";
  if (source === "brainteasers") {
    return "brainteasers";
  }
  if (source === "ask") return "ask";
  if (source === "login") {
    return "daily_login";
  }

  return null;
}

type TodayBreakdown = {
  date: string;
  quiz: number;
  brainteasers: number;
  ask: number;
  login: number;
  other: number;
};

type ProgressSnapshot = {
  xp: number;
  level: number;
  today: TodayBreakdown;
};

type StoredState = ProgressSnapshot & {
  version: 2;
  lastGain: number;
  lastGainReason: string;
  lastGainAt: number | null;
};

type IslandContextValue = {
  xp: number;
  level: number;
  islandXp: number;
  islandLevel: number;
  xpToNext: number;
  progress: number;
  islandStage: string;
  nextUnlock: IslandMilestone | null;

  collapsed: boolean;
  positionY: number;
  loading: boolean;
  ready: boolean;

  lastGain: number;
  lastGainReason: string;
  lastGainAt: number | null;
  lastGainToken: number;

  todayFromQuiz: number;
  todayFromBrainteasers: number;
  todayFromAsk: number;
  todayFromLogin: number;
  todayFromOther: number;
  totalToday: number;

  addIslandXp: (
    delta: number,
    reason?: string,
    meta?: Record<string, any>
  ) => Promise<void>;
  setCollapsed: (next: boolean) => Promise<void>;
  setPositionY: (y: number) => Promise<void>;
  refreshIsland: () => Promise<void>;
  grantDailyLoginXpIfNeeded: () => Promise<boolean>;
};

const IslandContext = createContext<IslandContextValue | undefined>(undefined);

const STATE_PREFIX = "@island/state.v2";
const LEGACY_STATE_KEY = "@island/state.v1";
const POS_KEY = "@island/xpbar/posY.v1";
const COLLAPSED_KEY = "@island/xpbar/collapsed.v1";
const DAILY_XP_KEY = "@island/daily_login_xp_date.v2";

export function xpForNextLevel(level: number): number {
  const safe = Math.max(1, Math.floor(Number(level) || 1));
  return 150 + (safe - 1) * 50;
}

function dateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function emptyToday(): TodayBreakdown {
  return {
    date: dateKey(),
    quiz: 0,
    brainteasers: 0,
    ask: 0,
    login: 0,
    other: 0,
  };
}

function normalizeToday(value?: Partial<TodayBreakdown> | null): TodayBreakdown {
  if (!value || value.date !== dateKey()) return emptyToday();

  return {
    date: dateKey(),
    quiz: Math.max(0, Number(value.quiz) || 0),
    brainteasers: Math.max(0, Number(value.brainteasers) || 0),
    ask: Math.max(0, Number(value.ask) || 0),
    login: Math.max(0, Number(value.login) || 0),
    other: Math.max(0, Number(value.other) || 0),
  };
}

function safeXp(value: unknown): number {
  const parsed = Math.floor(Number(value));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function safeLevel(value: unknown): number {
  const parsed = Math.floor(Number(value));
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

function sourceForReason(reason?: string): XpSource {
  const value = String(reason || "").toLowerCase().replace(/[\s-]+/g, "_");

  if (value.includes("quiz")) return "quiz";
  if (
    value.includes("brainteaser") ||
    value.includes("brain_teaser") ||
    value.includes("riddle")
  ) {
    return "brainteasers";
  }
  if (value === "ask" || value.includes("ask_nova")) return "ask";
  if (value.includes("login")) return "login";
  return "other";
}

function prettyReason(source: XpSource, reason?: string): string {
  if (source === "quiz") return "Quiz";
  if (source === "brainteasers") return "Brainteaser";
  if (source === "ask") return "Ask Nova";
  if (source === "login") return "Daily login";

  const raw = String(reason || "").trim();
  if (!raw) return "Learning activity";

  return raw
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function stageForLevel(level: number): string {
  if (level >= 21) return "Celestial Dominion";
  if (level >= 18) return "Crystal Frontier";
  if (level >= 15) return "Starfaring Haven";
  if (level >= 12) return "Enchanted Realm";
  if (level >= 8) return "Starlit Sanctuary";
  if (level >= 5) return "Cascading Campus";
  if (level >= 2) return "Sprouting Haven";
  return "Seedling Isle";
}

function storageKey(userId: string | null): string {
  return `${STATE_PREFIX}:${userId || "guest"}`;
}

function isProgressAhead(
  candidate: Pick<ProgressSnapshot, "xp" | "level">,
  baseline: Pick<ProgressSnapshot, "xp" | "level">
): boolean {
  if (candidate.level !== baseline.level) {
    return candidate.level > baseline.level;
  }

  return candidate.xp > baseline.xp;
}

function storedState(
  snapshot: ProgressSnapshot,
  gain: { amount: number; reason: string; at: number | null }
): StoredState {
  return {
    version: 2,
    xp: safeXp(snapshot.xp),
    level: safeLevel(snapshot.level),
    today: normalizeToday(snapshot.today),
    lastGain: safeXp(gain.amount),
    lastGainReason: gain.reason,
    lastGainAt: gain.at,
  };
}

export function IslandProvider({ children }: { children: ReactNode }) {
  const { supabaseUserId } = (useUser() || {}) as any;
  const userId = supabaseUserId ? String(supabaseUserId) : null;
  const authoritative = usesAuthoritativeIslandProgress(SUPABASE_URL, userId);
  const ownerRef = useRef<string | null>(userId);
  const loadEpochRef = useRef(0);
  const loadedEpochRef = useRef<number | null>(null);
  const ownerEpochRef = useRef(0);

  const [xp, setXp] = useState(0);
  const [level, setLevel] = useState(1);
  const [today, setToday] = useState<TodayBreakdown>(() => emptyToday());

  const [collapsed, setCollapsedState] = useState(false);
  const [positionY, setPositionYState] = useState(140);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);

  const [lastGain, setLastGain] = useState(0);
  const [lastGainReason, setLastGainReason] = useState("");
  const [lastGainAt, setLastGainAt] = useState<number | null>(null);
  const [lastGainToken, setLastGainToken] = useState(0);

  const progressRef = useRef<ProgressSnapshot>({
    xp: 0,
    level: 1,
    today: emptyToday(),
  });

  const gainRef = useRef({
    amount: 0,
    reason: "",
    at: null as number | null,
  });

  /*
   * React effects can briefly call the daily-login function more than once
   * while providers finish hydrating. Sharing one in-flight promise prevents
   * duplicate reads and duplicate rewards.
   */
  const dailyLoginGrantRef =
    useRef<Promise<boolean> | null>(null);

  useLayoutEffect(() => {
    if (ownerRef.current !== userId) {
      ownerRef.current = userId;
      ownerEpochRef.current += 1;
      loadEpochRef.current += 1;
      dailyLoginGrantRef.current = null;
      const snapshot = { xp: 0, level: 1, today: emptyToday() };
      const gain = { amount: 0, reason: "", at: null };
      progressRef.current = snapshot;
      gainRef.current = gain;
      setXp(0);
      setLevel(1);
      setToday(snapshot.today);
      setLastGain(0);
      setLastGainReason("");
      setLastGainAt(null);
      setLastGainToken(0);
      setReady(false);
      setLoading(true);
    }
    return () => { loadEpochRef.current += 1; ownerEpochRef.current += 1; };
  }, [userId]);

  const xpToNext = xpForNextLevel(level);
  const progress = Math.max(0, Math.min(1, xp / xpToNext));
  const islandStage = stageForLevel(level);
  const nextUnlock =
    ISLAND_MILESTONES.find((milestone) => milestone.level > level) ?? null;

  const totalToday =
    today.quiz + today.brainteasers + today.ask + today.login + today.other;

  useEffect(() => {
    void (async () => {
      try {
        const [position, collapsedValue] = await Promise.all([
          AsyncStorage.getItem(POS_KEY),
          AsyncStorage.getItem(COLLAPSED_KEY),
        ]);

        if (position) {
          const parsed = Number(position);
          if (Number.isFinite(parsed)) setPositionYState(parsed);
        }

        setCollapsedState(collapsedValue === "true");
      } catch {
        // UI preferences are non-critical.
      }
    })();
  }, []);

  const persistLocal = useCallback(
    async (
      snapshot: ProgressSnapshot,
      gain = gainRef.current
    ) => {
      if (authoritative || ownerRef.current !== userId) return;
      try {
        await AsyncStorage.setItem(
          storageKey(userId),
          JSON.stringify(storedState(snapshot, gain))
        );
      } catch (error) {
        console.warn("[IslandContext] local save error", error);
      }
    },
    [userId, authoritative]
  );

  const persistRemote = useCallback(
    async (nextXp: number, nextLevel: number) => {
      if (!userId || authoritative || ownerRef.current !== userId) return;

      try {
        const { error } = await supabase
          .from("profiles")
          .update({
            island_xp: nextXp,
            island_level: nextLevel,
          })
          .eq("id", userId);

        if (error) {
          console.warn("[IslandContext] Supabase save error", error);
        }
      } catch (error) {
        console.warn("[IslandContext] Supabase save exception", error);
      }
    },
    [userId, authoritative]
  );

  const refreshIsland = useCallback(async () => {
    if (ownerRef.current !== userId) return;
    const epoch = ++loadEpochRef.current;
    const current = () => isCurrentIslandLoad(userId, epoch, ownerRef.current, loadEpochRef.current);
    let loaded = false;
    setLoading(true);
    setReady(false);

    try {
      if (authoritative) {
        // No account cache reads or writes: old snapshots remain available for
        // reconciliation, never for unlocking or promoting server progress.
        // This shares the live profile row with other startup readers.
        const { data, error } = await batchProfileRead(userId, "island_xp,island_level", select =>
          supabase.from("profiles").select(select).eq("id", userId).maybeSingle());
        if (!current()) return;
        if (error) throw error;
        const remote = readAuthoritativeIslandProgress(data);
        if (!remote) throw new Error("Island progress not verified");
        const snapshot = { ...remote, today: emptyToday() };
        const gain = { amount: 0, reason: "", at: null };
        progressRef.current = snapshot;
        gainRef.current = gain;
        setXp(snapshot.xp);
        setLevel(snapshot.level);
        setToday(snapshot.today);
        setLastGain(0);
        setLastGainReason("");
        setLastGainAt(null);
        loaded = true;
        return;
      }

      let local: StoredState | null = null;
      const raw = await AsyncStorage.getItem(storageKey(userId));

      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredState>;
        local = storedState(
          {
            xp: safeXp(parsed.xp),
            level: safeLevel(parsed.level),
            today: normalizeToday(parsed.today),
          },
          {
            amount: safeXp(parsed.lastGain),
            reason: String(parsed.lastGainReason || ""),
            at:
              typeof parsed.lastGainAt === "number"
                ? parsed.lastGainAt
                : null,
          }
        );
      } else if (!userId) {
        const legacyRaw = await AsyncStorage.getItem(LEGACY_STATE_KEY);
        if (legacyRaw) {
          const legacy = JSON.parse(legacyRaw);
          local = storedState(
            {
              xp: safeXp(legacy?.xp),
              level: safeLevel(legacy?.level),
              today: emptyToday(),
            },
            { amount: 0, reason: "", at: null }
          );
        }
      }

      local =
        local ??
        storedState(
          { xp: 0, level: 1, today: emptyToday() },
          { amount: 0, reason: "", at: null }
        );

      let nextXp = local.xp;
      let nextLevel = local.level;
      let shouldSyncLocalProgressToRemote = false;

      if (userId) {
        const { data, error } = await batchProfileRead(userId, "island_xp,island_level", select =>
          supabase.from("profiles").select(select).eq("id", userId).maybeSingle());

        if (!error && data) {
          const remoteProgress = {
            xp: safeXp(data.island_xp),
            level: safeLevel(data.island_level),
          };

          const localProgress = {
            xp: local.xp,
            level: local.level,
          };

          /*
           * Keep whichever snapshot is farther ahead. This prevents a newer
           * local reward—such as the daily-login grant—from being erased when
           * Supabase is briefly stale or a prior remote write was delayed.
           */
          if (isProgressAhead(remoteProgress, localProgress)) {
            nextXp = remoteProgress.xp;
            nextLevel = remoteProgress.level;
          } else {
            nextXp = localProgress.xp;
            nextLevel = localProgress.level;

            shouldSyncLocalProgressToRemote =
              isProgressAhead(localProgress, remoteProgress);
          }
        } else if (error) {
          console.warn("[IslandContext] Supabase load error", error);
        }
      }

      const snapshot: ProgressSnapshot = {
        xp: nextXp,
        level: nextLevel,
        today: normalizeToday(local.today),
      };

      const gain = {
        amount: local.lastGain,
        reason: local.lastGainReason,
        at: local.lastGainAt,
      };

      if (!current()) return;
      const previousLevel = progressRef.current.level;
      progressRef.current = snapshot;
      if (snapshot.level > previousLevel) {
        DeviceEventEmitter.emit(COMPANION_ACTIVITY_EVENT, {
          activity: "island_level_up",
          summary: "The island reached a new level.",
          award: false,
        });
      }
      gainRef.current = gain;

      setXp(snapshot.xp);
      setLevel(snapshot.level);
      setToday(snapshot.today);
      setLastGain(gain.amount);
      setLastGainReason(gain.reason);
      setLastGainAt(gain.at);

      await persistLocal(snapshot, gain);

      loaded = true;
      if (current() && shouldSyncLocalProgressToRemote) {
        await persistRemote(
          snapshot.xp,
          snapshot.level
        );
      }
    } catch (error) {
      console.warn("[IslandContext] refresh error", error);
    } finally {
      if (current()) {
        setLoading(false);
        loadedEpochRef.current = loaded ? epoch : null;
        setReady(loaded);
      }
    }
  }, [
    persistLocal,
    persistRemote,
    userId,
    authoritative,
  ]);

  useEffect(() => {
    void refreshIsland();
  }, [refreshIsland]);

  const addIslandXp = useCallback<IslandContextValue["addIslandXp"]>(
    async (delta, reason, _meta) => {
      if (ownerRef.current !== userId) throw new Error("Island account changed");
      if (authoritative) throw new Error("Registered Island XP requires a verified server operation");
      if (loadedEpochRef.current !== loadEpochRef.current) {
        throw new Error("Load your saved Island progress before adding XP.");
      }
      const amount = Math.floor(Number(delta));
      if (!Number.isFinite(amount) || amount <= 0) return;

      const source = sourceForReason(reason);
      const current = progressRef.current;
      const currentToday = normalizeToday(current.today);

      const nextToday: TodayBreakdown = {
        ...currentToday,
        [source]: currentToday[source] + amount,
      };

      let nextXp = current.xp + amount;
      let nextLevel = current.level;
      let needed = xpForNextLevel(nextLevel);

      while (nextXp >= needed) {
        nextXp -= needed;
        nextLevel += 1;
        needed = xpForNextLevel(nextLevel);
      }

      const snapshot: ProgressSnapshot = {
        xp: nextXp,
        level: nextLevel,
        today: nextToday,
      };

      const gain = {
        amount,
        reason: prettyReason(source, reason),
        at: Date.now(),
      };

      progressRef.current = snapshot;
      gainRef.current = gain;

      setXp(nextXp);
      setLevel(nextLevel);
      setToday(nextToday);
      setLastGain(amount);
      setLastGainReason(gain.reason);
      setLastGainAt(gain.at);
      setLastGainToken((token) => token + 1);

      const companionActivity =
        companionActivityForXpSource(source);

      if (companionActivity) {
        DeviceEventEmitter.emit(
          COMPANION_ACTIVITY_EVENT,
          {
            activity: companionActivity,
            amount,
            reason: gain.reason,
            islandLevel: nextLevel,
          }
        );
      }

      if (nextLevel > current.level) {
        DeviceEventEmitter.emit(
          COMPANION_ACTIVITY_EVENT,
          {
            activity: "island_level_up",
            previousLevel: current.level,
            islandLevel: nextLevel,
          }
        );
      }

      const aliveSignalPromise =
        source === "login"
          ? Promise.resolve()
          : AsyncStorage.setItem(
              `${ISLAND_ALIVE_SIGNAL_PREFIX}${userId || "guest"}`,
              JSON.stringify({
                at: gain.at,
                source,
                amount,
                reason: gain.reason,
                islandLevel: nextLevel,
              })
            );

      await Promise.allSettled([
        persistLocal(snapshot, gain),
        persistRemote(nextXp, nextLevel),
        aliveSignalPromise,
      ]);
    },
    [persistLocal, persistRemote, userId, authoritative]
  );

  const grantDailyLoginXpIfNeeded =
    useCallback(async (): Promise<boolean> => {
      /*
       * Never award against the temporary pre-hydration snapshot. The caller
       * also waits for ready, but this guard protects every future call site.
       */
      if (!ready || authoritative || ownerRef.current !== userId) {
        return false;
      }

      // Daily-login rewards belong only to authenticated accounts.
      if (!userId) {
        return false;
      }

      if (dailyLoginGrantRef.current) {
        return dailyLoginGrantRef.current;
      }

      const ownerEpoch = ownerEpochRef.current;
      const currentOwner = () => ownerRef.current === userId && ownerEpochRef.current === ownerEpoch;
      const task = (async (): Promise<boolean> => {
        try {
          const todayKey = dateKey();
          const key =
            `${DAILY_XP_KEY}:${userId || "guest"}`;
          const lastDate =
            await AsyncStorage.getItem(key);
          if (!currentOwner()) return false;

          const currentToday =
            normalizeToday(
              progressRef.current.today
            );

          /*
           * Older builds could write today's date and then lose the XP when
           * hydration finished. Treat the reward as complete only when both
           * the date marker and today's login breakdown confirm the grant.
           */
          if (
            lastDate === todayKey &&
            currentToday.login > 0
          ) {
            return false;
          }

          /*
           * Save the XP first. The date marker is written only after the XP
           * operation completes, so a failed grant cannot permanently consume
           * that day's reward.
           */
          await addIslandXp(
            5,
            "daily_login",
            {
              date: todayKey,
            }
          );

          if (!currentOwner()) return false;
          await AsyncStorage.setItem(
            key,
            todayKey
          );

          return true;
        } catch (error) {
          console.warn(
            "[IslandContext] daily XP error",
            error
          );

          return false;
        }
      })();

      dailyLoginGrantRef.current = task;

      try {
        return await task;
      } finally {
        if (
          dailyLoginGrantRef.current === task
        ) {
          dailyLoginGrantRef.current = null;
        }
      }
    }, [
      addIslandXp,
      ready,
      userId,
      authoritative,
    ]);

  const setCollapsed = useCallback(async (next: boolean) => {
    setCollapsedState(next);
    try {
      await AsyncStorage.setItem(COLLAPSED_KEY, next ? "true" : "false");
    } catch {}
  }, []);

  const setPositionY = useCallback(async (y: number) => {
    const safeY = Number.isFinite(Number(y)) ? Number(y) : 140;
    setPositionYState(safeY);
    try {
      await AsyncStorage.setItem(POS_KEY, String(safeY));
    } catch {}
  }, []);

  const value = useMemo<IslandContextValue>(
    () => ({
      xp,
      level,
      islandXp: xp,
      islandLevel: level,
      xpToNext,
      progress,
      islandStage,
      nextUnlock,
      collapsed,
      positionY,
      loading,
      ready,
      lastGain,
      lastGainReason,
      lastGainAt,
      lastGainToken,
      todayFromQuiz: today.quiz,
      todayFromBrainteasers: today.brainteasers,
      todayFromAsk: today.ask,
      todayFromLogin: today.login,
      todayFromOther: today.other,
      totalToday,
      addIslandXp,
      setCollapsed,
      setPositionY,
      refreshIsland,
      grantDailyLoginXpIfNeeded,
    }),
    [
      xp,
      level,
      xpToNext,
      progress,
      islandStage,
      nextUnlock,
      collapsed,
      positionY,
      loading,
      ready,
      lastGain,
      lastGainReason,
      lastGainAt,
      lastGainToken,
      today,
      totalToday,
      addIslandXp,
      setCollapsed,
      setPositionY,
      refreshIsland,
      grantDailyLoginXpIfNeeded,
    ]
  );

  return (
    <IslandContext.Provider value={value}>
      {children}
    </IslandContext.Provider>
  );
}

export function useIsland(): IslandContextValue {
  const context = useContext(IslandContext);

  if (!context) {
    throw new Error("useIsland must be used within an IslandProvider");
  }

  return context;
}