// app/hooks/useQuizCoinEconomy.ts

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { supabase } from "../lib/supabase";
import { useCoins } from "../context/CoinsContext";
import { useUser } from "../context/UserContext";
import { useLegendaryCompanions } from "./useLegendaryCompanions";
import {
  QUIZ_CORRECT_BASE_COINS,
  QUIZ_DAILY_BASE_COIN_LIMIT,
  QUIZ_DAILY_PERFECT_BASE_BONUS,
  QUIZ_TOPIC_DAILY_BASE_COIN_LIMIT,
} from "../_lib/economy";

import { awardGuestQuiz, readGuestQuiz, emptyState, localDateKey, normalizeToken,
  safeNonNegativeInt, type StoredQuizCoinEconomy } from "../../features/quiz/guestQuizRewards";

type RemoteQuizStatus = {
  day_key?: string;
  daily_base_coins_earned?: number;
  daily_actual_coins_earned?: number;
  topic_base_coins_earned?: number;
  topic_actual_coins_earned?: number;
  perfect_claimed?: boolean;
  perfect_base_coins_earned?: number;
  perfect_actual_coins_earned?: number;
  has_aetherwyrm?: boolean;
};

type RemoteQuizAward = RemoteQuizStatus & {
  awarded?: boolean;
  reason?: string;
  base_coins?: number;
  coins_awarded?: number;
  debt_paid?: number;
};

export type QuizCoinAwardResult = {
  awarded: boolean;
  reason: "awarded" | "topic_limit" | "daily_limit" | "duplicate";
  baseCoins: number;
  coinsAwarded: number;
  debtPaid?: number;
  dailyActualCoinsEarned: number;
  dailyActualCoinLimit: number;
  topicActualCoinsEarned: number;
  topicActualCoinLimit: number;
};

export type QuizPerfectBonusAwardResult = {
  awarded: boolean;
  alreadyClaimed: boolean;
  baseCoins: number;
  coinsAwarded: number;
  debtPaid?: number;
  topicId: string;
};

function firstRpcRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) {
    return (data[0] as T | undefined) ?? null;
  }

  if (data && typeof data === "object") {
    return data as T;
  }

  return null;
}

function remoteStatusToSnapshot(
  row: RemoteQuizStatus,
  topicId: string
): StoredQuizCoinEconomy {
  const perfectClaimed = !!row.perfect_claimed;

  return {
    version: 1,
    dateKey: String(row.day_key || localDateKey()),
    dailyBaseCoinsEarned: safeNonNegativeInt(row.daily_base_coins_earned),
    dailyActualCoinsEarned: safeNonNegativeInt(row.daily_actual_coins_earned),
    topicBaseCoinsEarned: {
      [topicId]: safeNonNegativeInt(row.topic_base_coins_earned),
    },
    topicActualCoinsEarned: {
      [topicId]: safeNonNegativeInt(row.topic_actual_coins_earned),
    },
    perfectBonusTopicIds: perfectClaimed ? [topicId] : [],
    perfectBaseCoinsEarned: safeNonNegativeInt(row.perfect_base_coins_earned),
    perfectActualCoinsEarned: safeNonNegativeInt(row.perfect_actual_coins_earned),
  };
}

