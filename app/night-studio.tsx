import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, TextInput, View, type TextProps } from "react-native";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACK_TAP_TARGET, topSafePadding } from "./_lib/screenChrome";
import { useCoins } from "./context/CoinsContext";
import { useTheme } from "./context/ThemeContext";
import { useUser } from "./context/UserContext";
import { buildJournalCopy } from "./_lib/journalModel";
import { saveJournalCopy, syncJournal } from "./_lib/journalStorage";
import { recordPractice } from "../features/parentCorner/activityStore";
import { readStory } from "./_lib/nightStory";
import { harmonyWave, waveBase64 } from "./_lib/harmonyAudio";
import {
  GROUPS,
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
import { verifiedWalletRequest } from "../features/commerce/verifiedWalletRequest";

function Text({ style, ...props }: TextProps) {
  const { tokens } = useTheme();
  return <NativeText {...props} style={[{ color: tokens.text }, style]} />;
}

export default function NightStudioScreen() {
  const { ready, session } = useUser();
  if (!ready) return null;
  const owner = session?.user?.is_anonymous ? null : session?.user?.id ?? null;
  return <NightStudioBody key={studioKey(owner)} owner={owner} />;
}

function NightStudioBody({ owner }: { owner: string | null }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tokens } = useTheme();
  const { coins, refreshCoins } = useCoins();
  const key = studioKey(owner);
  const [save, setSave] = useState<StudioProgress | null>(null);
  const [bench, setBench] = useState<InterestId>("draw");
  const [changing, setChanging] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const filing = useRef(false);
  const active = useRef(false);

  useEffect(() => {
    active.current = true;
    let live = true;
    void readStudio(key).then(next => {
      if (!live) return;
      setSave(next);
      if (next.tonight[0]) setBench(next.tonight[0]);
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
    if (!save || save.done.includes(challenge.id) || !lock()) return;
    setStatus("Saving lesson to Journal…");
    try {
      const copy = buildJournalCopy("night-studio", challenge.id, challenge.title, challenge.lesson, "Night Studio");
      const saved = await saveJournalCopy(owner, copy);
      const next = await updateStudio(key, current => ({ ...current, done: [...new Set([...current.done, challenge.id])] }));
      void recordPractice(owner, { kind: "night_studio", topic: challenge.title, outcome: "completed", durationSeconds: 0 });
      if (active.current) {
        setSave(next);
        setStatus(saved.reviews.some(review => review.id === copy.id)
          ? "Lesson complete. Open Journal to review the saved copy."
          : saved.syncFailed ? "Lesson saved on this device. Journal sync can retry." : "Lesson filed in your Journal.");
      }
    } catch {
      if (active.current) {
        setStatus("Could not confirm the lesson save. Try the activity again.");
        setAttempt(value => value + 1);
      }
    } finally { unlock(); }
  }

  async function claim(lesson: Challenge, choice: number) {
    if (!owner || !save?.done.includes(lesson.id) || save.paid.includes(lesson.id) || !lock()) return;
    try {
      await syncJournal(owner);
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
        setStatus(receipt.status === "duplicate" ? "Reward was already credited." : `+${LESSON_COINS} Nova Coins confirmed.`);
        void refreshCoins();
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
        setBench(tonight[0]);
        setChanging(false);
      }
    } catch { if (active.current) setStatus("Could not save your benches. Try again."); }
    finally { unlock(); }
  }

  async function openNextLesson() {
    if (!lock()) return;
    try {
      const next = await updateStudio(key, current => {
        const lesson = challengesFor(bench).find(item => !current.done.includes(item.id));
        return lesson ? { ...current, served: { ...current.served, [bench]: lesson.id } } : current;
      });
      if (active.current) setSave(next);
    } catch { if (active.current) setStatus("Could not open the next lesson. Your completed lesson is saved; try again."); }
    finally { unlock(); }
  }

  const challenge = challengeById(save?.served[bench] ?? "");
  const nextLesson = save && challengesFor(bench).find(item => !save.done.includes(item.id));
  const picking = !save || save.tonight.length !== 3 || changing;
  const ink = { color: tokens.text };
  const card = { backgroundColor: tokens.card, borderColor: tokens.border };

  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingTop: topSafePadding(insets.top, 18) }]} style={{ backgroundColor: tokens.bg }}>
      <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace("/discover")} style={styles.back}>
        <Text style={ink}>Back</Text>
      </Pressable>
      <Text accessibilityRole="header" style={[styles.title, ink]}>Night Studio</Text>
      <Text style={[styles.body, ink]}>{coins} Nova Coins</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Guitar neck. Tap frets, strum chords, and train your ear."
        testID="night-studio-guitar"
        onPress={() => router.push("/guitar-neck")}
        style={[styles.card, card]}
      >
        <Text style={[styles.kicker, { color: tokens.accent }]}>MUSIC</Text>
        <Text style={[styles.heading, ink]}>Guitar neck</Text>
        <Text style={ink}>Tap a fret, strum a chord, and guess major or minor by ear.</Text>
      </Pressable>
      {!!status && <Text accessibilityLiveRegion="polite" style={ink}>{status}</Text>}
      {!save && !status ? <Text style={ink}>Opening tonight…</Text> : null}
      {!save && !!status && <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)}><Text style={ink}>Retry loading</Text></Pressable>}
      {save && picking && <Picker chosen={save.tonight} done={save.done} onSave={ids => void chooseTonight(ids)} />}
      {save && !picking && challenge ? (
        <View style={{ gap: 12 }}>
          <View style={styles.row}>
            {save.tonight.map((id) => {
              const item = INTERESTS.find((interest) => interest.id === id);
              const on = id === bench;
              return (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: on }} disabled={busy} onPress={() => setBench(id)} style={[styles.chip, card, on && { borderColor: tokens.accent }]}>
                  <Text style={ink}>{item?.label ?? id}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.kicker, { color: tokens.accent }]}>
            {(INTERESTS.find((item) => item.id === bench)?.label ?? bench).toUpperCase()} · LESSON {challengesFor(bench).findIndex((item) => item.id === challenge.id) + 1} OF 3
          </Text>
          <Text style={[styles.heading, ink]}>{challenge.title}</Text>
          <Bench key={challenge.id + ":" + attempt} challenge={challenge} done={save.done.includes(challenge.id)} onSolved={() => void finish(challenge)} />
          {save.done.includes(challenge.id) ? <>
            <Text accessibilityLiveRegion="polite" style={[styles.heading, ink]}>Lesson complete · saved to Journal</Text>
            <Text style={[styles.body, ink]}>{challenge.lesson}</Text>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() =>
              router.push({ pathname: "/journal", params: { studioNote: "night-studio-" + challenge.id } })} style={[styles.primary, { backgroundColor: tokens.accent }]}>
              <Text style={styles.primaryText}>View saved lesson in Journal</Text>
            </Pressable>
            {nextLesson ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void openNextLesson()} style={[styles.card, card]}>
              <Text style={ink}>Next lesson: {nextLesson.title}</Text>
            </Pressable> : <Text style={ink}>All three lessons on this bench are saved. Choose another bench to keep exploring.</Text>}
          </> : null}
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => setChanging(true)}>
            <Text style={{ color: tokens.accent }}>Change tonight’s three</Text>
          </Pressable>
        </View>
      ) : null}
      {owner && save && save.done.filter(id => !save.paid.includes(id)).map(id => {
        const lesson = challengeById(id);
        if (!lesson) return null;
        return <View key={id} style={[styles.card, card]}>
          <Text style={[styles.heading, ink]}>{lesson.title} · Reward pending</Text>
          <Text style={ink}>Which takeaway belongs to this lesson? A verified answer earns {LESSON_COINS} Nova Coins.</Text>
          {nightRecall(lesson).map((answer, i) =>
            <Pressable key={i} accessibilityRole="button" disabled={busy} style={styles.chip}
              onPress={() => void claim(lesson, i)}>
              <Text style={ink}>{answer}</Text>
            </Pressable>)}
        </View>;
      })}
    </ScrollView>
  );
}

