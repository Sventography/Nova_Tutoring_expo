import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Creation, ExportAction } from "../../features/creativeIsland/creationExport";
import { exportCreation } from "./exportCreation";

export default function CreationActions({ creation, onEdit, onRemove }: { creation: Creation; onEdit: () => void; onRemove: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(action: ExportAction) {
    if (busy) return;
    setBusy(true); setMessage("");
    try { setMessage(await exportCreation(creation, action)); }
    catch (error) { setMessage(error instanceof Error ? error.message : "The file action could not complete. Your saved work is unchanged."); }
    finally { setBusy(false); }
  }
  return <View style={styles.wrap}>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={"Edit " + creation.value.title} disabled={busy} onPress={onEdit} style={styles.primary}><Text style={styles.primaryText}>Open & edit</Text></Pressable>
      {(["save", "print", "share"] as const).map((action) => <Pressable key={action} accessibilityRole="button" accessibilityLabel={(action === "save" ? "Save copy of " : action === "print" ? "Print " : "Share ") + creation.value.title} disabled={busy} onPress={() => void run(action)} style={styles.button}><Text style={styles.text}>{action === "save" ? "Save copy" : action === "print" ? "Print" : "Share"}</Text></Pressable>)}
      <Pressable accessibilityRole="button" accessibilityLabel={"Remove " + creation.value.title + " from this device"} disabled={busy} onPress={onRemove} style={styles.button}><Text style={styles.remove}>Remove</Text></Pressable>
    </View>
    {busy && <Text style={styles.note}>Preparing your file…</Text>}
    {!!message && <Text accessibilityLiveRegion="polite" style={styles.note}>{message}</Text>}
  </View>;
}
const styles = StyleSheet.create({
  wrap: { gap: 8, marginTop: 12, padding: 10, borderRadius: 12, backgroundColor: "#14283b" }, row: { flexDirection: "row", flexWrap: "wrap", gap: 8 }, button: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center", borderWidth: 1, borderColor: "#43616c", borderRadius: 10 }, primary: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center", borderRadius: 10, backgroundColor: "#e6bc75" }, primaryText: { color: "#172739", fontWeight: "700", fontSize: 12 }, text: { color: "#c8dedb", fontWeight: "700", fontSize: 12 }, remove: { color: "#d5aab0", fontSize: 12 }, note: { color: "#afc8c9", fontSize: 12, lineHeight: 18 },
});
