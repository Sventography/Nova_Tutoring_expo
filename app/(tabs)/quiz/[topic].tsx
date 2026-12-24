// app/(tabs)/quiz/[topic].tsx
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  Alert,
  Platform,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter, useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACK_TAP_TARGET, topSafePadding } from "../../_lib/screenChrome";
import { useImmersiveMode } from "../../../features/immersive/useImmersiveMode";

import { useVerifiedQuizSession } from "../../hooks/useVerifiedQuizSession";
import { celebrateExtra, createQuizSummary } from "../../../features/learning/coinCelebration";
import { kidSafeQuizMessage, type Question } from "../../../features/quiz/verifiedQuiz";
import { withStorageLock } from "../../../features/storage/withStorageLock";
import { awardGuestCertificate } from "../../../features/quiz/guestQuizRewards";
import { buildQuiz } from "../../_lib/quiz";
import { classifyTopic } from "../../_lib/topicTaxonomy";
import { getCardsById, getTopics, toQA } from "../../_lib/flashcards";
import { contentCacheKey, deleteContent, readContent, writeContent } from "../../_lib/deviceCache";
import { add as addQuizHistory } from "../../_lib/quizHistory"; // ✅ direct history logger
import { recordPractice } from "../../../features/parentCorner/activityStore";
import {
  recordFocusCorrect,
  recordFocusMistake,
} from "../../_lib/focusPractice";
import { quizFinished } from "../../utils/achievements-bridge"; // ✅ achievements bridge
import { useAchievements } from "../../context/AchievementsContext"; // ✅ achievements context
import { useCoins } from "../../context/CoinsContext";
import { useToast } from "../../context/ToastContext";
import { coinCreditNote } from "../../_lib/coinCreditNote";
import { useUser } from "../../context/UserContext";
import { createCertificate } from "../../utils/certificates";
import { useIsland } from "../../context/IslandContext";
import { useLegendaryCompanions } from "../../hooks/useLegendaryCompanions";
import { emitDailyQuestProgress } from "../../_lib/dailyQuestEvents";
import { emitCompanionActivity, emitCompanionStudyContext, quizFinishSummary, similarPracticeQuestion } from "../../_lib/companionActivity";
import {
  useStudyProgress,
  type StudyQuizAward,
} from "../../context/StudyProgressContext";
import {
  useQuizCoinEconomy,
  type QuizPerfectBonusAwardResult,
} from "../../hooks/useQuizCoinEconomy";
import {
  useServerQuizAchievementAttempt,
} from "../../hooks/useServerQuizAchievementAttempt";

function verifiedPerfectAward(
  receipt: { perfect_bonus?: number; perfect_debt_paid?: number },
  topicId: string
): QuizPerfectBonusAwardResult | null {
  const net = receipt.perfect_bonus || 0;
  const debtPaid = receipt.perfect_debt_paid || 0;
  if (net <= 0 && debtPaid <= 0) return null;
  return {
    awarded: true,
    alreadyClaimed: false,
    baseCoins: net + debtPaid,
    coinsAwarded: net,
    debtPaid,
    topicId,
  };
}

type QItem = {
  question: string;
  choices: string[];
  answer: string;
  explanation?: string;
};

const QUIZ_LEN = 20;
const BASE_TOTAL_TIME = 300; // 5 min
const ADVANCE_DELAY = 650;
const NEED_HELP_WRONG_STREAK = 3; // NOVA_NEED_HELP_PHASE1_V3
const NEED_HELP_TOTAL_WRONG_THRESHOLD = 8;

const ASTRAL_TOPIC_BONUS_KEY_PREFIX =
  "@nova/astral-topic-certificate-bonus:v1";

function storageToken(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "unknown";
}

const CYAN = "#00E5FF";
const BLUE = "#0B2239";
const NEON = "#39FF14"; // neon green

function QuizShell({
  children,
  onExit,
  question,
}: {
  children: React.ReactNode;
  onExit: () => void;
  question?: number;
}) {
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient
      colors={[BLUE, "#131D3D", "#0B1327"]}
      style={{ flex: 1, paddingTop: topSafePadding(insets.top, 16), paddingLeft: insets.left, paddingRight: insets.right }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to topics"
        onPress={onExit}
        style={S.exit}
      >
        <Text style={{ color: "#84F4DF", fontWeight: "800", fontSize: 16 }}>‹ Topics</Text>
      </Pressable>
      <ScrollView
        key={question}
        style={{ flex: 1 }}
        contentContainerStyle={[S.container, { paddingBottom: insets.bottom + 28 }]}
      >
        {children}
      </ScrollView>
    </LinearGradient>
  );
}


function routeParam(value: string | string[] | undefined) {
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === "string" ? text.trim() : "";
}

