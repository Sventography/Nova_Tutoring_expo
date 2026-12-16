import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Keyboard, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useFonts } from "expo-font";
import * as Print from "expo-print";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { useTheme } from "../context/ThemeContext";
import { useUser } from "../context/UserContext";
import { supabase } from "../lib/supabase";
import { ClueChoice } from "../components/ClueChoice";
import { markEntryNoteDiscovered, type QuestMode, canImportGuestDiscoveries, importGuestDiscoveries, getArchiveFlags, getArgDiscoveryState } from "../utils/argState";
import { makeJournalNote, matchingNotes, noteHtml, noteText, recoveredHeading, recoveredNotes, type JournalNote, type JournalScope, type RecoveredNote } from "../_lib/journalModel";
import { deleteJournalNote, resolveJournalReview, loadJournalLocal, readJournalDraft, saveJournalNote, subscribeJournal, syncJournal, writeJournalDraft, type JournalResult, type JournalReview, type JournalDraft } from "../_lib/journalStorage";
import { JournalBodyBlocks } from "../components/JournalBodyBlocks";
import { appendJournalBlock, journalHasText, toggleJournalCheck, type JournalBlockKind } from "../_lib/journalFormatting";
import { usePracticeSession } from "../parentCorner/usePracticeSession";

export default function JournalScreen() {
  const { ready, session } = useUser();
  if (!ready) return <ActivityIndicator />;
  const owner = session?.user?.id ?? null;
  return <JournalBody key={owner ?? "guest"} owner={owner} />;
}
function JournalBody({ owner }: { owner: JournalScope }) {
  const { tokens } = useTheme();
  usePracticeSession(owner, "journal", null, true);
  const [fontLoaded] = useFonts({ NoraHand: require("../../assets/fonts/ReenieBeanie.ttf") });
  const [notes, setNotes] = useState<JournalNote[]>([]);
  const [reviews, setReviews] = useState<JournalReview[]>([]);
  const router = useRouter();
  const [questMode, setMode] = useState<QuestMode>("offered");
  const [cluesOpen, setCluesOpen] = useState(false);
  const [cluesReady, setCluesReady] = useState(false);
  const [recovered, setRecovered] = useState<RecoveredNote[]>([]);
  const [draft, setDraft] = useState<JournalDraft | null>(null);
  const draftRef = useRef<JournalDraft | null>(null);
  const showDraft = (next: JournalDraft | null) => {
    draftRef.current = next;
    setDraft(next);
  };
  const [query, setQuery] = useState("");
  const { studioNote } = useLocalSearchParams<{ studioNote?: string }>();
  const [onlyNote, setOnlyNote] = useState<string | null>(null);
  useEffect(() => {
    setOnlyNote(typeof studioNote === "string" && /^night-studio-[a-z0-9-]+$/.test(studioNote) ? studioNote : null);
  }, [studioNote]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const savePending = useRef(false);
  const [focusBlock, setFocusBlock] = useState<{ line: number } | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const togglePending = useRef(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const [guestImportAvailable, setGuestImportAvailable] = useState(false);
  const [importing, setImporting] = useState(false);
  const [copyText, setCopyText] = useState<string | null>(null);
  const active = useRef(true);
  const refreshVersion = useRef(0);
  const appliedRevision = useRef(-1);
  const editing = useRef(false);
  const showResult = (r: JournalResult) => {
    if (!active.current || r.revision < appliedRevision.current) return;
    appliedRevision.current = r.revision;
    setNotes(r.notes);
    setReviews(r.reviews);
    setStatus(r.reviews.length ? "You have local changes to review below." : r.syncFailed ? "Saved notes are available on this device. Account sync will retry." :
      r.pending ? "Saved on this device. Sync pending." : "");
  };
  useEffect(() => {
    active.current = true;
    let live = true;
    void readJournalDraft(owner).then(n => {
      if (live && !editing.current) showDraft(n);
    }).catch(() => { if (live) setStatus("Could not recover your saved draft."); });
    return () => { live = false; active.current = false; };
  }, [owner]);
  const showResultRef = useRef(showResult);
  showResultRef.current = showResult;
  useEffect(() => subscribeJournal((changed, next) => {
    if (changed === owner) showResultRef.current(next);
  }), [owner]);
  useFocusEffect(useCallback(() => {
    let live = true;
    const version = ++refreshVersion.current;
    setLoading(true);
    void loadJournalLocal(owner).then(r => {
      if (live && version === refreshVersion.current) showResultRef.current(r);
    }).catch(() => { if (live) setStatus("Could not load your saved notes."); })
      .finally(() => { if (live) setLoading(false); });
    void Promise.all([getArgDiscoveryState(owner), getArchiveFlags(owner)]).then(([state, flags]) => {
      if (live) {
        setMode(state.questMode);
        setRecovered(recoveredNotes(state, flags));
        setCluesReady(true);
        if (state.questMode === "paused") setCluesOpen(false);
      }
    }).catch(() => { /* Leave ordinary notes usable; retry on next focus. */ });
    if (owner) void canImportGuestDiscoveries(owner).then(available => {
      if (live) setGuestImportAvailable(available);
    }).catch(() => undefined);
    if (owner) void syncJournal(owner).then(r => {
      if (live && version === refreshVersion.current) showResultRef.current(r);
    }).catch(() => { if (live) setStatus("Account sync is unavailable. Try again later."); });
    return () => { live = false; refreshVersion.current += 1; };
  }, [owner]));
  const palette = { color: tokens.text, borderColor: tokens.border, backgroundColor: tokens.card };
  const action = (title: string, onPress: () => void, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
      onPress={onPress} style={[s.button, { borderColor: tokens.border, backgroundColor: tokens.card, opacity: disabled ? .5 : 1 }]}>
      <Text style={{ color: tokens.text, fontWeight: "700" }}>{title}</Text>
    </Pressable>
  );
  function offerGuestImport() {
    if (!owner || importing || !active.current) return;
    const run = async () => {
      if (!active.current) return;
      setImporting(true);
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error || data.session?.user.id !== owner || !active.current) return;
        const imported = await importGuestDiscoveries(owner);
        const [state, flags] = await Promise.all([getArgDiscoveryState(owner), getArchiveFlags(owner)]);
        if (active.current) {
          setMode(state.questMode);
          setRecovered(recoveredNotes(state, flags));
          setCluesReady(true);
          setGuestImportAvailable(await canImportGuestDiscoveries(owner));
          setStatus(imported ? "Your retained discoveries have been copied to this account on this device. No rewards were issued." : "No guest discoveries are available to import.");
        }
      } catch {
        if (active.current) setStatus("Could not finish importing. You can retry on this account.");
      } finally { if (active.current) setImporting(false); }
    };
    const explanation = "Only continue if the guest discoveries on this device are yours. This copies retained discoveries into this account without changing personal notes or granting rewards. Guest discoveries can be imported once on this device.";
    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (window.confirm(explanation)) void run();
    } else Alert.alert("Import your guest discoveries?", explanation, [
      { text: "Cancel", style: "cancel" }, { text: "Import", onPress: () => void run() },
    ]);
  }
  function change(next: JournalDraft | null) {
    editing.current = true;
    if (next?.id !== draftRef.current?.id) setFocusBlock(null);
    showDraft(next);
    void writeJournalDraft(owner, next).catch(() => { if (active.current) setStatus("Draft could not be saved on this device."); });
  }
  function patch(p: Partial<JournalNote> | ((current: JournalDraft) => Partial<JournalNote>)) {
    const current = draftRef.current;
    if (!current || current.id !== draft?.id || savePending.current) return;
    change({ ...current, ...(typeof p === "function" ? p(current) : p), updatedAt: new Date().toISOString() });
  }
  async function refreshCloud() {
    const version = ++refreshVersion.current;
    try {
      const r = await syncJournal(owner);
      if (active.current && version === refreshVersion.current) showResultRef.current(r);
    } catch { if (active.current) setStatus("Could not sync; your local notes remain available."); }
  }
  async function save() {
    const draft = draftRef.current;
    if (!draft || savePending.current || (!journalHasText(draft.body) && !draft.title.trim())) return;
    savePending.current = true;
    setSaving(true);
    ++refreshVersion.current;
    try {
      const { expected, ...edited } = draft;
      const next = { ...edited, title: draft.title.trim() || "Untitled note", updatedAt: new Date().toISOString() };
      const r = await saveJournalNote(owner, next, { expected });
      await writeJournalDraft(owner, null);
      if (active.current) {
        if (Platform.OS !== "web") Keyboard.dismiss();
        setFocusBlock(null);
        showDraft(null);
        showResultRef.current(r);
      }
      if (owner) void refreshCloud();
    } catch { if (active.current) setStatus("Could not save your note. Your editor remains open."); }
    finally { savePending.current = false; if (active.current) setSaving(false); }
  }
  function addBlock(kind: JournalBlockKind) {
    const current = draftRef.current;
    if (!current || current.id !== draft?.id || savePending.current) return;
    const next = appendJournalBlock(current.body, kind);
    if (!next) return;
    if (next.body !== current.body) patch({ body: next.body });
    setFocusBlock({ line: next.line });
  }
  async function toggleSaved(note: JournalNote, line: number) {
    if (draft || togglePending.current) return;
    const body = toggleJournalCheck(note.body, line);
    if (body === note.body) return;
    togglePending.current = true;
    setTogglingId(note.id);
    ++refreshVersion.current;
    try {
      showResultRef.current(await saveJournalNote(owner, { ...note, body, updatedAt: new Date().toISOString() }, { expected: note }));
      if (owner) void refreshCloud();
    } catch {
      if (active.current) setStatus("Could not update the checklist. Try again.");
    } finally {
      togglePending.current = false;
      if (active.current) setTogglingId(null);
    }
  }
  async function decide(review: JournalReview, decision: "copy" | "delete" | "dismiss") {
    try {
      showResultRef.current(await resolveJournalReview(owner, review.key, decision));
      if (owner && decision !== "dismiss") void refreshCloud();
    } catch {
      if (active.current) setStatus("Could not save your decision. Your local change is still available.");
    }
  }
  function confirmReview(review: JournalReview, decision: "delete" | "dismiss") {
    const message = decision === "delete" ? "Delete the currently saved note?" :
      review.op === "save" ? "Discard this device’s saved change?" : "Keep the current account version?";
    const run = () => void decide(review, decision);
    if (Platform.OS === "web") {
      if (globalThis.confirm(message)) run();
    } else {
      Alert.alert(message, undefined, [
        { text: "Cancel", style: "cancel" },
        { text: "Confirm", style: "destructive", onPress: run },
      ]);
    }
  }
  function remove(note: JournalNote) {
    const run = async () => {
      ++refreshVersion.current;
      try {
        const r = await deleteJournalNote(owner, note.id, note);
        showResultRef.current(r);
        if (draft?.id === note.id) change(null);
        if (owner) void refreshCloud();
      } catch { if (active.current) setStatus("Could not delete the note."); }
    };
    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (window.confirm("Delete this note?")) void run();
    } else Alert.alert("Delete note?", "This removes your saved note.", [
      { text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => void run() }
    ]);
  }
  async function copy(note: Pick<JournalNote,"title"|"body">) {
    const value = noteText(note);
    try {
      if (await Clipboard.setStringAsync(value)) {
        if (active.current) setStatus("Copied.");
        return;
      }
    } catch { /* A selectable field is available on every platform. */ }
    if (active.current) setCopyText(value);
  }
  async function share(note: Pick<JournalNote,"title"|"body">) {
    try {
      if (Platform.OS === "web") {
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
          await navigator.share({ title: note.title, text: noteText(note) });
        } else await copy(note);
      } else await Share.share({ title: note.title, message: noteText(note) });
    } catch { if (active.current) setStatus("Sharing was cancelled or unavailable."); }
  }
  async function print(note: Pick<JournalNote,"title"|"body">, pdf: boolean) {
    try {
      const html = noteHtml(note);
      if (pdf && Platform.OS !== "web") {
        const file = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
        else if (active.current) setStatus("PDF sharing is unavailable on this device.");
      } else if (Platform.OS === "web") {
        // Expo Print on web prints the whole current page. Use an isolated document
        // so unrelated notes, clues or personal information cannot leak into an export.
        if (typeof window === "undefined") return;
        const popup = window.open("", "_blank");
        if (!popup) { setStatus("Allow pop-ups to print or save this note as PDF."); return; }
        popup.opener = null;
        popup.document.write(html);
        popup.document.close();
        popup.focus();
        popup.print();
      } else await Print.printAsync({ html });
    } catch { if (active.current) setStatus("Printing or PDF export was unavailable."); }
  }
  function tools(note: Pick<JournalNote,"title"|"body">) {
    return <View style={s.actions}>
      {action("Copy", () => void copy(note))}
      {action("Share", () => void share(note))}
      {action("Print", () => void print(note, false))}
      {action("PDF", () => void print(note, true))}
    </View>;
  }
  const visible = matchingNotes(notes, query);
  const ink = "#9f2539";
  const clueChoice = (
    <ClueChoice inJournal owner={owner} mode={questMode} complete={recovered.some(n => n.id === "session")}
      onChange={mode => { setMode(mode); if (mode === "paused") setCluesOpen(false); }}
      onOpen={() => router.push("/archive" as never)} />
  );
  async function unfold() {
    try {
      await markEntryNoteDiscovered(owner);
      const [state, flags] = await Promise.all([getArgDiscoveryState(owner), getArchiveFlags(owner)]);
      if (!active.current) return;
      setMode(state.questMode);
      setRecovered(recoveredNotes(state, flags));
      setCluesOpen(true);
    } catch {
      if (active.current) setStatus("Couldn’t open the page. Try again.");
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: tokens.card }}>
      {Platform.OS !== "web" && (draft || keyboardVisible) ? (
        <View style={[s.keyboardBar, { borderBottomColor: tokens.border }]}>
          {action("Hide keyboard", () => Keyboard.dismiss())}
        </View>
      ) : null}
    <ScrollView
      automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: tokens.card }}
      contentContainerStyle={s.page}
    >
      <Text accessibilityRole="header" style={[s.title, { color: tokens.text }]}>My Journal</Text>
      <Text style={{ color: tokens.text, opacity: .8 }}>A place for study notes, questions and ideas.</Text>
      <Text style={{ color: tokens.text, opacity: .7 }}>{owner ? "Private to your account. Saved notes sync when connected." : "Guest notes stay on this device."}</Text>
      <View style={s.actions}>
        {action("New note", () => change(makeJournalNote()), !!draft || togglingId !== null)}
        {owner ? action("Sync", () => void refreshCloud(), saving) : null}
        {owner && guestImportAvailable ? action(importing ? "Importing…" : "Import my guest discoveries", offerGuestImport, importing) : null}
      </View>
      {cluesReady && !onlyNote && !draft && (recovered.length ? (
        <View style={[s.card, { borderColor: tokens.border }]}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: cluesOpen }}
            onPress={() => setCluesOpen(open => !open)} style={s.clueToggle}>
            <Text accessibilityRole="header" style={[s.heading, { color: tokens.isDark ? "#ffa7ae" : ink }]}>Clues</Text>
            <Text style={{ color: tokens.text }}>{recovered.length} saved {cluesOpen ? "−" : "+"}</Text>
          </Pressable>
          {cluesOpen && <>
            <Text style={{ color: tokens.text }}>{recovered.some(n => n.id === "session") ? recoveredHeading(recovered) + " · " : ""}Saved on this device</Text>
            {questMode !== "offered" && clueChoice}
            {recovered.slice().reverse().map((note, index) => <View key={note.id} style={s.paper}>
              <Text accessibilityRole="header" style={{ color: ink, fontSize: 29, fontFamily: fontLoaded ? "NoraHand" : undefined }}>{note.title}</Text>
              <Text selectable style={{ color: ink, fontSize: 27, lineHeight: 35, fontFamily: fontLoaded ? "NoraHand" : undefined }}>{note.body}</Text>
              {index === 0 && questMode === "offered" && clueChoice}
              {tools(note)}
              {action("Write a note", () => change(makeJournalNote("Thoughts on " + note.title)))}
            </View>)}
          </>}
        </View>
      ) : (
        <Pressable accessibilityRole="button" style={s.clueToggle} onPress={() => void unfold()}>
          <Text style={{ color: tokens.isDark ? "#ffa7ae" : ink, fontSize: 16 }}>✧  Unfold a loose page</Text>
        </Pressable>
      ))}
      {status ? <Text accessibilityLiveRegion="polite" style={{ color: tokens.text }}>{status}</Text> : null}
      {reviews.length > 0 && <View style={[s.card, palette]}>
        <Text accessibilityRole="header" style={{ color: tokens.text, fontWeight: "700" }}>Local changes to review</Text>
        <Text style={{ color: tokens.text }}>The saved note changed while you were editing. Choose what to keep.</Text>
        {reviews.map(review => <View key={review.key} style={[s.card, palette]}>
          {review.op === "save" ? <>
            <Text style={{ color: tokens.text, fontWeight: "700" }}>{review.note.title}</Text>
            <JournalBodyBlocks body={review.note.body} palette={palette} />
            {action("Save as a separate note", () => void decide(review, "copy"))}
            {action("Discard local change", () => confirmReview(review, "dismiss"))}
          </> : <>
            <Text style={{ color: tokens.text }}>Unconfirmed deletion: {notes.find(n => n.id === review.id)?.title ?? review.id}</Text>
            {notes.some(n => n.id === review.id) && action("Delete account note", () => confirmReview(review, "delete"))}
            {action("Keep account version", () => confirmReview(review, "dismiss"))}
          </>}
        </View>)}
      </View>}
      {copyText !== null ? <View style={[s.card, palette]}>
        <Text style={{ color: tokens.text }}>Select the text to copy using your device’s menu.</Text>
        <TextInput accessibilityLabel="Text to copy" value={copyText} multiline editable={false} selectTextOnFocus style={[s.input, palette, { minHeight: 90 }]} />
        {action("Close", () => setCopyText(null))}
      </View> : null}
      {draft ? <View style={[s.card, palette]}>
        <Text accessibilityRole="header" style={[s.heading, { color: tokens.text }]}>Edit note</Text>
        <TextInput accessibilityLabel="Note title" placeholder="Title" placeholderTextColor={tokens.text} value={draft.title} onChangeText={title => patch({ title })} maxLength={160} style={[s.input, palette]} editable={!saving} />
        <TextInput accessibilityLabel="Note subject" placeholder="Subject (optional)" placeholderTextColor={tokens.text} value={draft.subject} onChangeText={subject => patch({ subject })} maxLength={80} style={[s.input, palette]} editable={!saving} />
        <JournalBodyBlocks body={draft.body} palette={palette} onEdit={update => patch(current => ({ body: update(current.body) }))}
          disabled={saving} focusRequest={focusBlock} />
        <View style={s.actions}>
          {action(saving ? "Saving…" : "Save note", () => void save(), saving || (!draft.title.trim() && !journalHasText(draft.body)))}
        </View>
        <View style={s.actions}>
          {action("Paste", () => void Clipboard.getStringAsync().then(value => {
            if (!active.current) return;
            if (!value) {
              setStatus("Nothing to paste. Copy the text again, then try Paste.");
              return;
            }
            // Use current editor state, not a stale closure from the permission prompt.
            if (draftRef.current?.id !== draft.id || savePending.current) return;
            patch(current => ({ body: (current.body + (current.body ? "\n" : "") + value).slice(0,60000) }));
            setStatus("Pasted into this draft. Save the note to keep it in your journal.");
          }).catch(() => { if (active.current) setStatus("Paste is unavailable. Use the system edit menu."); }), saving)}
          {action("Heading", () => addBlock("heading"), saving)}
          {action("Checklist", () => addBlock("check"), saving)}
          {action("Bullet", () => addBlock("bullet"), saving)}
          {action("Text", () => addBlock("paragraph"), saving)}
          {action(draft.pinned ? "Unpin" : "Pin", () => patch({ pinned: !draft.pinned }), saving)}
        </View>
        <Text style={{ color: tokens.text, opacity: .7 }}>Draft is saved on this device as you type.</Text>
        <View style={s.actions}>
          {action("Discard draft", () => change(null), saving)}
        </View>
        {tools({ title: draft.title || "Untitled note", body: draft.body })}
      </View> : null}
      <TextInput accessibilityLabel="Search personal notes" placeholder="Search your notes" placeholderTextColor={tokens.text} value={query} onChangeText={setQuery} style={[s.input, palette]} />
      {loading ? <ActivityIndicator color={tokens.accent} /> : null}
      {!loading && !visible.length ? <Text style={{ color: tokens.text, opacity: .75 }}>{query ? "No matching notes." : "Your notes will appear here."}</Text> : null}
      {onlyNote && action("Show all notes", () => setOnlyNote(null))}
      {onlyNote && !loading && !notes.some(note => note.id === onlyNote) && <Text style={{ color: tokens.text }}>This lesson note is unavailable.</Text>}
      {(onlyNote ? notes.filter(note => note.id === onlyNote) : visible).map(note => <View key={note.id} style={[s.card, palette]}>
        <Text style={[s.heading,{ color: tokens.text }]}>{note.pinned ? "★ " : ""}{note.title}</Text>
        <Text style={{ color: tokens.text, opacity: .65 }}>{[note.subject, new Date(note.updatedAt).toLocaleDateString()].filter(Boolean).join(" · ")}</Text>
        <JournalBodyBlocks body={note.body} palette={palette} onToggle={line => void toggleSaved(note, line)} disabled={!!draft || togglingId !== null} />
        <View style={s.actions}>
          {action("Edit", () => change({ ...note, expected: note }), !!draft || togglingId !== null)}
          {action("Delete", () => remove(note), !!draft || togglingId !== null)}
        </View>
        {tools(note)}
      </View>)}
    </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  page: { width: "100%", maxWidth: 820, alignSelf: "center", padding: 18, paddingBottom: 44, gap: 12 },
  title: { fontSize: 29, fontWeight: "700" }, heading: { fontSize: 20, fontWeight: "700" },
  keyboardBar: { alignItems: "flex-end", paddingHorizontal: 18, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  body: { fontSize: 16, lineHeight: 24 }, actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { minHeight: 44, borderWidth: 1, borderRadius: 9, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 7 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 10 },
  input: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 16 },
  clueToggle: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  paper: { backgroundColor: "#fff5e6", borderColor: "#b66c67", borderWidth: 1, borderLeftWidth: 4, borderRadius: 6, padding: 15, gap: 12 },
});
