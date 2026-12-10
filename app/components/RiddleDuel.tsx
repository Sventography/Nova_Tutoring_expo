import React, { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { recordPractice } from "../../features/parentCorner/activityStore";
import {
  DUEL_ROUNDS,
  DUEL_SECONDS,
  duelSummary,
  judgeDuel,
  pickDuelRiddles,
  riddleMatches,
  scoreRounds,
  type DuelResult,
  type DuelSide,
  type RoundScore,
} from "../../features/riddles/duel";
import { saveDuel } from "../../features/riddles/duelStore";

type Phase = "choose" | "pass" | "ask" | "result";

export default function RiddleDuel({ owner, onExit, text, muted, accent, border }: {
  owner: string | null;
  onExit: () => void;
  text: string;
  muted: string;
  accent: string;
  border: string;
}) {
  const riddles = useMemo(() => pickDuelRiddles(Date.now() % 100000), []);
  const [opponent, setOpponent] = useState<DuelSide>("friend");
  const [phase, setPhase] = useState<Phase>("choose");
  const [player, setPlayer] = useState<0 | 1>(0);
  const [round, setRound] = useState(0);
  const [guess, setGuess] = useState("");
  const [started, setStarted] = useState(0);
  const [scores, setScores] = useState<[RoundScore[], RoundScore[]]>([[], []]);
  const [result, setResult] = useState<DuelResult | null>(null);
  const ink = { color: text };
  const name = player === 0 ? "You" : opponent === "parent" ? "Parent" : "Friend";

  function begin(side: DuelSide) {
    setOpponent(side);
    setPlayer(0);
    setRound(0);
    setScores([[], []]);
    setPhase("pass");
  }

  function handOff() {
    setGuess("");
    setStarted(Date.now());
    setPhase("ask");
  }

  async function finish(nextScores: [RoundScore[], RoundScore[]]) {
    const you = scoreRounds(nextScores[0]);
    const them = scoreRounds(nextScores[1]);
    const winner = judgeDuel(you, them, opponent);
    const played: DuelResult = {
      opponent, you, them, winner,
      playedAt: new Date().toISOString(),
      durationSeconds: Math.min(7200, Math.round(nextScores.flat().reduce((sum, row) => sum + row.millis, 0) / 1000)),
    };
    setResult(played);
    setPhase("result");
    if (owner) {
      await saveDuel(owner, played);
      void recordPractice(owner, { kind: "riddle", topic: "Pass-and-play duel", outcome: "completed", durationSeconds: played.durationSeconds });
    }
  }

  function answer(timedOut = false) {
    const millis = timedOut ? DUEL_SECONDS * 1000 : Math.min(DUEL_SECONDS * 1000, Date.now() - started);
    const correct = !timedOut && millis < DUEL_SECONDS * 1000 && riddleMatches(guess, riddles[round].a);
    const row: RoundScore = { correct, millis };
    const next: [RoundScore[], RoundScore[]] = [[...scores[0]], [...scores[1]]];
    next[player] = [...next[player], row];
    setScores(next);
    setGuess("");
    if (round + 1 < DUEL_ROUNDS) {
      setRound(round + 1);
      setStarted(Date.now());
      return;
    }
    if (player === 0) {
      setPlayer(1);
      setRound(0);
      setPhase("pass");
      return;
    }
    void finish(next);
  }

  return (
    <View style={{ gap: 12 }}>
      <Pressable accessibilityRole="button" onPress={onExit}><Text style={{ color: accent, fontWeight: "700" }}>Back to today’s riddles</Text></Pressable>
      {phase === "choose" ? (
        <View style={{ gap: 8 }}>
          <Text style={ink}>Pass the device. Three timed riddles each. No coins, just the duel.</Text>
          <Pressable accessibilityRole="button" onPress={() => begin("friend")} style={{ minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: border, borderRadius: 10, paddingHorizontal: 12 }}>
            <Text style={ink}>Duel a friend</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => begin("parent")} style={{ minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: border, borderRadius: 10, paddingHorizontal: 12 }}>
            <Text style={ink}>Duel a parent</Text>
          </Pressable>
        </View>
      ) : null}
      {phase === "pass" ? (
        <View style={{ gap: 8 }}>
          <Text style={ink}>Pass the device to {name}. The other player looks away.</Text>
          <Pressable accessibilityRole="button" onPress={handOff}><Text style={{ color: accent, fontWeight: "700" }}>{name} is ready</Text></Pressable>
        </View>
      ) : null}
      {phase === "ask" ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: muted }}>{name} · {round + 1} of {DUEL_ROUNDS} · {DUEL_SECONDS} seconds</Text>
          <Text style={ink}>{riddles[round].q}</Text>
          <TextInput accessibilityLabel="Duel answer" value={guess} onChangeText={setGuess} onSubmitEditing={() => answer(false)}
            placeholder="Your answer" placeholderTextColor={muted} autoCapitalize="none" autoCorrect={false}
            style={{ borderWidth: 1, borderColor: border, borderRadius: 10, color: text, padding: 10, minHeight: 44 }} />
          <Pressable accessibilityRole="button" onPress={() => answer(false)}><Text style={{ color: accent, fontWeight: "700" }}>Submit</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => answer(true)}><Text style={{ color: muted }}>Time is up</Text></Pressable>
        </View>
      ) : null}
      {phase === "result" && result ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityLiveRegion="polite" style={ink}>{duelSummary(result)}</Text>
          <Text style={{ color: muted }}>You {result.you.points} · {opponent === "parent" ? "Parent" : "Friend"} {result.them.points}</Text>
        </View>
      ) : null}
    </View>
  );
}
