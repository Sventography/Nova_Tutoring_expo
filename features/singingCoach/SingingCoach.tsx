import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { BACK_TAP_TARGET, topSafePadding } from "../../app/_lib/screenChrome";
import { isOnline } from "../../app/_lib/connectivity";
import { BACKEND_URL } from "../../app/utils/ask";
import { useTheme } from "../../app/context/ThemeContext";
import { useUser } from "../../app/context/UserContext";
import { centsBetween, midiToFrequency, type PitchReading } from "./pitchDetector";
import { buildDemoSamples } from "./demoTake";
import {
  SINGING_EXERCISES,
  exerciseById,
  exerciseDurationMs,
  type VocalRange,
} from "./exercises";
import { requestSingingMicAccess, startMicSession, type MicAccessState, type MicSession } from "./micCapture";
import { playReferenceTone, stopReferenceTone } from "./referenceTone";
import { requestTeacherFeedback, type TeacherFeedback } from "./teacherFeedback";
import { analyzeVocalAttempt, targetMidiAtTime, type VocalSample } from "./vocalAnalysis";

const RANGES: { id: VocalRange; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];

function HoldRing({ progress, color }: { progress: number; color: string }) {
  const size = 92;
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, progress));
  return (
    <Svg width={size} height={size} accessibilityLabel={`Hold progress ${Math.round(clamped * 100)} percent`}>
      <Circle cx={size / 2} cy={size / 2} r={radius} stroke="#244056" strokeWidth={stroke} fill="none" />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke={color}
        strokeWidth={stroke}
        fill="none"
        strokeDasharray={`${circ} ${circ}`}
        strokeDashoffset={circ * (1 - clamped)}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </Svg>
  );
}

