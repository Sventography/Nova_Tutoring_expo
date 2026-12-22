import React, { useMemo, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import {
  CODING_LANGUAGES,
  applyScore,
  challengesFor,
  coachAdvice,
  emptyScore,
  evaluateCodingChallenge,
  highlightSource,
  languageLabel,
  runCode,
  starterProgram,
  type CodingLanguage,
  type ChallengeVerdict,
  type RunResult,
} from "./codingLabEngine";
import { ChipRow, GoldButton, StudioCard, StudioHeading, StudioMuted, studioStyles as s } from "./studioUi";
import { NIGHT_STUDIO_TOKENS as T } from "./tokens";

const SPAN_COLOR = {
  plain: T.ivory,
  keyword: T.goldHighlight,
  string: T.success,
  number: T.danger,
  comment: T.secondary,
  punct: T.gold,
} as const;

export default function CodingLabStudio({
  onBack,
  backLabel = "Back to studios",
}: {
  onBack?: () => void;
  backLabel?: string;
}) {
  const [language, setLanguage] = useState<CodingLanguage>("python");
  const [source, setSource] = useState(starterProgram("python"));
  const [run, setRun] = useState<RunResult | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<ChallengeVerdict | null>(null);
  const [score, setScore] = useState(emptyScore());
  const challenges = useMemo(() => challengesFor(language), [language]);
  const highlighted = useMemo(() => highlightSource(source, language), [source, language]);
  const errorLine = verdict?.highlightLines[0] ?? run?.error?.line ?? null;

  function switchLanguage(next: CodingLanguage) {
    setLanguage(next);
    setSource(starterProgram(next));
    setRun(null);
    setVerdict(null);
    setChallengeId(null);
  }

  function runPrint() {
    const result = runCode(language, source);
    setRun(result);
    setVerdict(null);
  }

  function checkChallenge() {
    if (!challengeId) return;
    const next = evaluateCodingChallenge(challengeId, source, score);
    setVerdict(next);
    setRun(next.run);
    setScore(applyScore(score, next, challengeId));
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      {onBack ? <GoldButton title={backLabel} onPress={onBack} /> : null}
      <StudioHeading>Multi-Language Coding Lab</StudioHeading>
      <StudioMuted>
        Write real starter code, press Run / Print, and read the console. Challenges award points and a streak. Wrong answers highlight the offending line in plain English.
      </StudioMuted>
      <ChipRow>
        {CODING_LANGUAGES.map((item) => (
          <GoldButton key={item} title={languageLabel(item)} selected={item === language} onPress={() => switchLanguage(item)} />
        ))}
      </ChipRow>
      <StudioCard>
        <Text style={s.gold}>
          Points {score.points} · Streak {score.streak} · Best {score.bestStreak}
        </Text>
        <Text style={s.subhead}>Editor</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View>
            {highlighted.map((line) => (
              <Text key={line.line} style={{ color: errorLine === line.line ? T.goldHighlight : T.secondary, fontFamily: "monospace", lineHeight: 20 }}>
                {String(line.line).padStart(2, " ")}
              </Text>
            ))}
          </View>
          <TextInput
            accessibilityLabel={`${languageLabel(language)} code editor`}
            multiline
            value={source}
            onChangeText={setSource}
            autoCapitalize="none"
            autoCorrect={false}
            style={[s.input, { flex: 1, minHeight: 180, fontFamily: "monospace", textAlignVertical: "top" }]}
          />
        </View>
        <Text style={s.muted}>Syntax highlight</Text>
        {highlighted.map((line) => (
          <View key={`hl-${line.line}`} style={errorLine === line.line ? s.highlightLine : undefined}>
            <Text style={{ fontFamily: "monospace", lineHeight: 20 }}>
              {line.spans.map((span, index) => (
                <Text key={index} style={{ color: SPAN_COLOR[span.kind] }}>
                  {span.text}
                </Text>
              ))}
            </Text>
          </View>
        ))}
        <ChipRow>
          <GoldButton title="Run / Print" onPress={runPrint} />
          <GoldButton title="Check challenge" onPress={checkChallenge} disabled={!challengeId} />
        </ChipRow>
      </StudioCard>
      <StudioCard>
        <Text style={s.subhead}>Console / Live Output</Text>
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {run ? (run.ok ? run.output || "(no output)" : run.error?.message) : "Press Run / Print to execute the editor."}
        </Text>
        {run?.preview && run.language !== "html" && run.language !== "css" ? null : run?.preview ? (
          <Text style={s.muted}>Preview{"\n"}{run.preview}</Text>
        ) : null}
        {run?.error ? (
          <Text style={s.danger}>
            Line {run.error.line}: {run.error.explanation}
          </Text>
        ) : null}
        {verdict ? (
          <View style={{ gap: 6 }}>
            <Text style={verdict.passed ? s.success : s.danger}>
              {verdict.passed ? `Passed · +${verdict.pointsAwarded} points` : "Not yet"}
            </Text>
            <Text style={s.body}>{verdict.explanation}</Text>
            {!verdict.passed ? (
              <Text style={s.gold}>Highlighted line: {verdict.highlightLines.join(", ")}</Text>
            ) : null}
          </View>
        ) : null}
      </StudioCard>
      <StudioCard>
        <Text style={s.subhead}>Guided exercises & debugging</Text>
        <StudioMuted>These continue Discover Coding Basics: read the error, change one thing, run again.</StudioMuted>
        {challenges.map((item) => (
          <GoldButton
            key={item.id}
            title={`${item.track === "debug" ? "Debug" : "Guide"} · ${item.title}`}
            selected={challengeId === item.id}
            onPress={() => {
              setChallengeId(item.id);
              setSource(item.starter);
              setRun(null);
              setVerdict(null);
            }}
          />
        ))}
        {challengeId ? <Text style={s.body}>{challenges.find((item) => item.id === challengeId)?.prompt}</Text> : null}
      </StudioCard>
      <StudioCard>
        <Text style={s.subhead}>AI Pair-Programming Coach</Text>
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {coachAdvice(language, source, verdict ?? run)}
        </Text>
      </StudioCard>
    </ScrollView>
  );
}
