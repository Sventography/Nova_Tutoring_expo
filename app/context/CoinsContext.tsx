// app/context/CoinsContext.tsx

import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { batchProfileRead } from "../_lib/profileReadBatch";
import { useUser } from "./UserContext";
import { celebrateGuestQuest, celebrateMilestone } from "../../features/learning/coinCelebration";
import { withStorageLock } from "../../features/storage/withStorageLock";
import { GUEST_COINS_KEY, GUEST_META_KEY, readGuestWallet, withGuestCredit, writeGuestWallet } from "../_lib/guestWallet";

type RefreshOptions = {
  throwOnError?: boolean;
  onVerifiedBalance?: (balance: number) => void;
};

type CoinsContextValue = {
  coins: number;
  loading: boolean;
  ready: boolean;

  setCoins: (
    valueOrUpdater:
      | number
      | ((prev: number) => number),
    opts?: {
      reason?: string;
      meta?: Record<string, any>;
    }
  ) => Promise<void>;

  addCoins: (
    delta: number,
    reason?: string,
    meta?: Record<string, any>
  ) => Promise<void>;

  refreshCoins: (options?: RefreshOptions) => Promise<void>;
  resetGuestCoins: () => Promise<void>;
};

const CoinsContext =
  createContext<
    CoinsContextValue | undefined
  >(undefined);

const LEGACY_GUEST_COIN_KEYS = [
  "@nova/coins:guest",
  "@nova/coins:guest:meta:v2",
  "@nova/coins:guest:v2",
  "@nova/coins:guest:v2:meta:v2",
  "@nova/coins:guest:v3",
  "@nova/coins:guest:v3:meta:v2",
] as const;


const GUEST_RESET_GUARD_KEY =
  "@nova/guest.reset.guard.v2";

const GUEST_RESET_GUARD_MS =
  8000;

function parseCoinValue(
  raw: unknown,
  fallback = 0
): number {
  if (
    raw === null ||
    raw === undefined ||
    raw === ""
  ) {
    return fallback;
  }

  const value =
    typeof raw === "number"
      ? raw
      : Number(String(raw));

  if (!Number.isFinite(value)) {
    return fallback;
  }

  return value;
}

function normalizeCoinValue(
  raw: unknown
): number {
  const value = parseCoinValue(raw, 0);

  /**
   * Coins are stored as whole numbers.
   * Negative balances are allowed temporarily only if an older caller
   * explicitly produced one, so do not silently clamp here.
   */
  return Math.trunc(value);
}