function Picker({ chosen, done, onSave }: { chosen: InterestId[]; done: string[]; onSave: (ids: InterestId[]) => void }) {
  const { tokens } = useTheme();
  const [pick, setPick] = useState<InterestId[]>(chosen.slice(0, 3));
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const ink = { color: tokens.text };
  return (
    <View style={{ gap: 10 }}>
      <Text style={ink}>Pick three for tonight. A bench you already finished opens the next lesson. The lesson files in your journal.</Text>
      <TextInput accessibilityLabel="Search benches" value={query} onChangeText={setQuery} placeholder="Search benches" placeholderTextColor={tokens.text} style={[styles.input, { color: tokens.text, borderColor: tokens.border }]} />
      {GROUPS.map((group) => {
        const items = INTERESTS.filter((item) => item.group === group && (!needle || `${item.label} ${item.line} ${item.group}`.toLowerCase().includes(needle)));
        if (!items.length) return null;
        return (
          <View key={group} style={{ gap: 8 }}>
            <Text style={[styles.kicker, ink]}>{group.toUpperCase()}</Text>
            {items.map((item) => {
              const on = pick.includes(item.id);
              const full = pick.length >= 3 && !on;
              const finished = challengesFor(item.id).filter((challenge) => done.includes(challenge.id)).length;
              return (
                <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: on, disabled: full }} disabled={full} onPress={() => setPick((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} style={[styles.card, { borderColor: on ? tokens.accent : tokens.border, backgroundColor: tokens.card, opacity: full ? 0.4 : 1 }]}>
                  <Text style={[styles.heading, ink]}>{item.label}</Text>
                  <Text style={ink}>{item.line}</Text>
                  <Text style={{ color: tokens.accent }}>{finished >= 3 ? "All three lessons filed" : `Next lesson ${finished + 1} of 3`}</Text>
                </Pressable>
              );
            })}
          </View>
        );
      })}
      <Text style={ink}>{pick.length} of 3 tonight</Text>
      <Pressable accessibilityRole="button" disabled={pick.length !== 3} onPress={() => onSave(pick)} style={[styles.primary, { backgroundColor: tokens.accent, opacity: pick.length === 3 ? 1 : 0.4 }]}>
        <Text style={styles.primaryText}>Open tonight’s three</Text>
      </Pressable>
    </View>
  );
}

