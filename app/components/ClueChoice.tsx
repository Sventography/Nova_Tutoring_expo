import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { setQuestMode, type ArgOwner, type QuestMode } from "../utils/argState";

/** Shared by first finds and the Journal. Dismissing a find never opts a learner in. */
export function ClueChoice({ owner, mode, onChange, onOpen, complete = false, inJournal = false }: {
  owner: ArgOwner;
  mode: QuestMode;
  onChange: (mode: QuestMode) => void;
  onOpen: () => void;
  complete?: boolean;
  inJournal?: boolean;
}) {
  const saving = useRef(false);
  const [error, setError] = useState(false);
  async function choose(next: "following" | "paused") {
    if (saving.current) return;
    saving.current = true;
    try {
      if (mode !== next) await setQuestMode(owner, next);
      setError(false);
      onChange(next);
      if (next === "following") onOpen();
    } catch {
      setError(true);
    } finally {
      saving.current = false;
    }
  }
  return (
    <View style={s.choice}>
      <Text style={s.caption}>
        {complete ? "Chapter 1 complete" : mode === "paused" ? "Paused. Your clues are still here." :
          inJournal ? "Optional mystery" : "Optional · Journal → Clues"}
      </Text>
      <Pressable accessibilityRole="button" style={s.follow} onPress={() => void choose("following")}>
        <Text style={s.label}>{complete ? "Revisit the ending" : mode === "following" ? "Continue the trail" :
          mode === "paused" ? "Resume the trail" : "Follow the clue"}</Text>
      </Pressable>
      {mode !== "paused" && !complete && (
        <Pressable accessibilityRole="button" style={s.later} onPress={() => void choose("paused")}>
          <Text style={s.secondary}>{mode === "following" ? "Pause the trail" : "Leave for later"}</Text>
        </Pressable>
      )}
      {error && <Text accessibilityRole="alert" style={s.caption}>Couldn’t save your choice. Try again.</Text>}
    </View>
  );
}
const s = StyleSheet.create({
  choice: { backgroundColor: "#fff5e6", borderRadius: 10, padding: 10, gap: 5 },
  caption: { color: "#693e39", fontSize: 14, textAlign: "center", marginBottom: 4 },
  follow: { minHeight: 46, padding: 11, justifyContent: "center", backgroundColor: "#682439", borderRadius: 9 },
  label: { color: "#fff9ed", fontSize: 16, fontWeight: "700", textAlign: "center" },
  later: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  secondary: { color: "#582337", fontSize: 15, fontWeight: "600" },
});