export function CoinsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const {
    supabaseUserId,
    ready: userReady,
  } = useUser() as any;
  const ownerRef = useRef<string | null>(supabaseUserId ?? null);
  const loadEpochRef = useRef(0);

  const [coins, setCoinsState] =
    useState<number>(0);

  const [loading, setLoading] =
    useState<boolean>(true);

  const [ready, setReady] =
    useState<boolean>(false);

  /**
   * Every mutation is serialized. This prevents two rewards or a reward
   * plus a purchase from calculating from the same stale balance.
   */
  const mutationQueueRef =
    useRef<Promise<void>>(
      Promise.resolve()
    );

  const applyCoins = (
    value: number
  ) => {
    const normalized =
      normalizeCoinValue(value);

    setCoinsState(normalized);
  };

  const loadCoinsForOwner =
    async (
      ownerId: string | null
    ): Promise<number> => {
      // Never accept or upload device balances for registered accounts.
      // Keep old cache keys untouched for later reconciliation.
      if (ownerId) {
        const { data, error } = await batchProfileRead(ownerId, "id, coins", select =>
          supabase.from("profiles").select(select).eq("id", ownerId).maybeSingle());
        if (error || !data?.id) throw error ?? new Error("Wallet profile not ready");
        return normalizeCoinValue(data.coins);
      }
      return withStorageLock(GUEST_META_KEY, async () => {
        await AsyncStorage.multiRemove([...LEGACY_GUEST_COIN_KEYS]);
        const rawGuard = await AsyncStorage.getItem(GUEST_RESET_GUARD_KEY);
        if (Number(rawGuard) > Date.now()) {
          // Recover a sign-out interrupted after the guard but before the wallet removal.
          await AsyncStorage.multiRemove([GUEST_COINS_KEY, GUEST_META_KEY]);
          return 0;
        }
        if (rawGuard) await AsyncStorage.removeItem(GUEST_RESET_GUARD_KEY);
        return (await readGuestWallet(AsyncStorage)).value;
      });
    };

  const refreshCoins = async (options?: RefreshOptions) => {
    if (!userReady) return;
    const ownerId = supabaseUserId ?? null;
    if (ownerRef.current !== ownerId) return;
    const epoch = ++loadEpochRef.current;
    const current = () => ownerRef.current === ownerId && loadEpochRef.current === epoch;
    setLoading(true);
    try {
      await mutationQueueRef.current;
      if (!current()) return;
      const value = await loadCoinsForOwner(ownerId);
      if (current()) {
        applyCoins(value);
        setReady(true);
        // Presentation must never invalidate a successful wallet refresh.
        try { options?.onVerifiedBalance?.(value); } catch {}
      }
    } catch (error) {
      if (current()) { applyCoins(0); setReady(false); }
      console.warn("[CoinsContext] refresh error:", error);
      if (options?.throwOnError) throw error;
    } finally { if (current()) setLoading(false); }
  };

  useLayoutEffect(() => {
    let cancelled = false;

    const ownerId = supabaseUserId ?? null;
    ownerRef.current = ownerId;
    const epoch = ++loadEpochRef.current;
    const current = () => !cancelled && ownerRef.current === ownerId && loadEpochRef.current === epoch;

    // Reset before the next frame so a signed-out guest never sees or spends
    // the previous account's balance while the new owner is hydrating.
    applyCoins(0);
    setLoading(true);
    setReady(false);

    const run = async () => {
      if (!userReady) return;

      try {
        /**
         * Let any prior-account write finish before switching the visible
         * balance to the new account or guest cache.
         */
        await mutationQueueRef.current;

        const value =
          await loadCoinsForOwner(
            ownerId
          );

        if (current()) {
          applyCoins(value);
          setReady(true);
        }
      } catch (error) {
        console.warn(
          "[CoinsContext] initial load error:",
          error
        );
      } finally {
        if (current()) {
          setLoading(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
      ++loadEpochRef.current;
    };
  }, [
    supabaseUserId,
    userReady,
  ]);

  useEffect(() => {
    if (supabaseUserId || !userReady || typeof window === "undefined" || !window.addEventListener) return;
    const updated = (event: StorageEvent) => {
      if (event.key === GUEST_META_KEY || event.key === null) void refreshCoins();
    };
    window.addEventListener("storage", updated);
    return () => window.removeEventListener("storage", updated);
  }, [supabaseUserId, userReady]);

  const enqueueCoinMutation =
    async (
      calculateNext: (
        current: number
      ) => number,
      reason: string,
      meta?: Record<
        string,
        any
      >
    ) => {
      /**
       * Capture the owner at the time the mutation was requested. If auth
       * changes while the queue is working, this write still goes to the
       * correct account.
       */
      const ownerId = supabaseUserId ?? null;
      if (ownerId) throw new Error("Registered wallet requires a verified server operation");

      const run =
        mutationQueueRef.current.then(() => withStorageLock(GUEST_META_KEY,
          async () => {
            if (ownerRef.current !== ownerId) return;
            if (!ownerId) {
              const rawGuardUntil =
                await AsyncStorage.getItem(
                  GUEST_RESET_GUARD_KEY
                );

              const guardUntil =
                Number(rawGuardUntil || 0);

              if (ownerRef.current !== ownerId) return;
              if (
                Number.isFinite(
                  guardUntil
                ) &&
                guardUntil > Date.now()
              ) {
                applyCoins(0);
                await writeGuestWallet(AsyncStorage, { value: 0, discovery: null });

                if (__DEV__) {
                  console.log(
                    "[CoinsContext] ignored guest coin mutation during sign-out reset:",
                    reason
                  );
                }

                return;
              }
            }

            if (ownerRef.current !== ownerId) return;
            const wallet = await readGuestWallet(AsyncStorage);
            if (ownerRef.current !== ownerId) return;
            const previous = wallet.value;

            const calculated =
              calculateNext(previous);

            if (
              !Number.isFinite(
                calculated
              )
            ) {
              throw new Error(
                `[CoinsContext] Refusing invalid coin value: ${calculated}`
              );
            }

            const next =
              normalizeCoinValue(
                calculated
              );

            const delta =
              next - previous;

            const updated = withGuestCredit(wallet, next, reason, meta?.achievementId);
            if (updated === wallet) {
              applyCoins(wallet.value);
              return;
            }
            await writeGuestWallet(AsyncStorage, updated);
            if (ownerRef.current === ownerId) {
              applyCoins(next);
              celebrateGuestQuest(reason, meta, previous, next);
              if (meta?.awardedCoins === delta && delta > 0) {
                if ((reason === "achievement" || reason === "streak_achievement") && meta?.achievementId) {
                  celebrateMilestone(null, "achievement", meta.achievementId, delta, next);
                } else if (reason === "daily_streak_reward" && meta?.dateKey) {
                  celebrateMilestone(null, "streak", meta.dateKey, delta, next);
                }
              }
            }

            try {
              (
                globalThis as any
              ).novaTrack?.(
                "coins_change",
                {
                  previous,
                  next,
                  delta,
                  reason,
                  meta,
                }
              );
            } catch {
              // Tracking is best-effort.
            }
          }
        ));

      mutationQueueRef.current =
        run.catch((error) => {
          console.warn(
            "[CoinsContext] queued mutation failed:",
            error
          );
        });

      await run;
    };

  const setCoins =
    async (
      valueOrUpdater:
        | number
        | ((
            prev: number
          ) => number),
      opts?: {
        reason?: string;
        meta?: Record<
          string,
          any
        >;
      }
    ) => {
      await enqueueCoinMutation(
        (previous) =>
          typeof valueOrUpdater ===
          "function"
            ? (
                valueOrUpdater as (
                  previous: number
                ) => number
              )(previous)
            : valueOrUpdater,
        opts?.reason ||
          "set_coins",
        opts?.meta
      );
    };

  const addCoins =
    async (
      delta: number,
      reason?: string,
      meta?: Record<
        string,
        any
      >
    ) => {
      if (!delta) return;

      await enqueueCoinMutation(
        (previous) =>
          previous + delta,
        reason || "add_coins",
        meta
      );
    };

  const resetGuestCoins =
    async (): Promise<void> => {
      /*
       * Guest coins are temporary session progress.
       * Signed-in user balances are never touched.
       *
       * IMPORTANT:
       * Never remove @nova/guest-ai-installation-id.v1 here.
       * That ID controls the lifetime 2-question guest AI trial.
       */
      if (supabaseUserId) {
        return;
      }

      try {
        await mutationQueueRef.current;
      } catch {
        // Queued mutation errors are already logged elsewhere.
      }

      if (ownerRef.current !== null) return;
      applyCoins(0);

      await withStorageLock(GUEST_META_KEY, () => AsyncStorage.multiRemove([
        GUEST_COINS_KEY,
        GUEST_META_KEY,
        ...LEGACY_GUEST_COIN_KEYS,
      ]));

      if (ownerRef.current !== null) return;
      setLoading(false);
      setReady(true);

      if (__DEV__) {
        console.log(
          "[CoinsContext] guest wallet reset to 0"
        );
      }
    };

  const value: CoinsContextValue = {
    coins,
    loading,
    ready,
    setCoins,
    addCoins,
    refreshCoins,
    resetGuestCoins,
  };

  return (
    <CoinsContext.Provider
      value={value}
    >
      {children}
    </CoinsContext.Provider>
  );
}

export function useCoins(): CoinsContextValue {
  const context =
    useContext(CoinsContext);

  if (!context) {
    throw new Error(
      "useCoins must be used within a CoinsProvider"
    );
  }

  return context;
}