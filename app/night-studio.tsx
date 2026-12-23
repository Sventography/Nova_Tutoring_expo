import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text as NativeText, TextInput, View, type TextProps } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StudyStage } from "../features/immersive/StudyStage";
import Portrait from "../features/lightingLab/Portrait";
import { REMBRANDT, lightingPattern } from "../features/lightingLab/model";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { useFocusEffect, useLocalSearchParams, useRouter, useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACK_TAP_TARGET, topSafePadding } from "./_lib/screenChrome";
import { useCoins } from "./context/CoinsContext";
import { useUser } from "./context/UserContext";
import { NightStudioSplash } from "../features/nightStudio/NightStudioSplash";
import { NightStudioHeader } from "../features/nightStudio/NightStudioHeader";
import { TopicBrowser } from "../features/nightStudio/TopicBrowser";
import { NovaStudioTour, NIGHT_STUDIO_TOUR_STEPS } from "../features/nightStudio/NovaStudioTour";
import { DemoPaywallModal } from "../features/nightStudio/DemoPaywallModal";
import { NIGHT_STUDIO_THEME } from "../features/nightStudio/theme";
import { hasCompletedTour, markTourComplete } from "../features/nightStudio/tourStorage";
import { useNightStudioDemo } from "../features/nightStudio/useNightStudioDemo";
import { consumeResumeWorkspace, markResumeWorkspace, peekResumeWorkspace } from "../features/nightStudio/visit";
import { buildJournalCopy } from "./_lib/journalModel";
import { saveJournalCopy, syncJournal } from "./_lib/journalStorage";
import { recordPractice } from "../features/parentCorner/activityStore";
import { readStory } from "./_lib/nightStory";
import { harmonyWave, waveBase64 } from "./_lib/harmonyAudio";
import {
  INTERESTS,
  challengeById,
  challengesFor,
  freshNight,
  nightRecall,
  LESSON_COINS,
  type Challenge,
  type InterestId,
} from "./_lib/nightCatalog";

import { readStudio, studioKey, updateStudio, type StudioProgress } from "../features/nightStudio/progress";
import { NightStudioB2BBanner } from "../features/nightStudio/NightStudioB2BBanner";
import { FlagshipStudioDeck } from "../features/nightStudio/FlagshipStudioDeck";
import { FlagshipStudioStage } from "../features/nightStudio/FlagshipStudioStage";
import { useImmersiveMode } from "../features/immersive/useImmersiveMode";
import { nightStudioHaptic } from "../features/nightStudio/v2/haptics";
import {
  nightStudioDeepLinkGuardKey,
  nightStudioParamString,
  nightStudioVisibleSurface,
  resolveNightStudioDeepLink,
  type FlagshipStudioCard,
} from "../features/nightStudio/flagshipCatalog";
import { celebrateExtra } from "../features/learning/coinCelebration";
import { readRewardBalance } from "../features/learning/readRewardBalance";
import { verifiedWalletRequest } from "../features/commerce/verifiedWalletRequest";

function useStudioPalette() {
  return {
    id: "night-studio",
    text: NIGHT_STUDIO_THEME.text,
    card: NIGHT_STUDIO_THEME.card,
    border: NIGHT_STUDIO_THEME.hairline,
    gold: NIGHT_STUDIO_THEME.champagne,
    accent: NIGHT_STUDIO_THEME.gold,
    bg: NIGHT_STUDIO_THEME.bg,
    cardText: NIGHT_STUDIO_THEME.muted,
    gradient: ["#161820", "#0E0F14"] as [string, string],
    isDark: true,
  };
}

function Text({ style, ...props }: TextProps) {
  const tokens = useStudioPalette();
  return <NativeText {...props} style={[styles.body, { color: tokens.text }, style]} />;
}

export default function NightStudioScreen() {
  const { ready, session } = useUser();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: NIGHT_STUDIO_THEME.bg }}>
        <ActivityIndicator color={NIGHT_STUDIO_THEME.gold} accessibilityLabel="Loading Night Studio" />
      </View>
    );
  }
  const owner = session?.user?.is_anonymous ? null : session?.user?.id ?? null;
  return <NightStudioBody key={studioKey(owner)} owner={owner} />;
}

