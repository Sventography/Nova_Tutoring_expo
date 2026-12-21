import "react-native-get-random-values";
import React, { memo, useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACK_TAP_TARGET, topSafePadding } from "./_lib/screenChrome";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { useTheme } from "./context/ThemeContext";
import { useUser } from "./context/UserContext";
import { supabase, verifyAccountPassword } from "./lib/supabase";
import { parentCornerPinKey } from "../features/parentCorner/activity";
import {
  createPinRecordAsync,
  parsePinRecord,
  pinGate,
  reconcilePin,
  resetPinAllowed,
  verifyPinAsync,
  type PinRecord,
  type RemotePinView,
} from "../features/parentCorner/pin";
import { formatDuration, formatWeekRange, type WeeklySummary } from "../features/parentCorner/summary";
import { loadWeeklySummary } from "./parentCorner/loadWeeklySummary";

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

async function insertRemotePin(record: PinRecord): Promise<boolean> {
  const { error } = await supabase.from("parent_corner_pins").insert({
    user_id: record.accountId,
    pin_hash: record.pinHash,
    pin_salt: record.pinSalt,
    pin_iterations: record.pinIterations,
    updated_at: record.updatedAt,
  });
  return !error;
}

async function clearRemotePin(record: PinRecord): Promise<boolean> {
  const { data, error } = await supabase.from("parent_corner_pins").delete()
    .eq("user_id", record.accountId).eq("pin_salt", record.pinSalt).select("user_id");
  return !error && data?.length === 1;
}

export default function ParentCornerScreen() {
  const { session } = useUser();
  const owner = session?.user?.is_anonymous ? "guest" : session?.user?.id ?? "guest";
  return <ParentGate key={owner} />;
}

const SummaryCard = memo(function SummaryCard({
  summary: week,
  ink,
  card,
  muted,
}: {
  summary: WeeklySummary;
  ink: { color: string };
  card: object[];
  muted: string;
}) {
  return (
    <View>
      <Text style={[S.section, ink]}>{formatWeekRange(week)}</Text>
      <View style={card}>
        <Text style={[S.kicker, { color: muted }]}>Time spent</Text>
        <Text style={[S.stat, ink]}>{formatDuration(week.totalDurationSeconds)}</Text>
      </View>
      <View style={card}>
        <Text style={[S.kicker, { color: muted }]}>Streak</Text>
        <Text style={[S.stat, ink]}>{week.streak.current} {week.streak.current === 1 ? "day" : "days"}</Text>
        <Text style={[S.body, { color: muted }]}>
          {week.streak.daysThisWeek} {week.streak.daysThisWeek === 1 ? "day" : "days"} this week
          {week.streak.best ? ` · best ${week.streak.best}` : ""}
        </Text>
      </View>
      <View style={card}>
        <Text style={[S.section, ink]}>Practiced</Text>
        {week.practiced.length === 0 ? <Text style={[S.body, { color: muted }]}>Nothing recorded for this week yet.</Text> : null}
        {week.practiced.map(row => (
          <View key={row.kind} style={S.row}>
            <View style={{ flex: 1 }}>
              <Text style={[S.rowTitle, ink]}>{row.label}</Text>
              {row.topics.length ? <Text style={[S.body, { color: muted }]}>{row.topics.join(", ")}</Text> : null}
            </View>
            <Text style={[S.body, ink]}>{row.sessions} · {formatDuration(row.durationSeconds)}</Text>
          </View>
        ))}
      </View>
      <View style={card}>
        <Text style={[S.section, ink]}>Needs another look</Text>
        {week.quizAverage !== null ? <Text style={[S.body, { color: muted }]}>Quiz average this week: {week.quizAverage}%</Text> : null}
        {week.struggled.length === 0 ? <Text style={[S.body, { color: muted }]}>No missed topics recorded this week.</Text> : null}
        {week.struggled.map(item => (
          <View key={`${item.topic}:${item.question ?? ""}`} style={S.row}>
            <View style={{ flex: 1 }}>
              <Text style={[S.rowTitle, ink]}>{item.topic}</Text>
              {item.question ? <Text style={[S.body, { color: muted }]}>{item.question}</Text> : null}
            </View>
            <Text style={[S.body, ink]}>{item.misses}</Text>
          </View>
        ))}
      </View>
    </View>
  );
});