function Bench({ challenge, done, onSolved }: { challenge: Challenge; done: boolean; onSolved: () => void }) {
  const sent = useRef(false);
  function solved() {
    if (sent.current || done) return;
    sent.current = true;
    onSolved();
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
      <Text>{challenge.axis}</Text>
      <Stops value={value} onChange={setValue} />
      <Text accessibilityLiveRegion="polite">{note}</Text>
    </View>
  );
}

function Stops({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { tokens } = useTheme();
  const stops = [0.08, 0.22, 0.38, 0.52, 0.68, 0.84, 0.96];
  return (
    <View style={styles.row}>
      {stops.map((stop) => {
        const on = Math.abs(value - stop) < 0.07;
        return (
          <Pressable key={stop} accessibilityRole="button" accessibilityLabel={`Set to ${Math.round(stop * 100)} percent`} accessibilityState={{ selected: on }} onPress={() => onChange(stop)} style={[styles.stop, { borderColor: tokens.border, backgroundColor: on ? tokens.accent : tokens.card }]} />
        );
      })}
    </View>
  );
}

function Order({ challenge, onSolved }: { challenge: Extract<Challenge, { kind: "order" }>; onSolved: () => void }) {
  const { tokens } = useTheme();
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
      {steps.map((step, index) => (
        <View key={step} style={[styles.card, { borderColor: tokens.border, backgroundColor: tokens.card }]}>
          <Text>{index + 1}. {step}</Text>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Move up: ${step}`} onPress={() => move(index, -1)}><Text>Up</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Move down: ${step}`} onPress={() => move(index, 1)}><Text>Down</Text></Pressable>
          </View>
        </View>
      ))}
      <Text>{ready ? "That’s the order." : challenge.miss}</Text>
    </View>
  );
}