function NightStudioBody({ owner }: { owner: string | null }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const insideTabLayout = (useSegments() as readonly string[]).includes("(tabs)");
  const tokens = useStudioPalette();
  const { coins, refreshCoins } = useCoins();
  const demo = useNightStudioDemo(owner);
  const key = studioKey(owner);
  const [save, setSave] = useState<StudioProgress | null>(null);
  // Keep the three in-progress activities mounted so returning to a bench
  // restores its work, including unsent writing, until the studio closes.
  const [opened, setOpened] = useState<string[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const params = useLocalSearchParams<{
    topic?: string | string[];
    studio?: string | string[];
    module?: string | string[];
    ts?: string | string[];
  }>();
  const studioParam = nightStudioParamString(params.studio);
  const topicParam = nightStudioParamString(params.topic);
  const moduleParam = nightStudioParamString(params.module);
  const tsParam = nightStudioParamString(params.ts);
  const deepLink = useMemo(
    () => resolveNightStudioDeepLink({ studio: studioParam, topic: topicParam, module: moduleParam }),
    [studioParam, topicParam, moduleParam],
  );
  const deepLinkKey = useMemo(
    () => nightStudioDeepLinkGuardKey({ studio: studioParam, topic: topicParam, module: moduleParam, ts: tsParam }),
    [studioParam, topicParam, moduleParam, tsParam],
  );
  const [entered, setEntered] = useState(() => peekResumeWorkspace() || Boolean(deepLink));
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [paywall, setPaywall] = useState(false);
  const [activeStudio, setActiveStudio] = useState<FlagshipStudioCard | null>(null);
  const [handledDeepLinkKey, setHandledDeepLinkKey] = useState<string | null>(null);
  const deepLinkHandled = useRef<string | null>(null);
  const filing = useRef(false);
  const active = useRef(false);
  const expiredPrompted = useRef(false);
  const activeStudioRef = useRef(activeStudio);
  const currentLessonRef = useRef(current);
  const demoRef = useRef(demo);
  const studioFocusedRef = useRef(false);
  activeStudioRef.current = activeStudio;
  currentLessonRef.current = current;
  demoRef.current = demo;

  const resumeOpenDemoClock = useCallback(() => {
    const demoNow = demoRef.current;
    if (!demoNow.ready || demoNow.expired) return;
    const studio = activeStudioRef.current;
    const lessonId = currentLessonRef.current;
    if (studio) {
      void demoNow.startLesson(studio.wave, studio.id);
      return;
    }
    if (!lessonId) return;
    const lesson = challengeById(lessonId);
    if (lesson) void demoNow.startLesson(lesson.interest, lesson.id);
  }, []);

  const leaveStudio = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/discover");
  }, [router]);

  useFocusEffect(useCallback(() => {
    studioFocusedRef.current = true;
    if (consumeResumeWorkspace()) setEntered(true);
    resumeOpenDemoClock();
    return () => {
      studioFocusedRef.current = false;
      // Pause the demo clock on blur, but keep the open bench so a tab
      // switch does not wipe tonight's lesson or flagship studio.
      if (!peekResumeWorkspace()) {
        void demoRef.current.pauseLesson();
        setTourStep(null);
      }
    };
  }, [resumeOpenDemoClock]));

  useEffect(() => {
    if (!studioFocusedRef.current) return;
    resumeOpenDemoClock();
  }, [demo.ready, demo.expired, resumeOpenDemoClock]);

  useEffect(() => {
    if (!demo.ready) return;
    if (current || activeStudio) return;
    void demo.pauseLesson();
  }, [current, activeStudio, demo.pauseLesson, demo.ready]);

  useEffect(() => {
    if (!demo.expired) {
      expiredPrompted.current = false;
      return;
    }
    if (expiredPrompted.current) return;
    expiredPrompted.current = true;
    setCurrent(null);
    setActiveStudio(null);
    void demo.pauseLesson();
    setPaywall(true);
  }, [demo.expired, demo.pauseLesson]);

  useEffect(() => {
    active.current = true;
    let live = true;
    void readStudio(key).then(next => {
      if (!live) return;
      setSave(next);
    }).catch(() => { if (live) setStatus("Could not read tonight. Retry to open your progress."); });
    return () => { live = false; active.current = false; };
  }, [key, attempt]);

  function lock() {
    if (filing.current) return false;
    filing.current = true;
    setBusy(true);
    setStatus("");
    return true;
  }
  function unlock() {
    filing.current = false;
    if (active.current) setBusy(false);
  }

  async function finish(challenge: Challenge) {
    if (!save || save.done.includes(challenge.id) || !lock()) return false;
    try {
      const copy = buildJournalCopy("night-studio", challenge.id, challenge.title, challenge.lesson, "Night Studio");
      const saved = await saveJournalCopy(owner, copy);
      const next = await updateStudio(key, current => ({ ...current, done: [...new Set([...current.done, challenge.id])] }));
      void recordPractice(owner, { kind: "night_studio", topic: challenge.title, outcome: "completed", durationSeconds: 0 });
      if (active.current) {
        setSave(next);
        setStatus(saved.syncFailed ? "Lesson saved on this device. Journal sync can retry." : "Lesson filed in your Journal.");
      }
      return true;
    } catch {
      if (active.current) {
        setStatus("Could not confirm the lesson save. Try the activity again.");
        setAttempt(value => value + 1);
      }
      return false;
    } finally { unlock(); }
  }

  async function claim(lesson: Challenge, choice: number) {
    if (!owner || !save?.done.includes(lesson.id) || save.paid.includes(lesson.id) || !lock()) return;
    try {
      await syncJournal(owner);
      if (!active.current) return;
      const before = await readRewardBalance(owner);
      if (!active.current) return;
      const receipt = await verifiedWalletRequest(owner, "night-studio", { lesson_id: lesson.id, choice });
      if (!active.current) return;
      if (receipt.status === "incorrect") {
        setStatus("Try another takeaway for this lesson.");
        return;
      }
      if ((receipt.status !== "applied" && receipt.status !== "duplicate") ||
          receipt.lesson_id !== lesson.id || !Number.isSafeInteger(receipt.balance) || receipt.balance < 0) {
        throw Error("Reward not confirmed.");
      }
      const next = await updateStudio(key, current => ({ ...current, paid: [...new Set([...current.paid, lesson.id])] }));
      if (active.current) {
        setSave(next);
        setStatus(receipt.status === "duplicate" ? "Reward was already credited." : "Reward confirmed.");
        void refreshCoins({ onVerifiedBalance(balance) {
          if (!active.current || receipt.status !== "applied" || balance !== receipt.balance) return;
          // Legacy replies omit the net amount. Confirm the full eight-coin increase first.
          const amount = receipt.net_coins === undefined && before !== null && balance === before + 8
            ? 8 : receipt.net_coins;
          if (Number.isSafeInteger(amount) && amount > 0 && amount <= 8) {
            celebrateExtra(owner, "studio", lesson.id, amount, balance);
          }
        } });
      }
    } catch {
      if (active.current) setStatus("Your note is saved. Retry to confirm the reward.");
    } finally { unlock(); }
  }

  async function chooseTonight(ids: InterestId[]) {
    if (!lock()) return;
    try {
      const tonight = ids.slice(0, 3);
      const next = await updateStudio(key, current => ({ ...current, tonight, served: freshNight(tonight, current.done) }));
      if (active.current) {
        setSave(next);
        setOpened(previous => previous.filter(id => Object.values(next.served).includes(id)));
        setChanging(false);
      }
    } catch { if (active.current) setStatus("Could not save your benches. Try again."); }
    finally { unlock(); }
  }

  function openLesson(id: string) {
    if (filing.current) return;
    const lesson = challengeById(id);
    if (!lesson) return;
    if (demo.expired) {
      setPaywall(true);
      return;
    }
    setStatus("");
    setActiveStudio(null);
    void demo.startLesson(lesson.interest, lesson.id);
    setOpened(previous => previous.includes(id) ? previous : [...previous, id]);
    setCurrent(id);
  }

  function openSession(path: "/guitar-neck" | "/singing-coach", topicId: string, lessonId: string) {
    if (demo.expired) {
      setPaywall(true);
      return;
    }
    void demo.startLesson(topicId, lessonId);
    markResumeWorkspace();
    router.push(path);
  }

  function openFlagshipStudio(studio: FlagshipStudioCard) {
    if (demo.expired) {
      setPaywall(true);
      return;
    }
    setStatus("");
    setCurrent(null);
    setEntered(true);
    void nightStudioHaptic("impact");
    void demo.startLesson(studio.wave, studio.id);
    setActiveStudio(studio);
  }

  function clearDeepLinkParams() {
    if (typeof router.setParams !== "function") return;
    router.setParams({
      studio: undefined,
      topic: undefined,
      module: undefined,
      ts: undefined,
    });
  }

  function closeFlagshipStudio() {
    void nightStudioHaptic("selection");
    setActiveStudio(null);
    setStatus("");
    void demo.pauseLesson();
  }

  useImmersiveMode(Boolean(activeStudio), closeFlagshipStudio);

  async function enterWorkspace() {
    setEntered(true);
    if (!(await hasCompletedTour(owner))) setTourStep(0);
  }

  function finishTour() {
    setTourStep(null);
    void markTourComplete(owner);
  }

  const onPaywallPurchased = useCallback(() => {
    void demo.refresh();
  }, [demo.refresh]);

  function closeLesson() {
    setCurrent(null);
    setStatus("");
    void demo.pauseLesson();
  }

  useEffect(() => {
    if (!deepLink) return;
    setEntered(true);
  }, [deepLink, deepLinkKey]);

  const legacyDeepLinkHandled = useRef<string | null>(null);
  useEffect(() => {
    // Legacy Guitar neck and Learn to Sing routes stay reachable by deep link.
    const legacy = [studioParam, topicParam, moduleParam].map((value) => value.trim().toLowerCase());
    const legacyKey = `${studioParam}|${topicParam}|${moduleParam}|${tsParam}`;
    if (legacyDeepLinkHandled.current === legacyKey) return;
    if (legacy.includes("guitar-neck")) {
      legacyDeepLinkHandled.current = legacyKey;
      openSession("/guitar-neck", "music", "guitar-neck");
      clearDeepLinkParams();
      return;
    }
    if (legacy.includes("singing-coach")) {
      legacyDeepLinkHandled.current = legacyKey;
      openSession("/singing-coach", "music", "singing-coach");
      clearDeepLinkParams();
      return;
    }
    legacyDeepLinkHandled.current = null;
  }, [studioParam, topicParam, moduleParam, tsParam]);

  useEffect(() => {
    if (!deepLink || !deepLinkKey || !demo.ready) return;
    if (deepLinkHandled.current === deepLinkKey || handledDeepLinkKey === deepLinkKey) return;
    deepLinkHandled.current = deepLinkKey;
    setHandledDeepLinkKey(deepLinkKey);
    setEntered(true);
    if (demo.expired) {
      setPaywall(true);
      clearDeepLinkParams();
      return;
    }
    openFlagshipStudio(deepLink);
    clearDeepLinkParams();
  }, [deepLink, deepLinkKey, demo.ready, demo.expired, handledDeepLinkKey]);

  const picking = !save || save.tonight.length !== 3 || changing;
  const ink = { color: tokens.text };
  const card = { backgroundColor: tokens.card, borderColor: tokens.border };
  const notice = status ? <Text accessibilityLiveRegion="polite" style={{ color: tokens.gold }}>{status}</Text> : null;

  function reward(id: string) {
    if (!owner || !save?.done.includes(id) || save.paid.includes(id)) return null;
    const lesson = challengeById(id);
    if (!lesson) return null;
    return (
      <View key={id} style={[styles.card, card]}>
        <Text style={[styles.heading, ink]}>{lesson.title} · Reward pending</Text>
        <Text style={ink}>Which takeaway belongs to this lesson? A verified answer earns {LESSON_COINS} Nova Coins.</Text>
        {nightRecall(lesson).map((answer, i) =>
          <Pressable key={i} accessibilityRole="button" disabled={busy} style={[styles.answer, { borderColor: tokens.border, backgroundColor: tokens.bg }]}
            onPress={() => void claim(lesson, i)}>
            <Text style={ink}>{answer}</Text>
          </Pressable>)}
      </View>
    );
  }

  const pagePad = {
    paddingTop: insideTabLayout ? 18 : topSafePadding(insets.top, 18),
    paddingBottom: insets.bottom + 32,
  };
  const surface = nightStudioVisibleSurface({
    entered,
    current,
    activeStudio: activeStudio?.id ?? null,
    deepLinkKey,
    handledDeepLinkKey,
  });
  return (
    <View style={{ flex: 1, backgroundColor: tokens.bg }}>
      {surface === "splash" && (
        <NightStudioSplash
          paddingTop={pagePad.paddingTop}
          paddingBottom={pagePad.paddingBottom}
          paddingHorizontal={Math.max(24, insets.left, insets.right)}
          demoBadge={demo.subscribed ? null : demo.badge}
          onEnter={() => void enterWorkspace()}
          onBack={leaveStudio}
        />
      )}
      {surface === "pending" && (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: tokens.bg }}>
          <Text style={{ color: tokens.gold }}>Opening Night Studio…</Text>
        </View>
      )}
      {surface === "hub" && (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={[styles.page, pagePad]}
          style={{ marginLeft: insets.left, marginRight: insets.right }}
        >
          <NightStudioHeader
            coins={coins}
            demoBadge={demo.subscribed ? null : demo.badge}
            showPlans={!demo.subscribed}
            onBack={() => { void demo.pauseLesson(); setEntered(false); setActiveStudio(null); }}
            onTour={() => setTourStep(0)}
            onPlans={() => setPaywall(true)}
          />
          {notice}
          {!save && !status ? <Text>Opening tonight…</Text> : null}
          {!save && !!status && <Pressable accessibilityRole="button" style={styles.back} onPress={() => setAttempt(value => value + 1)}><Text>Retry loading</Text></Pressable>}
          <FlagshipStudioDeck onOpen={openFlagshipStudio} />
          {save && !picking && <>
            <Text style={[styles.kicker, { color: tokens.accent }]}>TONIGHT’S THREE</Text>
            {save.tonight.map(id => {
              const lesson = challengeById(save.served[id]);
              if (!lesson) return null;
              const label = INTERESTS.find(item => item.id === id)?.label ?? id;
              const done = save.done.includes(lesson.id);
              const position = challengesFor(id).findIndex(item => item.id === lesson.id) + 1;
              return (
                <Pressable key={id} accessibilityRole="button" disabled={busy} onPress={() => openLesson(lesson.id)}
                  style={({ pressed }) => [styles.card, styles.between, card, pressed && { borderColor: tokens.accent }]}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.heading}>{label}</Text>
                    <Text style={{ color: tokens.cardText }}>{lesson.title}</Text>
                  </View>
                  <Text style={[styles.kicker, { color: done ? tokens.gold : tokens.accent }]}>{done ? "REVIEW" : position + " / 3"}</Text>
                  <Ionicons name="chevron-forward" size={20} color={tokens.accent} />
                </Pressable>
              );
            })}
            <Pressable accessibilityRole="button" disabled={busy} style={styles.back} onPress={() => { setStatus(""); setChanging(true); }}>
              <Text style={{ color: tokens.accent }}>Change tonight’s three</Text>
            </Pressable>
          </>}
          {save && picking && <TopicBrowser chosen={save.tonight} done={save.done} onSave={ids => void chooseTonight(ids)} />}
          {owner && save && save.done.map(reward)}
          <NightStudioB2BBanner />
        </ScrollView>
      )}
      {save && opened.map(id => {
        const lesson = challengeById(id);
        if (!lesson) return null;
        const visible = current === id;
        const done = save.done.includes(id);
        if (!visible && done) return null;
        const label = INTERESTS.find(item => item.id === lesson.interest)?.label ?? lesson.interest;
        const lessons = challengesFor(lesson.interest);
        const position = lessons.findIndex(item => item.id === lesson.id) + 1;
        return (
          <StudyStage key={id} title={label} exitLabel="Close lesson" onExit={closeLesson} appearance="studio"
            inactive={!visible} subtitle={`Night Studio  ·  Lesson ${position} of ${lessons.length}${demo.badge ? "  ·  " + demo.badge : ""}`} step={position} total={lessons.length}>
            <View style={{ gap: 14 }}>
              <Text accessibilityRole="header" style={styles.title}>{lesson.title}</Text>
              {visible && notice}
              <Bench key={attempt} challenge={lesson} done={done} onSolved={() => finish(lesson)} />
              {done && <>
                <Text>{lesson.lesson}</Text>
                <Pressable accessibilityRole="button" style={styles.back} onPress={() =>
                  { markResumeWorkspace(); router.push({ pathname: "/journal", params: { studioNote: "night-studio-" + lesson.id } }); }}>
                  <Ionicons name="book-outline" size={20} color={tokens.accent} />
                  <Text style={{ color: tokens.accent }}>Open it in your journal</Text>
                </Pressable>
                {reward(id)}
                <Pressable accessibilityRole="button" onPress={closeLesson} style={[styles.primary, { backgroundColor: tokens.accent }]}>
                  <Text style={styles.primaryText}>Back to Night Studio</Text>
                </Pressable>
              </>}
            </View>
          </StudyStage>
        );
      })}
      {activeStudio ? (
        <FlagshipStudioStage
          studio={activeStudio}
          subscriptionTier={demo.subscriptionTier}
          demoBadge={demo.subscribed ? null : demo.badge}
          onBack={closeFlagshipStudio}
        />
      ) : null}
      {entered && tourStep !== null && current === null && activeStudio === null ? (
        <NovaStudioTour
          step={tourStep}
          onSkip={finishTour}
          onNext={() => tourStep >= NIGHT_STUDIO_TOUR_STEPS.length - 1 ? finishTour() : setTourStep(tourStep + 1)}
        />
      ) : null}
      <DemoPaywallModal
        visible={paywall}
        expired={demo.expired}
        storefrontCountry={demo.storefrontCountry}
        accountToken={owner}
        onClose={() => setPaywall(false)}
        onPurchased={onPaywallPurchased}
      />
    </View>
  );
}

