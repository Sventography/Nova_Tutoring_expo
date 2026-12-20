// app/(tabs)/brainteasers.tsx
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useCoins } from "../context/CoinsContext";
import { celebrateRiddle } from "../../features/learning/coinCelebration";
import { canonicalRiddleAnswer, guestRiddles, RIDDLE_PROGRESS, riddleCountKey, submitGuestRiddle } from "../../features/learning/riddles";
import { brainteaserSolved } from "../utils/achievements-api";
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  AppState,
  DeviceEventEmitter,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { StudyStage } from "../../features/immersive/StudyStage";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTheme } from "../context/ThemeContext";
import { useLegendaryCompanions } from "../hooks/useLegendaryCompanions";
import { useIsland } from "../context/IslandContext";
import { useAchievements } from "../context/AchievementsContext";
import { useServerBrainteaserEconomy, type ServerBrainteaserStatus } from "../hooks/useServerBrainteaserEconomy";
import { useUser } from "../context/UserContext";
import { contentCacheKey, readContent, ttlUntilLocalMidnight, writeContent } from "../_lib/deviceCache";
import { noteTransportFailure, noteTransportSuccess, subscribeConnectivity } from "../_lib/connectivity";
import { recordPractice } from "../../features/parentCorner/activityStore";
import { emitCompanionActivity } from "../_lib/companionActivity";

