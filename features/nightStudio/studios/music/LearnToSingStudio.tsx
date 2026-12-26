import { useField } from "../../LabContext";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polyline, Rect } from "react-native-svg";
import { requestSingingMicAccess, startMicSession, type MicSession } from "../../../singingCoach/micCapture";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import { playToneHz, releaseTones } from "./audioSynth";
import { LEARN_TO_SING_LESSONS, nextLessonId } from "./musicLessons";
import { NIGHT_GOLD } from "./palette";
import { speakCoachLine, stopCoachSpeech } from "./speakCoach";
import { Chip, CoachPanel, CollapsiblePicker, GoldButton, StudioCard } from "./studioChrome";
import {
  BREATH_PATTERNS,
  SCALE_DRILLS,
  VOCAL_RANGES,
  VOCAL_WARMUPS,
  detectPitchHz,
  exerciseDurationMs,
  hzToNoteInfo,
  localSingingTips,
  midiToFrequency,
  simulatorCentsFromHz,
  simulatorHzForTarget,
  syntheticSinePcm,
  targetNoteAtTime,
  vocalRangeById,
  warmupById,
  type VocalFach,
} from "./singingEngine";

type GraphPoint = { t: number; midi: number | null; target: number };
type PickerId = "voice" | "lesson" | "breath" | null;

const GRAPH_W = 320;
const GRAPH_H = 140;
const SIM_CENTS = [-20, -8, 0, 8, 20] as const;
const SIM_COPY = "Hear and see how flat, on-pitch, or sharp looks on the meter without a microphone.";