export default function TopicQuiz() {
  const params = useLocalSearchParams<{ id?: string | string[]; topic?: string | string[] }>();
  const id = routeParam(params.id) || routeParam(params.topic);
  const { ready, session } = useUser();
  if (!ready) return null;
  const owner = session?.user.id ?? null;
  return <TopicQuizBody key={`${owner ?? "guest"}:${id}`} owner={owner} />;
}
function TopicQuizBody({ owner }: { owner: string | null }) {
  const params = useLocalSearchParams<{ id?: string | string[]; topic?: string | string[]; title?: string | string[] }>();
  const topic = routeParam(params.topic);
  const id = routeParam(params.id) || topic;
  const title = routeParam(params.title);
  const router = useRouter();
  const verifiedSession = useVerifiedQuizSession(owner);
  const verifiedQuestion = useRef<Question | null>(null);
  const quizLive = useRef(false);
  const [verifiedError, setVerifiedError] = useState("");
  const [retryCached, setRetryCached] = useState(false);
  const [connectionNote, setConnectionNote] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [completionAuthorized, setCompletionAuthorized] = useState<string | null>(null);
  const ach = useAchievements();
  const { refreshCoins } = useCoins();
  const active = useRef(true);
  useLayoutEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const { show: showToast } = useToast();
  const { user } = useUser() as any;
  const { addIslandXp, refreshIsland } = useIsland();
  const { awardQuizStudyXp } = useStudyProgress();
  const {
    hasChronoFox,
    hasAstralNova,
    hasAetherwyrm,
    chronoExtraMinutes,
    calculateCoinReward,
  } = useLegendaryCompanions();

  const certificateReward = useMemo(
    () =>
      calculateCoinReward(
        0,
        "certificate"
      ),
    [calculateCoinReward]
  );

  const astralCertificateBonus =
    certificateReward.totalCoins;

  const quizTotalTime = useMemo(
    () =>
      BASE_TOTAL_TIME +
      Math.round(
        chronoExtraMinutes * 60
      ),
    [chronoExtraMinutes]
  );

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<QItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const answered = useRef(false);
  const [locked, setLocked] = useState(false);
  const [noData, setNoData] = useState(false);

  const [totalLeft, setTotalLeft] = useState(quizTotalTime);
  const [done, setDone] = useState(false);
  const autoRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const totalTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [needHelpMode, setNeedHelpMode] =
    useState<"mid" | "end" | null>(null);
  const [showAnswerFeedback, setShowAnswerFeedback] =
    useState(false); // NOVA_WRONG_ANSWER_TEACHING_V1
  const wrongStreakRef = useRef(0);
  const wrongTotalRef = useRef(0);
  const midNeedHelpShownRef = useRef(false);
  const pendingNeedHelpAfterFeedbackRef = useRef(false);

  const attemptId = useRef("");
  const quizCoins = useRef<ReturnType<typeof createQuizSummary> | null>(null);
  const loggedRef = useRef(false);
  const notifiedRef = useRef(false);
  const certificateCreatedRef =
    useRef(false);
  const astralBonusGivenRef = useRef(false);
  const studyXpEligibleRef = useRef(false);

  const [showCongrats, setShowCongrats] = useState(false);
  const [lastXp, setLastXp] = useState<number | null>(null); // 🌴 store last quiz XP for UI
  const [studyAward, setStudyAward] =
    useState<StudyQuizAward | null>(null);
  const [legendaryNotice, setLegendaryNotice] =
    useState<string | null>(null);
  const [perfectBonusAward, setPerfectBonusAward] =
    useState<QuizPerfectBonusAwardResult | null>(null);

  const current = items[idx];
  const total = items.length;

  const headerTitle = useMemo(
    () => (title ? String(title) : "Quiz"),
    [title]
  );

  const topicTaxonomy = useMemo(
    () =>
      classifyTopic(
        String(id || ""),
        headerTitle
      ),
    [id, headerTitle]
  );

  const {
    serverBacked:
      serverBackedQuizAchievements,
    recordAnswer:
      recordServerQuizAchievementAnswer,
    finishAttempt:
      finishServerQuizAchievementAttempt,
    beginNewAttempt:
      beginNewServerQuizAchievementAttempt,
  } = useServerQuizAchievementAttempt(
    String(id || headerTitle),
    topicTaxonomy.subject,
    headerTitle
  );

  const {
    ready: quizCoinEconomyReady,
    dailyActualCoinsEarned,
    dailyActualCoinLimit,
    dailyRegularRemaining,
    dailyProgress,
    currentTopicActualCoinsEarned,
    currentTopicActualCoinLimit,
    topicProgress,
    perfectBonusClaimedForTopic,
    perfectBonusActualCoinsEarnedToday,
    perfectBonusPreviewCoins,
    awardCorrectAnswer,
    awardPerfectBonus,
  } = useQuizCoinEconomy(
    String(id || headerTitle)
  );

  const astralTopicBonusStorageKey =
    useMemo(() => {
      const ownerToken =
        storageToken(
          user?.id ??
            user?.user_id ??
            user?.uid ??
            "guest"
        );

      const topicToken =
        storageToken(
          String(id || headerTitle)
        );

      return `${ASTRAL_TOPIC_BONUS_KEY_PREFIX}:${ownerToken}:${topicToken}`;
    }, [
      user?.id,
      user?.user_id,
      user?.uid,
      id,
      headerTitle,
    ]);

  const getDisplayName = useCallback(() => {
    const fromUser =
      (user?.username && String(user.username).trim()) ||
      (user?.name && String(user.name).trim());
    return fromUser || "Nova Student";
  }, [user]);

  // The nested quiz stack and the root route share the same visible and
  // hardware exit. Keep the active-attempt warning on both paths.
  const inTabs = (useSegments() as readonly string[]).includes("(tabs)");
  const exitQuiz = () => {
    const leave = () => {
      if (inTabs) return router.replace("/(tabs)/quiz");
      return router.canGoBack() ? router.back() : router.replace("/(tabs)/quiz");
    };
    if (done || loading || noData || verifiedError || !current) return leave();
    const message = owner ? "Your verified quiz can be resumed when you return." : "Your progress will be lost.";
    if (Platform.OS === "web") {
      if (window.confirm(`Exit quiz? ${message}`)) leave();
      return;
    }
    Alert.alert("Exit quiz?", message, [
      { text: "Cancel", style: "cancel" },
      { text: "Exit", style: "destructive", onPress: leave },
    ]);
  };
  useImmersiveMode(true, exitQuiz);

  function serverQuestion(q: Question): QItem {
    const local = getCardsById(q.topic_id).map(toQA).find(card => card?.question === q.prompt);
    return { question: q.prompt, choices: q.choices, answer: local?.answer ?? "", explanation: local?.explanation };
  }

  const loadingVerified = useRef(false);
  async function loadVerified() {
    if (loadingVerified.current || !active.current || !verifiedSession) return;
    loadingVerified.current = true;
    setLoading(true); setVerifiedError(""); setRetryCached(false);
    quizLive.current = false;
    let showedCache = false;
    try {
      if (owner) {
        const saved = await readContent<Question>(contentCacheKey(owner, "quiz-question", String(id)));
        if (active.current && saved?.fresh && saved.value.status === "question" && saved.value.topic_id === String(id) && saved.value.prompt) {
          const blank: QItem = { question: "", choices: [], answer: "" };
          const nextItems = Array.from({ length: saved.value.total }, () => ({ ...blank }));
          nextItems[saved.value.step - 1] = serverQuestion(saved.value);
          setItems(nextItems);
          setIdx(saved.value.step - 1);
          setNoData(false);
          setDone(false);
          setLoading(false);
          setConnectionNote("Saved question is on this device. Nova is checking it.");
          showedCache = true;
        }
      }
      if (!active.current) return;
      const { state, receipt, topic } = await verifiedSession.resume(String(id));
      if (!active.current) return;
      if (topic !== String(id)) {
        router.replace({ pathname: "/quiz/[topic]", params: { topic, id: topic, title: getTopics().find(t => t.id === topic)?.title ?? topic } });
        return;
      }
      attemptId.current = state.attempt_id;
      if (quizCoins.current?.attempt !== state.attempt_id) {
        quizCoins.current = createQuizSummary(state.attempt_id);
      }
      // A saved choice can reach the server for the first time during resume.
      // Count only that receipt. The summary ignores replays and prior steps.
      if (receipt) {
        const answeredIndex = state.status === "complete" ? state.total - 1 : state.step - 2;
        if (answeredIndex >= 0) quizCoins.current.answer(answeredIndex, receipt);
      }
      loggedRef.current = false; notifiedRef.current = false;
      certificateCreatedRef.current = false; astralBonusGivenRef.current = false;
      setShowCongrats(false); setNeedHelpMode(null); setShowAnswerFeedback(false);
      setSelected(null); answered.current = false; setLocked(false);
      setNoData(false); setCorrect(state.correct_count); setDone(false);
      const blank: QItem = { question: "", choices: [], answer: "" };
      const nextItems = Array.from({ length: state.total }, () => ({ ...blank }));
      if (state.status === "question") {
        verifiedQuestion.current = state;
        nextItems[state.step - 1] = serverQuestion(state);
        setIdx(state.step - 1); setTotalLeft(quizTotalTime);
      } else {
        verifiedQuestion.current = null; setIdx(19);
        studyXpEligibleRef.current = true;
        // Completion side effects already recorded on this device must not replay.
        loggedRef.current = !!(await AsyncStorage.getItem(`@nova/verified-quiz-complete/v1/${owner}/${state.attempt_id}`));
        if (!active.current) return;
        setDone(true);
      }
      setItems(nextItems);
      setConnectionNote("");
      if (owner && state.status === "question") {
        void writeContent(contentCacheKey(owner, "quiz-question", String(id)), state, 6 * 60 * 60 * 1000).catch(() => undefined);
      } else if (owner) {
        void deleteContent(contentCacheKey(owner, "quiz-question", String(id))).catch(() => undefined);
      }
      const resumedPerfect = receipt ? verifiedPerfectAward(receipt, String(id)) : null;
      setPerfectBonusAward(resumedPerfect);
      setLastXp(state.island_quiz_xp ?? 0);
      // A cached question is visible during resume. Only accept a choice once
      // the load lock can be released, so reconciliation can always run.
      await Promise.allSettled([refreshCoins(), refreshIsland()]);
      if (active.current) quizLive.current = true;
    } catch (error) {
      if (active.current) {
        const message = kidSafeQuizMessage(error, "Quiz could not load. Retry to resume.");
        if (showedCache) {
          setRetryCached(true);
          setConnectionNote(message + " The saved question is still here.");
        }
        else setVerifiedError(message);
      }
    } finally { loadingVerified.current = false; if (active.current) setLoading(false); }
  }

  // Load questions
  useEffect(() => {
    let mounted = true;
    if (owner) { void loadVerified(); return () => { mounted = false; }; }

    (async () => {
      try {
        setLoading(true);

        const raw = getCardsById(String(id));
        const hasQA = raw
          .map(toQA)
          .filter(Boolean) as { question: string; answer: string }[];

        if (!hasQA.length) {
          if (mounted) {
            setNoData(true);
          }
          return;
        }

        const built = buildQuiz(raw as any, QUIZ_LEN);

        if (mounted) {
          attemptId.current = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
          quizCoins.current = createQuizSummary(attemptId.current);
          setItems(built);
          setIdx(0);
          setCorrect(0);
          setSelected(null);
          answered.current = false;
          setLocked(false);
          setDone(false);
          setTotalLeft(quizTotalTime);
          setNoData(false);

          loggedRef.current = false;
          notifiedRef.current = false;
          wrongStreakRef.current = 0;
          wrongTotalRef.current = 0;
          midNeedHelpShownRef.current = false;
          pendingNeedHelpAfterFeedbackRef.current = false;
          setNeedHelpMode(null);
          setShowAnswerFeedback(false);
          certificateCreatedRef.current = false;
          astralBonusGivenRef.current = false;
          studyXpEligibleRef.current = false;
          setShowCongrats(false);
          setLegendaryNotice(null);
          setPerfectBonusAward(null);
          setLastXp(null); // reset XP display for a fresh run
          setStudyAward(null);
        }
      } finally {
        mounted && setLoading(false);
      }
    })();

    return () => {
      mounted = false;
      if (autoRef.current) clearTimeout(autoRef.current);
      if (totalTimerRef.current) clearInterval(totalTimerRef.current);
      autoRef.current = null;
      totalTimerRef.current = null;
    };
  }, [
    id,
    quizTotalTime,
    reloadNonce,
  ]);

  // Total timer
  useEffect(() => {
    if (
      owner ||
      loading ||
      done ||
      noData ||
      needHelpMode === "mid" ||
      showAnswerFeedback
    ) return;

    if (totalTimerRef.current) clearInterval(totalTimerRef.current);
    totalTimerRef.current = setInterval(() => {
      setTotalLeft((t) => {
        if (t <= 1) {
          if (totalTimerRef.current) clearInterval(totalTimerRef.current);
          totalTimerRef.current = null;
          studyXpEligibleRef.current = false;
          setDone(true);
          return 0;
        }
        return t - 1;
      });
    }, 1000);

    return () => {
      if (totalTimerRef.current) clearInterval(totalTimerRef.current);
      totalTimerRef.current = null;
    };
  }, [
    loading,
    done,
    noData,
    needHelpMode,
    showAnswerFeedback,
  ]);

  function next() {
    if (idx + 1 >= total) {
      studyXpEligibleRef.current = true;
      setDone(true);
      return;
    }
    setIdx((i) => i + 1);
    setSelected(null);
    answered.current = false;
    setLocked(false);
  }

  async function onPick(i: number) {
    if (owner && !quizLive.current) {
      setConnectionNote("Nova has not confirmed this quiz yet. The answer was not sent.");
      return;
    }
    if (answered.current || locked || !current) return;
    answered.current = true;

    setSelected(i);
    setLocked(true);

    const chosen = current.choices[i];
    let isCorrect = chosen === current.answer;
    if (owner) {
      if (!verifiedQuestion.current) {
        answered.current = false;
        setLocked(false);
        setSelected(null);
        setVerifiedError("Nova lost this question. Retry to resume.");
        return;
      }
      try {
        const receipt = await verifiedSession.answer(verifiedQuestion.current, i + 1);
        if (!active.current) return;
        if (receipt.next.status === "question" && receipt.next.step !== idx + 2) {
          answered.current = false;
          setLocked(false);
          setSelected(null);
          await loadVerified();
          return;
        }
        isCorrect = receipt.correct;
        quizCoins.current?.answer(idx, receipt);
        verifiedQuestion.current = receipt.next.status === "question" ? receipt.next : null;
        if (receipt.next.status === "question") {
          const nextQuestion = receipt.next;
          setItems(prior => prior.map((item, n) => n === nextQuestion.step - 1 ? serverQuestion(nextQuestion) : item));
        }
        const perfectAward = verifiedPerfectAward(receipt, String(id));
        if (perfectAward) setPerfectBonusAward(perfectAward);
        setLastXp(receipt.next.island_quiz_xp ?? 0);
        // A delayed balance refresh cannot invalidate a confirmed answer.
        await Promise.allSettled([refreshCoins(), refreshIsland()]);
        if (!active.current) return;
        const debtNote = coinCreditNote(receipt.coins_awarded, receipt.debt_paid || 0);
        showToast(debtNote
          ? `Correct answer! ${debtNote}`
          : receipt.coins_awarded > 0
            ? `+${receipt.coins_awarded} Nova Coins • Correct answer!`
            : receipt.correct
              ? "Correct! Your answer is saved."
              : "Your answer is saved.");
      } catch (error) {
        if (active.current) {
          answered.current = false;
          setLocked(false);
          setSelected(null);
          setVerifiedError(kidSafeQuizMessage(error, "Answer could not save. Retry the saved quiz."));
        }
        return;
      }
    }

    if (isCorrect) {
      wrongStreakRef.current = 0;
    } else {
      wrongStreakRef.current += 1;
      wrongTotalRef.current += 1;
    }

    const shouldOfferMidQuizHelp =
      !isCorrect &&
      idx + 1 < total &&
      !midNeedHelpShownRef.current &&
      wrongStreakRef.current >= NEED_HELP_WRONG_STREAK;

    if (shouldOfferMidQuizHelp) {
      midNeedHelpShownRef.current = true;
    }

    // Focus Practice: remember exact missed questions for targeted review.
    if (isCorrect) {
      void recordFocusCorrect({
        topicId: String(id || headerTitle),
        question: current.question,
      }, owner).catch((error) => {
        console.warn("[FocusPractice] correct-answer sync failed", error);
      });
    } else {
      void recordFocusMistake({
        topicId: String(id || headerTitle),
        topicTitle: headerTitle,
        question: current.question,
        correctAnswer: current.answer,
        chosenAnswer: chosen,
        choices: current.choices,
      }, owner).catch((error) => {
        console.warn("[FocusPractice] mistake sync failed", error);
      });
    }

    void recordServerQuizAchievementAnswer(
      idx,
      isCorrect
    ).catch((error) => {
      console.warn(
        "[QuizAchievements] answer sync failed",
        error
      );
    });

    if (isCorrect) {
      setCorrect((c) => c + 1);

      emitDailyQuestProgress({
        type: "quiz_correct",
        amount: 1,
      });

      // 🪙 Normal quiz coins are now protected by both a per-topic daily
      // allowance and an all-quiz daily allowance. Legendary bonuses still
      // apply on top of the base quota.
      if (!owner) {
        const correctAward = awardCorrectAnswer({
          attemptId: attemptId.current,
          topicId: String(id || headerTitle),
          questionIndex: idx,
          question: current.question,
        });
        quizCoins.current?.guest(idx, correctAward);
        void correctAward
          .then((award) => {
            try {
              if (award.awarded) {
                const debtNote = coinCreditNote(award.coinsAwarded, award.debtPaid || 0);
                showToast(
                  debtNote
                    ? `Correct answer! ${debtNote}`
                    : `+${award.coinsAwarded} coins • Correct answer!`
                );
              } else if (award.reason === "duplicate") {
                return;
              } else if (award.reason === "daily_limit") {
                showToast(
                  "Correct! Daily Quiz Coin Goal complete • XP still counts."
                );
              } else {
                showToast(
                  `Correct! ${headerTitle} coin reward complete for today.`
                );
              }
            } catch {}
          })
          .catch((e) => {
            console.warn(
              "[Quiz] protected coin award failed",
              e
            );
          });
      }

      // 🌴 Per-question Island XP (small drip, hard to farm)
      try {
        if (!owner && addIslandXp) {
          void addIslandXp(
            2,
            "quiz_correct",
            {
              topicId: String(id),
              questionIndex: idx,
              question: current.question,
            }
          ).catch(() => {});
        }
      } catch {
        // ignore island XP errors
      }

      if (!isCorrect) {
        emitCompanionActivity({
          activity: "quiz",
          summary: "Missed that one.",
          award: false,
        });
        emitCompanionStudyContext({
          type: "quiz-miss",
          practice: similarPracticeQuestion(items, current),
        });
      }

    }

    if (autoRef.current) clearTimeout(autoRef.current);

    if (!isCorrect) {
      pendingNeedHelpAfterFeedbackRef.current =
        shouldOfferMidQuizHelp;
      setShowAnswerFeedback(true);
      return;
    }

    autoRef.current = setTimeout(() => {
      autoRef.current = null;
      next();
    }, ADVANCE_DELAY);
  }

  function continueAfterAnswerFeedback() {
    setShowAnswerFeedback(false);

    const shouldOfferNeedHelp =
      pendingNeedHelpAfterFeedbackRef.current;

    pendingNeedHelpAfterFeedbackRef.current = false;

    if (shouldOfferNeedHelp) {
      setNeedHelpMode("mid");
      return;
    }

    next();
  }

  function continueAfterNeedHelp() {
    setNeedHelpMode(null);
    next();
  }

  function openFocusPracticeFromNeedHelp() {
    if (autoRef.current) clearTimeout(autoRef.current);
    autoRef.current = null;
    setNeedHelpMode(null);
    setShowAnswerFeedback(false);
    pendingNeedHelpAfterFeedbackRef.current = false;

    if (!done) {
      studyXpEligibleRef.current = false;
    }

    router.replace("/focus-practice" as any);
  }

  function dismissEndNeedHelp() {
    setNeedHelpMode(null);
    setShowCongrats(true);
  }

  function finishNow() {
    if (autoRef.current) clearTimeout(autoRef.current);
    autoRef.current = null;
    setNeedHelpMode(null);
    setShowAnswerFeedback(false);
    pendingNeedHelpAfterFeedbackRef.current = false;
    studyXpEligibleRef.current = false;
    setDone(true);
  }

  function restart() {
    if (owner) {
      setLoading(true); setVerifiedError("");
      quizLive.current = false;
      void deleteContent(contentCacheKey(owner, "quiz-question", String(id))).catch(() => undefined);
      void verifiedSession.restart().then(() => { if (active.current) setReloadNonce(n => n + 1); })
        .catch(error => { if (active.current) { setLoading(false); setVerifiedError(kidSafeQuizMessage(error, "Quiz could not load. Retry to resume.")); } });
      return;
    }
    if (autoRef.current) clearTimeout(autoRef.current);
    autoRef.current = null;

    if (totalTimerRef.current) {
      clearInterval(totalTimerRef.current);
      totalTimerRef.current = null;
    }

    // Build a genuinely fresh quiz for every retake.
    // This reshuffles both question order and answer positions.
    const raw = getCardsById(String(id));
    const built = buildQuiz(raw as any, QUIZ_LEN);

    if (!built.length) {
      setNoData(true);
      return;
    }

    attemptId.current = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    quizCoins.current = createQuizSummary(attemptId.current);
    setItems(built);
    setIdx(0);
    setCorrect(0);
    setSelected(null);
    answered.current = false;
    setLocked(false);
    setDone(false);
    setTotalLeft(quizTotalTime);
    setNoData(false);

    loggedRef.current = false;
    notifiedRef.current = false;
    wrongStreakRef.current = 0;
    wrongTotalRef.current = 0;
    midNeedHelpShownRef.current = false;
    pendingNeedHelpAfterFeedbackRef.current = false;
    setNeedHelpMode(null);
    setShowAnswerFeedback(false);
    certificateCreatedRef.current = false;
    astralBonusGivenRef.current = false;
    studyXpEligibleRef.current = false;
    setShowCongrats(false);
    setLegendaryNotice(null);
    setPerfectBonusAward(null);
    setLastXp(null);
    setStudyAward(null);

    void beginNewServerQuizAchievementAttempt().catch(
      (error) => {
        console.warn(
          "[QuizAchievements] retake begin failed",
          error
        );
      }
    );
  }

  const mm = Math.floor(totalLeft / 60);
  const ss = String(totalLeft % 60).padStart(2, "0");

  // When quiz is finished: history, achievements, certificate, island XP
  useEffect(() => {
    if (!done) return;
    if (!total) return;
    if (loggedRef.current) return;
    if (owner && completionAuthorized !== attemptId.current) {
      const attempt = attemptId.current;
      const key = `@nova/verified-quiz-complete/v1/${owner}/${attempt}`;
      void withStorageLock(key, async () => {
        if (!active.current) return;
        if (await AsyncStorage.getItem(key)) { loggedRef.current = true; return; }
        if (!active.current) return;
        // Coins are already committed by the server. This device checkpoint
        // prevents re-running legacy local XP/history/certificate effects.
        await AsyncStorage.setItem(key, "1");
        if (active.current) setCompletionAuthorized(attempt);
      }).catch(() => showToast("Quiz saved online; reopen to retry saving device progress."));
      return;
    }

    const pct = total ? Math.round((correct / total) * 100) : 0;
    const topicId = String(id);
    emitCompanionActivity({ activity: "quiz", summary: quizFinishSummary(pct), award: true });

    // The guarded direct certificate writer below is the single source of truth.
    loggedRef.current = true;
    if (studyXpEligibleRef.current) {
      emitDailyQuestProgress({
        type: "quiz_completed",
        amount: 1,
        scorePercent: pct,
      });

      if (pct >= 80) {
        emitDailyQuestProgress({
          type: "quiz_score_80",
          amount: 1,
          scorePercent: pct,
        });
      }
    }

    // 🏆 A perfect score gets the full Daily Perfect Bonus once per topic/day.
    // This bonus is intentionally separate from the normal correct-answer quota.
    if (!owner && pct === 100) {
      const perfectAward = awardPerfectBonus({
        attemptId: attemptId.current,
        topicId,
        title: headerTitle,
      });
      quizCoins.current?.guest("perfect", perfectAward);
      void perfectAward
        .then((award) => {
          setPerfectBonusAward(award);

          if (award.awarded) {
            try {
              const debtNote = coinCreditNote(award.coinsAwarded, award.debtPaid || 0);
              showToast(
                debtNote
                  ? `Perfect score! ${debtNote}`
                  : `Perfect score! +${award.coinsAwarded} Daily Perfect Bonus`
              );
            } catch {}
          }
        })
        .catch((error) => {
          console.warn(
            "[Quiz] Daily Perfect Bonus failed",
            error
          );
        });
    }

    const summary = quizCoins.current;
    void summary?.finish(owner, () => active.current && quizCoins.current === summary);

    const durationSecRaw = quizTotalTime - totalLeft;
    const durationSec = durationSecRaw < 0 ? 0 : durationSecRaw;

    void addQuizHistory({
      topicId,
      title: headerTitle,
      total,
      correct,
      percent: pct,
    }, owner).catch(() => showToast("Quiz history could not be saved on this device."));

    void recordPractice(owner, {
      kind: owner ? "verified_quiz" : "quiz",
      topic: headerTitle,
      outcome: pct < 70 ? "incorrect" : "completed",
      durationSeconds: durationSec,
    });

    if (serverBackedQuizAchievements) {
      void finishServerQuizAchievementAttempt()
        .then((result) => {
          if (!result.completed) {
            return;
          }


          if (
            result.achievementIds.length > 0 &&
            typeof (ach as any)
              .onServerQuizAchievementsEligible ===
              "function"
          ) {
            (
              ach as any
            ).onServerQuizAchievementsEligible(
              result.achievementIds
            );
          }
        })
        .catch((error) => {
          console.warn(
            "[QuizAchievements] server finish failed",
            error
          );
        });
    } else {
      if (
        ach &&
        typeof (ach as any).onQuizFinished ===
          "function"
      ) {
        try {
          const maybePromise = (
            ach as any
          ).onQuizFinished(
            pct,
            topicTaxonomy.subject,
            {
              topicId,
              title: headerTitle,
              discipline:
                topicTaxonomy.discipline,
              correct,
              total,
              durationSec,
              remainingSeconds:
                totalLeft,
            }
          );

          if (
            maybePromise &&
            typeof maybePromise?.catch ===
              "function"
          ) {
            maybePromise.catch(() => {});
          }
        } catch {}
      }

      try {
        quizFinished(
          correct,
          durationSec,
          total,
          topicTaxonomy.subject
        );
      } catch {}
    }
if (studyXpEligibleRef.current) {
      void awardQuizStudyXp({
        topicId,
        scorePercent: pct,
      })
        .then((award) => {
          setStudyAward(award);
        })
        .catch((error) => {
          console.warn(
            "[StudyProgress] quiz award failed",
            error
          );
        });
    }

    // 🌴 Island XP: gentle, non-abusable scaling from quizzes
    try {
      if (!owner && addIslandXp) {
        const xpPerCorrect = 2; // matches the small drip from per-question events
        const baseXp = correct * xpPerCorrect;

        // Modest bonus XP based on performance
        let bonusXp = 0;

        if (pct >= 80 && pct < 90) {
          bonusXp += 4;
        } else if (pct >= 90 && pct < 100) {
          bonusXp += 6;
        } else if (pct === 100) {
          bonusXp += 10;
        }

        const totalXp = baseXp + bonusXp;

        setLastXp(totalXp > 0 ? totalXp : 0); // store for UI

        if (totalXp > 0) {
          void addIslandXp(
            totalXp,
            "quiz",
            {
              topicId,
              title: headerTitle,
              totalQuestions: total,
              correct,
              percent: pct,
            }
          ).catch(() => {});
        }
      } else if (!owner) {
        setLastXp(0);
      }
    } catch {
      // ignore island XP errors, but keep whatever lastXp we computed
    }

    // 🔹 Create one certificate per quiz attempt.
    if (
      pct >= 80 &&
      !certificateCreatedRef.current
    ) {
      certificateCreatedRef.current = true;

      (async () => {
        let certificateCreated = false;

        try {
          const name =
            getDisplayName();

          await createCertificate({
            name,
            quizTitle:
              headerTitle,
            scorePct: pct,
          });

          certificateCreated = true;
        } catch (error) {
          certificateCreatedRef.current =
            false;

          console.warn(
            "[Quiz] createCertificate failed",
            error
          );
        }

        if (
          !certificateCreated ||
          !hasAstralNova ||
          astralCertificateBonus <=
            0 ||
          astralBonusGivenRef.current
        ) {
          return;
        }

        astralBonusGivenRef.current =
          true;

        // Registered balances are updated only by server-verified operations.
        if (owner) return;
        try {
          const credited = await awardGuestCertificate(AsyncStorage, astralTopicBonusStorageKey,
            certificateReward.totalCoins, () => active.current);
          if (!credited) {
            setLegendaryNotice("Astral Nova's 500-coin bonus was already claimed for this topic.");
            return;
          }
          await refreshCoins({ onVerifiedBalance(balance) {
            if (active.current) celebrateExtra(null, "certificate", astralTopicBonusStorageKey,
              certificateReward.totalCoins, balance);
          } });
          if (!active.current) return;
          setLegendaryNotice(
            certificateReward.aetherwyrmBonus > 0
              ? `Astral Nova awakened · +${certificateReward.totalCoins} coins with Aetherwyrm`
              : `Astral Nova awakened · +${certificateReward.totalCoins} bonus coins`
          );
        } catch (error) {
          astralBonusGivenRef.current =
            false;

          console.warn(
            "[Quiz] Astral Nova certificate bonus failed",
            error
          );
        }
      })();
    }

    if (!notifiedRef.current) {
      notifiedRef.current = true;

      if (
        wrongTotalRef.current >
        NEED_HELP_TOTAL_WRONG_THRESHOLD
      ) {
        setShowCongrats(false);
        setNeedHelpMode("end");
      } else {
        setShowCongrats(true);
      }
    }
  }, [
    completionAuthorized,
    done,
    total,
    correct,
    totalLeft,
    id,
    headerTitle,
    topicTaxonomy,
    serverBackedQuizAchievements,
    finishServerQuizAchievementAttempt,
    ach,
    getDisplayName,
    addIslandXp,
    awardQuizStudyXp,
    awardPerfectBonus,
    quizTotalTime,
    hasAstralNova,
    astralCertificateBonus,
    refreshCoins,
    owner,
    certificateReward,
    showToast,
    astralTopicBonusStorageKey,
  ]);

  // Render states

  if (owner && verifiedError) {
    return <QuizShell onExit={exitQuiz}><Text style={S.title}>Quiz paused</Text><Text style={{ color: "#fff", marginVertical: 16 }}>{verifiedError}</Text>
      <Pressable accessibilityRole="button" style={[S.btn, S.solid]} onPress={() => { void loadVerified(); }}><Text style={S.btnTxt}>Retry saved quiz</Text></Pressable>
      <Pressable accessibilityRole="button" style={[S.btn, S.outline]} onPress={restart}><Text style={S.btnTxt}>Start new quiz</Text></Pressable>
      <Pressable accessibilityRole="button" style={[S.btn, S.outline]} onPress={() => router.replace("/(tabs)/quiz")}><Text style={S.btnTxt}>Topics</Text></Pressable>
    </QuizShell>;
  }

  if (loading) {
    return (
      <QuizShell onExit={exitQuiz}>
        <View style={S.center}>
          <ActivityIndicator color={CYAN} />
          <Text style={[S.dim, { color: CYAN }]}>
            Loading {headerTitle}…
          </Text>
        </View>
      </QuizShell>
    );
  }

  if (noData) {
    return (
      <QuizShell onExit={exitQuiz}>
        <Text style={S.title}>{headerTitle}</Text>
        <Text style={S.result}>
          No questions are available for this topic yet.
        </Text>
        <View style={{ height: 12 }} />
        <Pressable
          style={[S.btn, S.outline]}
          onPress={() => router.replace("/(tabs)/quiz")}
        >
          <Text style={S.btnTxt}>Topics</Text>
        </Pressable>
      </QuizShell>
    );
  }

  if (done || !current) {
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const earnedCert = pct >= 80;

    return (
      <QuizShell onExit={exitQuiz}>
        <Text style={S.title}>{headerTitle}</Text>
        <Text style={S.result}>
          Score: {correct} / {total} ({pct}%).
        </Text>

        {typeof lastXp === "number" && lastXp > 0 && (
          <Text style={S.xpText}>Island XP gained: +{lastXp}</Text>
        )}

        {studyAward ? (
          <View style={S.studyXpCard}>
            <Text style={S.studyXpTitle}>
              +{studyAward.xpAwarded} STUDY XP
            </Text>

            <Text style={S.studyXpText}>
              Level {studyAward.levelAfter} •{" "}
              {studyAward.xpIntoLevel} /{" "}
              {studyAward.xpForNextLevel} XP
              toward the next level
            </Text>

            <Text style={S.studyXpSubtext}>
              {studyAward.leveledUp
                ? `LEVEL UP! You reached Study Level ${studyAward.levelAfter}.`
                : studyAward.fullReward
                ? "Full daily topic reward"
                : "Practice reward • this topic already earned its full XP today"}
            </Text>

            <Text style={S.studyXpExplainer}>
              Study XP raises your Study Level. View your overall
              progress in Achievements.
            </Text>
          </View>
        ) : !studyXpEligibleRef.current ? (
          <Text style={S.studyXpHint}>
            Complete all quiz questions to earn Study XP.
          </Text>
        ) : null}

        {pct === 100 ? (
          <View style={S.perfectResultCard}>
            <Text style={S.perfectResultTitle}>
              🏆 DAILY PERFECT
            </Text>
            <Text style={S.perfectResultText}>
              {perfectBonusAward?.awarded
                ? coinCreditNote(perfectBonusAward.coinsAwarded, perfectBonusAward.debtPaid || 0)
                  || `+${perfectBonusAward.coinsAwarded} bonus coins for a perfect ${headerTitle} quiz today!`
                : perfectBonusAward?.alreadyClaimed
                ? `Today's Perfect Bonus for ${headerTitle} was already claimed. Your perfect score still counts.`
                : owner ? "Perfect score recorded. No new bonus was confirmed for this attempt."
                : "Checking today's Perfect Bonus…"}
            </Text>
          </View>
        ) : null}

        {legendaryNotice ? (
          <View style={S.legendaryResultCard}>
            <Text style={S.legendaryResultTitle}>
              ✦ Legendary ability activated
            </Text>
            <Text style={S.legendaryResultText}>
              {legendaryNotice}
            </Text>
          </View>
        ) : null}

        <View style={{ height: 12 }} />
        <View style={S.row}>
          <Pressable
            style={[S.btn, S.outline]}
            onPress={() => router.replace("/(tabs)/quiz")}
          >
            <Text style={S.btnTxt}>Topics</Text>
          </Pressable>
          <View style={{ width: 10 }} />
          <Pressable style={[S.btn, S.solid]} onPress={restart}>
            <Text style={S.btnTxt}>Start Over</Text>
          </Pressable>
        </View>

        {needHelpMode === "end" ? (
          <View style={S.modalBackdrop}>
            <View style={S.modalCard}>
              <Text style={S.modalTitle}>
                Want some focused help?
              </Text>
              <Text style={S.modalText}>
                You missed {wrongTotalRef.current} questions in this quiz.
                Nova saved the questions that gave you trouble and can build
                focused practice around them.
              </Text>

              <View style={S.modalButtons}>
                <Pressable
                  style={[S.btn, S.solid, { flex: 1 }]}
                  onPress={openFocusPracticeFromNeedHelp}
                >
                  <Text style={S.btnTxt}>Open Focus Practice</Text>
                </Pressable>

                <View style={{ width: 10 }} />

                <Pressable
                  style={[S.btn, S.outline, { flex: 1 }]}
                  onPress={dismissEndNeedHelp}
                >
                  <Text style={S.btnTxt}>Not Now</Text>
                </Pressable>
              </View>

              <Text style={S.needHelpHint}>
                Focus Practice uses your saved mistakes for targeted review.
              </Text>
            </View>
          </View>
        ) : null}

        {showCongrats && (
          <View style={S.modalBackdrop}>
            <View style={S.modalCard}>
              <Text style={S.modalTitle}>
                {earnedCert ? "Quiz complete! 🎉" : "Quiz complete"}
              </Text>
              <Text style={S.modalText}>
                You scored {pct}%.
                {"\n"}
                {earnedCert
                  ? "You also unlocked a certificate for this quiz. Tap below to view it, or open the Achievements tab to see what you’ve unlocked."
                  : "Check the Achievements tab to see what you’ve unlocked and what’s next."}
              </Text>

              {earnedCert && hasAstralNova ? (
                <Text style={S.astralModalText}>
                  ✦ Astral Nova grants +
                  {astralCertificateBonus} certificate coins.
                </Text>
              ) : null}

              <View style={S.modalButtons}>
                {earnedCert && (
                  <>
                    <Pressable
                      style={[S.btn, S.solid, { flex: 1 }]}
                      onPress={() => {
                        setShowCongrats(false);
                        router.push("/certificates");
                      }}
                    >
                      <Text style={S.btnTxt}>View Certificate</Text>
                    </Pressable>
                    <View style={{ width: 10 }} />
                  </>
                )}

                <Pressable
                  style={[S.btn, S.outline, { flex: 1 }]}
                  onPress={() => {
                    setShowCongrats(false);
                    router.push("/achievements");
                  }}
                >
                  <Text style={S.btnTxt}>View Achievements</Text>
                </Pressable>
              </View>

              <View style={{ height: 10 }} />
              <Pressable
                style={[S.btn, S.outline, { marginTop: 4 }]}
                onPress={() => setShowCongrats(false)}
              >
                <Text style={S.btnTxt}>Close</Text>
              </Pressable>
            </View>
          </View>
        )}
      </QuizShell>
    );
  }

  // Active quiz view
  return (
    <QuizShell onExit={exitQuiz} question={idx}>
      <View style={S.headerRow}>
        <Text style={S.title}>{headerTitle}</Text>
        <Text style={[S.meta, totalLeft <= 20 ? S.danger : undefined]}>
          {owner ? "Online quiz • progress saved" : `⏳ ${mm}:${ss}`}
        </Text>
      </View>

      <Text style={S.meta}>
        Question {idx + 1} / {total}
      </Text>

      <View
        style={S.quizCoinTrack}
        accessibilityRole="progressbar"
        accessibilityLabel="Quiz progress"
        accessibilityValue={{ min: 0, now: idx + 1, max: total }}
      >
        <View style={[S.quizCoinFill, { backgroundColor: "#4FE1D1", width: `${(idx + 1) / total * 100}%` }]} />
      </View>

      {!!connectionNote && <Text accessibilityLiveRegion="polite" style={[S.dim, { color: "#E1F5FF" }]}>{connectionNote}</Text>}
      {retryCached && <Pressable accessibilityRole="button" style={[S.btn, S.solid]} onPress={() => { void loadVerified(); }}>
        <Text style={S.btnTxt}>Retry saved quiz</Text>
      </Pressable>}
      <Text textBreakStrategy="balanced" lineBreakStrategyIOS="standard" style={S.qText}>{current.question}</Text>

      <View style={{ height: 10 }} />

      {current.choices.map((opt, i) => {
        const isPicked = selected === i;
        const isRight = locked && opt === current.answer;
        const isWrong = locked && isPicked && !isRight;

        return (
          <Pressable
            key={`${i}-${opt}`}
            accessibilityLabel={`${String.fromCharCode(65 + i)}. ${opt}`}
            accessibilityRole="button"
            accessibilityState={{ disabled: locked, selected: isPicked }}
            disabled={locked}
            onPress={() => onPick(i)}
            style={[
              S.choice,
              isPicked && S.choicePicked,
              isRight && S.choiceRight,
              isWrong && S.choiceWrong,
            ]}
          >
            <View style={S.optionTag}>
              <Text style={S.optionLetter}>{String.fromCharCode(65 + i)}</Text>
            </View>
            <Text style={[S.choiceTxt, isRight && S.choiceTxtRight]}>
              {opt}
            </Text>
          </Pressable>
        );
      })}

      <View style={{ height: 12 }} />
      <View style={S.headerRow}>
        <Text style={S.meta}>Correct: {correct}</Text>
        <Text style={S.meta}>Remaining: {total - (idx + 1)}</Text>
      </View>

      <View style={{ height: 14 }} />
      <View style={S.row}>
        <Pressable accessibilityRole="button" style={[S.btn, S.solid]} onPress={finishNow}>
          <Text style={S.btnTxt}>Finish</Text>
        </Pressable>
      </View>

      <View style={S.quizCoinMeter}>
        <View style={S.quizCoinMeterHeader}>
          <Text style={S.quizCoinMeterTitle}>
            🪙 Today’s Quiz Coins
          </Text>
          <Text style={S.quizCoinMeterValue}>
            {quizCoinEconomyReady
              ? `${dailyActualCoinsEarned} / ${dailyActualCoinLimit}`
              : "Loading…"}
          </Text>
        </View>

        <View style={S.quizCoinTrack}>
          <View
            style={[
              S.quizCoinFill,
              { width: `${dailyProgress * 100}%` },
            ]}
          />
        </View>

        <Text style={S.quizCoinMeterSubtext}>
          {dailyRegularRemaining > 0
            ? `${dailyRegularRemaining} regular quiz coins available today`
            : "Daily Quiz Coin Goal complete • quizzes still earn XP and progress"}
        </Text>

        <View style={S.topicCoinRow}>
          <Text style={S.topicCoinLabel}>
            {headerTitle} today
          </Text>
          <Text style={S.topicCoinValue}>
            {currentTopicActualCoinsEarned} / {currentTopicActualCoinLimit}
          </Text>
        </View>

        <View style={S.topicCoinTrack}>
          <View
            style={[
              S.topicCoinFill,
              { width: `${topicProgress * 100}%` },
            ]}
          />
        </View>

        <Text style={S.quizCoinPerfectText}>
          {perfectBonusClaimedForTopic
            ? `✓ Daily Perfect Bonus claimed for this topic`
            : `🏆 Perfect score today: +${perfectBonusPreviewCoins} bonus coins`}
        </Text>

        {perfectBonusActualCoinsEarnedToday > 0 ? (
          <Text style={S.quizCoinBonusTodayText}>
            Perfect bonuses earned today: +
            {perfectBonusActualCoinsEarnedToday}
          </Text>
        ) : null}
      </View>

      {hasChronoFox ? (
        <View style={S.chronoCard}>
          <Text style={S.chronoTitle}>
            ◷ CHRONO FOX ACTIVE
          </Text>
          <Text style={S.legendaryAbilityText}>
            The last {chronoExtraMinutes}:00 of this clock is Chrono Fox's extra time.
            Starting time {Math.floor(quizTotalTime / 60)}:00.
          </Text>
        </View>
      ) : null}

      {hasAetherwyrm ? (
        <Text style={S.legendaryAbilityText}>Aetherwyrm +20% is included in these coin rewards.</Text>
      ) : null}

      {hasAstralNova ? (
        <View style={S.astralCard}>
          <Text style={S.astralTitle}>
            ✦ ASTRAL NOVA ACTIVE
          </Text>
          <Text style={S.legendaryAbilityText}>
            Earn +
            {astralCertificateBonus} bonus
            coins when this quiz awards a
            certificate.
          </Text>
        </View>
      ) : null}

      {showAnswerFeedback ? (
        <View style={S.modalBackdrop}>
          <View style={S.modalCard}>
            <Text style={S.modalTitle}>
              Let’s learn from that one
            </Text>

            <Text style={S.feedbackLabel}>
              Your answer
            </Text>
            <Text style={S.feedbackWrong}>
              {selected != null
                ? current.choices[selected]
                : "No answer selected"}
            </Text>

            <Text style={S.feedbackLabel}>
              Correct answer
            </Text>
            <Text style={S.feedbackCorrect}>
              {current.answer}
            </Text>

            <Text style={S.feedbackLabel}>Why</Text>
            <Text style={S.feedbackWhy}>
              {current.explanation ||
                "A detailed explanation has not been added to this question yet. The correct answer above is still saved for Focus Practice."}
            </Text>

            <Pressable
              style={[S.btn, S.solid]}
              onPress={continueAfterAnswerFeedback}
            >
              <Text style={S.btnTxt}>Continue</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {needHelpMode === "mid" ? (
        <View style={S.modalBackdrop}>
          <View style={S.modalCard}>
            <Text style={S.modalTitle}>Need a little help?</Text>
            <Text style={S.modalText}>
              You missed 3 questions in a row. Nova has been saving the
              questions that give you trouble and can turn them into focused
              practice.
            </Text>

            <View style={S.modalButtons}>
              <Pressable
                style={[S.btn, S.solid, { flex: 1 }]}
                onPress={openFocusPracticeFromNeedHelp}
              >
                <Text style={S.btnTxt}>Practice Now</Text>
              </Pressable>

              <View style={{ width: 10 }} />

              <Pressable
                style={[S.btn, S.outline, { flex: 1 }]}
                onPress={continueAfterNeedHelp}
              >
                <Text style={S.btnTxt}>Keep Going</Text>
              </Pressable>
            </View>

            <Text style={S.needHelpHint}>
              Nova only gives this mid-quiz suggestion once per attempt.
            </Text>
          </View>
        </View>
      ) : null}
    </QuizShell>
  );
}

export const S = StyleSheet.create({
  container: { paddingHorizontal: 18, paddingTop: 8, maxWidth: 680, width: "100%", alignSelf: "center" },
  exit: { minHeight: BACK_TAP_TARGET, justifyContent: "center", paddingHorizontal: 18, maxWidth: 680, width: "100%", alignSelf: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.8 },

  title: {
    fontSize: 22,
    fontWeight: "900",
    color: "#F4F9FF",
    marginBottom: 4,
  },
  qText: {
    fontSize: 21,
    color: "#F4F9FF",
    marginTop: 22,
    fontWeight: "800",
    lineHeight: 30,
  },

  headerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },

  meta: { fontSize: 14, color: "#73F5DF", opacity: 0.9, fontWeight: "700" },
  danger: { color: "#ff6b6b", fontWeight: "900" },

  quizCoinMeter: {
    marginTop: 12,
    marginBottom: 2,
    paddingVertical: 12,
    paddingHorizontal: 13,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: "rgba(0,229,255,0.72)",
    backgroundColor: "rgba(3,18,34,0.76)",
  },
  quizCoinMeterHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  quizCoinMeterTitle: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
  },
  quizCoinMeterValue: {
    color: "#67E8F9",
    fontSize: 13,
    fontWeight: "900",
  },
  quizCoinTrack: {
    height: 10,
    marginTop: 9,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1,
    borderColor: "rgba(0,229,255,0.28)",
  },
  quizCoinFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: CYAN,
  },
  quizCoinMeterSubtext: {
    marginTop: 7,
    color: "#B6EAF3",
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 16,
  },
  topicCoinRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  topicCoinLabel: {
    color: "#D8F7FF",
    fontSize: 11,
    fontWeight: "800",
    flex: 1,
  },
  topicCoinValue: {
    color: "#9BDFFF",
    fontSize: 11,
    fontWeight: "900",
  },
  topicCoinTrack: {
    height: 6,
    marginTop: 5,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  topicCoinFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#67E8F9",
  },
  quizCoinPerfectText: {
    marginTop: 9,
    color: "#FDE68A",
    fontSize: 11,
    fontWeight: "900",
    lineHeight: 16,
  },
  quizCoinBonusTodayText: {
    marginTop: 3,
    color: "#C4B5FD",
    fontSize: 10,
    fontWeight: "800",
  },

  studyXpCard: {
    marginTop: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#00E5FF",
    backgroundColor: "rgba(0,229,255,0.08)",
    shadowColor: "#00E5FF",
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  studyXpTitle: {
    color: "#00E5FF",
    fontSize: 18,
    fontWeight: "900",
    textAlign: "center",
  },
  studyXpText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 5,
  },
  studyXpSubtext: {
    color: "#9BDFFF",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 5,
    lineHeight: 17,
  },
  studyXpHint: {
    color: "#9BDFFF",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 10,
  },
  studyXpExplainer: {
    color: "#CFEAF7",
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 17,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,229,255,0.22)",
  },

  optionTag: { minWidth: 32, minHeight: 32, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "rgba(79,225,209,0.12)" },
  optionLetter: { color: "#73F5DF", fontWeight: "900", fontSize: 15 },
  choice: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#27576D",
    marginVertical: 6,
    backgroundColor: "#102D42",
  },
  choicePicked: {
    backgroundColor: "rgba(0, 229, 255, 0.14)",
  },
  choiceRight: {
    backgroundColor: "rgba(57, 255, 20, 0.22)",
    borderColor: NEON,
    shadowColor: NEON,
    shadowOpacity: 0.75,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  choiceTxtRight: { color: NEON, fontWeight: "900" },
  choiceWrong: {
    backgroundColor: "rgba(255, 107, 107, 0.18)",
    borderColor: "#ff6b6b",
  },
  choiceTxt: {
    flex: 1,
    fontSize: 16,
    color: "#ECF7FF",
    fontWeight: "800",
    lineHeight: 22,
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  btn: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: "center",
    flex: 1,
    minHeight: 48,
    justifyContent: "center",
  },
  btnTxt: { color: CYAN, fontWeight: "900", textAlign: "center" },

  solid: {
    backgroundColor: "rgba(0, 229, 255, 0.12)",
    borderWidth: 1.5,
    borderColor: CYAN,
  },
  outline: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: CYAN,
  },

  result: { fontSize: 18, color: CYAN, marginTop: 6, fontWeight: "800" },

  xpText: {
    marginTop: 6,
    fontSize: 15,
    fontWeight: "800",
    color: NEON,
  },
  chronoCard: {
    marginTop: 10,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: "#F59E0B",
    backgroundColor:
      "rgba(120,53,15,0.30)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  astralCard: {
    marginTop: 10,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: "#E879F9",
    backgroundColor:
      "rgba(88,28,135,0.30)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chronoTitle: {
    color: "#FDE68A",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  astralTitle: {
    color: "#F5D0FE",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  legendaryAbilityText: {
    marginTop: 4,
    color: "#E2E8F0",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
  },
  perfectResultCard: {
    marginTop: 12,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: "#FBBF24",
    backgroundColor: "rgba(120,53,15,0.28)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  perfectResultTitle: {
    color: "#FDE68A",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  perfectResultText: {
    marginTop: 4,
    color: "#FFF7D6",
    fontSize: 13,
    fontWeight: "800",
    lineHeight: 18,
  },
  legendaryResultCard: {
    marginTop: 12,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: "#E879F9",
    backgroundColor:
      "rgba(88,28,135,0.28)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  legendaryResultTitle: {
    color: "#F5D0FE",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  legendaryResultText: {
    marginTop: 4,
    color: "#F8FAFC",
    fontSize: 13,
    fontWeight: "800",
  },

  modalBackdrop: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCard: {
    width: "88%",
    borderRadius: 16,
    padding: 18,
    backgroundColor: "#03131E",
    borderWidth: 1.5,
    borderColor: CYAN,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: CYAN,
    marginBottom: 6,
  },
  modalText: {
    fontSize: 14,
    color: "#CFEAF7",
    marginBottom: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  astralModalText: {
    marginTop: -4,
    marginBottom: 14,
    color: "#F5D0FE",
    fontSize: 13,
    fontWeight: "900",
    lineHeight: 18,
  },
  modalButtons: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  needHelpHint: {
    marginTop: 12,
    color: "#9BDFFF",
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 16,
    textAlign: "center",
    opacity: 0.9,
  },
  feedbackLabel: {
    marginTop: 8,
    marginBottom: 4,
    color: "#9BDFFF",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  feedbackWrong: {
    marginBottom: 8,
    color: "#FF9B9B",
    fontSize: 15,
    fontWeight: "800",
    lineHeight: 21,
  },
  feedbackCorrect: {
    marginBottom: 8,
    color: NEON,
    fontSize: 15,
    fontWeight: "900",
    lineHeight: 21,
  },
  feedbackWhy: {
    marginBottom: 16,
    color: "#E2F7FB",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
  },


});