function Switches({ challenge, onSolved }: { challenge: Extract<Challenge, { kind: "switches" }>; onSolved: () => void }) {
  const { tokens } = useTheme();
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
            <Text>{row.label}</Text>
            <Text>{lit ? row.on : row.off}</Text>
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

function Photo({ onSolved }: { onSolved: () => void }) {
  const [side, setSide] = useState(0.5);
  const [height, setHeight] = useState(0.22);
  const [reflector, setReflector] = useState(false);
  const rembrandt = (side <= 0.22 || side >= 0.84) && height >= 0.52 && height <= 0.84;
  useEffect(() => { if (rembrandt) onSolved(); }, [rembrandt, onSolved]);
  const shadowLeft = side >= 0.5;
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.face}>
        <View style={[styles.shadow, { left: shadowLeft ? 0 : "48%", opacity: reflector ? 0.28 : 0.55, top: height < 0.4 ? "42%" : 0 }]} />
        {rembrandt ? <View style={[styles.triangle, { right: shadowLeft ? 18 : undefined, left: shadowLeft ? undefined : 18 }]} /> : null}
      </View>
      <Text>Key side</Text>
      <Stops value={side} onChange={setSide} />
      <Text>Key height</Text>
      <Stops value={height} onChange={setHeight} />
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: reflector }} onPress={() => setReflector((value) => !value)}>
        <Text>{reflector ? "Reflector in" : "Add a reflector"}</Text>
      </Pressable>
      <Text>{rembrandt ? "That triangle is Rembrandt. The key is above the eyes and off to one side." : "Move the key until a small triangle of light stays on the dark cheek."}</Text>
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
  const { tokens } = useTheme();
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
              <Text>{note.id}</Text>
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
      {order.map((beat, index) => (
        <View key={beat} style={styles.card}>
          <Text>{index + 1}. {beat}</Text>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" onPress={() => move(index, -1)}><Text>Up</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => move(index, 1)}><Text>Down</Text></Pressable>
          </View>
        </View>
      ))}
      <Text>{audience}</Text>
    </View>
  );
}

function Write({ onSolved }: { onSolved: () => void }) {
  const { tokens } = useTheme();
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
  const [cash, setCash] = useState(20);
  const [lamp, setLamp] = useState(0);
  const balanced = cash === 0 && lamp === 20;
  useEffect(() => { if (balanced) onSolved(); }, [balanced, onSolved]);
  return (
    <View style={{ gap: 8 }}>
      <Text>Cash {cash}. Lamp {lamp}. One story has to live in both places.</Text>
      <Pressable accessibilityRole="button" onPress={() => { setCash(0); setLamp(20); }}><Text>Buy the lamp with the cash</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setLamp(20)}><Text>Just write down a lamp</Text></Pressable>
      <Text>{lamp === 20 && cash === 20 ? "The lamp appeared from nowhere. The sides do not agree." : "Nothing new appears without a source."}</Text>
    </View>
  );
}

function Air({ onSolved }: { onSolved: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open) onSolved(); }, [open, onSolved]);
  return (
    <View style={{ gap: 8 }}>
      <Text>The supply is blowing. The far corner is still hot.</Text>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: open }} onPress={() => setOpen(true)}>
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
  page: { padding: 18, paddingBottom: 48, gap: 12, maxWidth: 720, alignSelf: "center", width: "100%" },
  back: { minHeight: BACK_TAP_TARGET, justifyContent: "center" },
  title: { fontSize: 32, fontWeight: "700" },
  heading: { fontSize: 20, fontWeight: "700" },
  kicker: { fontSize: 12, letterSpacing: 1 },
  body: { fontSize: 16, lineHeight: 24 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, justifyContent: "center" },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 16 },
  primary: { minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  primaryText: { fontWeight: "700", color: "#071018" },
  stop: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 8 },
  key: { minWidth: 64, minHeight: 64, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  face: { width: 160, height: 200, borderRadius: 80, backgroundColor: "#c9956b", alignSelf: "center", overflow: "hidden" },
  shadow: { position: "absolute", width: "52%", height: "100%", backgroundColor: "#3a2418" },
  triangle: { position: "absolute", top: 78, width: 18, height: 18, backgroundColor: "#e7c2a0", transform: [{ rotate: "45deg" }] },
});
