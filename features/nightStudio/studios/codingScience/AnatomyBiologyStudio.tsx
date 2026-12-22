import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Svg, { Circle, Ellipse, Rect, Text as SvgText } from "react-native-svg";
import {
  BODY_LAYERS,
  DIAGNOSTIC_CASES,
  ORGANELLES,
  biologyCoach,
  dueCards,
  emptyLeitner,
  gradeRecall,
  lookupOrganelle,
  lookupStructure,
  scoreDiagnostic,
  structuresForLayer,
  type BodyLayer,
} from "./anatomyEngine";
import { ChipRow, GoldButton, StudioCard, StudioHeading, StudioMuted, studioStyles as s } from "./studioUi";
import { NIGHT_STUDIO_TOKENS as T } from "./tokens";

export default function AnatomyBiologyStudio({
  onBack,
  backLabel = "Back to studios",
}: {
  onBack?: () => void;
  backLabel?: string;
}) {
  const [layer, setLayer] = useState<BodyLayer>("skeletal");
  const [structureId, setStructureId] = useState("skull");
  const [organelleId, setOrganelleId] = useState("nucleus");
  const [focus, setFocus] = useState<"body" | "cell">("body");
  const [caseId, setCaseId] = useState(DIAGNOSTIC_CASES[0].id);
  const [steps, setSteps] = useState(1);
  const [diagNote, setDiagNote] = useState("Read the clues, then choose. Reasoning unlocks one step at a time.");
  const [points, setPoints] = useState(0);
  const [solvedCases, setSolvedCases] = useState<string[]>([]);
  const [leitner, setLeitner] = useState(emptyLeitner());
  const [recallText, setRecallText] = useState("");
  const [recallNote, setRecallNote] = useState("Active recall: answer from memory, then check.");
  const [coachNote, setCoachNote] = useState<string | undefined>(undefined);

  const structures = useMemo(() => structuresForLayer(layer), [layer]);
  const structure = lookupStructure(structureId) ?? structures[0];
  const organelle = lookupOrganelle(organelleId) ?? ORGANELLES[0];
  const diagnostic = DIAGNOSTIC_CASES.find((item) => item.id === caseId) ?? DIAGNOSTIC_CASES[0];
  const due = dueCards(leitner);
  const card = due[0];

  function switchLayer(next: BodyLayer) {
    const list = structuresForLayer(next);
    setLayer(next);
    setStructureId(list[0]?.id ?? "skull");
    setFocus("body");
    setCoachNote(undefined);
  }

  function selectStructure(id: string) {
    setStructureId(id);
    setFocus("body");
    setCoachNote(undefined);
  }

  function selectOrganelle(id: string) {
    setOrganelleId(id);
    setFocus("cell");
    setCoachNote(undefined);
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      {onBack ? <GoldButton title={backLabel} onPress={onBack} /> : null}
      <StudioHeading>Anatomy & Biology Studio</StudioHeading>
      <StudioMuted>Switch a body layer or a cell organelle, tap to inspect, then work a diagnostic case and a spaced quiz.</StudioMuted>

      <StudioCard>
        <Text style={s.subhead}>Layered body-system explorer</Text>
        <ChipRow>
          {BODY_LAYERS.map((item) => (
            <GoldButton key={item} title={item} selected={item === layer} onPress={() => switchLayer(item)} />
          ))}
        </ChipRow>
        <Svg width="100%" height={320} viewBox="0 0 100 100" accessibilityLabel={`${layer} body map`}>
          <Ellipse cx={50} cy={12} rx={8} ry={9} fill={T.elevated} stroke={T.gold} strokeWidth={0.6} />
          <Rect x={42} y={22} width={16} height={28} rx={6} fill={T.elevated} stroke={T.gold} strokeWidth={0.6} />
          <Rect x={28} y={24} width={8} height={26} rx={4} fill={T.elevated} stroke={T.border} />
          <Rect x={64} y={24} width={8} height={26} rx={4} fill={T.elevated} stroke={T.border} />
          <Rect x={42} y={50} width={7} height={36} rx={3} fill={T.elevated} stroke={T.border} />
          <Rect x={51} y={50} width={7} height={36} rx={3} fill={T.elevated} stroke={T.border} />
          {structures.map((item) => (
            <Circle
              key={item.id}
              cx={item.x}
              cy={item.y}
              r={item.id === structure?.id ? 3.2 : 2.4}
              fill={item.id === structure?.id ? T.goldHighlight : T.gold}
              onPress={() => selectStructure(item.id)}
            />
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
            <Text style={s.body}>Function: {structure.function}</Text>
            <Text style={s.muted}>Clinical: {structure.clinical}</Text>
            <Text style={s.gold}>Pathways: {structure.pathways}</Text>
          </View>
        ) : null}
      </StudioCard>

      <StudioCard>
        <Text style={s.subhead}>Eukaryotic cell explorer</Text>
        <Svg width="100%" height={260} viewBox="0 0 100 100" accessibilityLabel="Eukaryotic cell map">
          <Ellipse cx={50} cy={50} rx={44} ry={40} fill={T.elevated} stroke={T.gold} strokeWidth={1.2} />
          <Circle cx={50} cy={48} r={14} fill="#1F1F26" stroke={T.goldHighlight} strokeWidth={0.8} />
          {ORGANELLES.map((item) => (
            <Circle
              key={item.id}
              cx={item.x}
              cy={item.y}
              r={item.id === organelle.id && focus === "cell" ? 3.4 : 2.5}
              fill={item.id === organelle.id && focus === "cell" ? T.goldHighlight : T.ivory}
              onPress={() => selectOrganelle(item.id)}
            />
          ))}
        </Svg>
        <ChipRow>
          {ORGANELLES.map((item) => (
            <GoldButton key={item.id} title={item.name} selected={focus === "cell" && item.id === organelle.id} onPress={() => selectOrganelle(item.id)} />
          ))}
        </ChipRow>
        <Text style={s.body}>{organelle.structure}</Text>
        <Text style={s.body}>Function: {organelle.function}</Text>
        <Text style={s.muted}>Clinical: {organelle.clinical}</Text>
        <Text style={s.gold}>Pathways: {organelle.pathways}</Text>
      </StudioCard>

      <StudioCard>
        <Text style={s.subhead}>Clinical & lab diagnostic challenges · {points} pts</Text>
        <ChipRow>
          {DIAGNOSTIC_CASES.map((item) => (
            <GoldButton
              key={item.id}
              title={item.title}
              selected={item.id === diagnostic.id}
              onPress={() => {
                setCaseId(item.id);
                setSteps(1);
                setDiagNote("Read the clues, then choose. Reasoning unlocks one step at a time.");
              }}
            />
          ))}
        </ChipRow>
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
              setDiagNote(`${graded.explanation} ${graded.reasoning.join(" ")}`);
              setCoachNote(graded.explanation);
              if (graded.correct && !solvedCases.includes(diagnostic.id)) {
                setSolvedCases((ids) => (ids.includes(diagnostic.id) ? ids : [...ids, diagnostic.id]));
                setPoints((value) => value + graded.points);
              }
            }}
            style={[s.button, s.buttonIdle]}
          >
            <Text style={s.buttonText}>{label}</Text>
          </Pressable>
        ))}
        <GoldButton title="Reveal next reasoning step" onPress={() => setSteps((value) => Math.min(diagnostic.reasoning.length, value + 1))} />
        <Text style={s.muted}>{diagnostic.reasoning.slice(0, steps).join(" ")}</Text>
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {diagNote}
        </Text>
      </StudioCard>

      <StudioCard>
        <Text style={s.subhead}>Active-recall spaced quiz · {leitner.xp} XP · streak {leitner.streak}</Text>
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
                title="Check recall"
                onPress={() => {
                  const graded = gradeRecall(leitner, card.id, recallText);
                  setLeitner(graded.state);
                  setRecallNote(graded.explanation);
                  setCoachNote(graded.explanation);
                  setRecallText("");
                }}
              />
              <GoldButton title="Show hint" onPress={() => setRecallNote(card.hint)} />
            </ChipRow>
          </>
        ) : (
          <Text style={s.body}>No cards due.</Text>
        )}
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {recallNote}
        </Text>
      </StudioCard>

      <StudioCard>
        <Text style={s.subhead}>AI Biology Coach</Text>
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {biologyCoach(
            focus === "cell"
              ? { kind: "organelle", id: organelleId }
              : structure
                ? { kind: "structure", id: structure.id }
                : { kind: "case", id: diagnostic.id },
            coachNote,
          )}
        </Text>
      </StudioCard>
    </ScrollView>
  );
}
