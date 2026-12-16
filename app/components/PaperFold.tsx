import React, { useCallback, useRef, useState } from "react";
import { AppState, Image, Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useUser } from "../context/UserContext";
import { PAGES, receipt, type PageId } from "../_lib/archiveArtifacts";
import { findPage, onPaperChanged, paperStatus, type PaperStatus } from "../_lib/hiddenArchive";
import { ArchiveInk } from "./ArchiveInk";

type Props = { id: PageId };
export function PageText({ id }: Props) {
  if (id === "log") return <ConversationPhoto />;
  if (id === "session") {
    return (
      <View style={{ gap: 12 }}>
        {PAGES.session.body.split("\n\n").map((line, index) => (
          <ArchiveInk key={index} author={line.startsWith("From her journal") ? "nora" : "nova"}>{line}</ArchiveInk>
        ))}
      </View>
    );
  }
  if (id === "lantern" || id === "thimble") {
    const [note, answer] = id === "thimble"
      ? [receipt.nora, receipt.nova]
      : PAGES.lantern.body.split("\n\n");
    return (
      <View style={{ gap: 8 }}>
        <ArchiveInk author="nora">{note}</ArchiveInk>
        <ArchiveInk author="nova">{answer}</ArchiveInk>
      </View>
    );
  }
  if (id === "draft") {
    const [before, after] = PAGES.draft.body.split("Seventeen.");
    return (
      <View style={{ gap: 10 }}>
        <ArchiveInk author="nova">I kept her first draft. The crossing out is hers.</ArchiveInk>
        <ArchiveInk author="nora">{before}<Text style={{ textDecorationLine: "line-through" }}>Seventeen.</Text>{after}</ArchiveInk>
      </View>
    );
  }
  const page = PAGES[id];
  return <ArchiveInk author={page.author}>{page.body}</ArchiveInk>;
}

// Same photograph in History and the Journal. The text view scales with
// the phone's text size and preserves the changes of speaker and both dates.
function ConversationPhoto() {
  const [expanded, setExpanded] = useState(false);
  return (
    <View>
      {!expanded ? (
        <Image source={require("../../assets/archive/lantern-017.png")}
          resizeMode="contain" style={s.photo} accessible accessibilityLabel={PAGES.log.body} />
      ) : PAGES.log.body.split("\n\n").map((paragraph, index) => {
        const [stamp, words] = paragraph.split("\n");
        const author = stamp.endsWith("Nora") ? "nora" : "nova";
        return (
          <View key={index} style={{ marginTop: 12 }}>
            <Text style={s.stamp}>{stamp}</Text>
            <ArchiveInk author={author}>{words}</ArchiveInk>
          </View>
        );
      })}
      <Pressable accessibilityRole="button" hitSlop={4} style={s.caption}
        onPress={() => setExpanded(current => !current)}>
        <Text style={s.photoLink}>{expanded ? "View screenshot" : "Read as text"}</Text>
      </Pressable>
    </View>
  );
}

// These sentences are already printed on the objects, with no extra affordance.
export function InlineTrace({ id }: { id: "lantern" | "glow" | "orb" | "star" }) {
  const { ready, session } = useUser();
  const owner = session?.user?.id ?? null;
  useFocusEffect(useCallback(() => {
    if (ready) void findPage(id, owner).catch(() => {});
  }, [id, ready, owner]));
  return <View style={s.paper}><PageText id={id} /></View>;
}

export function PaperFold({ id }: Props) {
  const { ready, session } = useUser();
  if (!ready) return null;
  const owner = session?.user?.id ?? null;
  return <Fold key={(owner ?? "guest") + "/" + id} id={id} owner={owner} />;
}

// Outside a physical sheet, use the host screen’s own objects. These are
// separate from the learner’s saved cards, prices, quiz history and scores.
const marks: Partial<Record<PageId, "result" | "history" | "label" | "reverse">> = {
  tag: "label", rabbit: "label", relay: "label", pencil: "label", thimble: "label",
  card: "reverse", after: "reverse", kitchen: "reverse", ribbon: "reverse",
  bookmark: "result", contact: "result", recent: "history", margin: "history", log: "history",
};

