import React, { useMemo, useRef } from "react";
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { VISUAL_ARTS_THEME as T } from "./theme";

export function StudioText({
  children,
  muted,
  gold,
  title,
  style,
}: {
  children: React.ReactNode;
  muted?: boolean;
  gold?: boolean;
  title?: boolean;
  style?: object;
}) {
  return (
    <Text
      style={[
        styles.text,
        muted ? styles.muted : null,
        gold ? styles.gold : null,
        title ? styles.title : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function GoldButton({
  label,
  onPress,
  selected,
  disabled,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, selected ? styles.buttonSelected : null, disabled ? styles.buttonDisabled : null]}
    >
      <Text style={[styles.buttonText, selected ? styles.buttonTextSelected : null]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: string; label: string }>;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <View style={styles.chipRow}>
      {options.map((option) => (
        <GoldButton
          key={option.id}
          label={option.label}
          selected={option.id === value}
          onPress={() => onChange(option.id)}
        />
      ))}
    </View>
  );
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
    <View style={styles.collapse}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={styles.collapseHead}
      >
        <Text style={styles.collapseLabel}>{open ? `${label.replace(" ▾", "")} ▴` : label}</Text>
      </Pressable>
      {open ? <View style={styles.collapseBody}>{children}</View> : null}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Meter({
  label,
  value,
  max = 100,
  hint,
}: {
  label: string;
  value: number;
  max?: number;
  hint?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <View style={styles.meterWrap} accessibilityLabel={`${label} ${Math.round(value)} of ${max}`}>
      <View style={styles.meterHead}>
        <StudioText>{label}</StudioText>
        <StudioText gold>{Math.round(value)}</StudioText>
      </View>
      <View style={styles.meterTrack}>
        <View style={[styles.meterFill, { width: `${pct}%` }]} />
      </View>
      {hint ? <StudioText muted>{hint}</StudioText> : null}
    </View>
  );
}

export function Stepper({
  label,
  display,
  onDec,
  onInc,
}: {
  label: string;
  display: string;
  onDec: () => void;
  onInc: () => void;
}) {
  return (
    <View style={styles.stepper}>
      <StudioText muted>{label}</StudioText>
      <View style={styles.stepperRow}>
        <GoldButton label="−" accessibilityLabel={`Decrease ${label}`} onPress={onDec} />
        <StudioText gold style={styles.stepperValue}>
          {display}
        </StudioText>
        <GoldButton label="+" accessibilityLabel={`Increase ${label}`} onPress={onInc} />
      </View>
    </View>
  );
}

export function PanSlider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  const width = useRef(1);
  const latest = useRef({ value, min, max, onChange });
  latest.current = { value, min, max, onChange };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const x = evt.nativeEvent.locationX;
          const t = Math.max(0, Math.min(1, x / width.current));
          latest.current.onChange(latest.current.min + t * (latest.current.max - latest.current.min));
        },
        onPanResponderMove: (evt) => {
          const x = evt.nativeEvent.locationX;
          const t = Math.max(0, Math.min(1, x / width.current));
          latest.current.onChange(latest.current.min + t * (latest.current.max - latest.current.min));
        },
      }),
    [],
  );
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <View>
      <View style={styles.meterHead}>
        <StudioText>{label}</StudioText>
        <StudioText gold>{Math.round(value)}</StudioText>
      </View>
      <View
        {...pan.panHandlers}
        onLayout={(e) => {
          width.current = Math.max(1, e.nativeEvent.layout.width);
        }}
        style={styles.sliderTrack}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
      >
        <View style={[styles.sliderFill, { width: `${pct}%` }]} />
        <View style={[styles.sliderThumb, { left: `${pct}%` }]} />
      </View>
    </View>
  );
}

export function NightStudioVisualArtsHubSkeleton() {
  return (
    <View style={styles.skelScreen} accessibilityLabel="Loading Visual Arts studios">
      <View style={styles.skelTitle} />
      <View style={styles.skelLine} />
      <View style={styles.skelCard} />
      <View style={styles.skelCard} />
      <View style={styles.skelCard} />
    </View>
  );
}

const styles = StyleSheet.create({
  text: { color: T.text, fontSize: 15, lineHeight: 22 },
  muted: { color: T.muted },
  gold: { color: T.goldBright, fontWeight: "700" },
  title: { color: T.goldBright, fontSize: 22, fontWeight: "700", lineHeight: 28 },
  button: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.surface,
    justifyContent: "center",
  },
  buttonSelected: { backgroundColor: T.gold, borderColor: T.goldBright },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: T.text, fontWeight: "600" },
  buttonTextSelected: { color: T.ink },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  collapse: { gap: 8 },
  collapseHead: { minHeight: 44, justifyContent: "center" },
  collapseLabel: { color: T.goldBright, fontWeight: "700" },
  collapseBody: { gap: 8 },
  card: {
    backgroundColor: T.surface,
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  meterWrap: { gap: 6 },
  meterHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  meterTrack: { height: 10, borderRadius: 99, backgroundColor: T.border, overflow: "hidden" },
  meterFill: { height: 10, backgroundColor: T.gold },
  stepper: { gap: 6, flex: 1 },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepperValue: { minWidth: 84, textAlign: "center" },
  sliderTrack: {
    height: 28,
    borderRadius: 99,
    backgroundColor: T.border,
    justifyContent: "center",
    overflow: "visible",
  },
  sliderFill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: T.gold, borderRadius: 99 },
  sliderThumb: {
    position: "absolute",
    width: 22,
    height: 22,
    marginLeft: -11,
    borderRadius: 11,
    backgroundColor: T.goldBright,
    borderWidth: 2,
    borderColor: T.ink,
  },
  skelScreen: { flex: 1, backgroundColor: T.bg },
  skelTitle: { height: 28, margin: 16, borderRadius: 8, backgroundColor: T.surface, borderWidth: 1, borderColor: T.gold },
  skelLine: { height: 16, marginHorizontal: 16, borderRadius: 8, backgroundColor: T.border },
  skelCard: {
    height: 110,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: T.surface,
    borderWidth: 1,
    borderColor: T.border,
  },
});
