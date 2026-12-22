import React, { useMemo, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import type { SubscriptionTier } from "../types";
import {
  CODING_LANGUAGES,
  applyScore,
  challengeChipLabel,
  challengeRequiredMessage,
  challengesFor,
  coachAdvice,
  emptyLanguageDrafts,
  emptyScore,
  evaluateCodingChallenge,
  firstChallengeId,
  highlightSource,
  languageDraftOrStarter,
  languageLabel,
  rememberLanguageDraft,
  resetLanguageDraft,
  runCode,
  starterProgram,
  type CodingLanguage,
  type ChallengeVerdict,
  type LanguageDraftMap,
  type RunResult,
} from "./codingLabEngine";
import {
  CODING_LAB_LESSONS,
  codingScienceLessonVideo,
  nextCodingScienceLessonId,
} from "./codingScienceLessons";
import { ChipRow, Dropdown, GoldButton, StudioCard, StudioHeading, StudioMuted, studioStyles as s } from "./studioUi";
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
  hideBack = false,
  subscriptionTier: _subscriptionTier = "standard",
}: {
  onBack?: () => void;
  backLabel?: string;
  hideBack?: boolean;
  subscriptionTier?: SubscriptionTier;
}) {
  const [lessonId, setLessonId] = useState(CODING_LAB_LESSONS[0].id);
  const [language, setLanguage] = useState<CodingLanguage>("python");
  const [drafts, setDrafts] = useState<LanguageDraftMap>(() => emptyLanguageDrafts());
  const [source, setSource] = useState(starterProgram("python"));
  const [editorMode, setEditorMode] = useState<"edit" | "preview">("edit");
  const [languageOpen, setLanguageOpen] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [run, setRun] = useState<RunResult | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(firstChallengeId("python"));
  const [checkNote, setCheckNote] = useState("");
  const [verdict, setVerdict] = useState<ChallengeVerdict | null>(null);
  const [score, setScore] = useState(emptyScore());

  const lesson = CODING_LAB_LESSONS.find((item) => item.id === lessonId) ?? CODING_LAB_LESSONS[0];
  const video = codingScienceLessonVideo("coding-lab", lesson.id);
  const nextId = nextCodingScienceLessonId(CODING_LAB_LESSONS, lesson.id);
  const challenges = useMemo(() => challengesFor(language), [language]);
  const highlighted = useMemo(() => highlightSource(source, language), [source, language]);
  const challenge = challenges.find((item) => item.id === challengeId) ?? null;
  const errorLine = verdict?.highlightLines[0] ?? run?.error?.line ?? null;

  function persist(nextSource: string, nextLanguage = language) {
    setSource(nextSource);
    setDrafts((current) => rememberLanguageDraft(current, nextLanguage, nextSource));
  }

  function switchLanguage(next: CodingLanguage) {
    const saved = rememberLanguageDraft(drafts, language, source);
    const restored = languageDraftOrStarter(saved, next);
    setDrafts(saved);
    setLanguage(next);
    setSource(restored);
    setRun(null);
    setVerdict(null);
    setCheckNote("");
    setHintOpen(false);
    setChallengeId(firstChallengeId(next));
    setLanguageOpen(false);
  }

  function resetStarter() {
    const starter = challenge?.starter ?? starterProgram(language);
    const next = resetLanguageDraft(drafts, language, starter);
    setDrafts(next.drafts);
    setSource(next.source);
    setRun(null);
    setVerdict(null);
    setCheckNote("");
  }

  function runPrint() {
    const result = runCode(language, source);
    setRun(result);
    setVerdict(null);
    setCheckNote("");
  }

  function checkChallenge() {
    const activeId = challengeId ?? firstChallengeId(language);
    if (!activeId) {
      setCheckNote(challengeRequiredMessage());
      return;
    }
    if (!challengeId) setChallengeId(activeId);
    const next = evaluateCodingChallenge(activeId, source, score);
    setVerdict(next);
    setRun(next.run);
    setScore(applyScore(score, next, activeId));
    setCheckNote("");
  }

  const practice = (
    <View style={{ gap: 12 }}>
      <StudioHeading>Multi-Language Coding Lab</StudioHeading>
      <StudioMuted>Write code, tap Run to see what it does, and try challenges to earn points.</StudioMuted>
      <Dropdown
        label={`Language: ${languageLabel(language)} ▾`}
        open={languageOpen}
        onToggle={() => setLanguageOpen((value) => !value)}
      >
        <ChipRow>
          {CODING_LANGUAGES.map((item) => (
            <GoldButton
              key={item}
              title={languageLabel(item)}
              selected={item === language}
              onPress={() => switchLanguage(item)}
            />
          ))}
        </ChipRow>
      </Dropdown>
      <StudioCard>
        <Text style={s.gold}>
          Points {score.points} · Streak {score.streak} · Best {score.bestStreak}
        </Text>
        <Dropdown
          label={`Challenge: ${challenge ? challengeChipLabel(challenge) : "Pick one"} ▾`}
          open={challengeOpen}
          onToggle={() => setChallengeOpen((value) => !value)}
        >
          {challenges.map((item) => (
            <GoldButton
              key={item.id}
              title={challengeChipLabel(item)}
              selected={challengeId === item.id}
              onPress={() => {
                setChallengeId(item.id);
                persist(item.starter);
                setRun(null);
                setVerdict(null);
                setCheckNote("");
                setHintOpen(false);
                setChallengeOpen(false);
              }}
            />
          ))}
        </Dropdown>
        {challenge ? <Text style={s.body}>{challenge.prompt}</Text> : <Text style={s.muted}>{challengeRequiredMessage()}</Text>}
        {challenge ? (
          <GoldButton title={hintOpen ? "Hide hint" : "Show hint"} onPress={() => setHintOpen((value) => !value)} />
        ) : null}
        {hintOpen && challenge ? <Text style={s.gold}>{challenge.hint}</Text> : null}
        <ChipRow>
          <GoldButton title="Edit" selected={editorMode === "edit"} onPress={() => setEditorMode("edit")} />
          <GoldButton title="Color preview" selected={editorMode === "preview"} onPress={() => setEditorMode("preview")} />
          <GoldButton title="Reset starter" onPress={resetStarter} />
        </ChipRow>
        {editorMode === "edit" ? (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View>
              {highlighted.map((line) => (
                <Text
                  key={line.line}
                  style={{
                    color: errorLine === line.line ? T.goldHighlight : T.secondary,
                    fontFamily: "monospace",
                    lineHeight: 20,
                  }}
                >
                  {String(line.line).padStart(2, " ")}
                </Text>
              ))}
            </View>
            <TextInput
              accessibilityLabel={`${languageLabel(language)} code editor`}
              multiline
              value={source}
              onChangeText={(value) => persist(value)}
              autoCapitalize="none"
              autoCorrect={false}
              style={[s.input, { flex: 1, minHeight: 180, fontFamily: "monospace", textAlignVertical: "top" }]}
            />
          </View>
        ) : (
          highlighted.map((line) => (
            <View key={`hl-${line.line}`} style={errorLine === line.line ? s.highlightLine : undefined}>
              <Text style={{ fontFamily: "monospace", lineHeight: 20 }}>
                {line.spans.map((span, index) => (
                  <Text key={index} style={{ color: SPAN_COLOR[span.kind] }}>
                    {span.text}
                  </Text>
                ))}
              </Text>
            </View>
          ))
        )}
        <ChipRow>
          <GoldButton title="Run" onPress={runPrint} />
          <GoldButton title="Check my answer" onPress={checkChallenge} />
        </ChipRow>
        {checkNote ? <Text style={s.gold}>{checkNote}</Text> : null}
      </StudioCard>
      <StudioCard>
        <Text style={s.subhead}>Output</Text>
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {run
            ? run.ok
              ? run.output || "Your code ran, but didn't print anything."
              : run.error?.message
            : "Tap Run to see your code's output."}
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
            {!verdict.passed ? <Text style={s.gold}>Highlighted line: {verdict.highlightLines.join(", ")}</Text> : null}
          </View>
        ) : null}
      </StudioCard>
      <StudioCard>
        <Text style={s.subhead}>Coding Coach</Text>
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {coachAdvice(language, source, verdict ?? run)}
        </Text>
      </StudioCard>
    </View>
  );

  return (
    <View style={s.screen}>
      {hideBack || !onBack ? null : <GoldButton title={backLabel} onPress={onBack} />}
      <LessonFlowShell
        key={lesson.id}
        title={lesson.title}
        takeaways={lesson.takeaways}
        videoUrl={video.videoUrl}
        posterLabel={video.entry?.posterLabel}
        captions={video.entry?.captions}
        storyboard={video.entry?.storyboard}
        missionPrompt={lesson.missionPrompt}
        reviewQuestions={lesson.reviewQuestions}
        watchAccessory={
          <ChipRow>
            {CODING_LAB_LESSONS.map((item) => (
              <GoldButton key={item.id} title={item.title} selected={item.id === lesson.id} onPress={() => setLessonId(item.id)} />
            ))}
          </ChipRow>
        }
        onNextLesson={nextId ? () => setLessonId(nextId) : undefined}
        renderPractice={() => practice}
      />
    </View>
  );
}
