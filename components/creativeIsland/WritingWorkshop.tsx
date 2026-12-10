import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createCreativeStory, type CreativeStory } from "../../features/creativeIsland/progress";

const PROMPTS = [
  "A new door appears on your island. What is on the other side?",
  "Describe a place using a sound, a texture and a color.",
  "Write a tiny poem about something you have learned to do.",
];

export default function WritingWorkshop({ onBack, onSave }: { onBack: () => void; onSave: (story: CreativeStory) => void }) {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [prompt, setPrompt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [id] = useState(() => "story-" + Date.now().toString(36));
  const ready = body.trim().length >= 20;

  return (
    <KeyboardAvoidingView style={[styles.root, { paddingTop: insets.top }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: Math.max(40, insets.bottom + 20) }]}>
        <Pressable accessibilityRole="button" onPress={() => { if (body.trim() || title.trim()) setLeaving(true); else onBack(); }} style={styles.back}><Text style={styles.backText}>‹ Back to your world</Text></Pressable>
        {leaving && <View style={styles.prompt} accessibilityLiveRegion="polite"><Text style={styles.promptText}>Leave this unfinished piece?</Text><Text style={styles.body}>Keep it in your collection below, or discard this draft.</Text><Pressable accessibilityRole="button" onPress={() => setLeaving(false)} style={styles.promptButton}><Text style={styles.backText}>Keep writing</Text></Pressable><Pressable accessibilityRole="button" onPress={onBack} style={styles.promptButton}><Text style={styles.backText}>Discard draft and leave</Text></Pressable></View>}
        <Text style={styles.eyebrow}>STORYBROOK</Text>
        <Text style={styles.title}>A room for your words.</Text>
        <Text style={styles.body}>A beginning, a poem, a single scene. Make something that belongs here.</Text>
        <View style={styles.prompt}>
          <Text style={styles.promptLabel}>A SPARK, IF YOU NEED ONE</Text>
          <Text style={styles.promptText}>{PROMPTS[prompt]}</Text>
          <Pressable accessibilityRole="button" onPress={() => setPrompt((value) => (value + 1) % PROMPTS.length)} style={styles.promptButton}><Text style={styles.backText}>Another prompt ↻</Text></Pressable>
        </View>
        <Text style={styles.label}>Title</Text>
        <TextInput accessibilityLabel="Story title" value={title} onChangeText={setTitle} maxLength={80} placeholder="A little beginning" placeholderTextColor="#7b817e" style={styles.titleInput} />
        <Text style={styles.label}>Your words</Text>
        <TextInput accessibilityLabel="Your story" value={body} onChangeText={setBody} multiline maxLength={4000} textAlignVertical="top" placeholder="The first thing I noticed was…" placeholderTextColor="#7b817e" style={styles.paper} />
        <Text style={styles.meta}>{body.length} / 4,000 characters · Write at least 20 characters to keep this piece.</Text>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={() => {
          const story = createCreativeStory(title, body, id);
          if (story) onSave(story);
        }} style={[styles.save, !ready && { opacity: 0.4 }]}><Text style={styles.saveText}>Keep in my collection</Text></Pressable>
        <Text style={styles.note}>Your writing stays in this preview session. Leaving the prototype clears it.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#091729" },
  content: { padding: 22, gap: 13, maxWidth: 820, width: "100%", alignSelf: "center", paddingBottom: 40 },
  back: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  backText: { color: "#b7acf4", fontSize: 15, fontWeight: "600" },
  eyebrow: { color: "#b7acf4", fontSize: 11, letterSpacing: 3, fontWeight: "800" },
  title: { color: "#fff3d2", fontSize: 30, lineHeight: 37, fontWeight: "800" },
  body: { color: "#b5c4ce", fontSize: 15, lineHeight: 23 },
  prompt: { backgroundColor: "#19243b", borderRadius: 18, padding: 18, gap: 10, borderWidth: 1, borderColor: "#3c365b" },
  promptLabel: { color: "#a99ad3", letterSpacing: 1.4, fontSize: 10, fontWeight: "800" },
  promptText: { color: "#f4eafc", fontSize: 18, lineHeight: 28 },
  promptButton: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  label: { color: "#d8d3ea", fontSize: 13, fontWeight: "600", marginTop: 3 },
  titleInput: { backgroundColor: "#f7f0df", color: "#26353d", borderRadius: 12, minHeight: 50, fontSize: 19, paddingHorizontal: 16 },
  paper: { backgroundColor: "#f7f0df", color: "#26353d", borderRadius: 14, minHeight: 240, padding: 18, fontSize: 18, lineHeight: 29 },
  meta: { fontSize: 12, lineHeight: 18, color: "#9eafbd" },
  save: { backgroundColor: "#b7acf4", minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  saveText: { color: "#1b2037", fontSize: 16, fontWeight: "800" },
  note: { color: "#9eafbd", fontSize: 12, lineHeight: 18, textAlign: "center" },
});
