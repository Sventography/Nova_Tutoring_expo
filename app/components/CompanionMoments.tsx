import React, { useEffect, useState } from "react";
import { DeviceEventEmitter, Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname } from "expo-router";
import { useCompanion } from "../context/CompanionContext";
import { useUser } from "../context/UserContext";
import { useDailyQuests } from "../context/DailyQuestsContext";
import { useLegendaryCompanions } from "../hooks/useLegendaryCompanions";
import {
  COMPANION_ACTIVITY_EVENT,
  COMPANION_STUDY_CONTEXT_EVENT,
  type CompanionActivityDetail,
  type CompanionStudyContext,
  type PracticeQuestion,
} from "../_lib/companionActivity";
import { bondActionFor, shortenAnswer } from "../_lib/companionBond";
import { buildDailyCheckIn, riddlesRemainingFromCount } from "../_lib/companionDailyCheckIn";
import { claimCompanionHint, spendCompanionHint } from "../_lib/companionServer";

function localDay() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export default function CompanionMoments() {
  const pathname = usePathname() || "";
  const { activeCompanionId, getFriendshipLevel } = useCompanion();
  const { supabaseUserId, session } = useUser() as { supabaseUserId?: string | null; session?: { user?: { id?: string; is_anonymous?: boolean } } | null };
  const quests = useDailyQuests();
  const { ownedLegendaryIds } = useLegendaryCompanions();
  const [note, setNote] = useState<string | null>(null);
  const [practice, setPractice] = useState<PracticeQuestion | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const signedIn = !!supabaseUserId && session?.user?.id === supabaseUserId && session.user.is_anonymous !== true;
  const level = getFriendshipLevel(activeCompanionId);
  const action = bondActionFor(activeCompanionId, level);

  useEffect(() => {
    let cancelled = false;
    const day = localDay();
    const owner = supabaseUserId || "guest";
    (async () => {
      const seenKey = `@nova/companion.dailyCheckIn.v1/${owner}/${day}`;
      const seen = await AsyncStorage.getItem(seenKey);
      const riddleCount = Number(await AsyncStorage.getItem(`riddles:${day}:count`) || 0);
      const expedition = await AsyncStorage.getItem(`@nova/study-expedition:completed:v1:${owner}:${day}`);
      const questsRemaining = (quests.quests || []).filter((quest) => !quest.complete).length;
      const line = buildDailyCheckIn({
        friendshipLevel: level,
        riddlesRemaining: riddlesRemainingFromCount(riddleCount),
        questsRemaining,
        expeditionOpen: !expedition,
        hintTokens: 0,
      });
      if (!cancelled && line && !seen) {
        setNote(line);
        await AsyncStorage.setItem(seenKey, "1");
      }
      if (signedIn && level >= 5) {
        const claim = await claimCompanionHint(supabaseUserId as string, "best_friend").catch(() => null);
        if (!cancelled && claim?.status === "granted") setNote((current) => current || "One hint is ready. It will not reveal an answer.");
      }
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [level, signedIn, supabaseUserId, quests.quests]);

  useEffect(() => {
    const study = DeviceEventEmitter.addListener(COMPANION_ACTIVITY_EVENT, (payload: CompanionActivityDetail) => {
      if (!action || !payload?.summary) return;
      if (payload.activity === "quiz" && payload.summary.includes("perfect") && action.id === "perfect_note") setNote(payload.summary);
      if (payload.activity === "coins_earned" && action.id === "coin_receipt") setNote(payload.summary);
      if (payload.activity === "achievements" && action.id === "achievement_note") setNote(payload.summary);
      if ((payload.activity === "island_level_up" || payload.activity === "daily_quest") && (action.id === "celebrate" || action.id === "island_note")) setNote(payload.summary);
    });
    const sub = DeviceEventEmitter.addListener(COMPANION_STUDY_CONTEXT_EVENT, (payload: CompanionStudyContext) => {
      if (!action || !payload) return;
      if (payload.type === "quiz-miss" && (action.id === "similar_question" || action.id === "comfort")) {
        setPractice(action.id === "similar_question" ? payload.practice : null);
        setChoice(null);
        setNote(action.id === "comfort" ? "That miss can stay a miss. The next choice can be careful." : action.title);
      } else if (payload.type === "ask-answer" && action.id === "shorter_answer") {
        const short = shortenAnswer(payload.text);
        if (short) setNote(short);
      } else if (payload.type === "flashcard" && action.id === "pin_card") {
        setPinned(payload.front);
        void AsyncStorage.setItem(`@nova/companion.pinnedCard.v1/${supabaseUserId || "guest"}`, payload.front);
        setNote(`Pinned: ${payload.front}`);
      } else if (payload.type === "quest-bonus" && action.id === "celebrate") {
        setNote("Daily Quest bonus. The balloons noticed.");
      } else if (payload.type === "island-level" && (action.id === "celebrate" || action.id === "island_note")) {
        setNote("The island grew. Your companion is here for it.");
      } else if (payload.type === "quiz-miss" && action.id === "perfect_note") {
        setNote(null);
      }
      if (payload.type === "quest-bonus" && signedIn && ownedLegendaryIds.length) {
        void claimCompanionHint(supabaseUserId as string, "legendary_quest").catch(() => {});
      }
    });
    return () => { study.remove(); sub.remove(); };
  }, [action, ownedLegendaryIds.length, signedIn, supabaseUserId]);

  useEffect(() => {
    if (!pathname.includes("/relax") || action?.id !== "riddle_reminder" && action?.id !== "breath") return;
    const day = localDay();
    void AsyncStorage.getItem(`riddles:${day}:count`).then((raw) => {
      const remaining = riddlesRemainingFromCount(Number(raw || 0));
      if (action?.id === "riddle_reminder" && remaining > 0) setNote(`${remaining === 1 ? "One riddle is" : "Two riddles are"} still open today.`);
      if (action?.id === "breath") setNote("One breath. Then the next thing can wait.");
    }).catch(() => {});
  }, [pathname, action]);

  async function useHint(kind: "riddle" | "quest" | "quiz") {
    if (!signedIn || !supabaseUserId || level < 5) return;
    const result = await spendCompanionHint(supabaseUserId, kind).catch(() => null);
    setNote(result?.hint || "A hint isn't available right now.");
  }

  if (!note && !practice && !pinned) return null;

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View style={styles.card}>
        {note ? <Text style={styles.text}>{note}</Text> : null}
        {pinned && pathname.includes("/flashcards") ? <Text style={styles.text}>Pinned card: {pinned}</Text> : null}
        {practice ? (
          <View>
            <Text style={styles.text}>{practice.prompt}</Text>
            {practice.choices.map((item) => (
              <Pressable key={item} accessibilityRole="button" onPress={() => setChoice(item)} style={styles.choice}>
                <Text style={styles.text}>{item}</Text>
              </Pressable>
            ))}
            {choice ? <Text style={styles.text}>{choice === practice.answer ? "That's the one. No coins for a practice question." : "Not this time. The quiz answer stays yours to find."}</Text> : null}
          </View>
        ) : null}
        {signedIn && level >= 5 ? (
          <View style={styles.row}>
            <Pressable accessibilityRole="button" onPress={() => void useHint("riddle")} style={styles.choice}><Text style={styles.text}>Riddle hint</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => void useHint("quest")} style={styles.choice}><Text style={styles.text}>Quest hint</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => void useHint("quiz")} style={styles.choice}><Text style={styles.text}>Quiz hint</Text></Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 12, right: 108, bottom: 96 },
  card: { backgroundColor: "rgba(7,16,32,0.94)", borderRadius: 14, padding: 12, gap: 8 },
  text: { color: "#e6f4ff", fontSize: 13, lineHeight: 18 },
  choice: { paddingVertical: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
