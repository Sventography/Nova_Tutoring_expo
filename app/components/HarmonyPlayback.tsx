import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useTheme } from "../context/ThemeContext";
import { CHORD_ROOTS, KEY_NOTES, triad } from "../_lib/discoveryLabs";
import { TUNINGS, guitarVoicing, midiFrequency, type GuitarTuning, type TeachingInstrument } from "../_lib/harmonyAudio";
import { HarmonyVoices } from "../../features/discover/harmonyVoices";
import { Guitar, Piano, noteName } from "../../features/discover/InstrumentSurface";

export default function HarmonyPlayback() {
  const { tokens } = useTheme();
  const [instrument, setInstrument] = useState<TeachingInstrument>("guitar");
  const [tuning, setTuning] = useState<GuitarTuning>("Standard");
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState(0);
  const [minor, setMinor] = useState(false);
  const [active, setActive] = useState<number[]>([]);
  const [status, setStatus] = useState("");
  const voices = useRef<HarmonyVoices | null>(null);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const focused = useRef(false);
  const notes = triad(root, minor);
  const guitar = instrument === "guitar";
  const strings = guitarVoicing(tuning, open ? null : notes);
  const ink = { color: tokens.text };

  const reset = useCallback(() => {
    voices.current?.close();
    voices.current = null;
    for (const timer of timers.current.values()) clearTimeout(timer);
    timers.current.clear();
    setActive([]);
    setStatus("");
  }, []);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    const sub = AppState.addEventListener("change", state => {
      if (state !== "active") reset();
    });
    return () => {
      focused.current = false;
      sub.remove();
      reset();
    };
  }, [reset]));

  function ready() {
    return focused.current && AppState.currentState !== "inactive" && AppState.currentState !== "background";
  }

  // Preload only the current instrument. Changing the shape or tuning resets
  // the guitar bank and leaves at most six guitar players or thirteen keys.
  useEffect(() => {
    if (!ready()) return;
    const bank = voices.current ??= new HarmonyVoices(instrument);
    void bank.warm(guitar
      ? strings.flatMap(s => s.midi == null ? [] : [s.midi])
      : KEY_NOTES.map((_, n) => n + 60));
  }, [instrument, tuning, open, root, minor]);

  function play(midi: number[], gapMs = 0) {
    if (!ready() || !midi.length) return;
    const bank = voices.current ??= new HarmonyVoices(instrument);
    setStatus("");
    void bank.play(midi, gapMs, pitch => {
      if (bank !== voices.current) return;
      clearTimeout(timers.current.get(pitch));
      timers.current.set(pitch, setTimeout(() => {
        timers.current.delete(pitch);
        setActive([...timers.current.keys()]);
      }, 800));
      setActive([...timers.current.keys()]);
    }).catch(() => {
      if (bank === voices.current) setStatus("Couldn’t play that note. Check the audio output and tap again.");
    });
  }

  function preview(nextRoot: number, nextMinor: boolean, nextTuning: GuitarTuning, nextOpen: boolean) {
    // An explicit change auditions the selection. Opening the lesson never plays audio.
    const shapeChanged = root !== nextRoot || minor !== nextMinor || tuning !== nextTuning || open !== nextOpen;
    if (guitar && shapeChanged) reset();
    else {
      voices.current?.stop();
      for (const timer of timers.current.values()) clearTimeout(timer);
      timers.current.clear();
      setActive([]);
    }
    setRoot(nextRoot);
    setMinor(nextMinor);
    setOpen(nextOpen);
    setTuning(nextTuning);
    const chord = triad(nextRoot, nextMinor);
    if (!guitar) return play(chord.map(n => n + 60));
    const voicing = guitarVoicing(nextTuning, nextOpen ? null : chord);
    play(voicing.flatMap(s => s.midi == null ? [] : [s.midi]), 42);
  }

  const button = (title: string, onPress: () => void, selected?: boolean) => (
    <Pressable key={title} accessibilityRole="button" accessibilityState={selected == null ? {} : { selected }}
      onPress={onPress} style={[styles.button, {
        borderColor: selected ? tokens.accent : tokens.border, backgroundColor: tokens.bg,
        borderWidth: selected ? 2 : 1,
      }]}>
      <Text style={[ink, { fontWeight: selected ? "800" : "500" }]}>{title}</Text>
    </Pressable>
  );
  const rootName = KEY_NOTES[root].slice(0, -1);
  const chordName = rootName + (minor ? " minor" : " major");
  const third = KEY_NOTES[root + 4].slice(0, -1);
  const lowered = KEY_NOTES[root + 3].slice(0, -1);

  return <View style={{ gap: 9 }}>
    <Text style={ink}>Start with low volume. Choose C, D or F to play a chord. Switch between Major and Minor to compare.</Text>
    <View style={styles.row}>
      {button("Guitar", () => { reset(); setInstrument("guitar"); setOpen(false); }, guitar)}
      {button("Piano", () => { reset(); setInstrument("keyboard"); setOpen(false); }, !guitar)}
    </View>
    <View style={styles.row}>
      {CHORD_ROOTS.map(n => button(KEY_NOTES[n].slice(0, -1), () => preview(n, minor, tuning, false), !open && root === n))}
      {button("Major", () => preview(root, false, tuning, false), !open && !minor)}
      {button("Minor", () => preview(root, true, tuning, false), !open && minor)}
    </View>
    {guitar && <>
      <Text style={ink}>Choose a tuning to hear all six open strings.</Text>
      <View style={styles.row}>
        {(Object.keys(TUNINGS) as GuitarTuning[]).map(t => button(t, () => preview(root, minor, t, true), tuning === t))}
      </View>
    </>}
    <Text accessibilityLiveRegion="polite" style={[ink, styles.title]}>
      {open ? TUNINGS[tuning].map(noteName).join(" · ") : chordName + "   " + notes.map(n => KEY_NOTES[n].slice(0, -1)).join(" · ")}
    </Text>
    {!open && <Text style={ink}>Minor lowers the third by one semitone, from {third} to {lowered}. The root and fifth stay the same.</Text>}
    {guitar ? <>
      <Text style={ink}>{open
        ? "Swipe across the strings or tap just one. Pick a root to return to a chord."
        : "Swipe across the strings or tap one note. Numbers show frets. Gold marks the third." + (strings[0].midi == null ? " The × string is muted." : "")}</Text>
      <Guitar strings={strings} active={active} play={play} third={open ? null : notes[1]} />
    </> : <>
      <Text style={ink}>Gold keys form the chord. Touch several keys together or compare C4 with C5 an octave higher.</Text>
      <Piano notes={notes} active={active} play={play} />
    </>}
    <View style={styles.row}>
      {button(open ? "Strum open strings" : (guitar ? "Strum " : "Play ") + chordName, () => preview(root, minor, tuning, open))}
      {guitar && button(open ? "Play " + chordName : "Open strings", () => preview(root, minor, tuning, !open))}
      {button("Stop sound", reset)}
    </View>
    <Text style={ink} accessibilityLiveRegion="polite">{status || (active.length
      ? active.map(noteName).join(" · ") + (active.length === 1 ? "   " + midiFrequency(active[0]).toFixed(1) + " Hz" : "")
      : "These sounds are synthesized on your device.")}</Text>
  </View>;
}

const styles = StyleSheet.create({
  title: { fontSize: 19, fontWeight: "800" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  button: { paddingHorizontal: 11, minWidth: 44, minHeight: 44, borderRadius: 10, justifyContent: "center", alignItems: "center" },
});
