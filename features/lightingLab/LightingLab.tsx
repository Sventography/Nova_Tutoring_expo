import React, { useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import { useTheme } from "../../app/context/ThemeContext";
import Portrait from "./Portrait";
import { clamp, decodeSetup, DEFAULT, BUTTERFLY, SPLIT, LOOP, FILL_START, lightingPattern, moveLight, REMBRANDT, SETUP_KEY, type Position, type Setup } from "./model";

const PAD = 26;
const MAP_HEIGHT = 180;
const TRAVEL = 86;
const START = 66;
const touchHandle = { touchAction: "none" } as ViewStyle;

function LightHandle({ label, position, width, color, onMove }: {
  label: string; position: Position; width: number; color: string; onMove: (position: Position) => void;
}) {
  const latest = useRef({ position, width, onMove });
  latest.current = { position, width, onMove };
  const start = useRef(position);
  const drag = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { start.current = latest.current.position; },
    onPanResponderMove: (_, { dx, dy, numberActiveTouches }) => {
      if (numberActiveTouches !== 1) return;
      const current = latest.current;
      current.onMove(moveLight(start.current, dx, dy, current.width - 2 * PAD, TRAVEL));
    },
    onPanResponderTerminationRequest: () => false,
  }), []);
  return (
    <View {...drag.panHandlers} testID={`${label.toLowerCase()}-light-handle`}
      style={[styles.handle, touchHandle, {
        left: PAD + (position.x + 1) / 2 * (width - 2 * PAD) - 24,
        top: START + (position.depth - 0.32) / 0.68 * TRAVEL - 24,
      }]}>
      <View pointerEvents="none" style={[styles.marker, { backgroundColor: color }]}>
        <Text style={styles.markerText}>{label}</Text>
      </View>
    </View>
  );
}

function Button({ title, onPress, label, selected, disabled }: {
  title: string; onPress: () => void; label?: string; selected?: boolean; disabled?: boolean;
}) {
  const { tokens } = useTheme();
  const webSelection = Platform.OS === "web" && selected !== undefined ? { "aria-pressed": selected } : {};
  return (
    <Pressable {...webSelection} accessibilityRole="button" accessibilityLabel={label ?? title}
      accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
      style={[styles.button, {
        backgroundColor: tokens.bg, borderColor: selected ? tokens.accent : tokens.border,
        opacity: disabled ? 0.55 : 1,
      }]}>
      <Text style={{ color: tokens.text, fontWeight: "600" }}>{title}</Text>
    </Pressable>
  );
}