export default function SingingCoach({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { tokens } = useTheme();
  const { session } = useUser();
  const [exerciseId, setExerciseId] = useState(SINGING_EXERCISES[0].id);
  const [range, setRange] = useState<VocalRange>("medium");
  const [micState, setMicState] = useState<MicAccessState | "unknown">("unknown");
  const [listening, setListening] = useState(false);
  const [live, setLive] = useState<PitchReading | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const [status, setStatus] = useState("Play the reference note, then sing it back.");
  const [feedback, setFeedback] = useState<TeacherFeedback | null>(null);
  const [sessionCents, setSessionCents] = useState<number | null>(null);
  const samplesRef = useRef<VocalSample[]>([]);
  const sessionRef = useRef<MicSession | null>(null);
  const startedAt = useRef(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startingRef = useRef(false);
  const listeningRef = useRef(false);

  const exercise = exerciseById(exerciseId);
  const notes = useMemo(() => exercise.notesFor(range), [exercise, range]);
  const durationMs = exerciseDurationMs(notes);
  const currentTarget = targetMidiAtTime(Math.min(durationMs - 1, holdProgress * durationMs), notes);
  const targetHz = midiToFrequency(currentTarget);
  const liveCents = live?.frequencyHz ? centsBetween(live.frequencyHz, targetHz) : 0;
  const displayCents = sessionCents ?? liveCents;
  const needle = Math.max(-50, Math.min(50, displayCents));
  const inTune = sessionCents != null ? Math.abs(sessionCents) <= 25 : !!live?.frequencyHz && Math.abs(liveCents) <= 25;

  const clearTick = () => {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
  };

  const finishTake = useCallback(async (samples: VocalSample[], demo: boolean) => {
    const analysis = analyzeVocalAttempt(samples);
    setStatus(demo ? "Demo take analyzed. This is the same coach path a real take uses." : "Listening back to your pitch…");
    const next = await requestTeacherFeedback({
      exerciseName: exercise.title,
      analysis,
      accessToken: session?.access_token ?? null,
      backendUrl: process.env.EXPO_PUBLIC_BACKEND_URL || BACKEND_URL,
      online: isOnline(),
    });
    setSessionCents(analysis.voicedFrames ? analysis.averageCentsOffset : null);
    setFeedback(next);
    setStatus(next.source === "ai" ? "Your teacher used the measured pitch numbers, then added a coaching note." : "Here is your pitch coach feedback.");
  }, [exercise.title, session?.access_token]);

  const releaseMicSession = useCallback(async () => {
    clearTick();
    listeningRef.current = false;
    setListening(false);
    const active = sessionRef.current;
    sessionRef.current = null;
    if (active) await active.stop().catch(() => {});
    await stopReferenceTone().catch(() => {});
  }, []);

  const stopTake = useCallback(async () => {
    if (!listeningRef.current && !sessionRef.current) return;
    await releaseMicSession();
    await finishTake(samplesRef.current, false);
  }, [finishTake, releaseMicSession]);

  useEffect(() => () => {
    clearTick();
    void sessionRef.current?.stop();
    void stopReferenceTone();
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" || state === "inactive") {
        if (listeningRef.current || sessionRef.current) void stopTake();
      }
    });
    return () => sub.remove();
  }, [stopTake]);

  async function playReference() {
    setStatus("Listen, then match this pitch.");
    try {
      await playReferenceTone(notes[0].midi);
    } catch {
      setStatus("Could not play the reference note. Check the volume and try again.");
    }
  }

  async function startTake() {
    if (startingRef.current || listeningRef.current || sessionRef.current) return;
    startingRef.current = true;
    setFeedback(null);
    setSessionCents(null);
    samplesRef.current = [];
    setLive(null);
    setHoldProgress(0);
    try {
      const access = await requestSingingMicAccess();
      setMicState(access);
      if (access !== "granted") {
        setStatus(access === "denied"
          ? "Microphone permission is off. You can still try a demo take."
          : "This device has no microphone available. Try a demo take to see the coach.");
        return;
      }
      startedAt.current = Date.now();
      sessionRef.current = await startMicSession((reading, timeMs) => {
        const targetMidi = targetMidiAtTime(timeMs, notes);
        samplesRef.current.push({ timeMs, reading, targetMidi });
        setLive(reading);
      });
      listeningRef.current = true;
      setListening(true);
      setStatus("Sing the target note and hold it in the green zone.");
      tickRef.current = setInterval(() => {
        const elapsed = Date.now() - startedAt.current;
        setHoldProgress(Math.min(1, elapsed / durationMs));
        if (elapsed >= durationMs) void stopTake();
      }, 80);
    } catch (error) {
      await releaseMicSession();
      const message = error instanceof Error ? error.message : "Microphone is unavailable.";
      setMicState(message.includes("declined") ? "denied" : "unavailable");
      setStatus(message + " Try a demo take to see the full feedback flow.");
    } finally {
      startingRef.current = false;
    }
  }

  async function runDemoTake() {
    if (startingRef.current) return;
    await releaseMicSession();
    setFeedback(null);
    setSessionCents(null);
    const samples = buildDemoSamples(notes);
    samplesRef.current = samples;
    setLive(samples[samples.length - 1]?.reading ?? null);
    setHoldProgress(1);
    await finishTake(samples, true);
  }

  const ink = { color: tokens.text };
  const muted = { color: tokens.cardText };

  return (
    <View style={[styles.page, { backgroundColor: tokens.bg, paddingTop: topSafePadding(insets.top, 12) }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          style={styles.back}
        >
          <Text style={{ color: tokens.accent, fontWeight: "700" }}>‹ Back</Text>
        </Pressable>
        <Text accessibilityRole="header" style={[styles.title, ink]}>Learn to Sing</Text>
        <Text style={[styles.body, muted]}>Match the target pitch with your voice. The coach listens for flat, sharp, or pitchy notes and tells you what to try next.</Text>

        <View style={styles.wrap}>
          {SINGING_EXERCISES.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: item.id === exerciseId }}
              onPress={() => { setExerciseId(item.id); setFeedback(null); setSessionCents(null); }}
              style={[styles.chip, { borderColor: item.id === exerciseId ? tokens.accent : tokens.border, backgroundColor: tokens.card }]}
            >
              <Text style={ink}>{item.id === exerciseId ? "✓ " : ""}{item.title}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[styles.body, muted]}>{exercise.summary}</Text>

        <View style={styles.wrap}>
          {RANGES.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: item.id === range }}
              onPress={() => setRange(item.id)}
              style={[styles.chip, { borderColor: item.id === range ? tokens.accent : tokens.border, backgroundColor: tokens.card }]}
            >
              <Text style={ink}>{item.id === range ? "✓ " : ""}{item.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={[styles.card, { backgroundColor: tokens.card, borderColor: tokens.border }]}>
          <Text style={[styles.kicker, { color: tokens.accent }]}>TARGET</Text>
          <Text style={[styles.target, ink]}>{notes.map((note) => note.label).join("  →  ")}</Text>
          <View style={styles.meterRow}>
            <HoldRing progress={holdProgress} color={inTune ? "#3DDC97" : tokens.accent} />
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={ink}>Detected: {live?.frequencyHz ? `${live.noteName} · ${Math.round(live.frequencyHz)} Hz` : "—"}</Text>
              <View style={styles.gauge}>
                <View style={[styles.greenZone, { backgroundColor: "#1F7A4D" }]} />
                <View style={[styles.needle, { left: `${((needle + 50) / 100) * 100}%`, backgroundColor: inTune ? "#3DDC97" : "#FFCE81" }]} />
              </View>
              <Text style={muted}>Flat  ←  in-tune  →  Sharp</Text>
              {sessionCents != null ? (
                <Text style={muted}>Session average {sessionCents > 0 ? "+" : ""}{sessionCents} cents</Text>
              ) : live?.frequencyHz ? (
                <Text style={muted}>{Math.round(liveCents)} cents</Text>
              ) : null}
            </View>
          </View>
        </View>

        {(micState === "denied" || micState === "unavailable") && (
          <View style={[styles.card, { backgroundColor: tokens.card, borderColor: tokens.border }]}>
            <Text style={ink}>
              {micState === "denied"
                ? "Microphone access is off. Enable it in system settings, or use a demo take."
                : "No microphone is available here, which is common on simulators. A demo take still runs the full coach."}
            </Text>
          </View>
        )}

        <View style={styles.wrap}>
          <Pressable accessibilityRole="button" onPress={() => void playReference()} style={[styles.button, { borderColor: tokens.border, backgroundColor: tokens.card }]}>
            <Text style={[styles.buttonText, ink]}>Play Reference Note</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => void (listening ? stopTake() : startTake())}
            style={[styles.button, { borderColor: tokens.accent, backgroundColor: tokens.accent }]}
          >
            <Text style={[styles.buttonText, { color: "#071018" }]}>{listening ? "Stop and get feedback" : "Start singing"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => void runDemoTake()} style={[styles.button, { borderColor: tokens.border, backgroundColor: tokens.card }]}>
            <Text style={[styles.buttonText, ink]}>Try Demo Take</Text>
          </Pressable>
        </View>

        <Text accessibilityLiveRegion="polite" style={[styles.body, ink]}>{status}</Text>

        {feedback && (
          <View style={[styles.card, { backgroundColor: tokens.card, borderColor: tokens.border }]}>
            <Text style={[styles.kicker, { color: tokens.accent }]}>{feedback.source === "ai" ? "AI TEACHER" : "PITCH COACH"}</Text>
            <Text style={[styles.heading, ink]}>{feedback.headline}</Text>
            <Text style={[styles.body, ink]}>{feedback.metricsLine}</Text>
            <Text style={[styles.body, ink]}>{feedback.body}</Text>
            {feedback.tips.map((tip) => (
              <Text key={tip} style={[styles.body, muted]}>• {tip}</Text>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 48, gap: 12, maxWidth: 720, width: "100%", alignSelf: "center" },
  back: { minHeight: BACK_TAP_TARGET, justifyContent: "center", alignSelf: "flex-start" },
  title: { fontSize: 30, lineHeight: 36, fontWeight: "800" },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: "800" },
  body: { fontSize: 15, lineHeight: 22 },
  kicker: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  target: { fontSize: 22, lineHeight: 28, fontWeight: "800" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: "center" },
  card: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 10 },
  meterRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  gauge: { height: 18, borderRadius: 9, backgroundColor: "#173044", overflow: "hidden", justifyContent: "center" },
  greenZone: { position: "absolute", left: "37.5%", width: "25%", top: 0, bottom: 0 },
  needle: { position: "absolute", width: 4, top: 0, bottom: 0, marginLeft: -2, borderRadius: 2 },
  button: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 44, justifyContent: "center" },
  buttonText: { fontWeight: "700", fontSize: 15 },
});
