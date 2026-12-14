import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AskTranscriptMessage } from "../../app/_lib/askTranscript";
import { buildJournalCopy, type JournalScope } from "../../app/_lib/journalModel";
import {
  loadJournalLocal,
  saveJournalCopy,
  subscribeJournal,
  type JournalResult,
} from "../../app/_lib/journalStorage";
import { showToast } from "../../app/utils/toast";

const source = "ask-nova";
const prefix = source + "-";
type Status = "saved" | "review" | "saving" | "retry";

function isAnswer(item: AskTranscriptMessage) {
  return item.role === "assistant" && item.id !== "sys1" && !item.id.startsWith("intro-") &&
    !item.novaIntrusion && !item.archiveFramed && !item.archiveArtifact &&
    Boolean(item.text.trim()) && /^[A-Za-z0-9_-]{1,80}$/.test(item.id);
}

// One subscription per Ask screen, even when the list recycles its message rows.
// Keep only note IDs here. Edited notes remain saved and deletion enables re-adding.
export function useAskJournal(owner: JournalScope, enabled: boolean) {
  const [statuses, setStatuses] = useState<Map<string, Status>>(() => new Map());
  const session = useRef<{
    pending: Set<string>;
    accept: (result: JournalResult) => void;
  } | null>(null);

  useEffect(() => {
    setStatuses(new Map());
    if (!enabled) return;
    let revision = -1;
    const scope = {
      pending: new Set<string>(),
      accept(next: JournalResult) {
        if (session.current !== scope || next.revision < revision) return;
        revision = next.revision;
        setStatuses(previous => {
          const updated = new Map<string, Status>();
          previous.forEach((status, id) => {
            if (status === "saving" || status === "retry") updated.set(id, status);
          });
          for (const { id } of next.notes) {
            if (id.startsWith(prefix)) updated.set(id, "saved");
          }
          for (const { id, op } of next.reviews) {
            if (op === "save" && id.startsWith(prefix)) updated.set(id, "review");
          }
          return updated;
        });
      },
    };
    session.current = scope;
    const unsubscribe = subscribeJournal((changed, next) => {
      if (changed === owner) scope.accept(next);
    });
    // A failed read must not block a later explicit save. Storage checks again on write.
    void loadJournalLocal(owner).then(scope.accept).catch(() => undefined);
    return () => {
      session.current = null;
      unsubscribe();
    };
  }, [owner, enabled]);

  async function add(item: AskTranscriptMessage) {
    const scope = session.current;
    const id = prefix + item.id;
    if (!enabled || !scope || scope.pending.has(id)) return;
    scope.pending.add(id);
    setStatuses(previous => new Map(previous).set(id, "saving"));
    try {
      // Never copy the question, voice data or the rest of the transcript.
      const note = buildJournalCopy(source, item.id, "Ask Nova response", item.text.trim(), "Ask Nova");
      const result = await saveJournalCopy(owner, note);
      if (session.current !== scope) return;
      scope.accept(result);
      if (result.reviews.some(row => row.id === id && row.op === "save")) {
        showToast("Open My Journal to review your local copy.");
      } else if (result.notes.some(row => row.id === id)) {
        showToast(result.syncFailed || result.pending > 0
          ? "Saved on this device. Journal sync will retry."
          : owner ? "Saved to Journal" : "Saved to Journal on this device.");
      } else {
        setStatuses(previous => {
          const next = new Map(previous);
          next.delete(id);
          return next;
        });
      }
    } catch {
      if (session.current !== scope) return;
      setStatuses(previous => {
        if (previous.get(id) !== "saving") return previous;
        return new Map(previous).set(id, "retry");
      });
      showToast("Couldn’t finish saving. Check My Journal or try again.");
    } finally {
      scope.pending.delete(id);
    }
  }

  return function renderJournalAction(item: AskTranscriptMessage, dark: boolean) {
    if (!enabled || !isAnswer(item)) return null;
    const status = statuses.get(prefix + item.id);
    const saved = status === "saved";
    const busy = status === "saving";
    const disabled = saved || busy || status === "review";
    const label = saved ? "Saved to Journal" : busy ? "Saving…" : status === "review"
      ? "Review in Journal" : status === "retry" ? "Try adding again" : "Add to Journal";
    const ink = saved ? (dark ? "#86efbf" : "#105a3d") : (dark ? "#83ecff" : "#075872");
    const backgroundColor = saved ? (dark ? "#103d35" : "#dcfce7") : (dark ? "#082d41" : "#e0f7ff");
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={disabled ? undefined : "Saves only this answer in My Journal."}
        accessibilityState={{ disabled, busy }}
        accessibilityLiveRegion="polite"
        disabled={disabled}
        onPress={() => void add(item)}
        style={({ pressed }) => [
          styles.action,
          { backgroundColor, borderColor: ink, opacity: pressed ? 0.72 : 1 },
        ]}
      >
        {busy ? <ActivityIndicator size="small" color={ink} /> : (
          <Ionicons name={saved ? "checkmark-circle" : "book-outline"} size={18} color={ink} />
        )}
        <Text style={[styles.label, { color: ink }]}>{label}</Text>
      </Pressable>
    );
  };
}

const styles = StyleSheet.create({
  action: {
    minHeight: 44, maxWidth: "100%", alignSelf: "flex-start", flexDirection: "row",
    alignItems: "center", gap: 7, marginTop: 12, paddingHorizontal: 14,
    paddingVertical: 8, borderRadius: 22, borderWidth: 1,
  },
  label: { flexShrink: 1, fontSize: 15, fontWeight: "700" },
});
