import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { verifiedWalletRequest } from "../../features/commerce/verifiedWalletRequest";
import { CAPSULE_COINS, parseCapsule, type CapsuleQuiz } from "../../features/journal/timeCapsule";

export default function TimeCapsuleCard({ owner, accent, text, border }: { owner: string | null; accent: string; text: string; border: string }) {
  const [quiz, setQuiz] = useState<CapsuleQuiz | null>(null);
  const [picks, setPicks] = useState<[number | null, number | null]>([null, null]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!owner) return;
    let live = true;
    void verifiedWalletRequest(owner, "time-capsule", {}).then(raw => {
      if (!live) return;
      const view = parseCapsule(raw);
      if (view.status === "quiz") setQuiz(view);
    }).catch(() => { /* A capsule that cannot be confirmed stays hidden. */ });
    return () => { live = false; };
  }, [owner]);

  if (!owner || (!quiz && !note)) return null;
  const ink = { color: text };
  const ready = picks[0] !== null && picks[1] !== null;

  async function submit() {
    if (!owner || !quiz || !ready || busy) return;
    setBusy(true);
    setNote("");
    try {
      const view = parseCapsule(await verifiedWalletRequest(owner, "time-capsule", {
        note_id: quiz.noteId, choices: picks,
      }));
      if (view.status === "applied") {
        setQuiz(null);
        setNote(`Nova remembered with you. +${CAPSULE_COINS} Nova Coins.`);
      } else if (view.status === "duplicate") {
        setQuiz(null);
        setNote("This capsule was already opened.");
      } else if (view.status === "incorrect") {
        setNote("Not quite. Look once more at what you wrote.");
      } else setQuiz(null);
    } catch {
      setNote("Nova could not confirm the capsule. It will wait.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ borderWidth: 1, borderColor: border, borderRadius: 12, padding: 14, gap: 10 }}>
      <Text style={{ color: accent, fontWeight: "700" }}>A note from last week</Text>
      {quiz ? quiz.prompts.map((item, index) => (
        <View key={item.prompt} style={{ gap: 6 }}>
          <Text style={ink}>{item.prompt}</Text>
          {item.choices.map((choice, choiceIndex) => {
            const selected = picks[index] === choiceIndex;
            return (
              <Pressable key={choice} accessibilityRole="button" accessibilityState={{ selected }} disabled={busy}
                onPress={() => setPicks(current => {
                  const next: [number | null, number | null] = [current[0], current[1]];
                  next[index] = choiceIndex;
                  return next;
                })}
                style={{ minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: selected ? accent : border, borderRadius: 10, paddingHorizontal: 10 }}>
                <Text style={ink}>{choice}</Text>
              </Pressable>
            );
          })}
        </View>
      )) : null}
      {quiz ? <Pressable accessibilityRole="button" disabled={!ready || busy} onPress={() => void submit()}>
        <Text style={{ color: accent, fontWeight: "700", opacity: ready && !busy ? 1 : 0.4 }}>{busy ? "Checking…" : "Remember it"}</Text>
      </Pressable> : null}
      {note ? <Text accessibilityLiveRegion="polite" style={ink}>{note}</Text> : null}
    </View>
  );
}