function Bench({ challenge, done, onSolved }: { challenge: Challenge; done: boolean; onSolved: () => void | boolean | Promise<void | boolean> }) {
  const sent = useRef(false);
  function solved() {
    if (sent.current || done) return;
    sent.current = true;
    void Promise.resolve(onSolved()).then((ok) => {
      if (ok === false) sent.current = false;
    }).catch(() => {
      sent.current = false;
    });
  }
  if (done) return null;
  if (challenge.kind === "dial") return <Dial challenge={challenge} onSolved={solved} />;
  if (challenge.kind === "order") return <Order challenge={challenge} onSolved={solved} />;
  if (challenge.kind === "switches") return <Switches challenge={challenge} onSolved={solved} />;
  return <Hands challenge={challenge} onSolved={solved} />;
}

function Dial({ challenge, onSolved }: { challenge: Extract<Challenge, { kind: "dial" }>; onSolved: () => void }) {
  const [value, setValue] = useState(challenge.start);
  const ready = value >= challenge.from && value <= challenge.to;
  useEffect(() => { if (ready) onSolved(); }, [ready, onSolved]);
  const note = value < challenge.from ? challenge.low : value > challenge.to ? challenge.high : challenge.mid;
  return (
    <View style={{ gap: 8 }}>
      <Text>{challenge.prompt}</Text>
      {challenge.id === "photo-3" && (
        <View style={styles.portrait}><Portrait setup={{ ...REMBRANDT, height: Math.round(value * 65) }} /></View>
      )}
      <Text>{challenge.axis}</Text>
      <Stops value={value} onChange={setValue} />
      <Text accessibilityLiveRegion="polite">{note}</Text>
    </View>
  );
}

