import React from "react";
import { View, Pressable, Text, StyleSheet } from "react-native";

type Props = {
  sizes: string[];
  value?: string | null;
  onChange: (s: string) => void;
};

export default function SizeSelector({ sizes, value, onChange }: Props) {
  return (
    <View style={styles.row}>
      {sizes.map(s => {
        const selected = value === s;
        return (
          <Pressable
            key={s}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: false }}
            accessibilityLabel={s}
            onPress={() => onChange(s)}
            style={[styles.pill, selected && styles.pillActive]}
          >
            <Text style={[styles.label, selected && styles.labelActive]}>{s}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: {
    minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center",
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 1.5,
    backgroundColor: "#192c47", borderColor: "#445b74",
  },
  pillActive: { backgroundColor: "#55ece2", borderColor: "#087874" },
  label: { fontSize: 13, color: "#eff8ff", fontWeight: "700" },
  labelActive: { color: "#10213b", fontWeight: "900" },
});
