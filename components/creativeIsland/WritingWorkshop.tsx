import React, { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createCreativeStory, type CreativeStory } from "../../features/creativeIsland/progress";
import {
  applyWritingPreview, newWritingHistory, phraseCandidates, previewLayout, previewTightening,
  redoWriting, reviewWriting, undoWriting, WRITING_LIMIT, WRITING_STYLES,
  type WritingPresentation, type WritingPreview,
} from "../../features/creativeIsland/writing";

const PROMPTS = [
  "A new door appears on your island. What is on the other side?",
  "Describe a place using a sound, a texture and a color.",
  "Write a tiny poem about something you have learned to do.",
];
type ExportAction = "save" | "print" | "share";
type Props = {
  onBack: () => void;
  onSave: (story: CreativeStory) => void | Promise<void>;
  onExport?: (story: CreativeStory, action: ExportAction) => Promise<string | void>;
  initialStory?: CreativeStory;
};

export default function WritingWorkshop({ onBack, onSave, onExport, initialStory }: Props) {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState(initialStory?.title ?? "");
  const [history, setHistory] = useState(() => newWritingHistory(initialStory?.body ?? "", initialStory?.presentation ?? "prose"));
  const [guide, setGuide] = useState<WritingPresentation>(initialStory?.presentation ?? "prose");
  const [originalBody, setOriginalBody] = useState<string | undefined>(initialStory?.originalBody);
  const [baseline, setBaseline] = useState(() => ({ title: initialStory?.title ?? "", body: initialStory?.body ?? "", presentation: initialStory?.presentation ?? "prose", originalBody: initialStory?.originalBody }));
  const [prompt, setPrompt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [panel, setPanel] = useState<"review" | "layout" | "tighten" | null>(null);
  const [preview, setPreview] = useState<WritingPreview | null>(null);
  const [chosenPhrases, setChosenPhrases] = useState<string[]>([]);
  const [showOriginal, setShowOriginal] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<"collection" | ExportAction | null>(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const [id] = useState(() => initialStory?.id ?? "story-" + Date.now().toString(36));
  const body = history.present.body;
  const presentation = history.present.presentation;
  const ready = body.trim().length >= 20;
  const dirty = title !== baseline.title || body !== baseline.body || presentation !== baseline.presentation || originalBody !== baseline.originalBody;
  const review = useMemo(() => reviewWriting(body, guide), [body, guide]);
  const candidates = useMemo(() => phraseCandidates(body), [body]);
  const selectedCount = candidates.filter((candidate) => chosenPhrases.includes(candidate.id)).length;
  const stalePreview = !!preview && preview.source !== body;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function editBody(value: string) {
    setHistory((previous) => ({ ...previous, present: { ...previous.present, body: value.slice(0, WRITING_LIMIT) }, future: [] }));
    setStatus("");
    setLeaving(false);
  }

  function applyPreview() {
    if (!preview || stalePreview || preview.blocked) return;
    if (preview.result !== body && originalBody === undefined) setOriginalBody(body);
    setHistory((previous) => applyWritingPreview(previous, preview));
    setStatus(preview.result === body ? "Layout selected. Your text is unchanged." : "Preview applied. Undo returns to the previous draft; your original is kept.");
    setPreview(null);
    setChosenPhrases([]);
  }

  function storyPayload(): CreativeStory | null {
    const story = createCreativeStory(title, body, id);
    if (!story) return null;
    return { ...story, presentation, ...(originalBody === undefined ? {} : { originalBody }) };
  }

  async function perform(action: "collection" | ExportAction) {
    if (busyRef.current) return;
    const story = storyPayload();
    if (!story) { setStatus("Write at least 20 characters before keeping or exporting this piece."); return; }
    if (action !== "collection" && !onExport) return;
    busyRef.current = true;
    setBusy(action);
    setStatus("");
    try {
      const outcome = action === "collection" ? await onSave(story) : await onExport!(story, action);
      if (!mounted.current) return;
      if (action === "collection") {
        setBaseline({ title, body, presentation, originalBody });
        setLeaving(false);
        setStatus("Kept in your collection.");
      } else setStatus(outcome || (action === "print" ? "Print options opened." : action === "share" ? "Share options closed. Your creation is unchanged." : "Your writing file is ready."));
    } catch (error) {
      if (mounted.current) setStatus(error instanceof Error ? error.message : action === "collection"
        ? "This piece could not be saved. Your words are still here; try again or save a file."
        : "That export did not finish. Your words are still here; try again when you are ready.");
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  return (
    <KeyboardAvoidingView style={[styles.root, { paddingTop: insets.top }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: Math.max(40, insets.bottom + 20) }]}>
        <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => { if (dirty) setLeaving(true); else onBack(); }} style={styles.back}><Text style={styles.backText}>‹ Back to your world</Text></Pressable>
        {leaving && <View style={styles.prompt} accessibilityLiveRegion="polite">
          <Text style={styles.promptText}>Leave these unsaved changes?</Text>
          <Text style={styles.body}>Keep the piece below, export a file, or return to writing.</Text>
          <Pressable accessibilityRole="button" onPress={() => setLeaving(false)} style={styles.promptButton}><Text style={styles.backText}>Keep writing</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={!!busy} onPress={onBack} style={styles.promptButton}><Text style={styles.backText}>Discard changes and leave</Text></Pressable>
        </View>}
        <Text style={styles.eyebrow}>STORYBROOK · THE WRITING DESK</Text>
        <Text style={styles.title}>Find the shape of it.</Text>
        <Text style={styles.body}>Write freely, read it closely, and try another rhythm. Every change is yours to choose.</Text>
        {!body.trim() && <View style={styles.prompt}>
          <Text style={styles.promptLabel}>A SPARK, IF YOU NEED ONE</Text>
          <Text style={styles.promptText}>{PROMPTS[prompt]}</Text>
          <Pressable accessibilityRole="button" onPress={() => setPrompt((value) => (value + 1) % PROMPTS.length)} style={styles.promptButton}><Text style={styles.backText}>Another prompt</Text></Pressable>
        </View>}

        <Text style={styles.label}>Title</Text>
        <TextInput accessibilityLabel="Story title" value={title} onChangeText={(value) => { setTitle(value); setStatus(""); }} maxLength={80} editable={!busy} placeholder="A little beginning" placeholderTextColor="#7b817e" style={styles.titleInput} />
        <View style={styles.editorHeading}><Text style={styles.label}>Your words</Text><View style={styles.historyButtons}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !history.past.length || !!busy }} disabled={!history.past.length || !!busy} onPress={() => { setHistory(undoWriting); setPreview(null); setStatus("Previous draft restored. Redo brings back the draft you just left."); }} style={[styles.historyButton, !history.past.length && styles.disabled]}><Text style={styles.historyText}>Undo</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !history.future.length || !!busy }} disabled={!history.future.length || !!busy} onPress={() => { setHistory(redoWriting); setPreview(null); setStatus("Later draft restored."); }} style={[styles.historyButton, !history.future.length && styles.disabled]}><Text style={styles.historyText}>Redo</Text></Pressable>
        </View></View>
        <TextInput accessibilityLabel="Your story" value={body} onChangeText={editBody} multiline maxLength={WRITING_LIMIT} editable={!busy} textAlignVertical="top" placeholder="The first thing I noticed was…" placeholderTextColor="#7b817e" style={styles.paper} />
        <Text style={styles.meta}>{review.words} words · {body.length} / 4,000 characters · {presentation === "prose" ? "Story" : presentation === "poem" ? "Poem" : "Letter"} layout</Text>

        <View style={styles.desk}>
          <Text style={styles.sectionTitle}>A fresh pair of eyes</Text>
          <Text style={styles.smallBody}>Choose a craft guide. This local editor checks patterns and offers revision questions; your voice decides what fits.</Text>
          <View style={styles.styleRow}>{WRITING_STYLES.map((style) => <Pressable key={style.id} accessibilityRole="button" accessibilityState={{ selected: guide === style.id }} disabled={!!busy} onPress={() => { setGuide(style.id); setPreview(null); }} style={[styles.styleChip, guide === style.id && styles.styleSelected]}><Text style={[styles.styleText, guide === style.id && styles.styleSelectedText]}>{style.title}</Text></Pressable>)}</View>
          <Text style={styles.styleDescription}>{WRITING_STYLES.find((style) => style.id === guide)?.detail}</Text>
          <View style={styles.toolRow}>
            {[{ id: "review", text: "Review this draft" }, { id: "layout", text: "Try a layout" }, { id: "tighten", text: "Tighten phrasing" }].map((tool) => <Pressable key={tool.id} accessibilityRole="button" accessibilityState={{ selected: panel === tool.id, disabled: !body.trim() || !!busy }} disabled={!body.trim() || !!busy} onPress={() => { setPanel(panel === tool.id ? null : tool.id as "review" | "layout" | "tighten"); setPreview(null); }} style={[styles.toolButton, panel === tool.id && styles.toolSelected, !body.trim() && styles.disabled]}><Text style={styles.toolText}>{tool.text}</Text></Pressable>)}
          </View>
        </View>

        {panel === "review" && <View style={styles.review}>
          <Text style={styles.sectionTitle}>Read with intention.</Text>
          <Text style={styles.smallBody}>{review.words} words · about {review.sentences} sentence units · {review.paragraphs} paragraphs. Punctuation and abbreviations can affect these small checks.</Text>
          {review.observations.map((observation) => <View key={observation.id} style={styles.observation}>
            <Text style={styles.observationLabel}>{observation.category.toUpperCase()}</Text>
            <Text style={styles.finding}>{observation.finding}</Text>
            <Text selectable style={styles.quote}>{observation.evidence}</Text>
            <Text style={styles.smallBody}>{observation.suggestion}</Text>
          </View>)}
        </View>}

        {panel === "layout" && <View style={styles.desk}>
          <Text style={styles.sectionTitle}>Try the page another way.</Text>
          <Text style={styles.smallBody}>Preview line breaks and spacing. Your words and punctuation stay in their original order.</Text>
          <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => setPreview(previewLayout(body, guide))} style={styles.secondary}><Text style={styles.secondaryText}>Preview {guide === "poem" ? "poem lines" : guide === "letter" ? "letter spacing" : "story paragraphs"}</Text></Pressable>
        </View>}

        {panel === "tighten" && <View style={styles.desk}>
          <Text style={styles.sectionTitle}>Make room for the point.</Text>
          <Text style={styles.smallBody}>These optional English phrase edits favor brevity. Keep a phrase when it belongs to your voice or a character's dialogue. Select the edits you want, then review the complete draft.</Text>
          {candidates.length ? candidates.map((candidate) => {
            const chosen = chosenPhrases.includes(candidate.id);
            return <Pressable key={candidate.id} accessibilityRole="checkbox" accessibilityState={{ checked: chosen }} disabled={!!busy} onPress={() => { setChosenPhrases((values) => chosen ? values.filter((value) => value !== candidate.id) : [...values, candidate.id]); setPreview(null); }} style={[styles.phraseCard, chosen && styles.phraseSelected]}>
              <Text style={styles.phraseTitle}>{chosen ? "✓ " : "○ "}{candidate.before}  →  {candidate.after}</Text>
              <Text style={styles.phraseContext}>{candidate.context}</Text>
            </Pressable>;
          }) : <Text style={styles.empty}>No matches among this editor's small set of wordy phrases. Read the craft notes for other ways to revise.</Text>}
          {!!candidates.length && <Pressable accessibilityRole="button" accessibilityState={{ disabled: !selectedCount || !!busy }} disabled={!selectedCount || !!busy} onPress={() => setPreview(previewTightening(body, chosenPhrases, presentation))} style={[styles.secondary, !selectedCount && styles.disabled]}><Text style={styles.secondaryText}>Preview {selectedCount} selected {selectedCount === 1 ? "edit" : "edits"}</Text></Pressable>}
        </View>}

        {preview && <View style={styles.preview} accessibilityLiveRegion="polite">
          <Text style={styles.observationLabel}>REVIEW BEFORE APPLYING</Text>
          <Text style={styles.sectionTitle}>{preview.label}</Text>
          {preview.changes.map((change, index) => <Text key={index} style={styles.smallBody}>{change}</Text>)}
          <Text selectable style={styles.previewPaper}>{preview.result}</Text>
          <Text style={styles.meta}>{preview.result.length} characters. Your original is kept when you apply an edit.</Text>
          {stalePreview && <Text style={styles.error}>Your draft changed after this preview. Generate a fresh preview before applying.</Text>}
          <View style={styles.actionRow}>
            <Pressable accessibilityRole="button" disabled={stalePreview || preview.blocked || !!busy} accessibilityState={{ disabled: stalePreview || preview.blocked || !!busy }} onPress={applyPreview} style={[styles.apply, (stalePreview || preview.blocked || !!busy) && styles.disabled]}><Text style={styles.saveText}>Apply preview</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => setPreview(null)} style={styles.cancel}><Text style={styles.backText}>Keep current draft</Text></Pressable>
          </View>
        </View>}

        {originalBody !== undefined && <View style={styles.original}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showOriginal }} onPress={() => setShowOriginal((value) => !value)} style={styles.promptButton}><Text style={styles.backText}>{showOriginal ? "Hide" : "View"} original version</Text></Pressable>
          {showOriginal && <>
            <Text style={styles.smallBody}>Kept from before the first applied edit. Saving this piece preserves it with your current version.</Text>
            <Text selectable style={styles.originalText}>{originalBody}</Text>
            <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => setPreview({ source: body, result: originalBody, presentation, label: "Restore your original words", changes: ["Review the original below. Applying it keeps the current version available through Undo."], blocked: false })} style={styles.secondary}><Text style={styles.secondaryText}>Preview restoring original</Text></Pressable>
          </>}
        </View>}

        {!!status && <View style={styles.status} accessibilityLiveRegion="polite"><Text style={styles.statusText}>{status}</Text></View>}
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready || !!busy }} disabled={!ready || !!busy} onPress={() => void perform("collection")} style={[styles.save, (!ready || !!busy) && styles.disabled]}><Text style={styles.saveText}>{busy === "collection" ? "Keeping your words…" : "Keep in my collection"}</Text></Pressable>
        {onExport && <View style={styles.exportRow}>{([{ id: "save", title: "Save file" }, { id: "print", title: "Print" }, { id: "share", title: "Share" }] as const).map((action) => <Pressable key={action.id} accessibilityRole="button" accessibilityState={{ disabled: !ready || !!busy }} disabled={!ready || !!busy} onPress={() => void perform(action.id)} style={[styles.export, (!ready || !!busy) && styles.disabled]}><Text style={styles.exportText}>{busy === action.id ? "Preparing…" : action.title}</Text></Pressable>)}</View>}
        <Text style={styles.note}>{ready ? "Changes stay in the editor until you keep the piece. Export uses the current draft and layout." : "Write at least 20 characters to keep or export this piece."}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#091729" },
  content: { padding: 22, gap: 13, maxWidth: 820, width: "100%", alignSelf: "center", paddingBottom: 40 },
  back: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  backText: { color: "#b7acf4", fontSize: 14, fontWeight: "600" },
  eyebrow: { color: "#b7acf4", fontSize: 10, letterSpacing: 2, fontWeight: "800" },
  title: { color: "#fff3d2", fontSize: 30, lineHeight: 37, fontWeight: "800" },
  body: { color: "#b5c4ce", fontSize: 15, lineHeight: 23 },
  smallBody: { color: "#bcc9d5", fontSize: 13, lineHeight: 20 },
  prompt: { backgroundColor: "#19243b", borderRadius: 18, padding: 18, gap: 10, borderWidth: 1, borderColor: "#3c365b" },
  promptLabel: { color: "#a99ad3", letterSpacing: 1.4, fontSize: 10, fontWeight: "800" },
  promptText: { color: "#f4eafc", fontSize: 18, lineHeight: 28 },
  promptButton: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  label: { color: "#d8d3ea", fontSize: 13, fontWeight: "600", marginTop: 3 },
  titleInput: { backgroundColor: "#f7f0df", color: "#26353d", borderRadius: 12, minHeight: 50, fontSize: 19, paddingHorizontal: 16 },
  paper: { backgroundColor: "#f7f0df", color: "#26353d", borderRadius: 14, minHeight: 250, padding: 18, fontSize: 18, lineHeight: 29 },
  editorHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  historyButtons: { flexDirection: "row", gap: 8 },
  historyButton: { minWidth: 48, minHeight: 44, justifyContent: "center", alignItems: "center" },
  historyText: { color: "#b7acf4", fontSize: 13, fontWeight: "600" },
  meta: { fontSize: 12, lineHeight: 18, color: "#9eafbd" },
  desk: { padding: 16, borderRadius: 17, backgroundColor: "#14243a", borderWidth: 1, borderColor: "#31465b", gap: 11 },
  sectionTitle: { color: "#fff3d2", fontSize: 18, fontWeight: "700", lineHeight: 25 },
  styleRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  styleChip: { minHeight: 44, paddingHorizontal: 18, justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: "#625d86" },
  styleSelected: { backgroundColor: "#b7acf4", borderColor: "#b7acf4" },
  styleText: { fontSize: 14, fontWeight: "700", color: "#d9d3f4" },
  styleSelectedText: { color: "#22243d" },
  styleDescription: { color: "#b8b2d4", fontSize: 12, lineHeight: 18 },
  toolRow: { gap: 8 },
  toolButton: { borderRadius: 12, minHeight: 44, paddingHorizontal: 13, justifyContent: "center", backgroundColor: "#1b2f44", borderWidth: 1, borderColor: "#3b4e63" },
  toolSelected: { borderColor: "#b7acf4", backgroundColor: "#29344c" },
  toolText: { color: "#f0e6f5", fontSize: 14, fontWeight: "600" },
  review: { gap: 13 },
  observation: { backgroundColor: "#142238", borderRadius: 16, padding: 16, gap: 10 },
  observationLabel: { color: "#b7acf4", fontSize: 10, letterSpacing: 1.5, fontWeight: "800" },
  finding: { fontSize: 15, color: "#f6eddc", lineHeight: 22, fontWeight: "600" },
  quote: { color: "#d6d8e0", fontSize: 13, lineHeight: 21, borderLeftWidth: 2, borderLeftColor: "#8276b7", paddingLeft: 12, fontStyle: "italic" },
  phraseCard: { backgroundColor: "#182a3f", borderRadius: 13, padding: 13, borderWidth: 1, borderColor: "#39485d", gap: 7, minHeight: 60 },
  phraseSelected: { borderColor: "#b7acf4", backgroundColor: "#28324a" },
  phraseTitle: { color: "#f2e7fa", fontSize: 14, lineHeight: 22, fontWeight: "600" },
  phraseContext: { color: "#adbdcb", fontSize: 12, lineHeight: 18 },
  empty: { color: "#d0d1e3", fontSize: 14, lineHeight: 22, paddingVertical: 8 },
  secondary: { borderWidth: 1, borderColor: "#7e75ac", borderRadius: 12, minHeight: 48, justifyContent: "center", alignItems: "center", paddingHorizontal: 13, paddingVertical: 9 },
  secondaryText: { color: "#d6cdf6", fontSize: 14, fontWeight: "700", textAlign: "center" },
  preview: { padding: 16, borderRadius: 17, borderWidth: 1, borderColor: "#b7acf4", backgroundColor: "#1b2940", gap: 11 },
  previewPaper: { backgroundColor: "#f7f0df", color: "#26353d", borderRadius: 12, padding: 17, fontSize: 16, lineHeight: 26 },
  actionRow: { gap: 6 },
  apply: { minHeight: 50, backgroundColor: "#b7acf4", justifyContent: "center", alignItems: "center", borderRadius: 12, paddingHorizontal: 10 },
  cancel: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  error: { color: "#efc0b2", fontSize: 13, lineHeight: 20 },
  original: { borderRadius: 16, padding: 15, borderWidth: 1, borderColor: "#3c4b63", gap: 10 },
  originalText: { fontSize: 14, color: "#e4dfef", lineHeight: 23 },
  status: { padding: 14, backgroundColor: "#1a3540", borderRadius: 12 },
  statusText: { color: "#cae8dd", fontSize: 13, lineHeight: 21 },
  save: { backgroundColor: "#b7acf4", minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  saveText: { color: "#1b2037", fontSize: 16, fontWeight: "800" },
  exportRow: { flexDirection: "row", gap: 8 },
  export: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: "#61758a", alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  exportText: { color: "#e2e8eb", fontSize: 13, fontWeight: "600" },
  note: { color: "#9eafbd", fontSize: 12, lineHeight: 18, textAlign: "center" },
  disabled: { opacity: 0.4 },
});
