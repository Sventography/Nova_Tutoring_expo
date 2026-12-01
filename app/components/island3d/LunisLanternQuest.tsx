import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LIGHTS, lanternProgressKey, mixLanternLight, type Light } from "../../_lib/islandLanternQuest";

export function useLunisLantern(owner: string | null) {
  const key = lanternProgressKey(owner);
  const [ready, setReady] = useState(false);
  const [lit, setLit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    let live = true;
    void AsyncStorage.getItem(key).then(
      (value) => { if (live) { setLit(value === "lit"); setReady(true); } },
      () => { if (live) setReady(true); },
    );
    return () => { live = false; };
  }, [key]);

  async function light() {
    if (!ready || lit || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError(false);
    try {
      await AsyncStorage.setItem(key, "lit");
      setLit(true);
    } catch {
      setError(true);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return { ready, lit, light, saving, error };
}

type Props = ReturnType<typeof useLunisLantern> & { onClose: () => void };

export default function LunisLanternQuest({ lit, light, saving, error, onClose }: Props) {
  const [first, setFirst] = useState<Light | null>(null);
  const [second, setSecond] = useState<Light | null>(null);
  const mixed = first && second ? mixLanternLight(first, second) : null;

  function choose(color: Light) {
    if (!first || second) { setFirst(color); setSecond(null); }
    else setSecond(color);
  }

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.shade}>
        <View style={styles.panel} accessibilityViewIsModal>
          <Text style={styles.kicker}>LUNIS'S ISLAND MYSTERY</Text>
          <Text style={styles.title} accessibilityRole="header">The Sleeping Lantern</Text>
          {lit ? (
            <>
              <Text style={styles.copy}>You made cyan by mixing green and blue light. The lantern caught it and lit the first stones of a trail.</Text>
              <Text style={styles.copy}>Lunis: “Look! Someone left a little star at the end of the path. I wonder who put it there.”</Text>
            </>
          ) : (
            <>
              <Text style={styles.copy}>Lunis: “The lantern is asleep. That little blue-green mark looks like a clue. Can you make that color with two beams of light?”</Text>
              <View style={styles.colors}>
                {(Object.keys(LIGHTS) as Light[]).map(color => (
                  <Pressable key={color} accessibilityRole="button" accessibilityLabel={`Add ${color} light`} disabled={saving} onPress={() => choose(color)} style={styles.colorButton}>
                    <View style={[styles.swatch, { backgroundColor: LIGHTS[color] }]} />
                    <Text style={styles.label}>{color}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.copy} accessibilityLiveRegion="polite">
                {mixed ? `${first} + ${second} = ${mixed.name}. ${mixed.opensTrail ? "The lantern hums." : "The lantern’s mark is blue-green. Try another pair."}` : first ? `${first} light selected. Add another beam.` : "Choose a beam to start. Light mixes differently from paint."}
              </Text>
              {mixed && <View style={[styles.swatch, { backgroundColor: mixed.color }]} />}
              {error && <Text style={styles.copy} accessibilityLiveRegion="polite">Couldn’t save the lantern yet. Try again.</Text>}
              {mixed?.opensTrail && <Pressable disabled={saving} accessibilityRole="button" onPress={() => void light()} style={styles.primary}><Text style={styles.primaryText}>{saving ? "Lighting…" : "Light the lantern"}</Text></Pressable>}
            </>
          )}
          <Pressable onPress={onClose} accessibilityRole="button" style={styles.secondary}><Text style={styles.label}>Back to the island</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, backgroundColor: "#020617cc", justifyContent: "center", padding: 18 },
  panel: { alignSelf: "center", width: "100%", maxWidth: 480, borderRadius: 20, borderWidth: 1, borderColor: "#365979", padding: 20, backgroundColor: "#101e32", gap: 12 },
  kicker: { color: "#67e8f9", fontWeight: "700", fontSize: 12, letterSpacing: 1 },
  title: { color: "#fff", fontSize: 25, fontWeight: "800" },
  copy: { color: "#e2e8f0", fontSize: 15, lineHeight: 22 },
  colors: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  colorButton: { backgroundColor: "#22354f", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 10, borderRadius: 10 },
  swatch: { width: 20, height: 20, borderRadius: 10 },
  label: { color: "#edf6ff", fontWeight: "700" },
  primary: { backgroundColor: "#67e8f9", padding: 12, borderRadius: 10, alignItems: "center" },
  primaryText: { color: "#082437", fontWeight: "800" },
  secondary: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