function PitchGraph({ points, lowMidi, highMidi }: { points: GraphPoint[]; lowMidi: number; highMidi: number }) {
  const span = Math.max(1, highMidi - lowMidi);
  const toY = (midi: number) => GRAPH_H - 10 - ((midi - lowMidi) / span) * (GRAPH_H - 20);
  const targetLine = points
    .map((point, index) => `${(index / Math.max(1, points.length - 1)) * GRAPH_W},${toY(point.target)}`)
    .join(" ");
  const sungLine = points
    .filter((point) => point.midi != null)
    .map((point, index, list) => `${(index / Math.max(1, list.length - 1)) * GRAPH_W},${toY(point.midi as number)}`)
    .join(" ");
  return (
    <Svg width="100%" height={GRAPH_H} viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`} accessibilityLabel="Scrolling target-note graph">
      <Rect x={0} y={0} width={GRAPH_W} height={GRAPH_H} fill={NIGHT_GOLD.obsidian} rx={12} />
      {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
        <Line
          key={tick}
          x1={0}
          x2={GRAPH_W}
          y1={10 + tick * (GRAPH_H - 20)}
          y2={10 + tick * (GRAPH_H - 20)}
          stroke={NIGHT_GOLD.border}
          strokeWidth={1}
        />
      ))}
      {targetLine ? <Polyline points={targetLine} fill="none" stroke={NIGHT_GOLD.gold} strokeWidth={3} /> : null}
      {sungLine ? <Polyline points={sungLine} fill="none" stroke={NIGHT_GOLD.goldBright} strokeWidth={2} /> : null}
    </Svg>
  );
}

function PitchMeter({ cents, locked }: { cents: number; locked: boolean }) {
  const needle = ((Math.max(-50, Math.min(50, cents)) + 50) / 100) * 100;
  return (
    <View accessibilityLabel={`Pitch meter ${Math.round(cents)} cents`} style={styles.meterWrap}>
      <View style={styles.meterTrack}>
        <View style={styles.lockZone} />
        <View style={[styles.needle, { left: `${needle}%`, backgroundColor: locked ? NIGHT_GOLD.goldBright : NIGHT_GOLD.gold }]} />
      </View>
      <View style={styles.meterLabels}>
        <Text style={styles.secondary}>Flat</Text>
        <Text style={styles.ivory}>{locked ? "Locked ±15¢" : `${Math.round(cents)}¢`}</Text>
        <Text style={styles.secondary}>Sharp</Text>
      </View>
    </View>
  );
}

function BreathRing({ progress, label }: { progress: number; label: string }) {
  const size = 132;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, progress));
  return (
    <View style={styles.ringWrap}>
      <Svg width={size} height={size} accessibilityLabel={`${label} ${Math.round(clamped * 100)} percent`}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={NIGHT_GOLD.border} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={NIGHT_GOLD.gold}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={circ * (1 - clamped)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={styles.ringLabel}>{label}</Text>
    </View>
  );
}

export default function LearnToSingStudio() {
  const [lessonId, setLessonId] = useField("lessonId", LEARN_TO_SING_LESSONS[0].id);
  const [range, setRange] = useField<VocalFach>("range", "alto");
  const [exerciseId, setExerciseId] = useField("exerciseId", VOCAL_WARMUPS[0].id);
  const [breathId, setBreathId] = useField("breathId", BREATH_PATTERNS[0].id);
  const [picker, setPicker] = useState<PickerId>(null);
  const [listening, setListening] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simHz, setSimHz] = useState(440);
  const [simOpen, setSimOpen] = useState(Platform.OS === "android");
  const [liveHz, setLiveHz] = useState(0);
  const [status, setStatus] = useState("Choose an easy range. Try the simulator or match the target.");
  const [graph, setGraph] = useState<GraphPoint[]>([]);
  const [holdProgress, setHoldProgress] = useState(0);
  const [breathProgress, setBreathProgress] = useState(0);
  const [breathPhase, setBreathPhase] = useState("Ready");
  const [voiceOn, setVoiceOn] = useState(false);
  const sessionRef = useRef<MicSession | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  const simOffset = useRef(0);
  const mountedRef = useRef(true);
  const listenGen = useRef(0);

  const lesson = LEARN_TO_SING_LESSONS.find((item) => item.id === lessonId) ?? LEARN_TO_SING_LESSONS[0];
  const spec = vocalRangeById(range);
  const exercise = warmupById(exerciseId);
  const notes = useMemo(() => {
    if (lesson.id === "live-pitch") {
      return [{ midi: spec.tonicMidi, holdMs: 4000, label: spec.label }];
    }
    return exercise.notesFor(range);
  }, [exercise, lesson.id, range, spec.label, spec.tonicMidi]);
  const durationMs = exerciseDurationMs(notes);
  const target = targetNoteAtTime(Math.min(durationMs - 1, holdProgress * durationMs), notes);
  const targetHz = midiToFrequency(target.midi);
  const info = liveHz > 0 ? hzToNoteInfo(liveHz, targetHz) : null;
  const cents = info?.centsOffset ?? 0;
  const locked = !!info?.locked;
  const breath = BREATH_PATTERNS.find((item) => item.id === breathId) ?? BREATH_PATTERNS[0];

  const hasLiveInput = Platform.OS === "ios" || Platform.OS === "web";
  const showSimulator = !listening || simulating;
  const tally = useRef({ hits: 0, total: 0 });
  const [history, setHistory] = useField<number[]>("accuracy", []);
  const starting = useRef(false);

  useEffect(() => {
    if (lesson.id === "warmups" && !VOCAL_WARMUPS.some(item => item.id === exerciseId)) setExerciseId(VOCAL_WARMUPS[0].id);
    if (lesson.id === "scales" && !SCALE_DRILLS.some(item => item.id === exerciseId)) setExerciseId(SCALE_DRILLS[0].id);
  }, [lesson.id]);

  const stopAll = useCallback(async () => {
    listenGen.current += 1;
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
    if (mountedRef.current) {
      setListening(false);
      setSimulating(false);
    }
    const session = sessionRef.current;
    sessionRef.current = null;
    const { hits, total } = tally.current;
    tally.current = {hits:0,total:0};
    if (total >= 5) setHistory(prev => [Math.round(100*hits/total), ...prev].slice(0, 12));
    stopCoachSpeech();
    void releaseTones().catch(() => {});
    if (session) await session.stop().catch(() => {});
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void stopAll();
    };
  }, [stopAll]);

  const pushGraph = (hz: number, targetMidi: number) => {
    const midi = hz > 0 ? hzToNoteInfo(hz)?.midi ?? null : null;
    setGraph((prev) => [...prev.slice(-47), { t: Date.now(), midi, target: targetMidi }]);
  };

  const runSimulator = () => {
    if (tickRef.current) return;
    setHoldProgress(0);
    setGraph([]);
    setSimulating(true);
    setListening(true);
    startedAt.current = Date.now();
    tickRef.current = setInterval(() => {
      const elapsed = Date.now() - startedAt.current;
      const wobble = Math.sin(elapsed / 280) * 8;
      const targetMidi = targetNoteAtTime(Math.min(durationMs - 1, elapsed), notes).midi;
      const base = simulatorHzForTarget(targetMidi, simOffset.current);
      setSimHz(base);
      const hz = base * Math.pow(2, wobble / 1200);
      const pcm = syntheticSinePcm(hz, 16000, 2048);
      const detected = detectPitchHz(pcm, 16000) || hz;
      setLiveHz(detected);
      pushGraph(detected, targetMidi);
      if (elapsed >= 60000) { void stopAll(); return; }
      if (lesson.id !== "live-pitch") {
        setHoldProgress(Math.min(1, elapsed / durationMs));
        if (elapsed >= durationMs) void stopAll();
      }
    }, 80);
  };

  async function startListen() {
    if (starting.current || !hasLiveInput) return;
    starting.current = true;
    try { await begin(); } finally { starting.current = false; }
  }
  async function begin() {
    const gen = listenGen.current + 1;
    await stopAll();
    if (!mountedRef.current || gen !== listenGen.current) return;
    setGraph([]);
    setHoldProgress(0);
    const access = Platform.OS === "web" ? "granted" : await requestSingingMicAccess().catch(() => "unavailable" as const);
    if (!mountedRef.current || gen !== listenGen.current) return;
    if (access !== "granted") {
      setStatus("Microphone unavailable or denied. Open the pitch simulator to train the meter.");
      setSimOpen(true);
      return;
    }
    try {
      startedAt.current = Date.now();
      const session = await startMicSession((reading) => {
        if (!mountedRef.current || gen !== listenGen.current) return;
        const elapsed = Date.now() - startedAt.current;
        const current = targetNoteAtTime(elapsed, notes).midi;
        const hz = reading.frequencyHz;
        if (hz > 0) {
          tally.current.total++;
          if (hzToNoteInfo(hz, midiToFrequency(current))?.locked) tally.current.hits++;
        }
        setLiveHz(hz);
        pushGraph(hz, current);
      });
      // A browser permission prompt can outlast the entire exercise.
      startedAt.current = Date.now();
      if (!mountedRef.current || gen !== listenGen.current) {
        await session.stop().catch(() => {});
        return;
      }
      sessionRef.current = session;
      setListening(true);
      setStatus("Sing the gold target. The meter locks when you land inside ±15 cents.");
      tickRef.current = setInterval(() => {
        const elapsed = Date.now() - startedAt.current;
        if (elapsed >= 60000) { void stopAll(); return; }
        if (lesson.id !== "live-pitch") {
          setHoldProgress(Math.min(1, elapsed / durationMs));
          if (elapsed >= durationMs) void stopAll();
        }
      }, 80);
    } catch {
      if (!mountedRef.current || gen !== listenGen.current) return;
      setStatus("The microphone could not start. Try the pitch simulator.");
      setSimOpen(true);
    }
  }

  async function playTarget() {
    const played = await playToneHz(targetHz, 900);
    if (mountedRef.current && !played) setStatus("Audio unavailable. Follow the graph visually.");
  }

  function applySimulatorCents(offset: number) {
    if (starting.current || (listening && !simulating)) return;
    simOffset.current = offset;
    const hz = simulatorHzForTarget(target.midi, offset);
    setSimHz(hz);
    setLiveHz(hz);
    pushGraph(hz, target.midi);
    void playToneHz(hz, 700);
    if (!listening) runSimulator();
  }

  function startBreath() {
    void stopAll();
    const total = breath.phases.reduce((sum, phase) => sum + phase.seconds, 0);
    startedAt.current = Date.now();
    setBreathProgress(0);
    tickRef.current = setInterval(() => {
      const elapsed = (Date.now() - startedAt.current) / 1000;
      setBreathProgress(Math.min(1, elapsed / total));
      let cursor = 0;
      let current = breath.phases[breath.phases.length - 1];
      for (const phase of breath.phases) {
        cursor += phase.seconds;
        if (elapsed < cursor) {
          current = phase;
          break;
        }
      }
      setBreathPhase(`${current.name}: ${current.cue}`);
      if (elapsed >= total) {
        if (tickRef.current) clearInterval(tickRef.current);
        tickRef.current = null;
        setBreathPhase("Cycle complete. Rest, then try another round.");
      }
    }, 80);
  }

  const tips = localSingingTips(cents, locked, range);
  const coachBody = locked
    ? `You matched ${info?.label ?? "the target"} inside the gold lock.`
    : liveHz
      ? `Detected ${info?.label ?? "a pitch"} at ${Math.round(liveHz)} Hz, ${Math.round(cents)} cents from the target.`
      : exercise.teach;
  const exerciseChoices = lesson.id === "scales" ? SCALE_DRILLS : VOCAL_WARMUPS;
  const nextId = nextLessonId(LEARN_TO_SING_LESSONS, lesson.id);

  useEffect(() => {
    if (voiceOn && locked) void speakCoachLine("Locked on pitch. Hold that easy breath.", voiceOn);
  }, [locked, voiceOn]);

  const practice = (
    <View style={styles.page}>
      <CollapsiblePicker
        label="VOICE TYPE"
        value={spec.label}
        open={picker === "voice"}
        onToggle={() => setPicker((current) => (current === "voice" ? null : "voice"))}
      >
        {VOCAL_RANGES.map((item) => (
          <Chip key={item.id} label={item.label} selected={range === item.id} onPress={() => { void stopAll(); setRange(item.id); }} />
        ))}
      </CollapsiblePicker>

      {lesson.id === "warmups" || lesson.id === "scales" ? (
        <CollapsiblePicker
          label="LESSON / EXERCISE"
          value={exercise.title}
          open={picker === "lesson"}
          onToggle={() => setPicker((current) => (current === "lesson" ? null : "lesson"))}
        >
          {exerciseChoices.map((item) => (
            <Chip key={item.id} label={item.title} selected={exerciseId === item.id} onPress={() => { void stopAll(); setExerciseId(item.id); }} />
          ))}
        </CollapsiblePicker>
      ) : null}

      {lesson.id === "breath" ? (
        <CollapsiblePicker
          label="BREATH / TEMPO"
          value={breath.title}
          open={picker === "breath"}
          onToggle={() => setPicker((current) => (current === "breath" ? null : "breath"))}
        >
          {BREATH_PATTERNS.map((item) => (
            <Chip key={item.id} label={item.title} selected={breathId === item.id} onPress={() => setBreathId(item.id)} />
          ))}
        </CollapsiblePicker>
      ) : null}

      {lesson.id !== "breath" ? (
        <StudioCard>
          <Text style={styles.kicker}>{simulating ? "SIMULATOR · UNSCORED" : "TARGET"}</Text>
          <Text style={styles.secondary}>{hasLiveInput ? "Optional microphone · up to 60 seconds. Pitch is measured here. Temporary audio is discarded and only scores are saved." : "Use the pitch simulator on Android. No microphone is needed."}</Text>
          {!!history.length && <Text style={styles.gold}>Recent pitch matches · {history.map(p => p + "%").join(" · ")}</Text>}
          <Text style={styles.target}>
            {lesson.id === "live-pitch"
              ? `${spec.label} home · ${hzToNoteInfo(targetHz)?.label}`
              : notes.map((item) => item.label).join("  →  ")}
          </Text>
          <PitchMeter cents={cents} locked={locked} />
          <PitchGraph points={graph} lowMidi={spec.lowMidi} highMidi={spec.highMidi} />
          <Text style={styles.ivory}>
            {liveHz ? `${info?.label} · ${Math.round(liveHz)} Hz · ${info?.centsOffset ?? 0}¢` : "Waiting for a pitch"}
          </Text>
          <Text style={styles.secondary}>{lesson.id === "live-pitch" ? "Hold the home pitch in the gold lock." : exercise.summary}</Text>
          <View style={styles.wrap}>
            <GoldButton label="Play Target" onPress={() => void playTarget()} tone="ghost" />
            {(hasLiveInput || listening) && <GoldButton label={listening ? "Stop" : "Start Mic"} onPress={() => void (listening ? stopAll() : startListen())} />}
          </View>
          {showSimulator ? (
            <View style={styles.simBox}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: simOpen }}
                onPress={() => setSimOpen((value) => !value)}
                style={styles.simHead}
              >
                <Text style={styles.kicker}>No mic? Try Pitch Simulator</Text>
                <Text style={styles.gold}>{simOpen ? "Hide" : "Show"}</Text>
              </Pressable>
              {simOpen ? (
                <>
                  <Text style={styles.secondary}>{SIM_COPY}</Text>
                  <View style={styles.wrap}>
                    {SIM_CENTS.map((offset) => (
                      <Chip
                        key={offset}
                        label={`${offset > 0 ? "+" : ""}${offset}¢`}
                        selected={simulatorCentsFromHz(simHz, target.midi) === offset}
                        onPress={() => void applySimulatorCents(offset)}
                      />
                    ))}
                  </View>
                  {simulating ? <Text style={styles.secondary}>Simulator is feeding the live meter from the current target.</Text> : null}
                </>
              ) : null}
            </View>
          ) : null}
        </StudioCard>
      ) : (
        <StudioCard>
          <Text style={styles.body}>{breath.summary}</Text>
          <BreathRing progress={breathProgress} label={breathPhase} />
          <GoldButton label="Start Breath Cycle" onPress={startBreath} />
          <Text style={styles.secondary}>{breath.teach}</Text>
        </StudioCard>
      )}

      <Text accessibilityLiveRegion="polite" style={styles.ivory}>{status}</Text>
      <CoachPanel
        title={locked ? "Pitch lock" : "Keep listening"}
        body={coachBody}
        tips={tips}
        voiceOn={voiceOn}
        onToggleVoice={() => setVoiceOn((value) => !value)}
      />
    </View>
  );

  return (
    <LessonFlowShell
      key={lesson.id}
      onLeavePractice={() => { void stopAll(); stopCoachSpeech(); }}
      watchAccessory={<View style={styles.wrap}>{LEARN_TO_SING_LESSONS.map(item =>
        <Chip key={item.id} label={item.title} selected={lesson.id === item.id} onPress={() => setLessonId(item.id)} />
      )}</View>}
      title={lesson.title}
      takeaways={lesson.takeaways}
      missionPrompt={lesson.missionPrompt}
      reviewQuestions={lesson.reviewQuestions}
      onNextLesson={nextId ? () => { void stopAll(); setLessonId(nextId); } : undefined}
      renderPractice={() => practice}
    />
  );
}

const styles = StyleSheet.create({
  page: { gap: 12 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kicker: { color: NIGHT_GOLD.gold, fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  target: { color: NIGHT_GOLD.ivory, fontSize: 20, lineHeight: 26, fontWeight: "800" },
  ivory: { color: NIGHT_GOLD.ivory, fontSize: 15, lineHeight: 22 },
  secondary: { color: NIGHT_GOLD.secondary, fontSize: 14, lineHeight: 20 },
  body: { color: NIGHT_GOLD.ivory, fontSize: 15, lineHeight: 22 },
  gold: { color: NIGHT_GOLD.goldBright, fontWeight: "800" },
  meterWrap: { gap: 8 },
  meterTrack: { height: 18, borderRadius: 9, backgroundColor: NIGHT_GOLD.obsidian, overflow: "hidden", justifyContent: "center" },
  lockZone: { position: "absolute", left: "35%", width: "30%", top: 0, bottom: 0, backgroundColor: "#3A3218" },
  needle: { position: "absolute", width: 4, top: 0, bottom: 0, marginLeft: -2, borderRadius: 2 },
  meterLabels: { flexDirection: "row", justifyContent: "space-between" },
  ringWrap: { alignItems: "center", gap: 8 },
  ringLabel: { color: NIGHT_GOLD.ivory, fontWeight: "700", textAlign: "center" },
  simBox: { gap: 8, borderTopWidth: 1, borderTopColor: NIGHT_GOLD.border, paddingTop: 10 },
  simHead: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
