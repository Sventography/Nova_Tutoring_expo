import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUser } from "./context/UserContext";
import { BACK_TAP_TARGET, topSafePadding } from "./_lib/screenChrome";
import { CONTACT_SHEET, LANTERN_ORDER, RELAY_TRANSCRIPT } from "./_lib/archiveArtifacts";
import { resolveArchiveReply } from "./_lib/archiveConversation";
import { ARG_ACT1_FINALE_REPLY, getArchiveFlags, getArgDiscoveryState, markArchiveFlag, verifiedArchiveFlags } from "./utils/argState";

type Frame = typeof CONTACT_SHEET[number];
const labels = ["CORRECT ANSWER", "FIRST DRAFT", "INDEX COPY"] as const;

export default function ArchiveFieldNotes() {
  const { ready, session } = useUser();
  if (!ready) return null;
  const owner = session?.user?.id ?? null;
  return <ArchiveFieldNotesBody key={owner ?? "guest"} owner={owner} />;
}

function ArchiveFieldNotesBody({ owner }: { owner: string | null }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  const [state, setState] = useState<"loading" | "open" | "sealed" | "error" | "restored">("loading");
  const [frame, setFrame] = useState<Frame | null>(null);
  const [label, setLabel] = useState<typeof labels[number] | null>(null);
  const [hint, setHint] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setState("loading");
    void Promise.all([getArgDiscoveryState(owner), getArchiveFlags(owner)]).then(async ([discovery, stored]) => {
      if (!active) return;
      const flags = verifiedArchiveFlags(discovery, stored);
      if (discovery.questMode !== "following" || !flags.copyUnlocked) {
        setState("sealed");
        return;
      }
      if (!flags.copyRead) await markArchiveFlag("copyRead", owner);
      if (active) setState(flags.draftRestored ? "restored" : "open");
    }).catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [owner]));

  async function restore() {
    if (!frame || !label || saving || state !== "open") return;
    if (frame.mark === "INDEXED") {
      setFeedback("Frame " + frame.number + " made it into the index. Look for the one that still carries a pencil mark.");
      return;
    }
    if (label !== "FIRST DRAFT") {
      setFeedback("That’s the right frame. Keep it and check what N.V. called the answer she crossed out.");
      return;
    }
    setSaving(true);
    try {
      // Use the same evidence and progression checks as a typed answer in Ask Nova.
      const reply = await resolveArchiveReply("Find the " + frame.lettering + " " + label, false, false, owner);
      if (!reply || !(await getArchiveFlags(owner)).draftRestored) {
        setState("sealed");
        return;
      }
      setState("restored");
      scroll.current?.scrollTo({ y: 0, animated: false });
    } catch {
      setFeedback("Your choices are still here. Try restoring the page again.");
    } finally {
      setSaving(false);
    }
  }

  const ready = !!frame && !!label && !saving;
  return (
    <ScrollView ref={scroll} style={s.page} contentContainerStyle={[s.content, {
      paddingTop: topSafePadding(insets.top, 14), paddingBottom: insets.bottom + 28,
    }]}>
      <View style={s.links}>
        <Pressable accessibilityRole="button" style={s.link} onPress={() => router.navigate("/archive")}>
          <Text style={s.action}>← Clues</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={s.link} onPress={() => router.replace("/(tabs)/ask")}>
          <Text style={s.action}>Ask Nova</Text>
        </Pressable>
      </View>
      <Text accessibilityRole="header" style={s.title}>Lantern Field Notes</Text>
      {state === "loading" && <ActivityIndicator color="#eac77d" />}
      {state === "sealed" && <Text style={s.body}>This copy is sealed. Return to Clues to pick up the trail.</Text>}
      {state === "error" && <Text accessibilityRole="alert" style={s.body}>The copy didn’t open. Return to Clues and try again.</Text>}
      {state === "open" && (
        <>
          <Text style={s.body}>{LANTERN_ORDER}</Text>
          <View style={s.card}>
            <Text style={s.eyebrow}>01  /  CONTACT SHEET</Text>
            <Text accessibilityRole="header" style={s.heading}>Choose the marked chart</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Chart frame" style={s.options}>
              {CONTACT_SHEET.map(item => (
                <Choice key={item.number} checked={frame === item} disabled={saving}
                  title={item.lettering} detail={item.mark} number={item.number}
                  onSelect={() => { setFrame(item); setFeedback(""); }} />
              ))}
            </View>
          </View>
          <View style={s.card}>
            <Text style={s.eyebrow}>02  /  RELAY TRANSCRIPT</Text>
            <Text accessibilityRole="header" style={s.heading}>Which page belongs with it?</Text>
            {RELAY_TRANSCRIPT.map(line => <Text key={line} selectable style={s.body}>{line}</Text>)}
            <View accessibilityRole="radiogroup" accessibilityLabel="Page label" style={s.options}>
              {labels.map(item => (
                <Choice key={item} checked={label === item} disabled={saving} title={item}
                  onSelect={() => { setLabel(item); setFeedback(""); }} />
              ))}
            </View>
          </View>
          <Text style={s.pair} accessibilityLiveRegion="polite">
            {frame?.lettering ?? "Choose a frame"} · {label ?? "Choose a page"}
          </Text>
          {feedback ? <Text accessibilityLiveRegion="polite" style={s.body}>{feedback}</Text> : null}
          <Pressable accessibilityRole="button" disabled={!ready} accessibilityState={{ disabled: !ready, busy: saving }}
            style={({ pressed }) => [s.primary, !ready && s.disabled, pressed && s.pressed]}
            onPress={() => void restore()}>
            <Text style={s.primaryText}>{saving ? "Restoring…" : "Restore the page"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: hint }} style={s.link} onPress={() => setHint(!hint)}>
            <Text style={s.action}>{hint ? "Hide hint" : "Need a hint?"}</Text>
          </Pressable>
          {hint && <Text style={s.body}>Think back to the extra star. What did N.V. draw it with? Find that mark, then read her line in the relay.</Text>}
        </>
      )}
      {state === "restored" && (
        <>
          <Text accessibilityLiveRegion="polite" style={s.eyebrow}>PAGE RESTORED · SAVED TO CLUES</Text>
          <View style={s.paper}>
            <Text selectable style={s.copy}>{ARG_ACT1_FINALE_REPLY}</Text>
          </View>
          <Pressable accessibilityRole="button" style={({ pressed }) => [s.primary, pressed && s.pressed]}
            onPress={() => router.navigate("/archive")}>
            <Text style={s.primaryText}>Put the clues together</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

function Choice({ checked, disabled, title, number, detail, onSelect }: {
  checked: boolean; disabled: boolean; title: string; number?: string; detail?: string; onSelect: () => void;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked, disabled }} disabled={disabled}
      accessibilityLabel={number ? "Frame " + number + ", " + title + ", " + detail : title}
      style={({ pressed }) => [s.option, checked && s.checked, pressed && s.pressed]} onPress={onSelect}>
      {number && <Text style={s.number}>{number}</Text>}
      <View style={s.words}>
        <Text style={s.stamp}>{title}</Text>
        {detail && <Text style={s.detail}>{detail}</Text>}
      </View>
      <View style={[s.ring, checked && s.ringChecked]}>{checked && <View style={s.dot} />}</View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#160f24" },
  content: { width: "100%", alignSelf: "center", maxWidth: 600, paddingHorizontal: 16, gap: 12 },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  link: { minHeight: BACK_TAP_TARGET, justifyContent: "center", alignSelf: "flex-start", paddingHorizontal: 4 },
  action: { color: "#f8d68f", fontSize: 16, fontWeight: "700" },
  title: { fontSize: 27, color: "#fff2d8", fontWeight: "800" },
  heading: { fontSize: 19, color: "#fff2d8", fontWeight: "700" },
  eyebrow: { fontSize: 12, letterSpacing: 1.2, color: "#f8d68f", fontWeight: "700" },
  card: { padding: 14, gap: 10, borderWidth: 1, borderColor: "#624378", borderRadius: 14, backgroundColor: "#241838" },
  body: { color: "#f0e5f3", fontSize: 16, lineHeight: 23 },
  options: { gap: 7 },
  option: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1,
    padding: 10, borderRadius: 8, borderColor: "#957cab", backgroundColor: "#191029" },
  checked: { borderColor: "#ffe5aa", backgroundColor: "#45304a" },
  number: { color: "#ffe5aa", fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  words: { flex: 1, gap: 3 },
  stamp: { color: "#fff7ed", fontSize: 15, fontWeight: "700" },
  detail: { color: "#dfcdec", fontSize: 12, letterSpacing: 0.5 },
  ring: { borderRadius: 10, borderWidth: 1.5, borderColor: "#b9a4d5", width: 20, height: 20, alignItems: "center", justifyContent: "center" },
  ringChecked: { borderColor: "#ffe5aa" },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#ffe5aa" },
  pair: { color: "#ffe5aa", textAlign: "center", fontSize: 15, fontWeight: "700", paddingVertical: 6 },
  primary: { minHeight: 50, borderRadius: 12, padding: 12, backgroundColor: "#f8d68f", justifyContent: "center" },
  primaryText: { color: "#251734", fontSize: 17, textAlign: "center", fontWeight: "800" },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.55 },
  paper: { padding: 16, borderRadius: 8, borderLeftWidth: 4, borderLeftColor: "#b66c67", backgroundColor: "#fff5e6" },
  copy: { color: "#4a2832", fontSize: 17, lineHeight: 25 },
});