export function useQuizCoinEconomy(topicIdInput: string) {
  const { supabaseUserId, session } = useUser() as any;
  const { refreshCoins } = useCoins();
  const { calculateCoinReward } = useLegendaryCompanions();

  const topicId = normalizeToken(topicIdInput);
  const isSignedIn = !!(supabaseUserId && String(supabaseUserId).trim());

  const ownerToken = isSignedIn
    ? `user:${String(supabaseUserId).trim()}`
    : "guest";

  const ownerRef = useRef<string | null>(ownerToken);
  useLayoutEffect(() => {
    ownerRef.current = ownerToken;
    return () => { ownerRef.current = null; };
  }, [ownerToken]);

  const accessToken = session?.user?.id === supabaseUserId ? session?.access_token : undefined;
  const claimRegistered = useCallback(async (topic: string, kind: string, eventKey: string) => {
    if (!accessToken || ownerRef.current !== ownerToken) throw Error("Quiz session changed.");
    const send = () => supabase.rpc("nova_claim_quiz_reward", {
      p_topic_id: topic, p_kind: kind, p_event_key: eventKey,
    }).setHeader("Authorization", "Bearer " + accessToken);
    // Older database versions can return a uniqueness conflict when two identical
    // claims race. Their transaction rolls back; the committed receipt is readable on retry.
    let reply = await send();
    if (reply.error?.code === "23505" && ownerRef.current === ownerToken) reply = await send();
    return reply;
  }, [accessToken, ownerToken]);

  const [ready, setReady] = useState(false);
  const [snapshot, setSnapshot] = useState<StoredQuizCoinEconomy>(emptyState());

  const oneCorrectReward = useMemo(
    () => calculateCoinReward(QUIZ_CORRECT_BASE_COINS, "quiz_correct"),
    [calculateCoinReward]
  );

  const effectiveDailyRegularLimit = useMemo(() => {
    const fullAwards = Math.floor(
      QUIZ_DAILY_BASE_COIN_LIMIT / QUIZ_CORRECT_BASE_COINS
    );

    return fullAwards * oneCorrectReward.totalCoins;
  }, [oneCorrectReward.totalCoins]);

  const effectiveTopicRegularLimit = useMemo(() => {
    const fullAwards = Math.floor(
      QUIZ_TOPIC_DAILY_BASE_COIN_LIMIT / QUIZ_CORRECT_BASE_COINS
    );

    return fullAwards * oneCorrectReward.totalCoins;
  }, [oneCorrectReward.totalCoins]);

  const perfectBonusPreview = useMemo(
    () => calculateCoinReward(QUIZ_DAILY_PERFECT_BASE_BONUS, "standard"),
    [calculateCoinReward]
  );

  const loadRemoteStatus = useCallback(async () => {
    const { data, error } = await supabase.rpc("nova_quiz_economy_status", {
      p_topic_id: topicId,
    });

    if (error) {
      throw error;
    }

    const row = firstRpcRow<RemoteQuizStatus>(data);
    if (!row) {
      throw new Error("Nova quiz economy status returned no data.");
    }

    const next = remoteStatusToSnapshot(row, topicId);

    if (ownerRef.current === ownerToken) {
      setSnapshot(next);
      setReady(true);
    }

    return next;
  }, [ownerToken, topicId]);

  useEffect(() => {
    let cancelled = false;

    ownerRef.current = ownerToken;
    setReady(false);

    if (isSignedIn) {
      void loadRemoteStatus().catch((error) => {
        console.warn("[QuizCoinEconomy] server status load failed", error);

        if (!cancelled && ownerRef.current === ownerToken) {
          // Fail closed for signed-in coin awards: do not silently fall back to
          // a resettable local quota when the server is unavailable.
          setSnapshot(emptyState());
          setReady(true);
        }
      });

      return () => {
        cancelled = true;
      };
    }

    void readGuestQuiz(AsyncStorage)
      .then(next => {
        if (!cancelled && ownerRef.current === ownerToken) {
          setSnapshot(next);
          setReady(true);
        }
      })
      .catch((error) => {
        console.warn("[QuizCoinEconomy] guest load failed", error);

        if (!cancelled && ownerRef.current === ownerToken) {
          setSnapshot(emptyState());
          setReady(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isSignedIn, loadRemoteStatus, ownerToken]);

  const awardCorrectAnswer = useCallback(
    async (input: {
      topicId?: string;
      attemptId: string;
      questionIndex: number;
      question?: string;
    }): Promise<QuizCoinAwardResult> => {
      const normalizedTopic = normalizeToken(input.topicId || topicId);

      const eventKey = `quiz:${normalizedTopic}:${input.attemptId}:q${input.questionIndex}`;
      if (isSignedIn) {
        const { data, error } = await claimRegistered(normalizedTopic, "correct", eventKey);

        if (error) {
          console.warn("[QuizCoinEconomy] server correct award failed", error);
          throw error;
        }

        const row = firstRpcRow<RemoteQuizAward>(data);
        if (!row) {
          throw new Error("Nova quiz reward server returned no data.");
        }

        const next = remoteStatusToSnapshot(row, normalizedTopic);
        if (ownerRef.current === ownerToken) {
          setSnapshot(next);
          setReady(true);
        }

        const debtPaid = safeNonNegativeInt(row.debt_paid);
        const coinsAwarded = safeNonNegativeInt(row.coins_awarded);
        if (coinsAwarded > 0 || debtPaid > 0) {
          await refreshCoins();
        }

        const rawReason = String(row.reason || "awarded");
        const reason: QuizCoinAwardResult["reason"] =
          rawReason === "duplicate" ? "duplicate" : rawReason === "daily_limit"
            ? "daily_limit"
            : rawReason === "topic_limit"
            ? "topic_limit"
            : "awarded";

        return {
          awarded: reason !== "duplicate" && !!row.awarded && (coinsAwarded > 0 || debtPaid > 0),
          reason,
          baseCoins: safeNonNegativeInt(row.base_coins),
          coinsAwarded,
          debtPaid,
          dailyActualCoinsEarned: next.dailyActualCoinsEarned,
          dailyActualCoinLimit: effectiveDailyRegularLimit,
          topicActualCoinsEarned: safeNonNegativeInt(
            next.topicActualCoinsEarned[normalizedTopic]
          ),
          topicActualCoinLimit: effectiveTopicRegularLimit,
        };
      }

      const { next, reason, baseCoins, coinsAwarded } = await awardGuestQuiz(
        AsyncStorage, normalizedTopic, "correct", eventKey,
        base => calculateCoinReward(base, "quiz_correct").totalCoins,
        () => ownerRef.current === ownerToken,
      );
      if (ownerRef.current === ownerToken) { setSnapshot(next); await refreshCoins(); }
      return {
        awarded: reason === "awarded", reason, baseCoins, coinsAwarded,
        dailyActualCoinsEarned: next.dailyActualCoinsEarned,
        dailyActualCoinLimit: effectiveDailyRegularLimit,
        topicActualCoinsEarned: next.topicActualCoinsEarned[normalizedTopic] ?? 0,
        topicActualCoinLimit: effectiveTopicRegularLimit,
      };
    },
    [calculateCoinReward, claimRegistered, effectiveDailyRegularLimit, effectiveTopicRegularLimit,
      isSignedIn, ownerToken, refreshCoins, topicId]
  );

  const awardPerfectBonus = useCallback(
    async (input: {
      topicId?: string;
      title?: string;
      attemptId: string;
    }): Promise<QuizPerfectBonusAwardResult> => {
      const normalizedTopic = normalizeToken(input.topicId || topicId);

      const eventKey = `quiz:${normalizedTopic}:${input.attemptId}:perfect`;
      if (isSignedIn) {
        const { data, error } = await claimRegistered(normalizedTopic, "perfect", eventKey);

        if (error) {
          console.warn("[QuizCoinEconomy] server perfect bonus failed", error);
          throw error;
        }

        const row = firstRpcRow<RemoteQuizAward>(data);
        if (!row) {
          throw new Error("Nova perfect bonus server returned no data.");
        }

        const next = remoteStatusToSnapshot(row, normalizedTopic);
        if (ownerRef.current === ownerToken) {
          setSnapshot(next);
          setReady(true);
        }

        const coinsAwarded = safeNonNegativeInt(row.coins_awarded);
        const debtPaid = safeNonNegativeInt(row.debt_paid);
        if (coinsAwarded > 0 || debtPaid > 0) {
          await refreshCoins();
        }

        return {
          awarded: row.reason !== "duplicate" && !!row.awarded && (coinsAwarded > 0 || debtPaid > 0),
          alreadyClaimed:
            row.reason === "duplicate" || row.reason === "perfect_claimed" ||
            (!row.awarded && !!row.perfect_claimed),
          baseCoins: safeNonNegativeInt(row.base_coins),
          coinsAwarded,
          debtPaid,
          topicId: normalizedTopic,
        };
      }

      const { next, reason, baseCoins, coinsAwarded } = await awardGuestQuiz(
        AsyncStorage, normalizedTopic, "perfect", eventKey,
        base => calculateCoinReward(base, "standard").totalCoins,
        () => ownerRef.current === ownerToken,
      );
      if (ownerRef.current === ownerToken) { setSnapshot(next); await refreshCoins(); }
      return { awarded: reason === "awarded", alreadyClaimed: reason === "duplicate",
        baseCoins, coinsAwarded, topicId: normalizedTopic };
    }, [calculateCoinReward, claimRegistered, isSignedIn, ownerToken, refreshCoins, topicId]
  );

  const currentTopicActualCoinsEarned = safeNonNegativeInt(
    snapshot.topicActualCoinsEarned[topicId]
  );

  const currentTopicBaseCoinsEarned = safeNonNegativeInt(
    snapshot.topicBaseCoinsEarned[topicId]
  );

  const dailyRegularRemaining = Math.max(
    0,
    effectiveDailyRegularLimit - snapshot.dailyActualCoinsEarned
  );

  const topicRegularRemaining = Math.max(
    0,
    effectiveTopicRegularLimit - currentTopicActualCoinsEarned
  );

  const dailyProgress =
    effectiveDailyRegularLimit > 0
      ? Math.max(
          0,
          Math.min(
            1,
            snapshot.dailyActualCoinsEarned / effectiveDailyRegularLimit
          )
        )
      : 0;

  const topicProgress =
    effectiveTopicRegularLimit > 0
      ? Math.max(
          0,
          Math.min(
            1,
            currentTopicActualCoinsEarned / effectiveTopicRegularLimit
          )
        )
      : 0;

  return {
    ready,

    dailyActualCoinsEarned: snapshot.dailyActualCoinsEarned,
    dailyActualCoinLimit: effectiveDailyRegularLimit,
    dailyRegularRemaining,
    dailyProgress,

    currentTopicBaseCoinsEarned,
    currentTopicActualCoinsEarned,
    currentTopicActualCoinLimit: effectiveTopicRegularLimit,
    topicRegularRemaining,
    topicProgress,

    perfectBonusClaimedForTopic:
      snapshot.perfectBonusTopicIds.includes(topicId),
    perfectBonusActualCoinsEarnedToday:
      snapshot.perfectActualCoinsEarned,
    perfectBonusPreviewCoins: perfectBonusPreview.totalCoins,

    dailyBaseCoinLimit: QUIZ_DAILY_BASE_COIN_LIMIT,
    topicBaseCoinLimit: QUIZ_TOPIC_DAILY_BASE_COIN_LIMIT,

    awardCorrectAnswer,
    awardPerfectBonus,
  };
}
