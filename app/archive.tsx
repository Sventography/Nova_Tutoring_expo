import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUser } from "./context/UserContext";
import { topSafePadding } from "./_lib/screenChrome";
import { followLead, readQuest } from "./_lib/archiveQuest";
import { markArchiveFlag, setQuestMode, type ArgOwner } from "./utils/argState";
import { ClueChoice } from "./components/ClueChoice";

export default function ArchiveEvidenceScreen() {
  const { ready, session } = useUser();
  if (!ready) return null;
  const owner = session?.user?.id ?? null;
  return <ArchiveEvidenceScreenBody key={owner ?? "guest"} owner={owner} />;
}

type Quest = Awaited<ReturnType<typeof readQuest>>;
function ArchiveEvidenceScreenBody({ owner }: { owner: ArgOwner }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  const revision = useRef(0);
  const pending = useRef(false);
  const [quest, setQuest] = useState<Quest>(null);
  const [loading, setLoading] = useState(true);
  const [hint, setHint] = useState(false);
  const [showTrail, setShowTrail] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  const refresh = useCallback(async (prompt?: string) => {
    const version = ++revision.current;
    setError(false);
    setMessage("");
    setShowTrail(false);
    setHint(false);
    try {
      if (prompt) await followLead(owner, prompt);
      const next = await readQuest(owner);
      if (version !== revision.current) return;
      // This screen shows all three lines together even if only one was found in the Shop.
      if (next?.state.questMode === "following" && !next.state.entryNoteDiscovered &&
          !next.flags.introduced && !next.flags.lanternTraceRead) {
        await Promise.all((["glowDescriptionRead", "orbDescriptionRead", "starDescriptionRead", "pencilTraceRead"] as const)
          .map(key => next.flags[key] ? undefined : markArchiveFlag(key, owner)));
      }
      if (version !== revision.current) return;
      setQuest(next);
      scroll.current?.scrollTo({ y: 0, animated: false });
    } catch {
      if (version === revision.current) setError(true);
    } finally {
      if (version === revision.current) setLoading(false);
    }
  }, [owner]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    void refresh();
    return () => { revision.current++; };
  }, [refresh]));

  const leave = () => router.canGoBack() ? router.back() : router.replace("/journal" as never);
  async function act(prompt: string | null) {
    if (pending.current) return;
    pending.current = true;
    const version = revision.current;
    try {
      if (prompt) await refresh(prompt);
      else {
        await setQuestMode(owner, "paused");
        if (version === revision.current) router.navigate("/journal" as never);
      }
    } catch { setError(true); }
    finally { pending.current = false; }
  }
  const beat = quest?.beat;
  return (
    <ScrollView ref={scroll} style={s.page}
      contentContainerStyle={[s.content, { paddingTop: topSafePadding(insets.top, 12), paddingBottom: insets.bottom + 28 }]}>
      <View style={s.row}>
        <Pressable accessibilityRole="button" onPress={leave} style={s.link}><Text style={s.gold}>← Back</Text></Pressable>
        {!loading && quest?.state.questMode === "following" && !quest.completed &&
          <Pressable accessibilityRole="button" onPress={() => void act(null)} style={s.link}><Text style={s.gold}>Pause the trail</Text></Pressable>}
      </View>
      {loading ? <ActivityIndicator color="#eac77d" /> : error ? (
        <Pressable accessibilityRole="button" style={s.button} onPress={() => void refresh()}>
          <Text style={s.label}>Couldn’t read the clues. Try again</Text>
        </Pressable>
      ) : !quest || !beat ? (
        <Text style={s.body}>No clues yet. Look for a loose page in your Journal.</Text>
      ) : quest.state.questMode !== "following" ? (
        <ClueChoice owner={owner} mode={quest.state.questMode} complete={quest.completed}
          onChange={mode => { if (mode === "paused") leave(); }} onOpen={() => void refresh()} />
      ) : (
        <>
          <Text style={s.eyebrow}>{quest.completed ? "CHAPTER 1  /  COMPLETE" : "THE SEVENTEENTH STAR  ·  CHAPTER 1"}</Text>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.title}>{beat.title}</Text>
          <View style={s.paper}>
            <Text selectable style={s.note}>{beat.paper}</Text>
          </View>
          {beat.chart && <Chart />}
          <Text style={s.question}>{beat.question}</Text>
          {beat.actions.map(action => (
            <View key={action.label} style={{ gap: 8 }}>
            <Pressable accessibilityRole="button"
              style={({ pressed }) => [s.button, pressed && s.pressed]}
              onPress={() => {
                if ("feedback" in action) setMessage(action.feedback);
                else if ("fieldNotes" in action) router.push("/archive-field-notes" as never);
                else void act(action.prompt);
              }}>
              <Text style={s.label}>{action.label}</Text>
            </Pressable>
            {"feedback" in action && message === action.feedback &&
              <Text accessibilityLiveRegion="polite" style={s.body}>{message}</Text>}
            </View>
          ))}
          {!!beat.hint && <>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: hint }} style={s.link} onPress={() => setHint(v => !v)}>
              <Text style={s.gold}>{hint ? "Hide hint" : "Need a hint?"}</Text>
            </Pressable>
            {hint && <Text style={s.body}>{beat.hint}</Text>}
          </>}
          {!!quest.found.length && <View style={s.history}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: showTrail }} style={s.link} onPress={() => setShowTrail(v => !v)}>
              <Text style={s.gold}>{showTrail ? "Close the trail" : "Review the trail"} · {quest.found.length}</Text>
            </Pressable>
            {showTrail && quest.found.map(item => <View key={item.id} style={s.step}>
              <Text style={s.gold}>{item.title}</Text><Text style={s.body}>{item.observation}</Text>
            </View>)}
          </View>}
          <View style={s.row}>
            <Pressable accessibilityRole="button" style={s.link} onPress={() => router.navigate("/journal" as never)}>
              <Text style={s.gold}>Journal → Clues</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={s.link} onPress={() => router.navigate("/ask" as never)}>
              <Text style={s.gold}>Ask Nova</Text>
            </Pressable>
          </View>
          <Text style={s.caption}>Clues save automatically on this device. You can stop at any time.</Text>
        </>
      )}
    </ScrollView>
  );
}