function Stops({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const tokens = useStudioPalette();
  const stops = [0.08, 0.22, 0.38, 0.52, 0.68, 0.84, 0.96];
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {stops.map((stop) => {
        const on = Math.abs(value - stop) < 0.07;
        return (
          <Pressable key={stop} accessibilityRole="button" accessibilityLabel={`Set to ${Math.round(stop * 100)} percent`} accessibilityState={{ selected: on }} onPress={() => onChange(stop)} style={[styles.stop, { borderColor: on ? tokens.accent : tokens.border, backgroundColor: tokens.card }]}>
            <View style={{ height: 6 + 32 * stop, width: "100%", borderRadius: 5, backgroundColor: on ? tokens.accent : tokens.border }} />
          </Pressable>
        );
      })}
    </View>
  );
}

function Arrange({ steps, move }: { steps: string[]; move: (index: number, direction: number) => void }) {
  const tokens = useStudioPalette();
  return (
    <>
      {steps.map((step, index) => (
        <View key={step} style={[styles.card, { borderColor: tokens.border, backgroundColor: tokens.card }]}>
          <Text>{index + 1}. {step}</Text>
          <View style={styles.row}>
            {[-1, 1].map(delta => {
              const disabled = index + delta < 0 || index + delta >= steps.length;
              return (
                <Pressable key={delta} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
                  accessibilityLabel={`Move ${delta < 0 ? "up" : "down"}: ${step}`} onPress={() => move(index, delta)}
                  style={[styles.adjust, { flex: 1, borderColor: tokens.border, backgroundColor: tokens.bg, opacity: disabled ? 0.4 : 1 }]}>
                  <Ionicons name={delta < 0 ? "arrow-up" : "arrow-down"} size={20} color={tokens.accent} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </>
  );
}

function Order({ challenge, onSolved }: { challenge: Extract<Challenge, { kind: "order" }>; onSolved: () => void }) {
  const [steps, setSteps] = useState(() => shuffle(challenge.order, challenge.id));
  const ready = steps.every((step, index) => step === challenge.order[index]);
  useEffect(() => { if (ready) onSolved(); }, [ready, onSolved]);
  function move(index: number, direction: number) {
    const next = steps.slice();
    const to = index + direction;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    setSteps(next);
  }
  return (
    <View style={{ gap: 8 }}>
      <Text>{challenge.prompt}</Text>
      <Arrange steps={steps} move={move} />
      <Text>{ready ? "That’s the order." : challenge.miss}</Text>
    </View>
  );
}

function Switches({ challenge, onSolved }: { challenge: Extract<Challenge, { kind: "switches" }>; onSolved: () => void }) {
  const tokens = useStudioPalette();
  const [on, setOn] = useState<string[]>([]);
  const ready = challenge.onIds.every((id) => on.includes(id)) && on.every((id) => challenge.onIds.includes(id));
  useEffect(() => { if (ready) onSolved(); }, [ready, onSolved]);
  return (
    <View style={{ gap: 8 }}>
      <Text>{challenge.prompt}</Text>
      {challenge.rows.map((row) => {
        const lit = on.includes(row.id);
        return (
          <Pressable key={row.id} accessibilityRole="switch" accessibilityState={{ checked: lit }} onPress={() => setOn((current) => lit ? current.filter((id) => id !== row.id) : [...current, row.id])} style={[styles.card, { borderColor: lit ? tokens.accent : tokens.border, backgroundColor: tokens.card }]}>
            <View style={styles.between}>
              <Text style={{ flex: 1, fontWeight: "700" }}>{row.label}</Text>
              <Ionicons name={lit ? "checkmark-circle" : "ellipse-outline"} size={22} color={tokens.accent} />
            </View>
            <Text style={{ color: tokens.cardText }}>{lit ? row.on : row.off}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Hands({ challenge, onSolved }: { challenge: Extract<Challenge, { kind: "bespoke" }>; onSolved: () => void }) {
  if (challenge.id === "photo-1") return <Photo onSolved={onSolved} />;
  if (challenge.id === "music-1") return <Chord onSolved={onSolved} />;
  if (challenge.id === "screen-1") return <Cut onSolved={onSolved} />;
  if (challenge.id === "writing-1") return <Write onSolved={onSolved} />;
  if (challenge.id === "paint-1") return <Paint onSolved={onSolved} />;
  if (challenge.id === "accounts-1") return <Books onSolved={onSolved} />;
  if (challenge.id === "hvac-1") return <Air onSolved={onSolved} />;
  if (challenge.id === "weld-1") return <Bead onSolved={onSolved} />;
  return null;
}

function LightControl({ label, value, decrease, increase, onChange, step, min, max }: {
  label: string; value: number; decrease: string; increase: string; onChange: (value: number) => void;
  step: number; min: number; max: number;
}) {
  const tokens = useStudioPalette();
  const direction = min >= 0 || value === 0 ? "" : value < 0 ? " left" : " right";
  const control = (title: string, delta: number) => {
    const next = value + delta;
    const disabled = next < min || next > max;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={title}
        disabled={disabled} accessibilityState={{ disabled }} onPress={() => onChange(next)}
        style={[styles.adjust, { backgroundColor: tokens.card, borderColor: tokens.border, opacity: disabled ? 0.4 : 1 }]}>
        <Ionicons name={min < 0 ? delta < 0 ? "arrow-back" : "arrow-forward" : delta < 0 ? "remove" : "add"}
          size={21} color={tokens.accent} />
      </Pressable>
    );
  };
  return (
    <View style={styles.between}>
      {control(decrease, -step)}
      <View style={{ flex: 1, alignItems: "center" }}>
        <Text style={[styles.kicker, { color: tokens.cardText }]}>{label}</Text>
        <Text accessibilityLiveRegion="polite" style={styles.heading}>{Math.abs(value)}°{direction}</Text>
      </View>
      {control(increase, step)}
    </View>
  );
}

function Photo({ onSolved }: { onSolved: () => void }) {
  const tokens = useStudioPalette();
  const [angle, setAngle] = useState(0);
  const [height, setHeight] = useState(5);
  const [reflector, setReflector] = useState(false);
  // Orbit the key at constant radius. Use the same shadow model and scoring
  // range as the illustrated Lighting Lab on Discover.
  const radius = Math.hypot(REMBRANDT.key.x, REMBRANDT.key.depth);
  const radians = angle * Math.PI / 180;
  const setup = { ...REMBRANDT, key: { x: radius * Math.sin(radians), depth: radius * Math.cos(radians) }, height, reflector };
  const rembrandt = lightingPattern(setup) === "Rembrandt";
  const hint = rembrandt ? "There it is! Look under the eye on the shadow side."
    : Math.abs(angle) < 33 ? "Move the key light farther to one side."
    : Math.abs(angle) > 57 ? "Move the light a little closer to center."
    : height < 23 ? "Raise the key light above eye level."
    : "Lower the key light a little.";
  return (
    <View style={{ gap: 12 }}>
      <Text>Make a small triangle of light on the shadowed cheek.</Text>
      <View style={styles.portrait}><Portrait setup={setup} /></View>
      <LightControl label="KEY ANGLE" value={angle} onChange={setAngle} min={-60} max={60} step={15}
        decrease="Move key left" increase="Move key right" />
      <LightControl label="KEY HEIGHT" value={height} onChange={setHeight} min={5} max={65} step={10}
        decrease="Lower key light" increase="Raise key light" />
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: reflector }} accessibilityLabel="Reflector"
        style={styles.back} onPress={() => setReflector(value => !value)}>
        <Ionicons name={reflector ? "checkmark-circle" : "ellipse-outline"} size={21} color={tokens.accent} />
        <Text>{reflector ? "Reflector in" : "Add a reflector"}</Text>
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={{ color: tokens.gold }}>{hint}</Text>
      {rembrandt && <Pressable accessibilityRole="button" onPress={onSolved} style={[styles.primary, { backgroundColor: tokens.accent }]}>
        <Text style={styles.primaryText}>Finish lesson</Text>
      </Pressable>}
    </View>
  );
}

const NOTES = [
  { id: "C", key: 0 },
  { id: "Eb", key: 3 },
  { id: "E", key: 4 },
  { id: "G", key: 7 },
] as const;

function Chord({ onSolved }: { onSolved: () => void }) {
  const tokens = useStudioPalette();
  const [lit, setLit] = useState<string[]>([]);
  const major = ["C", "E", "G"].every((id) => lit.includes(id)) && !lit.includes("Eb");
  const minor = ["C", "Eb", "G"].every((id) => lit.includes(id)) && !lit.includes("E");
  const [foundMajor, setFoundMajor] = useState(false);
  const [foundMinor, setFoundMinor] = useState(false);
  useEffect(() => {
    if (major) setFoundMajor(true);
    if (minor) setFoundMinor(true);
  }, [major, minor]);
  useEffect(() => {
    if (foundMajor && foundMinor) onSolved();
  }, [foundMajor, foundMinor, onSolved]);
  return (
    <View style={{ gap: 8 }}>
      <Text>Play C E G, then C E♭ G. Tap a key again to turn it off.</Text>
      <View style={styles.row}>
        {NOTES.map((note) => {
          const on = lit.includes(note.id);
          return (
            <Pressable key={note.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { void playKey(note.key); setLit((current) => on ? current.filter((id) => id !== note.id) : [...current, note.id]); }} style={[styles.key, { borderColor: tokens.border, backgroundColor: on ? tokens.accent : tokens.card }]}>
              <Text style={[styles.heading, { color: on ? "#071018" : tokens.text }]}>{note.id === "Eb" ? "E♭" : note.id}</Text>
            </Pressable>
          );
        })}
      </View>
      {foundMajor ? <Text>Great job. You found the major chord. The night gets warmer when the middle note sits higher. Now find the minor.</Text> : null}
      {minor ? <Text>Minor lowers that middle note. Same root, closer, heavier.</Text> : null}
    </View>
  );
}

const BEATS = ["She looks at the door", "Her hands stay at her sides", "A letter sits on the table"];

function Cut({ onSolved }: { onSolved: () => void }) {
  const [order, setOrder] = useState(() => shuffle(BEATS, "screen-1"));
  const [moved, setMoved] = useState(false);
  useEffect(() => { if (moved) onSolved(); }, [moved, onSolved]);
  function move(index: number, direction: number) {
    const next = order.slice();
    const to = index + direction;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    setOrder(next);
    setMoved(true);
  }
  const first = order[0];
  const audience = first.startsWith("A letter")
    ? "The audience will feel a step ahead. Her look plays as a reaction to news they already saw."
    : first.startsWith("Her hands")
      ? "The audience will feel a refusal before they know what she is refusing."
      : "The audience will feel they are meeting a person first. The letter becomes news, not evidence.";
  return (
    <View style={{ gap: 8 }}>
      <Text>Put the shots in an order. The last feeling depends on what they see first.</Text>
      <Arrange steps={order} move={move} />
      <Text>{audience}</Text>
    </View>
  );
}

function Write({ onSolved }: { onSolved: () => void }) {
  const tokens = useStudioPalette();
  const [text, setText] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [help, setHelp] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Text>Write a short scene. A person, a place, and something they do.</Text>
      <TextInput accessibilityLabel="Your scene" value={text} onChangeText={setText} multiline maxLength={4000} placeholder="Write here" placeholderTextColor={tokens.text} style={[styles.input, { color: tokens.text, borderColor: tokens.border, minHeight: 140 }]} />
      <Pressable accessibilityRole="button" onPress={() => { const read = readStory(text); setNotes(read.lines); setHelp(read.crisis); if (text.trim().length >= 40) onSolved(); }} style={[styles.primary, { backgroundColor: tokens.accent }]}>
        <Text style={styles.primaryText}>Read it</Text>
      </Pressable>
      {notes.map((line) => <Text key={line}>{line}</Text>)}
      {help ? <Text>If you need someone, call or text 988. The notes above are about the writing.</Text> : null}
    </View>
  );
}

function Paint({ onSolved }: { onSolved: () => void }) {
  const [tones, setTones] = useState([0.5, 0.5, 0.5]);
  const distinct = new Set(tones.map((tone) => Math.round(tone * 10))).size === 3;
  useEffect(() => { if (distinct) onSolved(); }, [distinct, onSolved]);
  return (
    <View style={{ gap: 8 }}>
      <Text>Give the light, the middle, and the shadow three different values.</Text>
      <View style={{ flexDirection: "row", height: 96, borderRadius: 16, overflow: "hidden" }}>
        {tones.map((tone, index) => {
          const shade = Math.round(tone * 255);
          return <View key={index} style={{ flex: 1, backgroundColor: `rgb(${shade},${shade},${shade})` }} />;
        })}
      </View>
      {["Light", "Middle", "Shadow"].map((label, index) => (
        <View key={label} style={{ gap: 4 }}>
          <Text>{label}</Text>
          <Stops value={tones[index]} onChange={(value) => setTones((current) => current.map((tone, i) => i === index ? value : tone))} />
        </View>
      ))}
    </View>
  );
}

function Books({ onSolved }: { onSolved: () => void }) {
  const tokens = useStudioPalette();
  const choice = [styles.card, { borderColor: tokens.border, backgroundColor: tokens.card }];
  const [cash, setCash] = useState(20);
  const [lamp, setLamp] = useState(0);
  const balanced = cash === 0 && lamp === 20;
  useEffect(() => { if (balanced) onSolved(); }, [balanced, onSolved]);
  return (
    <View style={{ gap: 8 }}>
      <Text>Cash {cash}. Lamp {lamp}. One story has to live in both places.</Text>
      <Pressable accessibilityRole="button" style={choice} onPress={() => { setCash(0); setLamp(20); }}><Text>Buy the lamp with the cash</Text></Pressable>
      <Pressable accessibilityRole="button" style={choice} onPress={() => setLamp(20)}><Text>Just write down a lamp</Text></Pressable>
      <Text>{lamp === 20 && cash === 20 ? "The lamp appeared from nowhere. The sides do not agree." : "Nothing new appears without a source."}</Text>
    </View>
  );
}

function Air({ onSolved }: { onSolved: () => void }) {
  const tokens = useStudioPalette();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open) onSolved(); }, [open, onSolved]);
  return (
    <View style={{ gap: 8 }}>
      <Text>The supply is blowing. The far corner is still hot.</Text>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: open }} onPress={() => setOpen(true)}
        style={[styles.card, { borderColor: tokens.accent, backgroundColor: tokens.card }]}>
        <Text>{open ? "Return open. The air can leave, so the cool air can cross the room." : "Open the return"}</Text>
      </Pressable>
    </View>
  );
}

function Bead({ onSolved }: { onSolved: () => void }) {
  const [speed, setSpeed] = useState(0.08);
  const steady = speed >= 0.38 && speed <= 0.68;
  useEffect(() => { if (steady) onSolved(); }, [steady, onSolved]);
  return (
    <View style={{ gap: 8 }}>
      <Text>Travel speed. Watch the puddle, not the spark.</Text>
      <Stops value={speed} onChange={setSpeed} />
      <Text>{speed < 0.38 ? "Too slow. The puddle piles up." : speed > 0.68 ? "Too fast. The bead thins and undercuts." : "Steady. The puddle wets both sides."}</Text>
    </View>
  );
}

function shuffle(steps: readonly string[], seed: string) {
  const next = steps.slice();
  let state = 0;
  for (let i = 0; i < seed.length; i += 1) state = (state * 33 + seed.charCodeAt(i)) >>> 0;
  for (let i = next.length - 1; i > 0; i -= 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    [next[i], next[j]] = [next[j], next[i]];
  }
  if (next.every((step, index) => step === steps[index]) && next.length > 1) {
    [next[0], next[1]] = [next[1], next[0]];
  }
  return next;
}

async function playKey(key: number) {
  try {
    const data = waveBase64(harmonyWave([key]));
    let uri = "data:audio/wav;base64," + data;
    let file: string | null = null;
    if (FileSystem.cacheDirectory) {
      file = FileSystem.cacheDirectory + "nova-night-" + key + ".wav";
      await FileSystem.writeAsStringAsync(file, data, { encoding: FileSystem.EncodingType.Base64 });
      uri = file;
    }
    const { sound } = await Audio.Sound.createAsync({ uri });
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.isLoaded && status.didJustFinish) {
        void sound.unloadAsync();
        if (file) void FileSystem.deleteAsync(file, { idempotent: true });
      }
    });
    await sound.playAsync();
  } catch {
    /* A missing tone should not block the chord. */
  }
}

const styles = StyleSheet.create({
  page: { padding: 22, paddingBottom: 48, gap: 14, maxWidth: 720, alignSelf: "center", width: "100%" },
  back: { minHeight: BACK_TAP_TARGET, flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  answer: { minHeight: 44, borderWidth: 1, borderRadius: 14, padding: 12 },
  adjust: { width: 50, minHeight: 48, borderRadius: 15, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 32, lineHeight: 38, fontWeight: "800", letterSpacing: -0.6 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: "800" },
  kicker: { fontSize: 12, lineHeight: 18, fontWeight: "800", letterSpacing: 1.3 },
  body: { fontSize: 16, lineHeight: 24 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 16 },
  primary: { minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  primaryText: { fontWeight: "800", color: "#070709" },
  stop: { flex: 1, minHeight: 48, justifyContent: "flex-end", padding: 4, borderWidth: 1, borderRadius: 10 },
  key: { minWidth: 64, minHeight: 64, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  portrait: { height: 220, width: "100%", backgroundColor: "#161820", borderRadius: 22, overflow: "hidden" },
});
