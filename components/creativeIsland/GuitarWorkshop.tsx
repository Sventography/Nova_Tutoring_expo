import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, type GestureResponderEvent, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  GUITAR_FRETS,
  GUITAR_TUNINGS,
  OPEN_SHAPE,
  STANDARD_CHORDS,
  guitarButtonStrikes,
  guitarCrossingStrikes,
  guitarCrossedStrings,
  guitarMidi,
  guitarNote,
  guitarStringAt,
  guitarTuning,
  type GuitarPointer,
  type GuitarTuningId,
} from "../../features/creativeIsland/guitar";
import { usePrototypeGuitarAudio } from "./usePrototypeGuitarAudio";

type Props = { onBack: () => void; onMilestone: () => void | Promise<void> };
const STRING_ROWS = [5, 4, 3, 2, 1, 0];
const FRETS = Array.from({ length: GUITAR_FRETS + 1 }, (_, fret) => fret);
const now = () => typeof performance !== "undefined" ? performance.now() : Date.now();
const WEB_STRUM_STYLE = { touchAction: "none", userSelect: "none", overscrollBehavior: "contain" } as unknown as ViewStyle;

/** Sandbox instrument: no account, practice tracker, XP, or wallet integration. */
export default function GuitarWorkshop({ onBack, onMilestone }: Props) {
  const insets = useSafeAreaInsets();
  const [tuning, setTuning] = useState<GuitarTuningId>("standard");
  const [frets, setFrets] = useState<number[]>([...OPEN_SHAPE]);
  const [shapeName, setShapeName] = useState("Open strings");
  const [lastNote, setLastNote] = useState("Choose a fret. Make it yours.");
  const [played, setPlayed] = useState(0);
  const [stringsPlayed, setStringsPlayed] = useState(0);
  const [kept, setKept] = useState(false);
  const keptRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveError, setSaveError] = useState("");
  const [touching, setTouching] = useState(false);
  const [flashes, setFlashes] = useState<boolean[]>(Array(6).fill(false));
  const [strokeFeedback, setStrokeFeedback] = useState("Tap a string, or sweep down and back up.");
  const { status, error, enable, pluck, playStroke, cancelPending, damp } = usePrototypeGuitarAudio();
  const live = useRef(true);
  const current = useRef({ tuning, frets, status });
  current.current = { tuning, frets, status };
  const scroll = useRef<ScrollView>(null);
  const flashTimers = useRef<Array<ReturnType<typeof setTimeout> | null>>(Array(6).fill(null));
  const soundsHeard = useRef({ notes: new Set<string>(), strings: new Set<number>() });
  const surface = useRef({ width: 1, height: 288 });
  const origin = useRef({ x: 0, y: 0 });
  const previousPoint = useRef<GuitarPointer | null>(null);
  const initialCrossing = useRef<{ stringIndex: number; direction: "down" | "up" } | null>(null);
  const gestureActive = useRef(false);
  const canKeep = played >= 4 && stringsPlayed >= 2;

  const clearFlashes = useCallback(() => {
    for (const timer of flashTimers.current) if (timer !== null) clearTimeout(timer);
    flashTimers.current = Array(6).fill(null);
    if (live.current) setFlashes(Array(6).fill(false));
  }, []);

  const finishGesture = useCallback((cancelled: boolean) => {
    gestureActive.current = false;
    previousPoint.current = null;
    initialCrossing.current = null;
    if (live.current) {
      setTouching(false);
      if (Platform.OS !== "web") scroll.current?.setNativeProps({ scrollEnabled: true });
    }
    // A normal lift lets the short, finite plucks ring. Interruptions stop both
    // queued crossings and any native/Web Audio note already in flight.
    if (cancelled) {
      damp();
      clearFlashes();
    }
  }, [clearFlashes, damp]);

  const heardStrike = useCallback((id: GuitarTuningId, stringIndex: number, fret: number, audible: boolean) => {
    if (!live.current) return;
    const note = guitarNote(guitarMidi(id, stringIndex, fret));
    setLastNote(note + " · string " + (6 - stringIndex) + " · " + (fret === 0 ? "open" : "fret " + fret));
    const prior = flashTimers.current[stringIndex];
    if (prior !== null) clearTimeout(prior);
    setFlashes((value) => value.map((flash, index) => index === stringIndex || flash));
    flashTimers.current[stringIndex] = setTimeout(() => {
      flashTimers.current[stringIndex] = null;
      if (live.current) setFlashes((value) => value.map((flash, index) => index === stringIndex ? false : flash));
    }, 180);
    if (!audible) return;
    soundsHeard.current.notes.add(id + ":" + stringIndex + ":" + fret);
    soundsHeard.current.strings.add(stringIndex);
    setPlayed(soundsHeard.current.notes.size);
    setStringsPlayed(soundsHeard.current.strings.size);
  }, []);

  const playString = useCallback((stringIndex: number, selectedFret?: number) => {
    const snapshot = current.current;
    const fret = selectedFret ?? snapshot.frets[stringIndex];
    if (fret < 0) {
      setLastNote("String " + (6 - stringIndex) + " is muted · choose a fret to bring it back.");
      return;
    }
    if (snapshot.status !== "ready") {
      setLastNote(guitarNote(guitarMidi(snapshot.tuning, stringIndex, fret)) + " selected · tap Enable sound to hear it.");
      return;
    }
    void pluck(snapshot.tuning, stringIndex, fret).then((audible) => {
      if (audible) heardStrike(snapshot.tuning, stringIndex, fret, true);
    });
  }, [heardStrike, pluck]);
  const playRef = useRef(playString);
  playRef.current = playString;

  const strum = useCallback((direction: "down" | "up") => {
    cancelPending();
    const snapshot = current.current;
    const strikes = guitarButtonStrikes(snapshot.frets, direction);
    setStrokeFeedback(strikes.length ? (direction === "down" ? "↓ Downstroke" : "↑ Upstroke") + " · " + shapeName : "All six strings are muted. Choose Open strings to play again.");
    if (snapshot.status !== "ready") return;
    playStroke(snapshot.tuning, strikes, (string, fret, audible) => heardStrike(snapshot.tuning, string, fret, audible));
  }, [cancelPending, heardStrike, playStroke, shapeName]);

  const tracePointer = useCallback((event: GestureResponderEvent | undefined) => {
    if (!gestureActive.current || !event?.nativeEvent) return;
    if (event.nativeEvent.touches?.length > 1) { finishGesture(true); return; }
    const touch = event.nativeEvent.changedTouches?.[0] ?? event.nativeEvent;
    const point = { x: touch.pageX - origin.current.x, y: touch.pageY - origin.current.y, atMs: now() };
    const before = previousPoint.current;
    previousPoint.current = point;
    if (!before) return;
    let crossed = guitarCrossedStrings(before, point, surface.current);
    if (crossed.length && initialCrossing.current) {
      const initial = initialCrossing.current;
      initialCrossing.current = null;
      crossed = crossed.filter((crossing) => crossing.stringIndex !== initial.stringIndex || crossing.direction !== initial.direction);
    }
    if (!crossed.length) return;
    const snapshot = current.current;
    const strikes = guitarCrossingStrikes(crossed, snapshot.frets);
    setStrokeFeedback(strikes.length ? (point.y > before.y ? "↓ Downstroke" : "↑ Upstroke") + " · your swipe sets the pace" : "Muted strings · choose a fret to bring them back.");
    if (snapshot.status !== "ready") { setLastNote("Tap Enable sound, then brush these strings again."); return; }
    playStroke(snapshot.tuning, strikes, (string, fret, audible) => heardStrike(snapshot.tuning, string, fret, audible));
  }, [finishGesture, heardStrike, playStroke]);

  const padGesture = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderStart: (event) => { if (event.nativeEvent.touches?.length > 1) finishGesture(true); },
    onPanResponderGrant: (event) => {
      if (event.nativeEvent.touches?.length > 1) { finishGesture(true); return; }
      cancelPending();
      gestureActive.current = true;
      setTouching(true);
      if (Platform.OS !== "web") scroll.current?.setNativeProps({ scrollEnabled: false });
      const { pageX, pageY, locationX, locationY } = event.nativeEvent;
      origin.current = { x: pageX - locationX, y: pageY - locationY };
      const point = { x: locationX, y: locationY, atMs: now() };
      previousPoint.current = point;
      const string = guitarStringAt(point, surface.current);
      if (string !== null) {
        const lineY = surface.current.height * (string + 0.5) / 6;
        // Tapping anywhere in the generous row plucks once; approaching that
        // row's center on the first sweep must not double-pluck the same tap.
        initialCrossing.current = Math.abs(lineY - point.y) < 0.5 ? null : { stringIndex: string, direction: lineY > point.y ? "down" : "up" };
        setStrokeFeedback("String " + (6 - string) + " · keep brushing to strum.");
        playRef.current(string);
      }
    },
    onPanResponderMove: tracePointer,
    onPanResponderRelease: (event) => { tracePointer(event); finishGesture(false); },
    onPanResponderTerminate: () => finishGesture(true),
  }), [cancelPending, finishGesture, tracePointer]);

  useEffect(() => {
    live.current = true;
    const interrupted = () => finishGesture(true);
    const visibility = () => { if (document.visibilityState === "hidden") interrupted(); };
    const subscription = AppState.addEventListener("change", (state) => { if (state !== "active") interrupted(); });
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.addEventListener("blur", interrupted);
      document.addEventListener("visibilitychange", visibility);
    }
    return () => {
      live.current = false;
      subscription.remove();
      if (typeof window !== "undefined") {
        window.removeEventListener("blur", interrupted);
        document.removeEventListener("visibilitychange", visibility);
      }
      finishGesture(true);
    };
  }, [finishGesture]);

  const changeTuning = (id: GuitarTuningId) => {
    finishGesture(true);
    const open = [...OPEN_SHAPE];
    current.current = { ...current.current, tuning: id, frets: open };
    setTuning(id);
    setFrets(open);
    setShapeName("Open strings");
    setLastNote(guitarTuning(id).notes + " · low to high");
    setStrokeFeedback(guitarTuning(id).name + " · all six strings open");
  };

  const chooseFret = (string: number, fret: number) => {
    cancelPending();
    const next = current.current.frets.map((value, index) => index === string ? fret : value);
    current.current = { ...current.current, frets: next };
    setFrets(next);
    setShapeName("Your shape");
    if (fret < 0) {
      damp();
      clearFlashes();
      setLastNote("String " + (6 - string) + " muted · it will be skipped in every strum.");
    }
    else playString(string, fret);
  };

  const selectShape = (name: string, next: readonly number[]) => {
    finishGesture(true);
    const copy = [...next];
    current.current = { ...current.current, frets: copy };
    setFrets(copy);
    setShapeName(name);
    setStrokeFeedback(name + " selected · brush the strings to hear it.");
    setLastNote(copy.map((fret, string) => fret < 0 ? "×" : guitarNote(guitarMidi(current.current.tuning, string, fret))).join(" · "));
  };

  const keepCheckpoint = async () => {
    if (!canKeep || keptRef.current || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await onMilestone();
      keptRef.current = true;
      if (live.current) setKept(true);
    } catch (cause) {
      if (live.current) setSaveError(cause instanceof Error ? cause.message : "This practice could not be kept. Please try again.");
    } finally {
      savingRef.current = false;
      if (live.current) setSaving(false);
    }
  };

  const strumSurface = (
    <View style={styles.section}>
      <View style={styles.sectionRow}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>Play the strings</Text>
        <Text style={styles.shapeTag}>{guitarTuning(tuning).name} · {shapeName}</Text>
      </View>
      <Text style={styles.body}>Tap any string. Brush down and back up with one finger; a faster swipe makes a quicker strum. Lift to let the notes ring.</Text>
      <View style={styles.wrap}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: shapeName === "Open strings" }} onPress={() => selectShape("Open strings", OPEN_SHAPE)} style={[styles.secondary, shapeName === "Open strings" && styles.chordSelected]}><Text style={styles.secondaryText}>Open strings</Text></Pressable>
        {tuning === "standard" ? STANDARD_CHORDS.map((chord) => <Pressable key={chord.name} accessibilityRole="button" accessibilityLabel={"Select " + chord.name + " chord"} accessibilityState={{ selected: shapeName === chord.name }} onPress={() => selectShape(chord.name, chord.frets)} style={[styles.chord, shapeName === chord.name && styles.chordSelected]}><Text style={styles.secondaryText}>{chord.name}</Text></Pressable>) : null}
      </View>
      <View style={[styles.strumPadFrame, touching && styles.strumPadActive]}>
        <View
          {...padGesture.panHandlers}
          onLayout={(event) => { surface.current = { width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height }; }}
          style={[styles.strumPad, Platform.OS === "web" && WEB_STRUM_STYLE]}
          accessibilityLabel="Six guitar strings, low to high. Touch one string or brush down and up."
          accessibilityHint="The Strum down and Strum up buttons, and the Play string buttons in the fretboard, also play these notes."
          testID="creative-guitar-strum-pad"
        >
          {[0, 1, 2, 3, 4, 5].map((string) => {
            const muted = frets[string] < 0;
            const flashing = flashes[string] && !muted;
            return <View key={string} pointerEvents="none" style={[styles.padRow, flashing && styles.padRowRinging]}>
              <View style={[styles.padBadge, flashing && styles.padBadgeRinging]}><Text style={[styles.padLabel, flashing && styles.selectedText]}>{6 - string}</Text></View>
              <View style={styles.padWire}>
                <View style={[styles.padLine, { height: 3 - string * 0.3 }, muted && styles.mutedLine, flashing && styles.ringingLine]} />
                {muted ? <Text style={styles.padMute}>×</Text> : null}
              </View>
              <View style={styles.padPitch}>
                <Text style={[styles.padNote, muted && styles.padMutedNote, flashing && styles.padRingingNote]}>{muted ? "Muted" : guitarNote(guitarMidi(tuning, string, frets[string]))}</Text>
                <Text style={styles.padFret}>{muted ? "skip string" : frets[string] === 0 ? "open" : "fret " + frets[string]}</Text>
              </View>
            </View>;
          })}
        </View>
      </View>
      <Text style={styles.strokeFeedback}>{status === "ready" ? strokeFeedback : "Enable sound above to hear your finger strokes."}</Text>
      <Text accessibilityLiveRegion="polite" style={styles.noteReadout}>{lastNote}</Text>
      <View style={styles.soundRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Strum selected strings down" disabled={status !== "ready"} accessibilityState={{ disabled: status !== "ready" }} onPress={() => strum("down")} style={[styles.primary, styles.flex, status !== "ready" && styles.disabled]}><Text style={styles.primaryText}>↓ Strum down</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Strum selected strings up" disabled={status !== "ready"} accessibilityState={{ disabled: status !== "ready" }} onPress={() => strum("up")} style={[styles.secondary, styles.flex, status !== "ready" && styles.disabled]}><Text style={styles.secondaryText}>↑ Strum up</Text></Pressable>
      </View>
      <Text style={styles.small}>Low strings are at the top of the strumming surface. Muted strings stay silent in either direction. Choose any fret below to build your own shape.</Text>
    </View>
  );

  return (
    <View style={[styles.screen, { paddingTop: Math.max(12, insets.top) }]} testID="creative-guitar-workshop">
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to the creative island" onPress={() => { finishGesture(true); onBack(); }} style={styles.back}>
          <Text style={styles.backText}>‹ Island</Text>
        </Pressable>
        <View style={styles.heading}>
          <Text style={styles.eyebrow}>MUSIC GARDEN</Text>
          <Text accessibilityRole="header" style={styles.title}>Guitar Studio</Text>
        </View>
      </View>
      <ScrollView ref={scroll} scrollEnabled={!touching} contentContainerStyle={[styles.content, { paddingBottom: Math.max(28, insets.bottom + 16) }]}>
        <View style={styles.intro}>
          <Text style={styles.lede}>Six strings. Your sound.</Text>
          <Text style={styles.body}>Choose a chord and make a sound. The strings follow your finger.</Text>
          <View style={styles.soundRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: status === "loading" }}
              disabled={status === "loading"}
              onPress={() => { void enable(); }}
              style={[styles.primary, status === "loading" && styles.disabled]}
              testID="creative-guitar-enable-sound"
            >
              <Text style={styles.primaryText}>{status === "loading" ? "Preparing strings…" : status === "ready" ? "Sound on · tap to resume" : "Enable sound"}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => { finishGesture(true); setStrokeFeedback("Strings damped. Tap or brush to play again."); }} style={styles.secondary}>
              <Text style={styles.secondaryText}>Damp strings</Text>
            </Pressable>
          </View>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Text style={styles.small}>Original synthesized guitar tones. Headphones are optional; no microphone is used.</Text>
        </View>

        {strumSurface}

        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Change your tuning</Text>
          <View style={styles.wrap}>
            {GUITAR_TUNINGS.map((option) => (
              <Pressable key={option.id} accessibilityRole="button" accessibilityLabel={option.name + " tuning, " + option.notes + ", low to high"} accessibilityState={{ selected: option.id === tuning }} onPress={() => changeTuning(option.id)} style={[styles.tuningChip, option.id === tuning && styles.selectedChip]}>
                <Text style={[styles.chipText, option.id === tuning && styles.selectedText]}>{option.name}</Text>
                <Text style={[styles.chipCaption, option.id === tuning && styles.selectedText]}>{option.notes}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionRow}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Find your notes</Text>
            <Text style={styles.shapeTag}>{shapeName}</Text>
          </View>
          <Text style={styles.small}>High string at the top. Scroll sideways for frets 0–12. × mutes a string.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator style={styles.boardFrame} contentContainerStyle={styles.board}>
            <View>
              <View style={styles.fretRow}>
                <View style={styles.stringLabel} />
                <Text style={styles.fretNumber}>×</Text>
                {FRETS.map((fret) => <Text key={fret} style={styles.fretNumber}>{fret === 0 ? "Open" : fret}</Text>)}
              </View>
              {STRING_ROWS.map((string) => (
                <View key={string} style={styles.fretRow}>
                  <Pressable accessibilityRole="button" accessibilityLabel={"Play string " + (6 - string)} onPress={() => playString(string)} style={styles.stringLabel}>
                    <Text style={styles.stringName}>{guitarNote(guitarMidi(tuning, string, 0))}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={"Mute string " + (6 - string)} accessibilityState={{ selected: frets[string] < 0 }} onPress={() => chooseFret(string, -1)} style={[styles.fret, frets[string] < 0 && styles.activeFret]}><Text style={[styles.mutedText, frets[string] < 0 && styles.selectedText]}>×</Text></Pressable>
                  {FRETS.map((fret) => {
                    const selected = frets[string] === fret;
                    const note = guitarNote(guitarMidi(tuning, string, fret));
                    return <Pressable
                      key={fret}
                      accessibilityRole="button"
                      accessibilityLabel={"String " + (6 - string) + ", " + (fret === 0 ? "open" : "fret " + fret) + ", " + note}
                      accessibilityState={{ selected }}
                      onPress={() => chooseFret(string, fret)}
                      testID={"creative-guitar-fret-" + string + "-" + fret}
                      style={[styles.fret, fret === 0 && styles.nut, selected && styles.activeFret]}
                    >
                      <View pointerEvents="none" style={[styles.stringLine, { height: 1 + (5 - string) * 0.28 }]} />
                      {selected ? <Text style={styles.fretNote}>{note}</Text> : [3, 5, 7, 9, 12].includes(fret) && string === 3 ? <View style={styles.marker} /> : null}
                    </Pressable>;
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
          {tuning !== "standard" ? <Text style={styles.small}>Make a new shape in this tuning. Standard chord presets return when you choose Standard.</Text> : null}
        </View>

        <View style={styles.checkpoint}>
          <Text style={styles.eyebrow}>YOUR MUSIC CHECKPOINT</Text>
          <Text style={styles.body}>{kept ? "Your music garden has a new memory of this practice." : canKeep ? "You’ve explored a few notes. Keep this practice to grow your music garden." : "Play four different string-and-fret positions across at least two strings to grow your music garden."}</Text>
          <Text style={styles.small}>{Math.min(played, 4)} of 4 positions · {Math.min(stringsPlayed, 2)} of 2 strings</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canKeep || kept || saving, busy: saving }}
            disabled={!canKeep || kept || saving}
            onPress={() => { void keepCheckpoint(); }}
            style={[styles.primary, (!canKeep || kept || saving) && styles.disabled]}
            testID="creative-guitar-checkpoint"
          ><Text style={styles.primaryText}>{kept ? "Practice checkpoint kept" : saving ? "Keeping your practice…" : "Keep this practice checkpoint"}</Text></Pressable>
          {saveError ? <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text> : null}
          <Text style={styles.small}>This preview checkpoint belongs to your creative island collection. It does not change lesson progress or XP.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#091729" },
  header: { paddingHorizontal: 16, paddingBottom: 14, flexDirection: "row", alignItems: "center", gap: 14, borderBottomWidth: 1, borderBottomColor: "#283c50" },
  back: { minHeight: 46, paddingHorizontal: 14, justifyContent: "center", borderRadius: 14, backgroundColor: "#183044" },
  backText: { color: "#fff3d2", fontSize: 16, fontWeight: "700" },
  heading: { flex: 1 },
  eyebrow: { color: "#e6bc75", fontSize: 11, letterSpacing: 1.8, fontWeight: "800" },
  title: { color: "#fff3d2", fontSize: 25, fontWeight: "800", marginTop: 3 },
  content: { padding: 16, gap: 18, width: "100%", maxWidth: 1040, alignSelf: "center" },
  intro: { backgroundColor: "#102033", padding: 18, borderRadius: 22, gap: 12, borderWidth: 1, borderColor: "#294252" },
  lede: { color: "#fff3d2", fontSize: 24, fontWeight: "700" },
  body: { color: "#d4e2e9", fontSize: 15, lineHeight: 22 },
  small: { color: "#a8bdc9", fontSize: 12, lineHeight: 18 },
  error: { color: "#ffbcb1", fontSize: 14, lineHeight: 20 },
  soundRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  primary: { backgroundColor: "#e6bc75", minHeight: 48, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 13, justifyContent: "center", alignItems: "center" },
  primaryText: { color: "#102033", fontSize: 14, fontWeight: "800", textAlign: "center" },
  secondary: { backgroundColor: "#183044", borderWidth: 1, borderColor: "#3d5c6b", minHeight: 48, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, justifyContent: "center", alignItems: "center" },
  secondaryText: { color: "#fff3d2", fontSize: 14, fontWeight: "700", textAlign: "center" },
  section: { gap: 12 },
  sectionTitle: { color: "#fff3d2", fontSize: 19, fontWeight: "800" },
  sectionRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  shapeTag: { color: "#7dd3c7", fontSize: 13, fontWeight: "600" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tuningChip: { paddingHorizontal: 15, paddingVertical: 12, minHeight: 60, minWidth: 140, borderRadius: 14, borderWidth: 1, borderColor: "#365366", backgroundColor: "#102033", flexGrow: 1 },
  selectedChip: { backgroundColor: "#7dd3c7", borderColor: "#7dd3c7" },
  chipText: { color: "#fff3d2", fontSize: 15, fontWeight: "800" },
  chipCaption: { color: "#b8cad5", fontSize: 12, marginTop: 4 },
  selectedText: { color: "#102033" },
  noteReadout: { color: "#7dd3c7", fontSize: 17, fontWeight: "700", minHeight: 23 },
  boardFrame: { backgroundColor: "#372a26", borderWidth: 1, borderColor: "#987951", borderRadius: 16 },
  board: { padding: 8 },
  fretRow: { flexDirection: "row", alignItems: "center" },
  stringLabel: { width: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  stringName: { color: "#f5e9cc", fontSize: 12, fontWeight: "800" },
  fretNumber: { color: "#d8c9ae", width: 46, paddingVertical: 8, textAlign: "center", fontSize: 11 },
  fret: { width: 46, height: 48, borderRightWidth: 1, borderRightColor: "#b19c7c", alignItems: "center", justifyContent: "center", backgroundColor: "#49352d" },
  nut: { borderRightWidth: 4, borderRightColor: "#efdfc3", backgroundColor: "#342721" },
  activeFret: { backgroundColor: "#e6bc75" },
  fretNote: { color: "#102033", fontSize: 12, fontWeight: "900", backgroundColor: "#e6bc75", paddingHorizontal: 3, borderRadius: 4 },
  stringLine: { backgroundColor: "#dcc9aa", position: "absolute", left: 0, right: 0 },
  mutedText: { color: "#d5c4a8", fontSize: 22 },
  marker: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#b7a98f" },
  chord: { minWidth: 48, minHeight: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: "#183044", borderWidth: 1, borderColor: "#3d5c6b", justifyContent: "center", alignItems: "center" },
  chordSelected: { backgroundColor: "#284d51", borderColor: "#7dd3c7" },
  strumPadFrame: { borderRadius: 20, backgroundColor: "#102033", borderWidth: 1, borderColor: "#3d5c6b", overflow: "hidden" },
  strumPad: { height: 288 },
  strumPadActive: { borderColor: "#e6bc75", backgroundColor: "#173143" },
  padRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14 },
  padRowRinging: { backgroundColor: "#254b51" },
  padBadge: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: "#4e6877", justifyContent: "center", alignItems: "center" },
  padBadgeRinging: { backgroundColor: "#7dd3c7", borderColor: "#7dd3c7" },
  padLabel: { color: "#c6d9e2", fontSize: 12, fontWeight: "800" },
  padWire: { flex: 1, height: 26, justifyContent: "center", alignItems: "center" },
  padLine: { width: "100%", backgroundColor: "#e6bc75", borderRadius: 2 },
  mutedLine: { backgroundColor: "#456071" },
  ringingLine: { backgroundColor: "#fff3d2", transform: [{ scaleY: 1.35 }] },
  padMute: { position: "absolute", color: "#a8bdc9", backgroundColor: "#102033", paddingHorizontal: 7, fontSize: 22 },
  padPitch: { width: 64, alignItems: "flex-end" },
  padNote: { color: "#fff3d2", fontSize: 15, fontWeight: "800" },
  padMutedNote: { color: "#a8bdc9" },
  padRingingNote: { color: "#7dd3c7" },
  padFret: { color: "#a8bdc9", fontSize: 10, marginTop: 1 },
  strokeFeedback: { color: "#e6bc75", fontSize: 13, lineHeight: 19, minHeight: 19 },
  flex: { flex: 1, minWidth: 130 },
  checkpoint: { backgroundColor: "#142e3b", borderWidth: 1, borderColor: "#35675f", borderRadius: 20, padding: 18, gap: 12 },
  disabled: { opacity: 0.48 },
});
