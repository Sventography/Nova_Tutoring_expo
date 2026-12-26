import { useField } from "../../LabContext";
import React, { useMemo, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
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
  runPractice, MAX_SOURCE,
  starterProgram,
  type CodingLanguage,
  type ChallengeVerdict,
  type LanguageDraftMap,
  type RunResult,
} from "./codingLabEngine";
import {
  CODING_LAB_LESSONS,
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

export default function CodingLabStudio() {
  const generation = React.useRef(0);
  const [running, setRunning] = useState(false);
  const [backups,setBackups] = useField<Record<string,string>>("backups",{});
  React.useEffect(() => () => { generation.current++; }, []);
  function cancel() { generation.current++; setRunning(false); }
  const [lessonId, setLessonId] = useField("lessonId", CODING_LAB_LESSONS[0].id);
  const [language, setLanguage] = useField<CodingLanguage>("language", "python");
  const [drafts, setDrafts] = useField<LanguageDraftMap>("drafts", () => emptyLanguageDrafts());
  const [source, setSource] = useField("source", starterProgram("python"));
  const [editorMode, setEditorMode] = useField<"edit" | "preview">("editorMode", "edit");
  const [languageOpen, setLanguageOpen] = useField("languageOpen", false);
  const [challengeOpen, setChallengeOpen] = useField("challengeOpen", false);
  const [hintOpen, setHintOpen] = useField("hintOpen", false);
  const [run, setRun] = useState<RunResult | null>(null);
  const [challengeId, setChallengeId] = useField<string | null>("challengeId", firstChallengeId("python"));
  const [checkNote, setCheckNote] = useField("checkNote", "");
  const [verdict, setVerdict] = useField<ChallengeVerdict | null>("verdict", null);
  const [score, setScore] = useField("score", emptyScore());

  const lesson = CODING_LAB_LESSONS.find((item) => item.id === lessonId) ?? CODING_LAB_LESSONS[0];
  const nextId = nextCodingScienceLessonId(CODING_LAB_LESSONS, lesson.id);
  const challenges = useMemo(() => challengesFor(language), [language]);
  const highlighted = useMemo(() => highlightSource(source, language), [source, language]);
  const challenge = challenges.find((item) => item.id === challengeId) ?? null;
  const errorLine = verdict?.highlightLines[0] ?? run?.error?.line ?? null;

  function persist(nextSource: string, nextLanguage = language) {
    cancel();
    setVerdict(null); setRun(null); setCheckNote("");
    setSource(nextSource);
    setDrafts((current) => rememberLanguageDraft(current, nextLanguage, nextSource));
  }

  function switchLanguage(next: CodingLanguage) {
    cancel();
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
    cancel();
    setBackups(prev => ({...prev,[language]:source}));
    const starter = challenge?.starter ?? starterProgram(language);
    const next = resetLanguageDraft(drafts, language, starter);
    setDrafts(next.drafts);
    setSource(next.source);
    setRun(null);
    setVerdict(null);
    setCheckNote("");
  }

  async function start(check: boolean) {
    const token = ++generation.current;
    setRunning(true);
    const result = await runPractice(language, source, () => token !== generation.current);
    if (!result || token !== generation.current) return;
    setRunning(false);
    setRun(result);
    setCheckNote("");
    setVerdict(null);
    if (!check) return;
    if (!challenge) { setCheckNote(challengeRequiredMessage()); return; }
    const next = evaluateCodingChallenge(challenge.id,source,score,result);
    setVerdict(next);
    setScore(current => applyScore(current,next,challenge.id));
  }

  const practice = (
    <View style={{ gap: 12 }}>
      <StudioHeading>Multi-Language Coding Lab</StudioHeading>
      <StudioMuted>Practice a limited subset of each language. Programs use local examples only. HTML and CSS produce text previews. Up to 4,096 characters, 512 per line and 4,000 steps.</StudioMuted>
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
                setBackups(prev => ({...prev,[language]:source}));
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
          {backups[language] !== undefined && <GoldButton title="Restore previous draft" onPress={() => {
            setBackups(prev => ({...prev,[language]:source}));
            persist(backups[language]);
          }}/>}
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
              maxLength={MAX_SOURCE} value={source}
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
          {running ? <GoldButton title="Cancel run" onPress={cancel}/> : <>
            <GoldButton title="Run" onPress={() => void start(false)} />
            <GoldButton title="Check my answer" onPress={() => void start(true)} />
          </>}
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
      <LessonFlowShell
        key={lesson.id}
        onLeavePractice={cancel}
        title={lesson.title}
        takeaways={lesson.takeaways}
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
