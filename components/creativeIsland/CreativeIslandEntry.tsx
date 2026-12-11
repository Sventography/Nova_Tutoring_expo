import React, { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CREATIVE_ISLAND_ENABLED } from "../../features/creativeIsland/flags";

type PrototypeComponent = typeof import("./CreativeIslandPrototype").default;

class PreviewBoundary extends React.Component<{ children: React.ReactNode; onClose: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <View style={styles.pending}><Text style={styles.error}>The experimental world could not open. Your original Island is still here.</Text><Pressable accessibilityRole="button" onPress={this.props.onClose} style={styles.button}><Text style={styles.buttonText}>Return to my Island</Text></Pressable></View>;
  }
}

function LoadPrototype({ onClose, owner }: { onClose: () => void; owner: string | null }) {
  const [Prototype, setPrototype] = useState<PrototypeComponent | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    import("./CreativeIslandPrototype").then((module) => {
      if (live) setPrototype(() => module.default);
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);
  if (failed) throw new Error("Creative Island could not load.");
  return Prototype ? <Prototype onClose={onClose} storageOwner={owner} /> : <View style={styles.pending}><ActivityIndicator color="#e6bc75" /><Text style={styles.error}>Opening your creative shores…</Text><Pressable accessibilityRole="button" onPress={onClose} style={styles.button}><Text style={styles.buttonText}>Cancel</Text></Pressable></View>;
}

/** A single optional entry. Heavy scene/audio modules are loaded only after opening it. */
export default function CreativeIslandEntry({ open, onOpenChange, owner }: { open: boolean; onOpenChange: (value: boolean) => void; owner: string | null }) {
  if (!CREATIVE_ISLAND_ENABLED) return null;
  return <>
    <Pressable accessibilityRole="button" onPress={() => onOpenChange(true)} style={styles.entry}>
      <View style={{ flex: 1 }}><Text style={styles.entryTitle}>Creative Island · prototype</Text><Text style={styles.entryDescription}>An optional world for music, painting and stories.</Text></View><Text style={styles.arrow}>›</Text>
    </Pressable>
    <Modal visible={open} animationType="fade" presentationStyle="fullScreen" onRequestClose={() => onOpenChange(false)}>
      {open && <PreviewBoundary key={owner ?? "guest"} onClose={() => onOpenChange(false)}><LoadPrototype onClose={() => onOpenChange(false)} owner={owner} /></PreviewBoundary>}
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  entry: { padding: 16, marginBottom: 12, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, borderWidth: 1, borderColor: "#687254", backgroundColor: "#142a39", minHeight: 72 },
  entryTitle: { color: "#f3dfb4", fontWeight: "800", fontSize: 16 }, entryDescription: { color: "#adc7c9", fontSize: 12, lineHeight: 18, marginTop: 4 }, arrow: { color: "#e6bc75", fontSize: 24 },
  pending: { flex: 1, backgroundColor: "#091729", padding: 24, alignItems: "center", justifyContent: "center", gap: 18 }, error: { color: "#d6dfdc", fontSize: 15, textAlign: "center", lineHeight: 24 },
  button: { padding: 14, borderRadius: 12, backgroundColor: "#e6bc75", minHeight: 48, justifyContent: "center" }, buttonText: { color: "#172739", fontWeight: "800" },
});
