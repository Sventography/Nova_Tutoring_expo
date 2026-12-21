import React, { useCallback, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import GuitarFretboard, { type PluckList } from "./GuitarFretboard";
import { useGuitarVoices } from "./useGuitarVoices";
import { midiAt, noteLabel, crossedStrings, STRUM_GAP_MS } from "../_lib/guitarNeck";
import { useTheme } from "../context/ThemeContext";

export default function DiscoverGuitarNeck() {
  const { tokens } = useTheme();
  const { play, done, failed } = useGuitarVoices();
  const [selectedString, setSelectedString] = useState(-1);
  const [selectedFret, setSelectedFret] = useState(-1);
  const [noteText, setNoteText] = useState("Tap a fret or open string");
  const pluckRef = useRef<PluckList>([null, null, null, null, null, null]);
  const lastCross = useRef(0);

  const pluck = useCallback((stringIndex: number, fret: number) => {
    pluckRef.current[stringIndex]?.();
    play(stringIndex, fret);
    setSelectedString(stringIndex);
    setSelectedFret(fret);
    setNoteText(noteLabel(midiAt(stringIndex, fret)));
  }, [play]);

  const strumOpen = useCallback(() => {
    [0, 1, 2, 3, 4, 5].forEach((stringIndex, step) => {
      setTimeout(() => pluck(stringIndex, 0), step * STRUM_GAP_MS);
    });
  }, [pluck]);

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: tokens.text, fontWeight: "800" }}>Play the guitar neck</Text>
      <Text style={{ color: tokens.text }}>
        Tap a fret or open string to hear that note. Drag across the strings to strum. Standard tuning is E A D G B E.
      </Text>
      <Text accessibilityLiveRegion="polite" style={{ color: tokens.accent, fontWeight: "800" }}>{noteText}</Text>
      <GuitarFretboard
        shape={null}
        hideNames={false}
        notesMode
        selectedString={selectedString}
        selectedFret={selectedFret}
        highlightPc={null}
        accent={tokens.accent}
        reduceMotion={false}
        pluckRef={pluckRef}
        onTapFret={(stringIndex, fret) => {
          if (Date.now() - lastCross.current < 140) return;
          pluck(stringIndex, fret);
        }}
        onStrumStart={() => {
          lastCross.current = Date.now();
        }}
        onStrumEnd={() => {}}
        onCrossRange={(from, to) => {
          lastCross.current = Date.now();
          for (const index of crossedStrings(from, to)) pluck(index, 0);
        }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Strum open strings"
        testID="discover-guitar-strum"
        onPress={strumOpen}
        style={{
          minHeight: 44,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: tokens.accent,
        }}
      >
        <Text style={{ color: tokens.isDark ? "#071018" : "#FFFFFF", fontWeight: "800" }}>Strum open strings</Text>
      </Pressable>
      <Text style={{ color: tokens.cardText }}>
        {failed ? "Sound is off on this device. You can still tap the neck." : done ? "Low E is the thickest string. High E is the thinnest." : "Tuning the guitar…"}
      </Text>
    </View>
  );
}