// These four entries belong to the old sheet only. The original count
// and the full pause, taken together, identify the attached photograph.
const attempts = [
  { answer: 16, seconds: 9 }, { answer: 17, seconds: 10 },
  { answer: 17, seconds: 9 }, { answer: 16, seconds: 10 },
];

function AstronomyAttempts({ onPhoto }: { onPhoto: () => void }) {
  const [empty, setEmpty] = useState<number | null>(null);
  return (
    <View style={s.sheet}>
      <Text style={s.sheetTitle}>N.V.   ·   Answer history</Text>
      {attempts.map(({ answer, seconds }, index) => (
        <Pressable key={index} accessibilityRole="button"
          accessibilityLabel={answer + " stars, " + seconds + " seconds of quiet"}
          style={s.attempt}
          onPress={() => {
            if (answer === 17 && seconds === 10) { setEmpty(null); onPhoto(); }
            else setEmpty(index);
          }}>
          <Text style={s.attemptText}>{answer} stars</Text>
          <Text style={s.attemptText}>00:{seconds === 9 ? "09" : "10"}   ›</Text>
          {empty === index && <Text accessibilityLiveRegion="polite" style={s.noPhoto}>No attachment</Text>}
        </Pressable>
      ))}
    </View>
  );
}

function Fold({ id, owner }: Props & { owner: string | null }) {
  const [status, setStatus] = useState<PaperStatus>("hidden");
  const [open, setOpen] = useState(false);
  const [showSheet, setShowSheet] = useState(false);
  const [error, setError] = useState(false);
  const active = useRef(false);
  useFocusEffect(useCallback(() => {
    active.current = true;
    let version = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let foreground: ReturnType<typeof AppState.addEventListener> | undefined;
    function check() {
      const request = ++version;
      void paperStatus(id, owner).then(next => {
        if (request !== version) return;
        clearTimeout(timer);
        foreground?.remove();
        setStatus(next);
        if (typeof next === "object") {
          // Only a visible dated slip needs a wake-up. Recheck on return
          // from the background too, since phone timers can be suspended.
          timer = setTimeout(check, Math.max(1, next.due - Date.now()));
          foreground = AppState.addEventListener("change", state => { if (state === "active") check(); });
        }
      }).catch(() => {});
    }
    check();
    const stop = onPaperChanged(changed => { if (changed === owner) check(); });
    return () => {
      active.current = false;
      version++;
      stop();
      clearTimeout(timer);
      foreground?.remove();
      setOpen(false);
      setShowSheet(false);
      setStatus("hidden");
      setError(false);
    };
  }, [id, owner]));
  if (status === "hidden") return null;
  if (typeof status === "object") {
    const date = new Date(status.due).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return (
      <View style={s.slip}>
        <ArchiveInk author="nora" style={s.review}>{id === "log" ? "Astronomy" : "N.V."} · review {date}</ArchiveInk>
      </View>
    );
  }
  const mark = marks[id];
  const title = PAGES[id].title;
  function toggle() {
    if (open) { setOpen(false); return; }
    if (id === "log" && status !== "found") {
      setShowSheet(current => !current);
      setError(false);
      return;
    }
    void unfold();
  }
  async function unfold() {
    if (mark === "result") Keyboard.dismiss();
    try {
      const saved = await findPage(id, owner);
      if (active.current) { setError(false); setOpen(saved); setShowSheet(false); }
    } catch { if (active.current) setError(true); }
  }
  return (
    <View style={s.wrap}>
      <Pressable accessibilityRole="button"
        accessibilityLabel={mark ? title : open ? "Fold paper" : "Folded paper"}
        accessibilityState={{ expanded: open || showSheet }}
        style={[s.target, mark ? s[mark] : s.fold, open && s.unfolded]} onPress={toggle}>
        {mark ? (
          <>
            <Text style={[s.labelText, mark === "history" && !open && s.historyText]}>{title}</Text>
            <Text style={[s.chevron, mark === "history" && !open && s.historyText]}>{open || showSheet ? "−" : mark === "history" ? "+" : "›"}</Text>
          </>
        ) : open ? <Text style={s.close}>⌃</Text> :
          <View style={s.corner}><View style={s.crease} /><View style={s.line} /></View>}
      </Pressable>
      {showSheet && <AstronomyAttempts onPhoto={() => void unfold()} />}
      {error && <Text accessibilityRole="alert" style={s.error}>Couldn’t save this page. Tap to retry.</Text>}
      {open && <View style={s.paper}>
        <PageText id={id} />
        {id === "chart" && <PaperFold id="signature" />}
      </View>}
    </View>
  );
}