function ParentGate() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tokens } = useTheme();
  const { ready, session } = useUser();
  const accountId = session?.user?.is_anonymous ? null : session?.user?.id ?? null;
  const email = session?.user?.email ?? "";
  const [record, setRecord] = useState<PinRecord | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [attempt, retryCheck] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<WeeklySummary | null>(null);
  const [summaryError, setSummaryError] = useState("");

  useEffect(() => {
    let live = true;
    setUnlocked(false);
    setPassword(""); setPin(""); setConfirm(""); setRecord(null);
    setLoaded(false);
    setMessage("");
    setResetOpen(false);
    setCheckFailed(false);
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
      if (!local && remote.status === "unavailable") throw Error("PIN status unavailable");
      const next = reconcilePin(local, remote);
      if (next.upload && next.record) {
        // Migrate a legacy device-only PIN without ever replacing a concurrent setup.
        if (!await insertRemotePin(next.record)) throw Error("Check your PIN again.");
        next.record.synced = true;
      }
      if (next.record) await writeLocalPin(next.record).catch(() => undefined);
      else if (local) await AsyncStorage.removeItem(parentCornerPinKey(accountId));
      if (!live) return;
      setRecord(next.record);
      setLoaded(true);
    })().catch(() => { if (live) { setCheckFailed(true); setLoaded(true); } });
    return () => { live = false; };
  }, [accountId, attempt]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", state => {
      if (state === "background") {
        setPassword(""); setPin(""); setConfirm(""); setUnlocked(false);
        setSummary(null); setResetOpen(false); retryCheck(n => n + 1);
      }
    });
    return () => listener.remove();
  }, []);

  const loadSummary = useCallback(async () => {
    if (!accountId) return;
    setSummaryError("");
    try {
      setSummary(await loadWeeklySummary(accountId));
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
      if (!email || !password) throw new Error("Enter the account password to set up Parent Corner.");
      const created = await createPinRecordAsync(accountId, pin.trim(), confirm.trim());
      const { data, error } = await verifyAccountPassword(email, password);
      setPassword("");
      if (error || data.user?.id !== accountId) throw new Error("Could not verify this account. Check the password and connection.");
      const remote = await fetchRemotePin(accountId);
      if (remote.status === "present") {
        setRecord(remote.record);
        setPin(""); setConfirm("");
        setMessage("A PIN already exists for this account. Enter it or choose Forgot PIN.");
        return;
      }
      if (remote.status !== "missing") throw new Error("Connect to check for an existing PIN before setup.");
      if (!await insertRemotePin(created)) {
        retryCheck(n => n + 1);
        return;
      }
      created.synced = true;
      await writeLocalPin(created).catch(() => undefined);
      setRecord(created);
      setPin("");
      setConfirm("");
      setUnlocked(AppState.currentState !== "background");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save that PIN.");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  async function onUnlock() {
    if (!record || busy || resetOpen) return;
    setBusy(true);
    setMessage("");
    try {
      if (!(await verifyPinAsync(record, pin.trim()))) {
        setMessage("That PIN does not match.");
        setPin("");
        return;
      }
      setPin("");
      setUnlocked(true);
    } finally {
      setBusy(false);
    }
  }

  async function onReset() {
    if (!accountId || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await verifyAccountPassword(email, password);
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
      if (remote.status === "unavailable" || (remote.status === "present" && (!record || record.pinSalt !== remote.record.pinSalt || !(await clearRemotePin(remote.record))))) {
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
    } catch {
      setMessage("Could not confirm the reset. Reopen Parent Corner to check your PIN.");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  const gate = pinGate(accountId, record, unlocked);
  const ink = { color: tokens.text };
  const card = [S.card, { borderColor: tokens.border, backgroundColor: tokens.card }];

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: tokens.bg || tokens.gradient?.[0] || "#000", paddingTop: topSafePadding(insets.top, 12) }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
    >
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/account"))}
      style={S.back}
      hitSlop={8}
    >
      <Text style={{ color: tokens.accent, fontWeight: "800", fontSize: 17 }}>‹ Back</Text>
    </Pressable>
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={S.page}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      nestedScrollEnabled
    >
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

      {ready && loaded && checkFailed ? (
        <View style={card}>
          <Text style={[S.body, ink]}>We couldn’t check whether you have a PIN. Connect and try again.</Text>
          <Pressable accessibilityRole="button" style={[S.button, { borderColor: tokens.accent }]} onPress={() => retryCheck(n => n + 1)}>
            <Text style={[S.buttonText, ink]}>Check PIN again</Text>
          </Pressable>
        </View>
      ) : null}

      {ready && loaded && !checkFailed && gate === "setup" ? (
        <View style={card}>
          <Text style={[S.section, ink]}>Create your Parent Corner PIN</Text>
          <Text style={[S.body, ink]}>{email ? "Parents, enter your account password and choose a private PIN. Type the PIN twice to confirm." : "Sign in with an email and password to set up Parent Corner."}</Text>
          <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Account password" placeholderTextColor={tokens.cardText} style={[S.input, { color: tokens.text, borderColor: tokens.border }]} autoCapitalize="none" editable={!busy} />
          <Text style={[S.body, { color: tokens.cardText }]}>Choose 4 to 6 digits. You will enter them to open this summary.</Text>
          <TextInput value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="PIN" placeholderTextColor={tokens.cardText} style={[S.input, { color: tokens.text, borderColor: tokens.border }]} editable={!busy} />
          <TextInput value={confirm} onChangeText={setConfirm} keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="Confirm PIN" placeholderTextColor={tokens.cardText} style={[S.input, { color: tokens.text, borderColor: tokens.border }]} editable={!busy} />
          <Pressable style={[S.button, { borderColor: tokens.accent, opacity: busy ? 0.7 : 1 }]} onPress={() => void onCreatePin()} disabled={busy || !email}>
            {busy ? <ActivityIndicator color={tokens.accent} /> : <Text style={[S.buttonText, ink]}>Save PIN</Text>}
          </Pressable>
        </View>
      ) : null}

      {ready && loaded && gate === "locked" ? (
        <View style={card}>
          {!resetOpen && <>
          <Text style={[S.section, ink]}>Enter PIN</Text>
          <Text style={[S.body, ink]}>This account already has a PIN. If you don’t remember creating it, use Forgot PIN below.</Text>
          <TextInput value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="PIN" placeholderTextColor={tokens.cardText} style={[S.input, { color: tokens.text, borderColor: tokens.border }]} editable={!busy} />
          <Pressable style={[S.button, { borderColor: tokens.accent, opacity: busy ? 0.7 : 1 }]} onPress={() => void onUnlock()} disabled={busy}>
            {busy ? <ActivityIndicator color={tokens.accent} /> : <Text style={[S.buttonText, ink]}>Unlock</Text>}
          </Pressable>
          </>}
          <Pressable disabled={busy} onPress={() => { setResetOpen(open => !open); setMessage(""); setPassword(""); setPin(""); }}>
            <Text style={[S.link, { color: tokens.accent }]}>{resetOpen ? "Back to Enter PIN" : "Forgot PIN? Reset it with your account password."}</Text>
          </Pressable>
          {resetOpen ? (
            <View>
              <Text style={[S.body, { color: tokens.cardText }]}>This reset stays with the signed-in account. It checks the account password, then clears the PIN.</Text>
              <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Account password" placeholderTextColor={tokens.cardText} style={[S.input, { color: tokens.text, borderColor: tokens.border }]} autoCapitalize="none" editable={!busy} />
              <Pressable style={[S.button, { borderColor: tokens.accent }]} onPress={onReset} disabled={busy}>
                <Text style={[S.buttonText, ink]}>{busy ? "Checking…" : "Reset PIN"}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {message ? <Text style={[S.message, ink]}>{message}</Text> : null}

      {ready && loaded && gate === "unlocked" && !summary && !summaryError ? <ActivityIndicator color={tokens.accent} /> : null}
      {ready && loaded && gate === "unlocked" && summary ? <SummaryCard summary={summary} ink={ink} card={card} muted={tokens.cardText} /> : null}
      {ready && loaded && gate === "unlocked" && summaryError ? <Text style={[S.body, ink]}>{summaryError}</Text> : null}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const S = StyleSheet.create({
  page: { padding: 20, paddingBottom: 48, gap: 12, flexGrow: 1 },
  back: { alignSelf: "flex-start", minHeight: BACK_TAP_TARGET, justifyContent: "center", paddingHorizontal: 20 },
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
