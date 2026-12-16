import React, { useCallback, useRef, useState } from "react";
import { Image, Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useUser } from "../context/UserContext";
import { PAGES, type PageId } from "../_lib/archiveArtifacts";
import { canFind, findPage, onPaperChanged, readPages } from "../_lib/hiddenArchive";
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
  if (id === "lantern") {
    const [note, answer] = PAGES.lantern.body.split("\n\n");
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

function Fold({ id, owner }: Props & { owner: string | null }) {
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const active = useRef(false);
  useFocusEffect(useCallback(() => {
    active.current = true;
    let version = 0;
    function check() {
      const request = ++version;
      void readPages(owner).then(found => {
        if (request === version) setVisible(canFind(id, found));
      }).catch(() => {});
    }
    check();
    const stop = onPaperChanged(changed => { if (changed === owner) check(); });
    return () => { active.current = false; version++; stop(); setOpen(false); setVisible(false); setError(false); };
  }, [id, owner]));
  if (!visible) return null;
  const mark = marks[id];
  const title = PAGES[id].title;
  async function toggle() {
    if (open) { setOpen(false); return; }
    if (mark === "result") Keyboard.dismiss();
    try {
      const saved = await findPage(id, owner);
      if (active.current) { setError(false); setOpen(saved); }
    } catch { if (active.current) setError(true); }
  }
  return (
    <View style={s.wrap}>
      <Pressable accessibilityRole="button"
        accessibilityLabel={mark ? title : open ? "Fold paper" : "Folded paper"}
        accessibilityState={{ expanded: open }}
        style={[s.target, mark ? s[mark] : s.fold, open && s.unfolded]} onPress={() => void toggle()}>
        {mark ? (
          <>
            <Text style={[s.labelText, mark === "history" && !open && s.historyText]}>{title}</Text>
            <Text style={[s.chevron, mark === "history" && !open && s.historyText]}>{open ? "−" : mark === "history" ? "+" : "›"}</Text>
          </>
        ) : open ? <Text style={s.close}>⌃</Text> :
          <View style={s.corner}><View style={s.crease} /><View style={s.line} /></View>}
      </Pressable>
      {error && <Text accessibilityRole="alert" style={s.error}>Couldn’t save this page. Tap to retry.</Text>}
      {open && <View style={s.paper}>
        <PageText id={id} />
        {id === "chart" && <PaperFold id="signature" />}
      </View>}
    </View>
  );
}

const s = StyleSheet.create({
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