export default function LightingLab() {
  const { tokens } = useTheme();
  const [setup, setSetup] = useState(DEFAULT);
  const [width, setWidth] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const [selected, setSelected] = useState<"key" | "fill" | "back">("key");
  const target = selected === "fill" && setup.fill ? "fill" : selected === "back" && setup.back ? "back" : "key";
  const position = setup[target] ?? setup.key;
  const text = { color: tokens.text };
  const updateLight = (name: "key" | "fill" | "back", pos: Position) => {
    if (!inFlight.current) setSetup(old => ({ ...old, [name]: pos }));
  };

  function replaceSetup(next: Setup) {
    setSetup(next);
    setSelected("key");
    setMessage("");
  }

  async function storage(action: "save" | "open") {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      if (action === "save") {
        await AsyncStorage.setItem(SETUP_KEY, JSON.stringify({ version: 1, ...setup }));
        setMessage("Setup saved on this device.");
      } else {
        const raw = await AsyncStorage.getItem(SETUP_KEY);
        if (raw === null) setMessage("No setup saved yet.");
        else {
          replaceSetup(decodeSetup(raw));
          setMessage("Saved setup reopened.");
        }
      }
    } catch {
      setMessage(action === "save" ? "Could not save the setup. Try again." : "Could not reopen the saved setup.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const controls = [
    { name: "Key height", value: setup.height, unit: "°", field: "height" as const, max: 65, step: 5 },
    { name: "Key brightness", value: setup.brightness, unit: "%", field: "brightness" as const, max: 100, step: 10 },
    { name: "Softness", value: setup.softness, unit: "%", field: "softness" as const, max: 100, step: 10 },
  ] as const;
  const mapX = (pos: Position) => PAD + (pos.x + 1) / 2 * (width - 2 * PAD);
  const mapY = (pos: Position) => START + (pos.depth - 0.32) / 0.68 * TRAVEL;
  const angle = Math.round(Math.atan2(position.x, position.depth) * 180 / Math.PI);
  const positionText = angle ? `${Math.abs(angle)}° ${angle < 0 ? "left" : "right"}` : "centered";

  return (
    <View style={[styles.lab, { borderColor: tokens.border, backgroundColor: tokens.bg }]}>
      <Text accessibilityRole="header" style={[styles.title, text]}>Lighting Lab</Text>
      <Text style={text}>Drag the key, fill, and back lights. Intensity and softness change the portrait. This illustrated preview is an approximation.</Text>
      <View style={styles.portrait}><Portrait setup={setup} /></View>
      <Text accessibilityLiveRegion="polite" style={[styles.label, text]}>Lighting pattern · {lightingPattern(setup)}</Text>
      <View style={styles.row}>
        <Button title="Rembrandt" label="Rembrandt preset" disabled={busy} onPress={() => replaceSetup(REMBRANDT)} />
        <Button title="Butterfly" label="Butterfly preset" disabled={busy} onPress={() => replaceSetup(BUTTERFLY)} />
        <Button title="Split" label="Split preset" disabled={busy} onPress={() => replaceSetup(SPLIT)} />
        <Button title="Loop" label="Loop preset" disabled={busy} onPress={() => replaceSetup(LOOP)} />
        <Button title="Reset" label="Reset lighting" disabled={busy} onPress={() => replaceSetup(DEFAULT)} />
      </View>
      <Text style={text}>Try Rembrandt, then move the key toward the center. Look for the small bright triangle under the eye on the shadow side.</Text>
      <Text style={[styles.label, text]}>Top-down view</Text>
      <View style={styles.map} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        {width > 2 * PAD && <>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={width} height={MAP_HEIGHT}>
              <Line x1={width / 2} y1={34} x2={width / 2} y2={160} stroke="#496078" strokeDasharray="3 6" />
              <Line x1={mapX(setup.key)} y1={mapY(setup.key)} x2={width / 2} y2={34} stroke="#f7c775" strokeDasharray="4 4" />
              {setup.fill && <Line x1={mapX(setup.fill)} y1={mapY(setup.fill)} x2={width / 2} y2={34} stroke="#acd9ff" strokeDasharray="4 4" />}
              {setup.back && <Line x1={mapX(setup.back)} y1={mapY(setup.back)} x2={width / 2} y2={34} stroke="#f3b6ff" strokeDasharray="4 4" />}
              {setup.reflector && <Rect x={width - 29} y={32} width={9} height={28} rx={2} fill="#ecf2fa" transform={`rotate(24 ${width - 25} 46)`} />}
              <Circle cx={width / 2} cy={31} r={12} fill="#d59c73" />
              <SvgText x={width / 2} y={15} fill="#d5e5f5" textAnchor="middle" fontSize={11}>Subject</SvgText>
              <SvgText x={width / 2} y={175} fill="#d5e5f5" textAnchor="middle" fontSize={11}>Camera side</SvgText>
            </Svg>
          </View>
          <LightHandle label="Key" position={setup.key} width={width} color="#f7c775" onMove={p => updateLight("key", p)} />
          {setup.fill && <LightHandle label="Fill" position={setup.fill} width={width} color="#acd9ff" onMove={p => updateLight("fill", p)} />}
          {setup.back && <LightHandle label="Back" position={setup.back} width={width} color="#f3b6ff" onMove={p => updateLight("back", p)} />}
        </>}
      </View>
      <View style={styles.row}>
        <Button title={setup.fill ? "Remove fill" : "Add fill"} disabled={busy}
          onPress={() => { setSelected("key"); setSetup(old => ({ ...old, fill: old.fill ? null : FILL_START })); }} />
        <Button title={setup.reflector ? "Remove reflector" : "Add reflector"} disabled={busy}
          onPress={() => setSetup(old => ({ ...old, reflector: !old.reflector }))} />
        <Button title={setup.back ? "Remove back light" : "Add back light"} disabled={busy}
          onPress={() => { setSelected("key"); setSetup(old => ({ ...old, back: old.back ? null : { x: old.key.x > 0 ? -0.7 : 0.7, depth: 0.45 } })); }} />
      </View>
      {(setup.fill || setup.back) && <View style={styles.row}>
        <Button title="Adjust key" selected={target === "key"} disabled={busy} onPress={() => setSelected("key")} />
        {setup.fill && <Button title="Adjust fill" selected={target === "fill"} disabled={busy} onPress={() => setSelected("fill")} />}
        {setup.back && <Button title="Adjust back" selected={target === "back"} disabled={busy} onPress={() => setSelected("back")} />}
      </View>}
      <Text style={[styles.label, text]}>{target === "key" ? "Key" : target === "fill" ? "Fill" : "Back"} position · {positionText}</Text>
      <View style={styles.row}>
        {([["Left", -0.15, 0], ["Right", 0.15, 0], ["Closer", 0, -0.12], ["Farther", 0, 0.12]] as const).map(([label, x, depth]) =>
          <Button key={label} title={label} label={`Move ${target} light ${label.toLowerCase()}`} disabled={busy}
            onPress={() => updateLight(target, { x: clamp(position.x + x, -1, 1), depth: clamp(position.depth + depth, 0.32, 1) })} />)}
      </View>
      {controls.map(({ name, value, unit, field, max, step }) => (
        <View key={field} style={styles.row}>
          <Text accessibilityLiveRegion="polite" style={[styles.value, text]}>{name} · {value}{unit}</Text>
          {[-1, 1].map(dir =>
            <Button key={dir} title={dir < 0 ? "−" : "+"} label={`${dir < 0 ? "Decrease" : "Increase"} ${name.toLowerCase()}`}
              disabled={busy || value === (dir < 0 ? 0 : max)}
              onPress={() => setSetup(old => ({ ...old, [field]: clamp(old[field] + dir * step, 0, max) }))} />)}
        </View>
      ))}
      <View style={styles.row}>
        <Button title="Save setup" disabled={busy} onPress={() => void storage("save")} />
        <Button title="Reopen saved setup" disabled={busy} onPress={() => void storage("open")} />
      </View>
      {message !== "" && <Text accessibilityLiveRegion="polite" style={text}>{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  lab: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 12 },
  title: { fontSize: 22, fontWeight: "700" },
  label: { fontWeight: "700" },
  portrait: { height: 240, overflow: "hidden", borderRadius: 10, backgroundColor: "#182230" },
  map: { height: MAP_HEIGHT, backgroundColor: "#182230", borderRadius: 10 },
  handle: { position: "absolute", width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  marker: { minWidth: 38, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  markerText: { color: "#162233", fontWeight: "800", fontSize: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  value: { minWidth: 143, fontWeight: "600" },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