function norm(s: string) {
  return (s ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function tokens(s: string) {
  return norm(s)
    .split(" ")
    .filter(Boolean);
}
function lev(a: string, b: string) {
  a = norm(a);
  b = norm(b);
  const m = a.length,
    n = b.length;
  if (!m || !n) return Math.max(m, n);
  const dp = Array(n + 1).fill(0);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(
        dp[j] + 1,
        dp[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      prev = tmp;
    }
  }
  return dp[n];
}
const ALIASES: Record<string, string[]> = {
  "pencil lead": ["graphite", "lead", "pencil", "pencil graphite", "pencil tip"],
  piano: ["keyboard", "musical keyboard"],
  towel: ["a towel"],
  bottle: ["a bottle"],
  egg: ["an egg"],
  echo: ["an echo"],
  comb: ["a comb"],
  stamp: ["a stamp", "postage stamp"],
  artichoke: ["an artichoke"],
  light: ["a light", "sunlight", "lamp light"],
  future: ["the future"],
  river: ["a river", "the river"],
  bank: ["a bank"],
  mirror: ["a mirror"],
  book: ["a book"],
  library: ["a library"],
  "rubber band": ["a rubber band"],
  dictionary: ["the dictionary"],
  secret: ["a secret"],
  hole: ["a hole"],
  coffin: ["a coffin"],
  map: ["a map"],
  cold: ["a cold"],
  teapot: ["a teapot"],
  needle: ["a needle"],
  tree: ["a tree"],
  "your name": ["name"],
  footsteps: ["steps", "foot steps"],
  clock: ["a clock"],
  penny: ["a penny", "coin"],
  age: ["your age"],
  seven: ["7"],
  edam: [],
  silence: [],
  "letter m": ["the letter m", "m"],
  candle: ["a candle"],
};
function aliasOK(user: string, real: string) {
  const r = norm(real),
    u = norm(user);
  const arr = ALIASES[r] || [];
  if (arr.map(norm).includes(u)) return true;
  for (const [canon, list] of Object.entries(ALIASES)) {
    if (norm(canon) === u && list.map(norm).includes(r)) return true;
  }
  return false;
}
function isFuzzyCorrect(user: string, real: string) {
  const u = norm(user),
    r = norm(real);
  if (!u) return false;
  if (u === r) return true;
  const uTok = new Set(tokens(u)),
    rTok = new Set(tokens(r));
  if ([...rTok].every((t) => uTok.has(t)) || [...uTok].every((t) => rTok.has(t)))
    return true;
  if (aliasOK(u, r)) return true;
  const d = lev(u, r),
    L = Math.max(u.length, r.length);
  if ((L <= 5 && d <= 1) || (L <= 9 && d <= 2) || (L > 9 && d <= 3)) return true;
  const inter = [...uTok].filter((t) => rTok.has(t)).length;
  const uni = uTok.size + rTok.size - inter;
  if (uni ? inter / uni >= 0.6 : true) return true;
  return false;
}

function todayISO() {
  const d = new Date();
  const y = d.getFullYear(),
    m = String(d.getMonth() + 1).padStart(2, "0"),
    day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

type Riddle = { q: string; a: string };
const R: Riddle[] = [
  { q: "What has to be broken before you can use it?", a: "egg" },
  { q: "I’m tall when I’m young, and I’m short when I’m old. What am I?", a: "candle" },
  { q: "What month of the year has 28 days?", a: "all" },
  { q: "What is full of holes but still holds water?", a: "sponge" },
  { q: "What question can you never answer yes to?", a: "are you asleep" },
  { q: "What is always in front of you but can’t be seen?", a: "future" },
  {
    q: "There’s a one-story house in which everything is yellow. What color are the stairs?",
    a: "no stairs",
  },
  { q: "What can you break, even if you never pick it up or touch it?", a: "promise" },
  { q: "What goes up but never comes down?", a: "age" },
  {
    q: "A man who was outside in the rain without an umbrella or hat didn’t get a single hair on his head wet. Why?",
    a: "bald",
  },
  { q: "What gets wet while drying?", a: "towel" },
  { q: "I shave every day, but my beard stays the same. Who am I?", a: "barber" },
  { q: "You see me once in June, twice in November, and not at all in May. What am I?", a: "letter e" },
  { q: "I have branches, but no fruit, trunk, or leaves. What am I?", a: "bank" },
  { q: "What can’t talk but will reply when spoken to?", a: "echo" },
  { q: "The more of this there is, the less you see. What is it?", a: "darkness" },
  {
    q: "I’m light as a feather, yet the strongest person can’t hold me for much more than a minute. What am I?",
    a: "breath",
  },
  {
    q: "I have keys but no locks. I have space but no rooms. You can enter, but you can’t go outside. What am I?",
    a: "keyboard",
  },
  { q: "What runs around the whole yard without moving?", a: "fence" },
  { q: "What has many teeth but can’t bite?", a: "comb" },
  { q: "What can travel all around the world without leaving its corner?", a: "stamp" },
  { q: "What has a head, a tail, is brown, and has no legs?", a: "penny" },
  { q: "What invention lets you look right through a wall?", a: "window" },
  {
    q: "If you drop me I’m sure to crack, but give me a smile and I’ll always smile back. What am I?",
    a: "mirror",
  },
  { q: "What has words, but never speaks?", a: "book" },
  { q: "What building has the most stories?", a: "library" },
  { q: "What kind of band never plays music?", a: "rubber band" },
  { q: "Where does today come before yesterday?", a: "dictionary" },
  { q: "What can fill a room but takes up no space?", a: "light" },
  {
    q: "If you have me, you want to share me. If you share me, you don’t have me. What am I?",
    a: "secret",
  },
  { q: "What gets bigger the more you take away?", a: "hole" },
  {
    q: "The person who makes it sells it. The person who buys it never uses it. The person who uses it never knows it. What is it?",
    a: "coffin",
  },
  { q: "What can you keep after giving to someone?", a: "your word" },
  {
    q: "I have cities, but no houses; forests, but no trees; and water, but no fish. What am I?",
    a: "map",
  },
  { q: "What can you catch but not throw?", a: "cold" },
  { q: "What begins with T, ends with T, and has T in it?", a: "teapot" },
  { q: "What five-letter word becomes shorter when you add two letters to it?", a: "short" },
  { q: "What has one eye but can’t see?", a: "needle" },
  { q: "What has many rings but no fingers?", a: "tree" },
  {
    q: "What belongs to you, but other people use it more than you do?",
    a: "your name",
  },
  { q: "The more you take, the more you leave behind. What are they?", a: "footsteps" },
  { q: "I am an odd number. Take away a letter and I become even. What number am I?", a: "seven" },
  { q: "What has a neck but no head?", a: "bottle" },
  { q: "What type of cheese is made backwards?", a: "edam" },
  { q: "What is so fragile that saying its name breaks it?", a: "silence" },
  { q: "What has hands, but can’t clap?", a: "clock" },
  {
    q: "What comes once in a minute, twice in a moment, but never in a thousand years?",
    a: "letter m",
  },
  { q: "What has four wheels and flies?", a: "garbage truck" },
  { q: "What has a face and two hands but no arms or legs?", a: "clock" },
  {
    q: "What can run but never walks, has a mouth but never talks, has a head but never weeps, has a bed but never sleeps?",
    a: "river",
  },
  {
    q: "I’m taken from a mine, and shut up in a wooden case, from which I am never released, yet used by almost everyone. What am I?",
    a: "pencil lead",
  },
];

function dayOfYear(d: Date) {
  const start = Date.UTC(d.getFullYear(), 0, 0);
  const now = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.floor((now - start) / 86400000);
}
function todayPair() {
  const n = R.length;
  const doy = dayOfYear(new Date());
  const i1 = doy % n;
  const i2 = (doy * 37 + 11) % n;
  const j = i1 === i2 ? (i2 + 1) % n : i2;
  return [R[i1], R[j]];
}

type PairStatus = Pick<ServerBrainteaserStatus, "dayKey" | "question0" | "question1" |
  "answeredCount" | "slot0Answered" | "slot0Correct" | "slot1Answered" | "slot1Correct">;

function statusResults(status: PairStatus) {
  return [
    ...(status.slot0Answered ? [status.slot0Correct] : []),
    ...(status.slot1Answered ? [status.slot1Correct] : []),
  ];
}

export default function BrainteasersTab() {
  const { supabaseUserId } = useUser();
  const [day, setDay] = useState(todayISO);
  useFocusEffect(useCallback(() => {
    const check = () => setDay(todayISO());
    check();
    const timer = setInterval(check, 30_000);
    const foreground = AppState.addEventListener("change", state => { if (state === "active") check(); });
    return () => { clearInterval(timer); foreground.remove(); };
  }, []));
  return <DailyPair key={`${supabaseUserId ?? "guest"}/${day}`} day={day} owner={supabaseUserId}
    onNewDay={() => setDay(todayISO())} />;
}

function DailyPair({ day, owner, onNewDay }: {
  day: string; owner: string | null; onNewDay: () => void;
}) {
  const { tokens } = useTheme();
  const { calculateCoinReward, hasAstralNova, hasAetherwyrm } = useLegendaryCompanions();
  const { refreshCoins } = useCoins();
  const { addIslandXp } = useIsland();
  const { onServerQuizAchievementsEligible } = useAchievements();
  const eligible = useRef(onServerQuizAchievementsEligible);
  eligible.current = onServerQuizAchievementsEligible;
  const { loadStatus, submitAnswer } = useServerBrainteaserEconomy();
  const [pair, setPair] = useState<Riddle[]>(() => owner ? [] : todayPair());
  const [results, setResults] = useState<boolean[]>([]);
  const [slot, setSlot] = useState(0);
  const [answer, setAnswer] = useState("");
  const [banner, setBanner] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(false);
  const [revision, setRevision] = useState(0);
  const [fullscreen, setFullscreen] = useState(true);
  const inputRef = useRef<TextInput | null>(null);
  const shownAt = useRef(Date.now());
  const current = useRef(true);
  const submitting = useRef(false);
  const draftQuestion = useRef("");
  const done = results.length === 2;
  const cur = pair[slot];
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    current.current = true;
    return () => { current.current = false; };
  }, []);
  useFocusEffect(useCallback(() => { setFullscreen(true); }, []));
  useEffect(() => { shownAt.current = Date.now(); }, [slot]);
  useEffect(() => {
    if (!retry) return;
    return subscribeConnectivity(online => {
      if (online && !submitting.current) setRevision(n => n + 1);
    });
  }, [retry]);

  const progress = useCallback((count: number) => {
    DeviceEventEmitter.emit(RIDDLE_PROGRESS, { owner, day, count });
    void AsyncStorage.setItem(riddleCountKey(owner, day), String(count)).catch(() => {});
  }, [owner, day]);

  const accept = useCallback((status: PairStatus, verified: boolean) => {
    const { dayKey, question0, question1, answeredCount, slot0Answered, slot0Correct, slot1Answered, slot1Correct } = status;
    setPair([{ q: question0, a: "" }, { q: question1, a: "" }]);
    setResults(statusResults(status));
    setSlot(slot0Answered ? 1 : 0);
    if (!verified || !owner) return;
    const activeQuestion = slot0Answered ? question1 : question0;
    if (answeredCount >= 2 || draftQuestion.current !== activeQuestion) setAnswer("");
    progress(answeredCount);
    // The cache is for display only, with no answers, awards or credentials.
    void writeContent(contentCacheKey(owner, "riddle-pair", day), {
      dayKey, question0, question1, answeredCount, slot0Answered, slot0Correct, slot1Answered, slot1Correct,
    }, ttlUntilLocalMidnight()).catch(() => {});
  }, [owner, day, progress]);

  useEffect(() => {
    if (submitting.current) return;
    let cancelled = false;
    setLoading(true);
    setRetry(false);
    void (async () => {
      if (owner) {
        const saved = await readContent<PairStatus>(contentCacheKey(owner, "riddle-pair", day));
        if (cancelled) return;
        if (saved?.fresh && saved.value.question0 && saved.value.question1) accept(saved.value, false);
        const status = await loadStatus();
        if (cancelled) return;
        accept(status, true);
        noteTransportSuccess();
        if (status.achievementIds.length) eligible.current?.(status.achievementIds);
      } else {
        const next = await guestRiddles(AsyncStorage, day, todayPair());
        if (cancelled) return;
        if (next.results.length >= 2 || draftQuestion.current !== todayPair()[next.results.length]?.q) setAnswer("");
        setResults(next.results);
        setSlot(next.results.length ? 1 : 0);
        progress(next.results.length);
      }
      setBanner("");
    })().catch(() => {
      if (cancelled) return;
      if (owner) noteTransportFailure();
      setRetry(true);
      setBanner(owner ? "Couldn’t check today’s riddles. Reconnect and retry." : "Couldn’t load your saved riddles. Try again.");
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [owner, day, revision, loadStatus, accept, progress]);

  async function submit() {
    if (submitting.current || done || loading || retry || !cur || !answer.trim()) return;
    if (todayISO() !== day) { onNewDay(); return; }
    // A return-key event and a button tap can arrive in the same render.
    submitting.current = true;
    setBusy(true);
    inputRef.current?.blur();
    setBanner("");
    try {
      const durationSeconds = Math.max(0, Math.round((Date.now() - shownAt.current) / 1000));
      let correct: boolean, correctAnswer: string, newlySubmitted: boolean, perfect: boolean;
      let astral = hasAstralNova, aether = hasAetherwyrm;
      let awardDay = day;
      if (owner) {
        const award = await submitAnswer({ slot, question: cur.q, answer });
        if (!current.current) return;
        accept(award, true);
        noteTransportSuccess();
        awardDay = award.dayKey;
        correct = award.isCorrect;
        correctAnswer = award.correctAnswer;
        newlySubmitted = award.newlySubmitted;
        perfect = award.slot0Correct && award.slot1Correct && award.perfectBonusCoins > 0;
        astral = award.hasAstralNova;
        aether = award.hasAetherwyrm;
        celebrateRiddle(owner, award);
        if (award.achievementIds.length) eligible.current?.(award.achievementIds);
      } else {
        correct = isFuzzyCorrect(canonicalRiddleAnswer(cur.q, answer), cur.a);
        correctAnswer = cur.a;
        const award = await submitGuestRiddle(AsyncStorage, day, pair, slot, correct,
          calculateCoinReward(2, "brainteaser").totalCoins,
          calculateCoinReward(10, "brainteaser_perfect").totalCoins,
          () => current.current && todayISO() === day);
        if (!current.current) return;
        setResults(award.results);
        setSlot(award.results.length ? 1 : 0);
        progress(award.results.length);
        newlySubmitted = award.newlySubmitted;
        perfect = award.perfectBonusCoins > 0;
        await refreshCoins({ onVerifiedBalance(balance) {
          if (balance !== award.balance || !current.current) return;
          celebrateRiddle(null, {
            ...award, dayKey: day, submittedSlot: slot, isCorrect: correct,
            totalCoinsAwarded: award.answerCoins + award.perfectBonusCoins,
            slot0Correct: !!award.results[0], slot1Correct: !!award.results[1],
            answeredCount: award.results.length,
          });
        } });
        if (!current.current) return;
        if (correct && newlySubmitted) brainteaserSolved(award.results.filter(Boolean).length);
      }
      setAnswer("");
      if (!newlySubmitted) return;
      void recordPractice(owner, {
        kind: "riddle", topic: cur.q, outcome: correct ? "correct" : "incorrect", durationSeconds,
      }).catch(() => {});
      if (!correct) {
        setBanner(correctAnswer ? `The answer was ${correctAnswer}.` : "Good try.");
        return;
      }
      setBanner("Correct!");
      const notes = ["Correct!", astral && "Astral Nova boosted this riddle.", aether && "Includes Aetherwyrm +20%."];
      emitCompanionActivity({ activity: "brainteasers", summary: notes.filter(Boolean).join(" "), award: true });
      const xpError = () => { if (current.current) setBanner("Island XP could not be added."); };
      void addIslandXp?.(5, "brainteaser_correct",
        owner ? { serverBacked: true, dayKey: awardDay, slot } : undefined).catch(xpError);
      if (perfect) {
        void addIslandXp?.(5, "brainteaser_pair_bonus",
          owner ? { serverBacked: true, dayKey: awardDay, perfectPair: true } : undefined).catch(xpError);
      }
    } catch {
      if (current.current) {
        setRetry(true);
        setBanner("Couldn’t confirm this answer. Check your progress before trying again.");
      }
    } finally {
      submitting.current = false;
      if (current.current) setBusy(false);
    }
  }

  const locked = loading || retry || busy || !cur;
  return (
    <StudyStage
      title="Brainteasers"
      subtitle={`${done ? 2 : slot + 1} of 2`}
      step={results.length}
      total={2}
      exitLabel="Show navigation"
      onExit={() => { inputRef.current?.blur(); setFullscreen(false); }}
      onExpand={fullscreen ? undefined : () => setFullscreen(true)}
    >
      <View style={S.wrap}>
        {banner ? (
          <View style={[S.banner, { backgroundColor: tokens.card, borderColor: tokens.accent }]}>
            <Text style={[S.bannerTxt, { color: tokens.cardText }]} accessibilityLiveRegion="polite">{banner}</Text>
          </View>
        ) : null}
        {retry && (
          <Pressable style={[S.btn, { borderColor: tokens.accent }]} accessibilityRole="button" onPress={() => setRevision(n => n + 1)}>
            <Text style={[S.btnTxt, { color: tokens.text }]}>Retry</Text>
          </Pressable>
        )}
        {done ? (
          <View style={S.center}>
            <Text accessibilityLiveRegion="polite" style={[S.locked, { color: tokens.text }]}>
              You’ve completed today’s riddles.
            </Text>
          </View>
        ) : cur ? (
          <>
            <Text style={[S.qText, { color: tokens.text }]}>{cur.q}</Text>
            <TextInput
              ref={inputRef}
              style={[S.input, { borderColor: tokens.border, backgroundColor: tokens.card, color: tokens.text }]}
              accessibilityLabel="Your answer"
              value={answer}
              onChangeText={text => { draftQuestion.current = cur.q; setAnswer(text); setBanner(""); }}
              placeholder="Type your answer…"
              placeholderTextColor={tokens.isDark ? "#93aab3" : "#586775"}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={submit}
              editable={!locked}
              maxLength={300}
            />
            <Pressable
              style={[S.btn, { borderColor: answer.trim() ? tokens.accent : tokens.border }]}
              accessibilityRole="button"
              onPress={submit}
              disabled={!answer.trim() || locked}
            >
              <Text style={[S.btnTxt, { color: tokens.text }]}>{busy ? "Checking…" : "Submit"}</Text>
            </Pressable>
          </>
        ) : loading ? <Text style={{ color: tokens.text }}>Checking today’s riddles…</Text> : null}
      </View>
    </StudyStage>
  );
}

export const S = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: "center", paddingVertical: 12 },
  qText: { fontSize: 23, fontWeight: "800", lineHeight: 31, marginBottom: 24 },
  input: {
    minHeight: 52,
    fontSize: 17,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  btn: {
    minHeight: 50,
    justifyContent: "center",
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    borderWidth: 1.5,
  },
  btnTxt: { fontWeight: "800" },
  banner: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  bannerTxt: { fontWeight: "700" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  locked: { fontSize: 16, opacity: 0.85 },
});
