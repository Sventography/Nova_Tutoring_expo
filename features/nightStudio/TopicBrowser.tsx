import React, { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { GROUPS, INTERESTS, challengesFor, type InterestId } from "../../app/_lib/nightCatalog";
import { StudioText } from "./StudioText";
import { NIGHT_STUDIO_THEME as T } from "./theme";

type Props = {
  chosen: InterestId[];
  done: string[];
  onSave: (ids: InterestId[]) => void;
};

export function TopicBrowser({ chosen, done, onSave }: Props) {
  const [pick, setPick] = useState<InterestId[]>(chosen.slice(0, 3));
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  return (
    <View style={styles.wrap}>
      <StudioText>
        Browse freely. Pick three benches for tonight. The demo clock stays paused until you open a lesson.
      </StudioText>
      <TextInput
        accessibilityLabel="Search benches"
        value={query}
        onChangeText={setQuery}
        placeholder="Search benches"
        placeholderTextColor={T.muted}
        style={styles.input}
      />
      {needle && !INTERESTS.some((item) => `${item.label} ${item.line} ${item.group}`.toLowerCase().includes(needle)) ? (
        <StudioText>No benches match that search.</StudioText>
      ) : null}
      {GROUPS.map((group) => {
        const items = INTERESTS.filter((item) => item.group === group && (!needle || `${item.label} ${item.line} ${item.group}`.toLowerCase().includes(needle)));
        if (!items.length) return null;
        return (
          <View key={group} style={styles.group}>
            <StudioText style={styles.kicker}>{group.toUpperCase()}</StudioText>
            {items.map((item) => {
              const on = pick.includes(item.id);
              const full = pick.length >= 3 && !on;
              const finished = challengesFor(item.id).filter((challenge) => done.includes(challenge.id)).length;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: full }}
                  disabled={full}
                  onPress={() => setPick((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])}
                  style={({ pressed }) => [styles.card, on && styles.cardOn, full && { opacity: 0.4 }, pressed && !full && { borderColor: T.gold, opacity: 0.86 }]}
                >
                  <StudioText style={styles.heading}>{item.label}</StudioText>
                  <StudioText style={styles.line}>{item.line}</StudioText>
                  <StudioText style={styles.progress}>{finished >= 3 ? "All three lessons filed" : `Next lesson ${finished + 1} of 3`}</StudioText>
                </Pressable>
              );
            })}
          </View>
        );
      })}
      <StudioText>{pick.length} of 3 tonight</StudioText>
      <Pressable
        accessibilityRole="button"
        disabled={pick.length !== 3}
        onPress={() => onSave(pick)}
        style={[styles.primary, pick.length !== 3 && { opacity: 0.4 }]}
      >
        <StudioText style={styles.primaryText}>Open tonight’s three</StudioText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  input: {
    borderWidth: 1, borderColor: T.hairline, borderRadius: 14, padding: 12, fontSize: 16,
    color: T.text, backgroundColor: T.surface,
  },
  group: { gap: 8 },
  kicker: { color: T.gold, fontSize: 12, lineHeight: 18, fontWeight: "800", letterSpacing: 1.3 },
  card: { borderWidth: 1, borderColor: T.hairline, backgroundColor: T.card, borderRadius: 18, padding: 16, gap: 6 },
  cardOn: { borderColor: T.gold },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: "800" },
  line: { color: T.muted },
  progress: { color: T.champagne, fontWeight: "700" },
  primary: { minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: T.gold },
  primaryText: { color: T.ink, fontWeight: "800" },
});
