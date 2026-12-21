import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import GuitarFretboard, { type PluckList } from "./GuitarFretboard";
import { useGuitarVoices } from "./useGuitarVoices";
import { recordPractice } from "../../features/parentCorner/activityStore";
import { useIsland } from "../context/IslandContext";
import { useTheme } from "../context/ThemeContext";
import { useUser } from "../context/UserContext";
import { BACK_TAP_TARGET, topSafePadding } from "../_lib/screenChrome";
import {
  GUITAR_EAR_XP_VISITS,
  ROOTS,
  STRUM_GAP_MS,
  chordFrets,
  chordMood,
  crossedStrings,
  earReward,
  matchingPositions,
  midiAt,
  mysteryAfter,
  noteLabel,
  soundingStrings,
  strumOrder,
  type ChordQuality,
  type MysteryChord,
  type RootId,
} from "../_lib/guitarNeck";

type Mode = "notes" | "chords" | "ear";

function buzz() {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export default function GuitarNeckStudio({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { tokens } = useTheme();
  const { session, supabaseUserId } = useUser();
  const island = useIsland();
  const { readyCount, failed, done, play } = useGuitarVoices();
  const [mode, setMode] = useState<Mode>("notes");
  const [root, setRoot] = useState<RootId>("G");
  const [quality, setQuality] = useState<ChordQuality>("major");
  const [selectedString, setSelectedString] = useState(-1);
  const [selectedFret, setSelectedFret] = useState(-1);
  const [noteText, setNoteText] = useState("Tap a fret");
  const [sameCount, setSameCount] = useState(0);
  const [mystery, setMystery] = useState<MysteryChord | null>(null);
  const [heard, setHeard] = useState(false);
  const [verdict, setVerdict] = useState<"" | "yes" | "no">("");
  const [awardNote, setAwardNote] = useState("");
  const [awarded, setAwarded] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const pluckRef = useRef<PluckList>([null, null, null, null, null, null]);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const nextOnset = useRef(0);
  const lastCross = useRef(0);
  const seedRef = useRef((Date.now() >>> 0) || 1);
  const modeRef = useRef(mode);
  const heardRef = useRef(heard);
  const audibleRef = useRef<readonly number[] | null>(null);
  const awardedRef = useRef(0);
  const roundRef = useRef(0);
  const ownerId = supabaseUserId ?? null;
  const practiceOwner = session?.user?.is_anonymous ? null : ownerId;

  const audible = mode === "chords"
    ? chordFrets(root, quality)
    : mode === "ear" && mystery
      ? chordFrets(mystery.root, mystery.quality)
      : null;
  modeRef.current = mode;
  heardRef.current = heard;
  audibleRef.current = audible;
  awardedRef.current = awarded;
  const visibleShape = mode === "ear" && !verdict ? null : audible;
  const hideNames = mode === "ear" && !verdict;
  const highlightPc = mode === "notes" && selectedString >= 0
    ? ((midiAt(selectedString, selectedFret) % 12) + 12) % 12
    : null;
  const shownMood = mode === "chords"
    ? chordMood(root, quality)
    : mode === "ear" && verdict && mystery
      ? chordMood(mystery.root, mystery.quality)
      : null;

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (live) setReduceMotion(value);
    }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);

  const clearTimers = useCallback(() => {
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const playShape = useCallback((frets: readonly number[], direction: "down" | "up") => {
    clearTimers();
    nextOnset.current = 0;
    const order = strumOrder(direction, soundingStrings(frets));
    order.forEach((stringIndex, step) => {
      const timer = setTimeout(() => {
        pluckRef.current[stringIndex]?.();
        buzz();
        play(stringIndex, frets[stringIndex]);
      }, step * STRUM_GAP_MS);
      timers.current.push(timer);
    });
  }, [clearTimers, play]);

  const onStrumStart = useCallback(() => {
    clearTimers();
    nextOnset.current = 0;
  }, [clearTimers]);

  const onStrumEnd = useCallback(() => {}, []);

  const onCrossRange = useCallback((from: number, to: number) => {
    const frets = modeRef.current === "notes"
      ? [0, 0, 0, 0, 0, 0]
      : audibleRef.current;
    if (!frets) return;
    lastCross.current = Date.now();
    if (modeRef.current === "ear" && !heardRef.current) {
      heardRef.current = true;
      setHeard(true);
    }
    for (const index of crossedStrings(from, to)) {
      pluckRef.current[index]?.();
      const fret = frets[index];
      if (fret < 0) {
        buzz();
        continue;
      }
      const now = Date.now();
      const at = Math.max(now, nextOnset.current);
      nextOnset.current = at + STRUM_GAP_MS;
      const timer = setTimeout(() => {
        buzz();
        play(index, fret);
      }, at - now);
      timers.current.push(timer);
    }
  }, [play]);

  const onTapFret = useCallback((stringIndex: number, fret: number) => {
    if (Date.now() - lastCross.current < 140) return;
    pluckRef.current[stringIndex]?.();
    if (modeRef.current === "notes") {
      const midi = midiAt(stringIndex, fret);
      setSelectedString(stringIndex);
      setSelectedFret(fret);
      setNoteText(noteLabel(midi));
      setSameCount(matchingPositions(midi).length);
      buzz();
      play(stringIndex, fret);
      return;
    }
    const frets = audibleRef.current;
    if (!frets) return;
    if (modeRef.current === "ear" && !heardRef.current) {
      heardRef.current = true;
      setHeard(true);
    }
    const shaped = frets[stringIndex];
    if (shaped < 0) {
      buzz();
      return;
    }
    buzz();
    play(stringIndex, shaped);
  }, [play]);

  function chooseMode(next: Mode) {
    clearTimers();
    setMode(next);
    setSelectedString(-1);
    setSelectedFret(-1);
  }

  function hear(forceNew: boolean) {
    const previous = forceNew ? mystery : null;
    let chord = forceNew ? null : mystery;
    if (!chord) {
      const next = mysteryAfter(seedRef.current, previous?.key ?? mystery?.key ?? null);
      seedRef.current = next.nextSeed;
      chord = next;
      setMystery(next);
      setVerdict("");
      setAwardNote("");
      roundRef.current += 1;
    }
    heardRef.current = true;
    setHeard(true);
    playShape(chordFrets(chord.root, chord.quality), "down");
  }

  function guess(choice: ChordQuality) {
    if (!mystery || !heard || verdict) return;
    const correct = choice === mystery.quality;
    const round = roundRef.current;
    setVerdict(correct ? "yes" : "no");
    const xp = earReward(ownerId, correct, awardedRef.current);
    if (xp > 0 && island.ready) {
      void island.addIslandXp(xp, "Guitar neck").then(() => {
        if (roundRef.current !== round) return;
        setAwarded((count) => count + 1);
        setAwardNote("+" + xp + " Island XP");
      }).catch(() => {});
    } else if (correct && !ownerId && awardedRef.current >= GUITAR_EAR_XP_VISITS) {
      setAwardNote("Island XP for this visit is full. Keep listening for the fun of it.");
    } else {
      setAwardNote("");
    }
    void recordPractice(practiceOwner, {
      kind: "night_studio",
      topic: "Guitar ear",
      outcome: correct ? "correct" : "incorrect",
      durationSeconds: 0,
    });
  }

  const bannerTitle = mode === "notes"
    ? noteText
    : mode === "chords"
      ? chordMood(root, quality).name
      : verdict && mystery
        ? chordMood(mystery.root, mystery.quality).name
        : heard
          ? "Your turn"
          : "Nova’s chord";
  const bannerBody = mode === "notes"
    ? sameCount > 0
      ? "Gold marks the " + sameCount + " places this note lives."
      : "Tap any fret. Every match lights up."
    : mode === "chords"
      ? "Dots are fingers. O is open. X rests."
      : verdict === "yes"
        ? "Yes. " + (shownMood?.feel ?? "")
        : verdict === "no"
          ? "Not this time. " + (shownMood?.feel ?? "")
          : "Guess major or minor after you hear it.";
  const status = failed
    ? "Sound is off on this device. You can still explore the neck."
    : !done
      ? "Tuning the guitar… " + readyCount + " of 6 strings."
      : readyCount < 6
        ? "Some strings stayed quiet. The neck is still yours to explore."
        : "Start with the volume a little low.";
  const ink = { color: tokens.text };
  const card = { backgroundColor: tokens.card, borderColor: tokens.border };

  return (
    <View style={[styles.page, { backgroundColor: tokens.bg, paddingTop: topSafePadding(insets.top, 12), paddingBottom: Math.max(insets.bottom, 12) }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={onBack}
        style={styles.back}
      >
        <Text style={[styles.backText, ink]}>Back</Text>
      </Pressable>
      <Text accessibilityRole="header" style={[styles.title, ink]}>Guitar neck</Text>
      <Text style={[styles.status, ink]}>{status}</Text>
      <View style={styles.row}>
        <ModeChip label="Notes" selected={mode === "notes"} testID="guitar-mode-notes" accent={tokens.accent} text={tokens.text} selectedText={tokens.isDark ? "#071018" : "#FFFFFF"} border={tokens.border} card={tokens.card} onPress={() => chooseMode("notes")} />
        <ModeChip label="Chords" selected={mode === "chords"} testID="guitar-mode-chords" accent={tokens.accent} text={tokens.text} selectedText={tokens.isDark ? "#071018" : "#FFFFFF"} border={tokens.border} card={tokens.card} onPress={() => chooseMode("chords")} />
        <ModeChip label="Ear" selected={mode === "ear"} testID="guitar-mode-ear" accent={tokens.accent} text={tokens.text} selectedText={tokens.isDark ? "#071018" : "#FFFFFF"} border={tokens.border} card={tokens.card} onPress={() => chooseMode("ear")} />
      </View>
      <View style={[styles.banner, card]}>
        <Text accessibilityLiveRegion="polite" style={[styles.bannerTitle, ink]}>{bannerTitle}</Text>
        <Text style={[styles.bannerBody, ink]}>{bannerBody}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Strum the guitar"
        testID="guitar-strum"
        onPress={() => playShape(mode === "notes" ? [0, 0, 0, 0, 0, 0] : (audible ?? [0, 0, 0, 0, 0, 0]), "down")}
        style={[styles.primary, { backgroundColor: tokens.accent, alignSelf: "flex-start", marginBottom: 8 }]}
      >
        <Text style={[styles.primaryText, { color: tokens.isDark ? "#071018" : "#FFFFFF" }]}>Strum</Text>
      </Pressable>
      {mode === "chords" ? (
        <View style={styles.controls}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {ROOTS.map((item) => (
              <ModeChip
                key={item.id}
                label={chordMood(item.id, "major").name.replace(" major", "")}
                selected={root === item.id}
                testID={"guitar-root-" + item.id}
                accent={tokens.accent}
                text={tokens.text}
                selectedText={tokens.isDark ? "#071018" : "#FFFFFF"}
                border={tokens.border}
                card={tokens.card}
                onPress={() => setRoot(item.id)}
              />
            ))}
          </ScrollView>
          <View style={styles.row}>
            <ModeChip label="Major" selected={quality === "major"} testID="guitar-quality-major" accent={tokens.accent} text={tokens.text} selectedText={tokens.isDark ? "#071018" : "#FFFFFF"} border={tokens.border} card={tokens.card} onPress={() => setQuality("major")} />
            <ModeChip label="Minor" selected={quality === "minor"} testID="guitar-quality-minor" accent={tokens.accent} text={tokens.text} selectedText={tokens.isDark ? "#071018" : "#FFFFFF"} border={tokens.border} card={tokens.card} onPress={() => setQuality("minor")} />
          </View>
        </View>
      ) : null}
      {mode === "ear" ? (
        <View style={styles.controls}>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" testID="guitar-hear" onPress={() => hear(false)} style={[styles.primary, { backgroundColor: tokens.accent }]}>
              <Text style={[styles.primaryText, { color: tokens.isDark ? "#071018" : "#FFFFFF" }]}>{mystery ? "Hear it again" : "Hear the chord"}</Text>
            </Pressable>
          </View>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !heard || !!verdict }} disabled={!heard || !!verdict} testID="guitar-guess-major" onPress={() => guess("major")} style={[styles.choice, card, verdict === "yes" && mystery?.quality === "major" ? { borderColor: tokens.accent } : null]}>
              <Text style={ink}>Major</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !heard || !!verdict }} disabled={!heard || !!verdict} testID="guitar-guess-minor" onPress={() => guess("minor")} style={[styles.choice, card, verdict === "yes" && mystery?.quality === "minor" ? { borderColor: tokens.accent } : null]}>
              <Text style={ink}>Minor</Text>
            </Pressable>
          </View>
          {verdict ? (
            <Pressable accessibilityRole="button" testID="guitar-ear-next" onPress={() => hear(true)}>
              <Text style={[styles.link, { color: tokens.accent }]}>Another chord</Text>
            </Pressable>
          ) : null}
          {awardNote ? <Text accessibilityLiveRegion="polite" style={[styles.bannerBody, { color: tokens.accent }]}>{awardNote}</Text> : null}
        </View>
      ) : null}
      {shownMood ? (
        <View testID="guitar-mood" style={[styles.mood, card]}>
          <Text style={[styles.moodFeel, ink]}>{shownMood.feel}</Text>
          <Text style={[styles.moodFlavor, ink]}>{shownMood.flavor}</Text>
          <Text style={[styles.nova, { color: tokens.accent }]}>Nova: {shownMood.nova}</Text>
        </View>
      ) : null}
      <View style={styles.neck}>
        <GuitarFretboard
          shape={visibleShape}
          hideNames={hideNames}
          notesMode={mode === "notes"}
          selectedString={selectedString}
          selectedFret={selectedFret}
          highlightPc={highlightPc}
          accent={tokens.accent}
          reduceMotion={reduceMotion}
          pluckRef={pluckRef}
          onTapFret={onTapFret}
          onStrumStart={onStrumStart}
          onStrumEnd={onStrumEnd}
          onCrossRange={onCrossRange}
        />
      </View>
    </View>
  );
}

