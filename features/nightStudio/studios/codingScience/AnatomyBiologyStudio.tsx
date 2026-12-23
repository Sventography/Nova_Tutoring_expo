import React, { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Svg, { Circle, Ellipse, Rect, Text as SvgText } from "react-native-svg";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import type { SubscriptionTier } from "../types";
import {
  BODY_LAYERS,
  DIAGNOSTIC_CASES,
  ORGANELLES,
  biologyCoach,
  bodyHuntPrompt,
  bodyLayerLabel,
  caseSafetyNote,
  dueCards,
  emptyLeitner,
  gradeBodyHunt,
  gradeCellMatch,
  gradeRecall,
  lookupOrganelle,
  lookupStructure,
  resetLeitnerSession,
  scoreDiagnostic,
  structuresForLayer,
  cellMatchPrompt,
  type BodyLayer,
} from "./anatomyEngine";
import {
  ANATOMY_LESSONS,
  codingScienceLessonVideo,
  nextCodingScienceLessonId,
} from "./codingScienceLessons";
import { ChipRow, Collapsible, GoldButton, StudioCard, StudioHeading, StudioMuted, studioStyles as s } from "./studioUi";
import { NIGHT_STUDIO_TOKENS as T } from "./tokens";

const SECTIONS = [
  { id: "body", label: "Body" },
  { id: "cell", label: "Cell" },
  { id: "cases", label: "Mystery Cases" },
  { id: "memory", label: "Memory Quiz" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

export default function AnatomyBiologyStudio({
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
  const [lessonId, setLessonId] = useState(ANATOMY_LESSONS[0].id);
  const [section, setSection] = useState<SectionId>("body");
  const [layer, setLayer] = useState<BodyLayer>("skeletal");
  const [structureId, setStructureId] = useState("skull");
  const [organelleId, setOrganelleId] = useState("nucleus");
  const [healthOpen, setHealthOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [cellHealthOpen, setCellHealthOpen] = useState(false);
  const [cellConnectOpen, setCellConnectOpen] = useState(false);
  const [huntId, setHuntId] = useState("femur");
  const [huntNote, setHuntNote] = useState("Read the clue, then tap the matching part.");
  const [cellMatchId, setCellMatchId] = useState("mitochondria");
  const [cellMatchNote, setCellMatchNote] = useState("Pick the cell part that does the named job.");
  const [caseId, setCaseId] = useState(DIAGNOSTIC_CASES[0].id);
  const [choice, setChoice] = useState<number | null>(null);
  const [steps, setSteps] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [diagNote, setDiagNote] = useState("Read the clues, then choose. Hints stay hidden until you ask.");
  const [points, setPoints] = useState(0);
  const [solvedCases, setSolvedCases] = useState<string[]>([]);
  const [leitner, setLeitner] = useState(emptyLeitner());
  const [recallText, setRecallText] = useState("");
  const [recallNote, setRecallNote] = useState("Answer from memory, then check.");

  const lesson = ANATOMY_LESSONS.find((item) => item.id === lessonId) ?? ANATOMY_LESSONS[0];
  const video = codingScienceLessonVideo("anatomy-biology", lesson.id);
  const nextId = nextCodingScienceLessonId(ANATOMY_LESSONS, lesson.id);
  const structures = useMemo(() => structuresForLayer(layer), [layer]);
  const structure = lookupStructure(structureId) ?? structures[0];
  const organelle = lookupOrganelle(organelleId) ?? ORGANELLES[0];
  const diagnostic = DIAGNOSTIC_CASES.find((item) => item.id === caseId) ?? DIAGNOSTIC_CASES[0];
  const due = dueCards(leitner);
  const card = due[0];
  const hunt = bodyHuntPrompt(huntId);
  const cellMatch = cellMatchPrompt(cellMatchId);
  const safety = caseSafetyNote(diagnostic.id);

  function switchLayer(next: BodyLayer) {
    const list = structuresForLayer(next);
    setLayer(next);
    setStructureId(list[0]?.id ?? "skull");
    setHealthOpen(false);
    setConnectOpen(false);
  }

  function selectStructure(id: string) {
    setStructureId(id);
    setHealthOpen(false);
    setConnectOpen(false);
    if (section === "body") {
      setHuntNote(gradeBodyHunt(huntId, id).explanation);
    }
  }

  function selectOrganelle(id: string) {
    setOrganelleId(id);
    setCellHealthOpen(false);
    setCellConnectOpen(false);
    if (section === "cell") {
      setCellMatchNote(gradeCellMatch(cellMatchId, id).explanation);
    }
  }

  const practice = (
    <View style={{ gap: 12 }}>
      <StudioHeading>Anatomy & Biology Studio</StudioHeading>
      <StudioMuted>Tap a body part or cell part, then try a mystery case and a memory quiz.</StudioMuted>
      <ChipRow>
        {SECTIONS.map((item) => (
          <GoldButton key={item.id} title={item.label} selected={section === item.id} onPress={() => setSection(item.id)} />
        ))}
      </ChipRow>

      {section === "body" ? (
        <StudioCard>
          <Text style={s.subhead}>Body</Text>
          <ChipRow>
            {BODY_LAYERS.map((item) => (
              <GoldButton key={item} title={bodyLayerLabel(item)} selected={item === layer} onPress={() => switchLayer(item)} />
            ))}
          </ChipRow>
          <Svg width="100%" height={320} viewBox="0 0 100 100" accessibilityLabel={`${bodyLayerLabel(layer)} body map`}>
            <Ellipse cx={50} cy={12} rx={8} ry={9} fill={T.elevated} stroke={T.gold} strokeWidth={0.6} />
            <Rect x={42} y={22} width={16} height={28} rx={6} fill={T.elevated} stroke={T.gold} strokeWidth={0.6} />
            <Rect x={28} y={24} width={8} height={26} rx={4} fill={T.elevated} stroke={T.border} />
            <Rect x={64} y={24} width={8} height={26} rx={4} fill={T.elevated} stroke={T.border} />
            <Rect x={42} y={50} width={7} height={36} rx={3} fill={T.elevated} stroke={T.border} />
            <Rect x={51} y={50} width={7} height={36} rx={3} fill={T.elevated} stroke={T.border} />
            {structures.map((item) => (
              <React.Fragment key={item.id}>
                <Circle cx={item.x} cy={item.y} r={7} fill="transparent" onPress={() => selectStructure(item.id)} />
                <Circle
                  cx={item.x}
                  cy={item.y}
                  r={item.id === structure?.id ? 3.2 : 2.4}
                  fill={item.id === structure?.id ? T.goldHighlight : T.gold}
                />
              </React.Fragment>
            ))}
            {structure ? <SvgText x={4} y={96} fill={T.ivory} fontSize="4">{structure.name}</SvgText> : null}
          </Svg>
          <ChipRow>
            {structures.map((item) => (
              <GoldButton key={item.id} title={item.name} selected={item.id === structure?.id} onPress={() => selectStructure(item.id)} />
            ))}
          </ChipRow>
          {structure ? (
            <View style={{ gap: 6 }}>
              <Text style={s.body}>{structure.structure}</Text>
              <Text style={s.body}>Job: {structure.function}</Text>
              <Collapsible label="Health note ▾" open={healthOpen} onToggle={() => setHealthOpen((value) => !value)}>
                <Text style={s.muted}>{structure.clinical}</Text>
              </Collapsible>
              <Collapsible label="How it connects ▾" open={connectOpen} onToggle={() => setConnectOpen((value) => !value)}>
                <Text style={s.gold}>{structure.pathways}</Text>
              </Collapsible>
            </View>
          ) : null}
          <Text style={s.gold}>Body Part Hunt</Text>
          <Text style={s.body}>{hunt?.prompt}</Text>
          <Text style={s.body}>{huntNote}</Text>
          <GoldButton
            title="Next hunt"
            onPress={() => {
              const ids = structures.map((item) => item.id);
              const next = ids[(ids.indexOf(huntId) + 1) % ids.length] ?? ids[0];
              setHuntId(next);
              setHuntNote("Read the clue, then tap the matching part.");
            }}
          />
        </StudioCard>
      ) : null}

      {section === "cell" ? (
        <StudioCard>
          <Text style={s.subhead}>Cell</Text>
          <Svg width="100%" height={260} viewBox="0 0 100 100" accessibilityLabel="Cell map">
            <Ellipse cx={50} cy={50} rx={44} ry={40} fill={T.elevated} stroke={T.gold} strokeWidth={1.2} />
            <Circle cx={50} cy={48} r={14} fill="#1F1F26" stroke={T.goldHighlight} strokeWidth={0.8} />
            {ORGANELLES.map((item) => (
              <React.Fragment key={item.id}>
                <Circle cx={item.x} cy={item.y} r={7} fill="transparent" onPress={() => selectOrganelle(item.id)} />
                <Circle
                  cx={item.x}
                  cy={item.y}
                  r={item.id === organelle.id ? 3.4 : 2.5}
                  fill={item.id === organelle.id ? T.goldHighlight : T.ivory}
                />
              </React.Fragment>
            ))}
          </Svg>
          <ChipRow>
            {ORGANELLES.map((item) => (
              <GoldButton key={item.id} title={item.name} selected={item.id === organelle.id} onPress={() => selectOrganelle(item.id)} />
            ))}
          </ChipRow>
          <Text style={s.body}>{organelle.structure}</Text>
          <Text style={s.body}>Job: {organelle.function}</Text>
          <Collapsible label="Health note ▾" open={cellHealthOpen} onToggle={() => setCellHealthOpen((value) => !value)}>
            <Text style={s.muted}>{organelle.clinical}</Text>
          </Collapsible>
          <Collapsible label="How it connects ▾" open={cellConnectOpen} onToggle={() => setCellConnectOpen((value) => !value)}>
            <Text style={s.gold}>{organelle.pathways}</Text>
          </Collapsible>
          <Text style={s.gold}>Cell Match</Text>
          <Text style={s.body}>{cellMatch?.prompt}</Text>
          <Text style={s.body}>{cellMatchNote}</Text>
          <GoldButton
            title="Next match"
            onPress={() => {
              const ids = ORGANELLES.map((item) => item.id);
              const next = ids[(ids.indexOf(cellMatchId) + 1) % ids.length] ?? ids[0];
              setCellMatchId(next);
              setCellMatchNote("Pick the cell part that does the named job.");
            }}
          />
        </StudioCard>
      ) : null}

      {section === "cases" ? (
        <StudioCard>
          <Text style={s.subhead}>Mystery Cases · {points} pts</Text>
          <ChipRow>
            {DIAGNOSTIC_CASES.map((item) => (
              <GoldButton
                key={item.id}
                title={`${solvedCases.includes(item.id) ? "✓ " : ""}${item.title}`}
                selected={item.id === diagnostic.id}
                onPress={() => {
                  setCaseId(item.id);
                  setChoice(null);
                  setSteps(0);
                  setShowAnswer(false);
                  setDiagNote("Read the clues, then choose. Hints stay hidden until you ask.");
                }}
              />
            ))}
          </ChipRow>
          {safety ? <Text style={s.gold}>{safety}</Text> : null}
          {diagnostic.clues.map((clue) => (
            <Text key={clue} style={s.body}>
              • {clue}
            </Text>
          ))}
          <Text style={s.gold}>{diagnostic.question}</Text>
          {diagnostic.choices.map((label, index) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              onPress={() => {
                const graded = scoreDiagnostic(diagnostic.id, index, steps);
                setChoice(index);
                if (graded.correct) {
                  setDiagNote(graded.explanation);
                  setShowAnswer(true);
                  if (!solvedCases.includes(diagnostic.id)) {
                    setSolvedCases((ids) => (ids.includes(diagnostic.id) ? ids : [...ids, diagnostic.id]));
                    setPoints((value) => value + graded.points);
                  }
                } else {
                  setDiagNote(graded.explanation);
                }
              }}
              style={[s.button, choice === index ? s.buttonSelected : s.buttonIdle]}
            >
              <Text style={[s.buttonText, choice === index ? s.buttonTextSelected : null]}>{label}</Text>
            </Pressable>
          ))}
          <ChipRow>
            <GoldButton
              title="Show next hint"
              onPress={() => setSteps((value) => Math.min(diagnostic.reasoning.length, value + 1))}
            />
            <GoldButton
              title="Show answer"
              onPress={() => {
                setShowAnswer(true);
                setDiagNote(scoreDiagnostic(diagnostic.id, diagnostic.answer, steps).fullExplanation);
              }}
            />
          </ChipRow>
          {steps > 0 ? <Text style={s.muted}>{diagnostic.reasoning.slice(0, steps).join(" ")}</Text> : null}
          <Text accessibilityLiveRegion="polite" style={s.body}>
            {diagNote}
          </Text>
          {showAnswer && choice !== diagnostic.answer ? (
            <Text style={s.muted}>{diagnostic.choices[diagnostic.answer]}</Text>
          ) : null}
        </StudioCard>
      ) : null}

      {section === "memory" ? (
        <StudioCard>
          <Text style={s.subhead}>Memory Quiz · {leitner.xp} XP · streak {leitner.streak}</Text>
          {card ? (
            <>
              <Text style={s.body}>{card.prompt}</Text>
              <TextInput
                accessibilityLabel="Recall answer"
                value={recallText}
                onChangeText={setRecallText}
                placeholder="Type the answer"
                placeholderTextColor={T.secondary}
                style={s.input}
              />
              <ChipRow>
                <GoldButton
                  title="Check answer"
                  onPress={() => {
                    const graded = gradeRecall(leitner, card.id, recallText);
                    setLeitner(graded.state);
                    setRecallNote(graded.explanation);
                    setRecallText("");
                  }}
                />
                <GoldButton title="Show hint" onPress={() => setRecallNote(card.hint)} />
              </ChipRow>
            </>
          ) : (
            <>
              <Text style={s.body}>All done for now! Come back later to review.</Text>
              <GoldButton
                title="Practice again"
                onPress={() => {
                  setLeitner((current) => resetLeitnerSession(current));
                  setRecallNote("Answer from memory, then check.");
                }}
              />
            </>
          )}
          <Text accessibilityLiveRegion="polite" style={s.body}>
            {recallNote}
          </Text>
        </StudioCard>
      ) : null}

      <StudioCard>
        <Text style={s.subhead}>Biology Coach</Text>
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {biologyCoach(
            section === "cell"
              ? { kind: "organelle", id: organelleId }
              : section === "cases"
                ? { kind: "case", id: diagnostic.id }
                : structure
                  ? { kind: "structure", id: structure.id }
                  : { kind: "case", id: diagnostic.id },
          )}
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
            {ANATOMY_LESSONS.map((item) => (
              <GoldButton
                key={item.id}
                title={item.title}
                selected={item.id === lesson.id}
                onPress={() => {
                  setLessonId(item.id);
                  if (item.id === "body" || item.id === "cell" || item.id === "cases") setSection(item.id);
                }}
              />
            ))}
          </ChipRow>
        }
        onNextLesson={
          nextId
            ? () => {
                setLessonId(nextId);
                if (nextId === "body" || nextId === "cell" || nextId === "cases") setSection(nextId);
              }
            : undefined
        }
        renderPractice={() => practice}
      />
    </View>
  );
}
