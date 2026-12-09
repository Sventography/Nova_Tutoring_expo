import "react-native-get-random-values";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { useTheme } from "./context/ThemeContext";
import { useUser } from "./context/UserContext";
import { supabase } from "./lib/supabase";
import { parentCornerPinKey } from "../features/parentCorner/activity";
import {
  createPinRecord,
  parsePinRecord,
  pinGate,
  pinMatches,
  reconcilePin,
  resetPinAllowed,
  type PinRecord,
  type RemotePinView,
} from "../features/parentCorner/pin";
import { formatDuration, formatWeekRange, type WeeklySummary } from "../features/parentCorner/summary";
import { loadWeeklySummary } from "./parentCorner/loadWeeklySummary";
import { duelSummary, type DuelResult } from "../features/riddles/duel";
import { readDuels } from "../features/riddles/duelStore";

async function readLocalPin(accountId: string): Promise<PinRecord | null> {
  const raw = await AsyncStorage.getItem(parentCornerPinKey(accountId));
  if (!raw) return null;
  try { return parsePinRecord(JSON.parse(raw), accountId); } catch { return null; }
}

async function writeLocalPin(record: PinRecord | null) {
  if (!record) return;
  await AsyncStorage.setItem(parentCornerPinKey(record.accountId), JSON.stringify(record));
}

async function fetchRemotePin(accountId: string): Promise<RemotePinView> {
  const { data, error } = await supabase
    .from("parent_corner_pins")
    .select("user_id,pin_hash,pin_salt,pin_iterations,updated_at")
    .eq("user_id", accountId)
    .maybeSingle();
  if (error) return { status: "unavailable" };
  if (!data) return { status: "missing" };
  const record = parsePinRecord({
    accountId: data.user_id,
    pinHash: data.pin_hash,
    pinSalt: data.pin_salt,
    pinIterations: data.pin_iterations,
    updatedAt: data.updated_at,
    synced: true,
  }, accountId);
  return record ? { status: "present", record } : { status: "unavailable" };
}

async function saveRemotePin(record: PinRecord): Promise<boolean> {
  const { error } = await supabase.from("parent_corner_pins").upsert({
    user_id: record.accountId,
    pin_hash: record.pinHash,
    pin_salt: record.pinSalt,
    pin_iterations: record.pinIterations,
    updated_at: record.updatedAt,
  });
  return !error;
}

async function clearRemotePin(accountId: string): Promise<boolean> {
  const { error } = await supabase.from("parent_corner_pins").delete().eq("user_id", accountId);
  return !error;
}