function ModeChip({
  label,
  selected,
  onPress,
  testID,
  accent,
  text,
  selectedText,
  border,
  card,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
  accent: string;
  text: string;
  selectedText: string;
  border: string;
  card: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      testID={testID}
      onPress={onPress}
      style={[styles.chip, { borderColor: selected ? accent : border, backgroundColor: selected ? accent : card }]}
    >
      <Text style={{ color: selected ? selectedText : text, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 12, gap: 8 },
  back: { minHeight: BACK_TAP_TARGET, justifyContent: "center", alignSelf: "flex-start", paddingRight: 12 },
  backText: { fontSize: 16, fontWeight: "600" },
  title: { fontSize: 28, fontWeight: "700", lineHeight: 32 },
  status: { fontSize: 13, lineHeight: 18 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  chip: { minHeight: 40, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  banner: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
  bannerTitle: { fontSize: 22, fontWeight: "700" },
  bannerBody: { fontSize: 14, lineHeight: 20 },
  controls: { gap: 8 },
  primary: { minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  primaryText: { fontWeight: "700", color: "#FFFFFF" },
  choice: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  link: { fontWeight: "700", fontSize: 16 },
  mood: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, gap: 2, flexShrink: 1 },
  moodFeel: { fontSize: 15, fontWeight: "700" },
  moodFlavor: { fontSize: 14, lineHeight: 19 },
  nova: { fontSize: 14, lineHeight: 19, fontWeight: "600" },
  neck: { flexShrink: 0 },
});
