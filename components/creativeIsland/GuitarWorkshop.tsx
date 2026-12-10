import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  GUITAR_FRETS,
  GUITAR_TUNINGS,
  OPEN_SHAPE,
  STANDARD_CHORDS,
  guitarCrossedStrings,
  guitarMidi,
  guitarNote,
  guitarStringAt,
  guitarStrum,
  guitarTuning,
  type GuitarTuningId,
} from "../../features/creativeIsland/guitar";
import { usePrototypeGuitarAudio } from "./usePrototypeGuitarAudio";

type Props = { onBack: () => void; onMilestone: () => void };
const STRING_ROWS = [5, 4, 3, 2, 1, 0];
const FRETS = Array.from({ length: GUITAR_FRETS + 1 }, (_, fret) => fret);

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
  const [touching, setTouching] = useState(false);
  const { status, error, enable, pluck, damp } = usePrototypeGuitarAudio();
  const live = useRef(true);
  const current = useRef({ tuning, frets, status });
  current.current = { tuning, frets, status };
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const soundsHeard = useRef({ notes: new Set<string>(), strings: new Set<number>() });
  const padHeight = useRef(216);
  const previousString = useRef<number | null>(null);
  const canKeep = played >= 4 && stringsPlayed >= 2;

  const clearStrum = useCallback(() => {
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
  }, []);

  useEffect(() => {
    live.current = true;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        clearStrum();
        previousString.current = null;
        setTouching(false);
      }
    });
    return () => {
      live.current = false;
      subscription.remove();
      clearStrum();
    };
  }, [clearStrum]);

  const playString = useCallback((stringIndex: number, selectedFret?: number) => {
    const snapshot = current.current;
    const fret = selectedFret ?? snapshot.frets[stringIndex];
    if (fret < 0) return;
    const note = guitarNote(guitarMidi(snapshot.tuning, stringIndex, fret));
    setLastNote(note + " · string " + (6 - stringIndex) + " · " + (fret === 0 ? "open" : "fret " + fret));
    if (snapshot.status !== "ready") return;
    void pluck(snapshot.tuning, stringIndex, fret).then((audible) => {
      if (!audible || !live.current) return;
      soundsHeard.current.notes.add(snapshot.tuning + ":" + stringIndex + ":" + fret);
      soundsHeard.current.strings.add(stringIndex);
      setPlayed(soundsHeard.current.notes.size);
      setStringsPlayed(soundsHeard.current.strings.size);
    });
  }, [pluck]);
  const playRef = useRef(playString);
  playRef.current = playString;

  const strum = useCallback((direction: "down" | "up") => {
    clearStrum();
    guitarStrum(current.current.frets, direction).forEach((string, index) => {
      timers.current.push(setTimeout(() => playRef.current(string), index * 55));
    });
  }, [clearStrum]);

  const padGesture = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      clearStrum();
      setTouching(true);
      const string = guitarStringAt(event.nativeEvent.locationY, padHeight.current);
      previousString.current = string;
      playRef.current(string);
    },
    onPanResponderMove: (event) => {
      const string = guitarStringAt(event.nativeEvent.locationY, padHeight.current);
      const before = previousString.current;
      if (before === null || before === string) return;
      for (const crossed of guitarCrossedStrings(before, string)) playRef.current(crossed);
      previousString.current = string;
    },
    onPanResponderRelease: () => { previousString.current = null; setTouching(false); },
    onPanResponderTerminate: () => { previousString.current = null; setTouching(false); },
  }), [clearStrum]);

  const changeTuning = (id: GuitarTuningId) => {
    clearStrum();
    damp();
    previousString.current = null;
    const open = [...OPEN_SHAPE];
    current.current = { ...current.current, tuning: id, frets: open };
    setTuning(id);
    setFrets(open);
    setShapeName("Open strings");
    setLastNote(guitarTuning(id).notes + " · low to high");
  };

  const chooseFret = (string: number, fret: number) => {
    clearStrum();
    const next = current.current.frets.map((value, index) => index === string ? fret : value);
    current.current = { ...current.current, frets: next };
    setFrets(next);
    setShapeName("Your shape");
    if (fret < 0) damp();
    else playString(string, fret);
  };

  const selectShape = (name: string, next: readonly number[]) => {
    clearStrum();
    damp();
    const copy = [...next];
    current.current = { ...current.current, frets: copy };
    setFrets(copy);
    setShapeName(name);
  };

  return (
    <View style={[styles.screen, { paddingTop: Math.max(12, insets.top) }]} testID="creative-guitar-workshop">
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to the creative island" onPress={() => { clearStrum(); damp(); onBack(); }} style={styles.back}>
          <Text style={styles.backText}>‹ Island</Text>
        </Pressable>
        <View style={styles.heading}>
          <Text style={styles.eyebrow}>MUSIC GARDEN</Text>
          <Text accessibilityRole="header" style={styles.title}>Guitar Studio</Text>
        </View>
      </View>
      <ScrollView scrollEnabled={!touching} contentContainerStyle={[styles.content, { paddingBottom: Math.max(28, insets.bottom + 16) }]}>
        <View style={styles.intro}>
          <Text style={styles.lede}>Six strings. Your sound.</Text>
          <Text style={styles.body}>Choose a tuning, tap a fret, then brush across the strings. Every note you see can be played.</Text>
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
            <Pressable accessibilityRole="button" onPress={() => { clearStrum(); damp(); }} style={styles.secondary}>
              <Text style={styles.secondaryText}>Damp strings</Text>
            </Pressable>
          </View>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Text style={styles.small}>Original synthesized guitar tones. Headphones are optional; no microphone is used.</Text>
        </View>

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
          <Text accessibilityLiveRegion="polite" style={styles.noteReadout}>{lastNote}</Text>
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
          <View style={styles.wrap}>
            <Pressable accessibilityRole="button" onPress={() => selectShape("Open strings", OPEN_SHAPE)} style={styles.secondary}><Text style={styles.secondaryText}>Open strings</Text></Pressable>
            {tuning === "standard" ? STANDARD_CHORDS.map((chord) => <Pressable key={chord.name} accessibilityRole="button" accessibilityLabel={"Select " + chord.name + " chord"} onPress={() => selectShape(chord.name, chord.frets)} style={styles.chord}><Text style={styles.secondaryText}>{chord.name}</Text></Pressable>) : null}
          </View>
          {tuning !== "standard" ? <Text style={styles.small}>Make a new shape in this tuning. Standard chord presets return when you choose Standard.</Text> : null}
        </View>

        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Brush the strings</Text>
          <Text style={styles.body}>Slide down or up through this pad to strum your selected notes. The buttons play the same strings.</Text>
          <View {...padGesture.panHandlers} onLayout={(event) => { padHeight.current = event.nativeEvent.layout.height; }} style={[styles.strumPad, touching && styles.strumPadActive]} accessibilityLabel="Touch strum pad. Swipe down or up across six strings." accessibilityHint="Strum down and Strum up buttons are also available." testID="creative-guitar-strum-pad">
            {[0, 1, 2, 3, 4, 5].map((string) => <View key={string} pointerEvents="none" style={styles.padRow}>
              <Text style={styles.padLabel}>{6 - string}</Text>
              <View style={[styles.padLine, { height: 2.5 - string * 0.25 }, frets[string] < 0 && styles.mutedLine]} />
              <Text style={styles.padNote}>{frets[string] < 0 ? "muted" : guitarNote(guitarMidi(tuning, string, frets[string]))}</Text>
            </View>)}
          </View>
          <View style={styles.soundRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Strum selected strings down" disabled={status !== "ready"} accessibilityState={{ disabled: status !== "ready" }} onPress={() => strum("down")} style={[styles.primary, styles.flex, status !== "ready" && styles.disabled]}><Text style={styles.primaryText}>↓ Strum down</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Strum selected strings up" disabled={status !== "ready"} accessibilityState={{ disabled: status !== "ready" }} onPress={() => strum("up")} style={[styles.secondary, styles.flex, status !== "ready" && styles.disabled]}><Text style={styles.secondaryText}>↑ Strum up</Text></Pressable>
          </View>
        </View>

        <View style={styles.checkpoint}>
          <Text style={styles.eyebrow}>YOUR MUSIC CHECKPOINT</Text>
          <Text style={styles.body}>{kept ? "Your music garden has a new memory of this practice." : canKeep ? "You’ve explored a few notes. Keep this practice to grow your music garden." : "Play four different string-and-fret positions across at least two strings to grow your music garden."}</Text>
          <Text style={styles.small}>{Math.min(played, 4)} of 4 positions · {Math.min(stringsPlayed, 2)} of 2 strings</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canKeep || kept }}
            disabled={!canKeep || kept}
            onPress={() => { if (canKeep && !keptRef.current) { keptRef.current = true; setKept(true); onMilestone(); } }}
            style={[styles.primary, (!canKeep || kept) && styles.disabled]}
            testID="creative-guitar-checkpoint"
          ><Text style={styles.primaryText}>{kept ? "Practice checkpoint kept" : "Keep this practice checkpoint"}</Text></Pressable>
          <Text style={styles.small}>This draft keeps the checkpoint only in your current island session.</Text>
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
  strumPad: { height: 216, borderRadius: 20, paddingHorizontal: 16, backgroundColor: "#102033", borderWidth: 1, borderColor: "#3d5c6b", overflow: "hidden" },
  strumPadActive: { borderColor: "#e6bc75", backgroundColor: "#173143" },
  padRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14 },
  padLabel: { color: "#a8bdc9", width: 16, fontSize: 12 },
  padLine: { flex: 1, backgroundColor: "#e6bc75" },
  mutedLine: { backgroundColor: "#456071" },
  padNote: { color: "#fff3d2", fontSize: 12, width: 40, textAlign: "right" },
  flex: { flex: 1, minWidth: 130 },
  checkpoint: { backgroundColor: "#142e3b", borderWidth: 1, borderColor: "#35675f", borderRadius: 20, padding: 18, gap: 12 },
  disabled: { opacity: 0.48 },
});