const s = StyleSheet.create({
  sheet: { paddingHorizontal: 14, paddingVertical: 6, backgroundColor: "#142039", borderRadius: 10 },
  sheetTitle: { color: "#cbd5e1", fontWeight: "600", fontSize: 14, paddingVertical: 8 },
  attempt: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6, borderTopWidth: 1, borderColor: "#30445e", paddingVertical: 8 },
  attemptText: { fontSize: 15, color: "#e2e8f0", fontVariant: ["tabular-nums"] },
  noPhoto: { fontSize: 14, color: "#b0c2da", width: "100%" },
  slip: { alignSelf: "flex-end", backgroundColor: "#fff5e6", paddingHorizontal: 10, paddingVertical: 2, marginVertical: 4, borderRadius: 3, maxWidth: "100%" },
  review: { fontSize: 23, lineHeight: 29 },
  photo: { width: "100%", maxWidth: 400, alignSelf: "center", aspectRatio: 340 / 731, borderRadius: 6 },
  caption: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  photoLink: { color: "#374585", textDecorationLine: "underline" },
  stamp: { color: "#5b5152", fontSize: 14 },
  unfolded: { width: "100%", backgroundColor: "#fff5e6", borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  close: { alignSelf: "flex-end", color: "#806242", fontSize: 22, marginRight: 12 },
  wrap: { alignSelf: "stretch" },
  target: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  fold: { alignSelf: "flex-end", width: 48, justifyContent: "center" },
  label: { alignSelf: "center", paddingHorizontal: 10, marginVertical: 4, borderStyle: "dashed", borderColor: "#b3a58c", borderWidth: 1, borderRadius: 3, backgroundColor: "#f5f0e3" },
  reverse: { alignSelf: "flex-end", paddingHorizontal: 12, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, backgroundColor: "#dbeafe" },
  result: { paddingHorizontal: 12, marginBottom: 10, backgroundColor: "#eaf3fb", borderLeftWidth: 3, borderColor: "#638fb2", borderRadius: 8 },
  history: { paddingHorizontal: 12, marginVertical: 4, backgroundColor: "#142039", borderWidth: 1, borderColor: "#30445e", borderRadius: 10 },
  labelText: { color: "#36435c", fontSize: 14, fontWeight: "600", flexShrink: 1, paddingVertical: 6 },
  historyText: { color: "#cbd5e1", fontVariant: ["tabular-nums"] },
  chevron: { fontSize: 19, color: "#52617a" },
  corner: { width: 23, height: 18, borderWidth: 1, borderRadius: 2, borderColor: "#ac9677", backgroundColor: "#f5e5c6", transform: [{ rotate: "-9deg" }] },
  crease: { position: "absolute", right: 0, top: 0, borderLeftWidth: 8, borderTopWidth: 8, borderLeftColor: "#c7ab82", borderTopColor: "#fffaf2" },
  line: { marginLeft: 3, marginTop: 10, width: 13, height: 1, backgroundColor: "#956454" },
  paper: { padding: 10, borderRadius: 6, backgroundColor: "#fff5e6" },
  error: { backgroundColor: "#fff5e6", color: "#7b2939", padding: 8 },
});