// The outlined star moves with the copy. A button makes the comparison available
// without dragging, color vision, motion or a precise tap on a tiny point.
function Chart() {
  const [apart, setApart] = useState(false);
  const stars = [[8,18],[14,61],[23,32],[27,74],[36,52],[41,14],[48,32],[50,68],
    [58,47],[64,17],[67,72],[74,37],[78,59],[85,15],[89,74],[91,36]];
  return (
    <View style={s.diagram}>
      <View accessible accessibilityLabel={apart ? "The sixteen printed stars stay put. The outlined star shifted with the copy." :
          "Two charts stacked together. Sixteen printed stars and one outlined star."} style={s.sky}>
        {stars.map(([x, y]) => <Text key={x} allowFontScaling={false} style={[s.star, { left: `${x}%`, top: `${y}%` }]}>✦</Text>)}
        <View style={[s.sheet, apart && { transform: [{ translateX: -38 }, { translateY: 12 }] }]}>
          <Text allowFontScaling={false} style={s.extra}>☆</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: apart }} style={s.link} onPress={() => setApart(v => !v)}>
        <Text style={s.gold}>{apart ? "Line up the corners" : "Slide the sheets apart"}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#160f24" },
  content: { width: "100%", maxWidth: 600, alignSelf: "center", paddingHorizontal: 18, gap: 12 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 },
  link: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  gold: { fontSize: 15, fontWeight: "700", color: "#f8d68f" },
  eyebrow: { fontSize: 12, fontWeight: "700", letterSpacing: 1.5, color: "#eac77d" },
  title: { fontSize: 29, fontWeight: "800", color: "#fff4df" },
  body: { color: "#efe5f7", fontSize: 16, lineHeight: 24 },
  paper: { backgroundColor: "#fff5e6", borderLeftColor: "#ae4954", borderLeftWidth: 4, borderRadius: 8, padding: 16 },
  note: { fontSize: 17, lineHeight: 25, color: "#572137" },
  question: { color: "#fff5e6", fontSize: 19, lineHeight: 26, fontWeight: "600", marginVertical: 3 },
  button: { padding: 14, minHeight: 48, borderColor: "#9478af", borderWidth: 1, backgroundColor: "#352450", borderRadius: 12, justifyContent: "center" },
  pressed: { backgroundColor: "#594174" },
  label: { fontWeight: "700", color: "#fff8ec", fontSize: 16, lineHeight: 23 },
  history: { borderTopWidth: 1, borderColor: "#513763", paddingTop: 6, gap: 12 },
  step: { gap: 4, paddingLeft: 12, borderLeftWidth: 2, borderColor: "#ab8395" },
  caption: { color: "#cebdda", fontSize: 14, lineHeight: 21 },
  diagram: { paddingHorizontal: 12, paddingTop: 12, backgroundColor: "#281c42", borderRadius: 12, gap: 8 },
  sky: { height: 122, borderWidth: 1, borderRadius: 6, borderColor: "#b39bce", backgroundColor: "#151129", overflow: "hidden" },
  star: { position: "absolute", color: "#f4e8f7", fontSize: 14 },
  sheet: { ...StyleSheet.absoluteFillObject, borderWidth: 1, borderColor: "#f1c884", backgroundColor: "#f1c88414" },
  extra: { position: "absolute", color: "#ffd372", left: "79%", top: "18%", fontSize: 24 },
});
