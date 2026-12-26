import { optionOrder } from "../../v2/review";
import { BodyDiagram, CellDetail } from "./BodyDiagram";
import { useField } from "../../LabContext";
import React, { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Svg, { Circle, Ellipse, Rect, Text as SvgText } from "react-native-svg";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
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
  scoreDiagnostic,
  structuresForLayer,
  cellMatchPrompt,
  type BodyLayer,
} from "./anatomyEngine";
import {
  ANATOMY_LESSONS,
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

export default function AnatomyBiologyStudio() {
  const [lessonId, setLessonId] = useField("lessonId", ANATOMY_LESSONS[0].id);
  const [section, setSection] = useField<SectionId>("section", "body");
  const [layer, setLayer] = useField<BodyLayer>("layer", "skeletal");
  const [structureId, setStructureId] = useField("structureId", "skull");
  const [organelleId, setOrganelleId] = useField("organelleId", "nucleus");
  const [healthOpen, setHealthOpen] = useField("healthOpen", false);
  const [connectOpen, setConnectOpen] = useField("connectOpen", false);
  const [cellHealthOpen, setCellHealthOpen] = useField("cellHealthOpen", false);
  const [cellConnectOpen, setCellConnectOpen] = useField("cellConnectOpen", false);
  const [huntId, setHuntId] = useField("huntId", "femur");
  const [huntNote, setHuntNote] = useField("huntNote", "Read the clue, then tap the matching part.");
  const [cellMatchId, setCellMatchId] = useField("cellMatchId", "mitochondria");
  const [cellMatchNote, setCellMatchNote] = useField("cellMatchNote", "Pick the cell part that does the named job.");
  const [caseId, setCaseId] = useField("caseId", DIAGNOSTIC_CASES[0].id);
  const [round, setRound] = useField("round", 0);
  const [choice, setChoice] = useField<number | null>("choice", null);
  const [steps, setSteps] = useField("steps", 0);
  const [showAnswer, setShowAnswer] = useField("showAnswer", false);
  const [diagNote, setDiagNote] = useField("diagNote", "Read the clues, then choose. Hints stay hidden until you ask.");
  const [awards, setAwards] = useField<Record<string, number>>("awards", {});
  const points = Object.values(awards).reduce((a,b) => a+b,0);
  const solvedCases = Object.keys(awards);
  const [leitner, setLeitner] = useField("leitner", emptyLeitner());
  const [recallText, setRecallText] = useState("");
  const [recallNote, setRecallNote] = useState("Answer from memory, then check.");

  const lesson = ANATOMY_LESSONS.find((item) => item.id === lessonId) ?? ANATOMY_LESSONS[0];
  const nextId = nextCodingScienceLessonId(ANATOMY_LESSONS, lesson.id);
  const structures = useMemo(() => structuresForLayer(layer), [layer]);
  const structure = lookupStructure(structureId) ?? structures[0];
  const organelle = lookupOrganelle(organelleId) ?? ORGANELLES[0];
  const diagnostic = DIAGNOSTIC_CASES.find((item) => item.id === caseId) ?? DIAGNOSTIC_CASES[0];
  const [now, setNow] = useState(Date.now);
  React.useEffect(() => {
    if (section !== "memory") return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [section]);
  const due = dueCards(leitner, now);
  const card = due[0];
  const hunt = bodyHuntPrompt(huntId);
  const cellMatch = cellMatchPrompt(cellMatchId);
  const safety = caseSafetyNote(diagnostic.id);

  function switchLayer(next: BodyLayer) {
    const list = structuresForLayer(next);
    setLayer(next);
    setHuntId(list[0].id);
    setHuntNote("Read the clue and find the structure.");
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
      <StudioMuted>Explore simplified diagrams and fictional cases for learning. These exercises cannot diagnose symptoms.</StudioMuted>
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
            <BodyDiagram layer={layer}/>
            {structures.map((item) => (
              <React.Fragment key={item.id}>
                <Circle cx={item.x} cy={item.y} r={3.6} fill="transparent" onPress={() => selectStructure(item.id)} />
                <Circle
                  cx={item.x}
                  cy={item.y}
                  pointerEvents="none" r={item.id === structure?.id ? 3.2 : 2.4}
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
            <CellDetail/>
            {ORGANELLES.map((item) => (
              <React.Fragment key={item.id}>
                <Circle cx={item.x} cy={item.y} r={3.6} fill="transparent" onPress={() => selectOrganelle(item.id)} />
                <Circle
                  cx={item.x}
                  cy={item.y}
                  pointerEvents="none" r={item.id === organelle.id ? 3.4 : 2.5}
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
                  setRound(previous => previous + 1);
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
          {optionOrder({id:diagnostic.id, options:diagnostic.choices}, round).map(index => (
            <Pressable
              key={index}
              accessibilityRole="button"
              accessibilityState={{selected: choice === index}}
              onPress={() => {
                const graded = scoreDiagnostic(diagnostic.id, index, steps);
                setChoice(index);
                if (graded.correct) {
                  setDiagNote(graded.explanation);
                  setShowAnswer(true);
                  if (!showAnswer && !solvedCases.includes(diagnostic.id)) {
                    setAwards(prev => prev[diagnostic.id] ? prev : {...prev, [diagnostic.id]: graded.points});
                  }
                } else {
                  setDiagNote(graded.explanation);
                }
              }}
              style={[s.button, choice === index ? s.buttonSelected : s.buttonIdle]}
            >
              <Text style={[s.buttonText, choice === index ? s.buttonTextSelected : null]}>{diagnostic.choices[index]}</Text>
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
                maxLength={120} accessibilityLabel="Recall answer"
                value={recallText}
                onChangeText={setRecallText}
                placeholder="Type the answer"
                placeholderTextColor={T.secondary}
                style={s.input}
              />
              <ChipRow>
                <GoldButton
                  title="Check answer"
                  disabled={!recallText.trim()}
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
              <Text style={s.muted}>Next review · {new Date(Math.min(...Object.values(leitner.nextReviewAt))).toLocaleString()}</Text>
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
      <LessonFlowShell
        key={lesson.id}
        title={lesson.title}
        takeaways={lesson.takeaways}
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
