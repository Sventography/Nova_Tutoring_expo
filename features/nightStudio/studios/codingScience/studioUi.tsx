import React from "react";
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { NIGHT_STUDIO_TOKENS as T } from "./tokens";

export function GoldButton({
  title,
  onPress,
  selected,
  disabled,
  label,
}: {
  title: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  const webChoice = Platform.OS === "web" && selected !== undefined ? { "aria-pressed": selected } : {};
  return (
    <Pressable
      {...webChoice}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        selected ? styles.buttonSelected : styles.buttonIdle,
        disabled ? styles.buttonDisabled : null,
      ]}
    >
      <Text style={[styles.buttonText, selected ? styles.buttonTextSelected : null]}>{title}</Text>
    </Pressable>
  );
}

export function StudioCard({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function StudioHeading({ children }: { children: React.ReactNode }) {
  return (
    <Text accessibilityRole="header" style={styles.heading}>
      {children}
    </Text>
  );
}

export function StudioBody({ children }: { children: React.ReactNode }) {
  return <Text style={styles.body}>{children}</Text>;
}

export function StudioMuted({ children }: { children: React.ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

export function Collapsible({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={[styles.button, styles.buttonIdle, { alignSelf: "flex-start" }]}
      >
        <Text style={styles.buttonText}>{open ? `${label.replace(" ▾", "")} ▴` : label}</Text>
      </Pressable>
      {open ? <View style={{ gap: 8 }}>{children}</View> : null}
    </View>
  );
}

export function Dropdown({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <Collapsible label={label} open={open} onToggle={onToggle}>
      {children}
    </Collapsible>
  );
}

export function StepSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  const clamp = (next: number) => Math.min(max, Math.max(min, Math.round(next / step) * step));
  const shown = format ? format(value) : String(value);
  return (
    <View style={styles.slider} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: shown }}>
      <Text style={styles.body}>
        {label}: {shown}
      </Text>
      <View style={styles.row}>
        <GoldButton title="−" label={`Decrease ${label}`} onPress={() => onChange(clamp(value - step))} disabled={value <= min} />
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${((value - min) / (max - min)) * 100}%` }]} />
        </View>
        <GoldButton title="+" label={`Increase ${label}`} onPress={() => onChange(clamp(value + step))} disabled={value >= max} />
      </View>
    </View>
  );
}

export function CodingScienceSkeleton() {
  return (
    <View style={styles.skeleton} accessibilityLabel="Loading Night Studio coding and science">
      <View style={styles.skelTitle} />
      <View style={styles.skelCard} />
      <View style={styles.skelCard} />
      <View style={styles.skelCard} />
      <Text style={styles.muted}>Opening the Coding & Science studios…</Text>
    </View>
  );
}

export const studioStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: T.obsidian },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  heading: { color: T.ivory, fontSize: 24, fontWeight: "700" },
  subhead: { color: T.goldHighlight, fontSize: 18, fontWeight: "700" },
  body: { color: T.ivory, fontSize: 16, lineHeight: 22 },
  muted: { color: T.secondary, fontSize: 14, lineHeight: 20 },
  danger: { color: T.danger, fontSize: 15, lineHeight: 21 },
  success: { color: T.success, fontSize: 15, lineHeight: 21 },
  gold: { color: T.gold, fontSize: 15, fontWeight: "700" },
  card: {
    backgroundColor: T.elevated,
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  button: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: "center",
  },
  buttonIdle: { backgroundColor: T.elevated, borderColor: T.gold },
  buttonSelected: { backgroundColor: T.gold, borderColor: T.goldHighlight },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: T.goldHighlight, fontWeight: "700" },
  buttonTextSelected: { color: T.onGold },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    padding: 10,
    color: T.ivory,
    backgroundColor: T.obsidian,
    fontSize: 16,
  },
  highlightLine: { backgroundColor: "#2A2414", borderLeftWidth: 3, borderLeftColor: T.gold, paddingLeft: 6 },
});

const styles = StyleSheet.create({
  button: studioStyles.button,
  buttonIdle: studioStyles.buttonIdle,
  buttonSelected: studioStyles.buttonSelected,
  buttonDisabled: studioStyles.buttonDisabled,
  buttonText: studioStyles.buttonText,
  buttonTextSelected: studioStyles.buttonTextSelected,
  card: studioStyles.card,
  heading: studioStyles.heading,
  body: studioStyles.body,
  muted: studioStyles.muted,
  row: studioStyles.row,
  slider: { gap: 8 },
  track: { flex: 1, minWidth: 80, height: 10, borderRadius: 6, backgroundColor: T.border, overflow: "hidden" },
  fill: { height: 10, backgroundColor: T.gold },
  skeleton: { flex: 1, backgroundColor: T.obsidian, padding: 20, gap: 12 },
  skelTitle: { height: 28, width: "70%", borderRadius: 8, backgroundColor: T.elevated, borderWidth: 1, borderColor: T.gold },
  skelCard: { height: 88, borderRadius: 14, backgroundColor: T.elevated, borderWidth: 1, borderColor: T.border },
});
