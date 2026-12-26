import React, { useEffect, useRef, useState, useSyncExternalStore, Suspense } from "react";
import { AppState, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused } from "@react-navigation/native";
import { useTheme } from "../../app/context/ThemeContext";
import { LabContext } from "./LabContext";
import { openLab, type LabStore } from "./labStore";
import { labs, type Lab } from "./labs";
import { NIGHT_STUDIO_THEME as T } from "./theme";

const available = labs.filter((lab) => lab.enabled);
const groups = Array.from(new Set(available.map((lab) => lab.category)));

function Desk({ lab, db, close }: { lab: Lab; db: LabStore; close: () => void }) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState !== "background");
  const [confirm, setConfirm] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [closing, setClosing] = useState(false);
  const status = useSyncExternalStore(db.subscribe, db.status, db.status);
  const Screen = lab.screen;
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      setActive(state === "active");
      if (state !== "active") void db.flush();
    });
    const hide = () => {
      setActive(!document.hidden);
      if (document.hidden) void db.flush();
    };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", hide);
    return () => {
      sub.remove();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", hide);
      void db.flush();
    };
  }, [db]);

  async function leave() {
    if (confirm) {
      setConfirm(false);
      return;
    }
    setClosing(true);
    if (await db.flush()) close();
    else setClosing(false);
  }
  return (
    <Modal visible={focused} onRequestClose={() => void leave()} supportedOrientations={["portrait", "landscape"]}>
      <View
        style={{
          flex: 1,
          paddingTop: insets.top + 4,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          backgroundColor: T.bg,
        }}
      >
        <View style={s.bar}>
          <Pressable accessibilityRole="button" disabled={closing} onPress={() => void leave()} style={s.action}>
            <Text style={s.gold}>‹ Studios</Text>
          </Pressable>
          <Text style={{ color: T.text, flex: 1, textAlign: "center", fontWeight: "700" }}>{lab.title}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Manage local progress"
            onPress={() => setConfirm(!confirm)}
            style={s.action}
          >
            <Ionicons name="settings-outline" size={22} color={T.champagne} />
          </Pressable>
        </View>
        {status === "retry" ? (
          <Pressable accessibilityRole="button" style={s.action} onPress={() => void db.flush()}>
            <Text accessibilityRole="alert" style={s.gold}>
              Save failed. Your work is still open. Tap to retry.
            </Text>
          </Pressable>
        ) : null}
        {confirm && status === "retry" ? (
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
            <Text style={s.gold}>Unsaved changes</Text>
            <Text style={{ color: T.text }}>
              Retry the save above, or return to the studios without saving your latest changes. Previously saved
              work will stay on this device.
            </Text>
            <Pressable accessibilityRole="button" style={s.action} onPress={() => setConfirm(false)}>
              <Text style={s.gold}>Keep editing</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={s.action} onPress={() => { db.discardUnsaved(); close(); }}>
              <Text style={{ color: T.danger }}>Discard unsaved edits and exit</Text>
            </Pressable>
          </ScrollView>
        ) : confirm ? (
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
            <Text style={s.gold}>Saved on this device</Text>
            <Text style={{ color: T.text }}>
              Clear all drafts, scores and lesson progress for {lab.title} on this device? This cannot be undone.
              Your Journal and other studios stay intact.
            </Text>
            <Pressable accessibilityRole="button" style={s.action} onPress={() => setConfirm(false)}>
              <Text style={s.gold}>Keep my work</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={s.action}
              onPress={async () => {
                if (await db.reset()) {
                  setEpoch((e) => e + 1);
                  setConfirm(false);
                }
              }}
            >
              <Text style={{ color: T.danger }}>Clear this studio</Text>
            </Pressable>
          </ScrollView>
        ) : (active || lab.id === "painting") && focused && !closing ? (
          // The system photo picker can background the app before returning its result.
          <View style={{ flex: 1, opacity: active ? 1 : 0 }}>
            <LabContext.Provider value={db}>
              <Suspense fallback={<Text style={s.gold}>Opening {lab.title}…</Text>}>
                <Screen key={epoch} />
              </Suspense>
            </LabContext.Provider>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

export function LabShelf({ owner }: { owner: string | null }) {
  const { tokens: t } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState<{ lab: Lab; db: LabStore } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [recent, setRecent] = useState<Lab | null>(null);
  const lock = useRef(false);
  useEffect(() => {
    let live = true;
    if (!open)
      void Promise.all(
        available.map(async (lab) => {
          const db = await openLab(owner, lab.id);
          return { lab, time: Number(db.read("touched")) || 0 };
        }),
      )
        .then((rows) => {
          if (live) setRecent(rows.filter((row) => row.time).sort((a, b) => b.time - a.time)[0]?.lab ?? null);
        })
        .catch(() => {
          if (live) setRecent(null);
        });
    return () => {
      live = false;
    };
  }, [owner, open]);
  async function enter(lab: Lab) {
    if (lock.current || !lab.enabled) return;
    lock.current = true;
    setError(false);
    setLoading(true);
    try {
      const db = await openLab(owner, lab.id);
      db.put("touched", Date.now());
      setOpen({ lab, db });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      lock.current = false;
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={[s.tile, { backgroundColor: t.card, borderColor: t.border }]}
      >
        <Ionicons name="layers-outline" size={27} color={t.accent} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[s.title, { color: t.text }]}>Interactive studios</Text>
          <Text style={{ color: t.cardText }}>{available.length} free studios · Practice at your pace</Text>
        </View>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} color={t.text} size={20} />
      </Pressable>
      {recent && (
        <Pressable
          accessibilityRole="button"
          disabled={loading}
          style={s.action}
          onPress={() => void enter(recent)}
        >
          <Text style={{ color: t.accent, fontWeight: "700" }}>Continue {recent.title} →</Text>
        </Pressable>
      )}
      {(expanded || recent) && (
        <Text style={{ color: t.cardText }}>
          {owner
            ? "Your progress and drafts save on this device."
            : "Guest drafts and scores are visible to anyone using Guest on this device."}{" "}
          Use studio settings to clear them.
        </Text>
      )}
      {error && (
        <Text accessibilityRole="alert" style={{ color: t.text }}>
          Couldn’t open this save. Tap the studio to retry.
        </Text>
      )}
      {expanded &&
        groups.map((group) => (
          <View key={group} style={{ gap: 10 }}>
            <Text accessibilityRole="header" style={[s.title, { color: t.text }]}>
              {group}
            </Text>
            {available
              .filter((l) => l.category === group)
              .map((lab) => (
                <Pressable
                  key={lab.id}
                  disabled={loading}
                  accessibilityRole="button"
                  onPress={() => void enter(lab)}
                  style={({ pressed }) => [
                    s.tile,
                    { backgroundColor: t.card, borderColor: pressed ? t.accent : t.border },
                  ]}
                >
                  <Ionicons name={lab.icon} size={25} color={t.accent} />
                  <View style={{ flex: 1, gap: 5 }}>
                    <Text style={{ color: t.text, fontWeight: "700", fontSize: 17 }}>{lab.title}</Text>
                    <Text style={{ color: t.cardText, lineHeight: 21 }}>{lab.summary}</Text>
                    <Text style={{ color: t.accent }}>{lab.lessons} lessons →</Text>
                  </View>
                </Pressable>
              ))}
          </View>
        ))}
      {open && <Desk {...open} close={() => setOpen(null)} />}
    </View>
  );
}
const s = StyleSheet.create({
  tile: { flexDirection: "row", gap: 14, alignItems: "center", borderRadius: 20, padding: 16, borderWidth: 1 },
  title: { fontSize: 20, fontWeight: "800" },
  action: { minHeight: 48, minWidth: 48, paddingHorizontal: 12, justifyContent: "center", alignItems: "center" },
  bar: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: T.hairline },
  gold: { fontWeight: "700", color: T.champagne, fontSize: 16 },
});