export default function ParentCornerScreen() {
  const router = useRouter();
  const { tokens } = useTheme();
  const { ready, session } = useUser();
  const accountId = session?.user?.id ?? null;
  const email = session?.user?.email ?? "";
  const [record, setRecord] = useState<PinRecord | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<WeeklySummary | null>(null);
  const [duels, setDuels] = useState<DuelResult[]>([]);
  const [summaryError, setSummaryError] = useState("");

  useEffect(() => {
    let live = true;
    setUnlocked(false);
    setLoaded(false);
    setSummary(null);
    if (!accountId) {
      setRecord(null);
      setLoaded(true);
      return () => { live = false; };
    }
    (async () => {
      const local = await readLocalPin(accountId).catch(() => null);
      const remote = await fetchRemotePin(accountId).catch(() => ({ status: "unavailable" } as RemotePinView));
      if (!live) return;
      const next = reconcilePin(local, remote);
      if (next.upload && next.record) {
        const saved = await saveRemotePin(next.record);
        if (saved) next.record.synced = true;
      }
      if (next.record) await writeLocalPin(next.record);
      else if (local) await AsyncStorage.removeItem(parentCornerPinKey(accountId));
      if (!live) return;
      setRecord(next.record);
      setLoaded(true);
    })().catch(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, [accountId]);

  const loadSummary = useCallback(async () => {
    if (!accountId) return;
    setSummaryError("");
    try {
      setSummary(await loadWeeklySummary(accountId));
      setDuels(await readDuels(accountId));
    } catch {
      setSummaryError("Weekly progress could not be read on this device.");
    }
  }, [accountId]);

  useEffect(() => {
    if (unlocked && accountId) void loadSummary();
  }, [unlocked, accountId, loadSummary]);

  async function onCreatePin() {
    if (!accountId || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const created = createPinRecord(accountId, pin.trim(), confirm.trim());
      const saved = await saveRemotePin(created);
      created.synced = saved;
      await writeLocalPin(created);
      setRecord(created);
      setPin("");
      setConfirm("");
      setUnlocked(true);
      if (!saved) setMessage("PIN saved on this device. It will sync with this account when the connection is available.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save that PIN.");
    } finally {
      setBusy(false);
    }
  }

  function onUnlock() {
    if (!record) return;
    if (!pinMatches(record, pin.trim())) {
      setMessage("That PIN does not match.");
      setPin("");
      return;
    }
    setMessage("");
    setPin("");
    setUnlocked(true);
  }

  async function onReset() {
    if (!accountId || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      const passwordAccepted = !error && data.user?.id === accountId;
      const decision = resetPinAllowed({ accountId, signedInAccountId: accountId, passwordAccepted });
      if (decision.ok === false) {
        const detail = String(error?.message || "").toLowerCase();
        const offline = detail.includes("fetch") || detail.includes("network") || detail.includes("failed");
        setMessage(decision.reason === "password" && !offline
          ? "That account password does not match."
          : "Sign in to this account before resetting the PIN.");
        if (offline) setMessage("Could not reach the account service. Try again.");
        return;
      }
      const remote = await fetchRemotePin(accountId);
      if (remote.status === "unavailable" || (remote.status === "present" && !(await clearRemotePin(accountId)))) {
        setMessage("Could not reset the PIN on this account yet. Check the connection and try again.");
        return;
      }
      await AsyncStorage.removeItem(parentCornerPinKey(accountId));
      setRecord(null);
      setUnlocked(false);
      setResetOpen(false);
      setPassword("");
      setPin("");
      setConfirm("");
      setMessage("PIN reset. Set a new one for this account.");
    } finally {
      setBusy(false);
    }
  }

  const gate = pinGate(accountId, record, unlocked);
  const ink = { color: tokens.text };
  const card = [S.card, { borderColor: tokens.border, backgroundColor: tokens.card }];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: tokens.bg || tokens.gradient?.[0] || "#000" }} contentContainerStyle={S.page}>
      <Pressable onPress={() => router.push("/account")} style={S.back}>
        <Text style={{ color: tokens.accent, fontWeight: "700" }}>Account</Text>
      </Pressable>
      <Text style={[S.title, { color: tokens.accent }]}>Parent Corner</Text>
      <Text style={[S.lead, ink]}>Weekly progress for this account. A PIN keeps it private on a shared device.</Text>

      {!ready || !loaded ? <ActivityIndicator color={tokens.accent} style={{ marginTop: 24 }} /> : null}

      {ready && loaded && gate === "signed_out" ? (
        <View style={card}>
          <Text style={[S.body, ink]}>Sign in to view weekly progress for your account.</Text>
          <Pressable style={[S.button, { borderColor: tokens.accent }]} onPress={() => router.push("/account")}>
            <Text style={[S.buttonText, ink]}>Sign in</Text>
          </Pressable>
        </View>
      ) : null}

      {ready && loaded && gate === "setup" ? (
        <View style={card}>
          <Text style={[S.section, ink]}>Set a PIN</Text>
          <Text style={[S.body, { color: tokens.cardText }]}>Choose 4 to 6 digits. You will enter them to open this summary.</Text>
          <TextInput value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="PIN" placeholderTextColor={tokens.cardText} style={[S.input, { color: tokens.text, borderColor: tokens.border }]} />
          <TextInput value={confirm} onChangeText={setConfirm} keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="Confirm PIN" placeholderTextColor={tokens.cardText} style={[S.input, { color: tokens.text, borderColor: tokens.border }]} />
          <Pressable style={[S.button, { borderColor: tokens.accent }]} onPress={onCreatePin} disabled={busy}>
            <Text style={[S.buttonText, ink]}>{busy ? "Saving…" : "Save PIN"}</Text>
          </Pressable>
        </View>
      ) : null}

      {ready && loaded && gate === "locked" ? (
        <View style={card}>
          <Text style={[S.section, ink]}>Enter PIN</Text>
          <TextInput value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="PIN" placeholderTextColor={tokens.cardText} style={[S.input, { color: tokens.text, borderColor: tokens.border }]} />
          <Pressable style={[S.button, { borderColor: tokens.accent }]} onPress={onUnlock}>
            <Text style={[S.buttonText, ink]}>Unlock</Text>
          </Pressable>
          <Pressable onPress={() => { setResetOpen(open => !open); setMessage(""); }}>
            <Text style={[S.link, { color: tokens.accent }]}>Forgot PIN? Reset it with your account password.</Text>
          </Pressable>
          {resetOpen ? (
            <View>
              <Text style={[S.body, { color: tokens.cardText }]}>This reset stays with the signed-in account. It checks the account password, then clears the PIN.</Text>
              <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Account password" placeholderTextColor={tokens.cardText} style={[S.input, { color: tokens.text, borderColor: tokens.border }]} autoCapitalize="none" />
              <Pressable style={[S.button, { borderColor: tokens.accent }]} onPress={onReset} disabled={busy}>
                <Text style={[S.buttonText, ink]}>{busy ? "Checking…" : "Reset PIN"}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {message ? <Text style={[S.message, ink]}>{message}</Text> : null}

      {ready && loaded && gate === "unlocked" && !summary && !summaryError ? <ActivityIndicator color={tokens.accent} /> : null}
      {ready && loaded && gate === "unlocked" && summary ? <SummaryCard summary={summary} /> : null}
      {ready && loaded && gate === "unlocked" && duels.length > 0 ? (
        <View style={card}>
          <Text style={[S.section, ink]}>Riddle duels</Text>
          {duels.slice(0, 6).map(duel => (
            <Text key={duel.playedAt + duel.opponent} style={[S.body, ink]}>
              {duelSummary(duel)}
            </Text>
          ))}
        </View>
      ) : null}
      {ready && loaded && gate === "unlocked" && summaryError ? <Text style={[S.body, ink]}>{summaryError}</Text> : null}
    </ScrollView>
  );

  function SummaryCard({ summary: week }: { summary: WeeklySummary }) {
    return (
      <View>
        <Text style={[S.section, ink]}>{formatWeekRange(week)}</Text>
        <View style={card}>
          <Text style={[S.kicker, { color: tokens.cardText }]}>Time spent</Text>
          <Text style={[S.stat, ink]}>{formatDuration(week.totalDurationSeconds)}</Text>
        </View>
        <View style={card}>
          <Text style={[S.kicker, { color: tokens.cardText }]}>Streak</Text>
          <Text style={[S.stat, ink]}>{week.streak.current} {week.streak.current === 1 ? "day" : "days"}</Text>
          <Text style={[S.body, { color: tokens.cardText }]}>
            {week.streak.daysThisWeek} {week.streak.daysThisWeek === 1 ? "day" : "days"} this week
            {week.streak.best ? ` · best ${week.streak.best}` : ""}
          </Text>
        </View>
        <View style={card}>
          <Text style={[S.section, ink]}>Practiced</Text>
          {week.practiced.length === 0 ? <Text style={[S.body, { color: tokens.cardText }]}>Nothing recorded for this week yet.</Text> : null}
          {week.practiced.map(row => (
            <View key={row.kind} style={S.row}>
              <View style={{ flex: 1 }}>
                <Text style={[S.rowTitle, ink]}>{row.label}</Text>
                {row.topics.length ? <Text style={[S.body, { color: tokens.cardText }]}>{row.topics.join(", ")}</Text> : null}
              </View>
              <Text style={[S.body, ink]}>{row.sessions} · {formatDuration(row.durationSeconds)}</Text>
            </View>
          ))}
        </View>
        <View style={card}>
          <Text style={[S.section, ink]}>Needs another look</Text>
          {week.quizAverage !== null ? <Text style={[S.body, { color: tokens.cardText }]}>Quiz average this week: {week.quizAverage}%</Text> : null}
          {week.struggled.length === 0 ? <Text style={[S.body, { color: tokens.cardText }]}>No missed topics recorded this week.</Text> : null}
          {week.struggled.map(item => (
            <View key={`${item.topic}:${item.question ?? ""}`} style={S.row}>
              <View style={{ flex: 1 }}>
                <Text style={[S.rowTitle, ink]}>{item.topic}</Text>
                {item.question ? <Text style={[S.body, { color: tokens.cardText }]}>{item.question}</Text> : null}
              </View>
              <Text style={[S.body, ink]}>{item.misses}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  }
}

const S = StyleSheet.create({
  page: { padding: 20, paddingBottom: 48, gap: 12 },
  back: { alignSelf: "flex-start", paddingVertical: 4 },
  title: { fontSize: 28, fontWeight: "800" },
  lead: { fontSize: 16, lineHeight: 22 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  section: { fontSize: 18, fontWeight: "800" },
  body: { fontSize: 15, lineHeight: 21 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 18 },
  button: { borderWidth: 1.5, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  buttonText: { fontWeight: "800" },
  link: { fontWeight: "700", lineHeight: 20 },
  message: { fontSize: 15, lineHeight: 21 },
  kicker: { fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.4 },
  stat: { fontSize: 28, fontWeight: "800" },
  row: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  rowTitle: { fontSize: 16, fontWeight: "700" },
});
