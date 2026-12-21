import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import {
  BEAT_FRAMEWORKS,
  beatsFor,
  buildCraftFeedbackPrompt,
  characterArcScore,
  craftSuggestions,
  dialogueToActionRatio,
  estimateRuntime,
  formatScreenplay,
  lineByLineFeedback,
  moveBeat,
  pacingBalance,
  type Beat,
  type BeatFrameworkId,
  type CharacterArc,
  type ScreenplayElement,
} from "./writingEngine";
import { requestStudioCritique } from "./critiqueClient";
import { Card, ChipRow, GoldButton, Meter, StudioText } from "./studioUi";
import { VISUAL_ARTS_THEME as T } from "./theme";

const TABS = [
  { id: "beats", label: "Beat Sheet" },
  { id: "page", label: "Screenplay" },
  { id: "arc", label: "Character Arc" },
];

const ELEMENTS: Array<{ id: ScreenplayElement; label: string }> = [
  { id: "slugline", label: "Slugline" },
  { id: "action", label: "Action" },
  { id: "character", label: "Character" },
  { id: "parenthetical", label: "Parenthetical" },
  { id: "dialogue", label: "Dialogue" },
  { id: "transition", label: "Transition" },
];

const SAMPLE = `INT. NIGHT STUDIO - NIGHT
Mara sets a wet canvas against the gold rail.
MARA
(quiet)
The light is wrong again.
She turns the easel toward the window.`;

export default function ScreenwritingStudio({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState("beats");
  const [framework, setFramework] = useState<BeatFrameworkId>("threeAct");
  const [beats, setBeats] = useState<Beat[]>(() => beatsFor("threeAct"));
  const [draft, setDraft] = useState(SAMPLE);
  const [element, setElement] = useState<ScreenplayElement>("action");
  const [line, setLine] = useState("");
  const [arc, setArc] = useState<CharacterArc>({
    name: "Mara",
    want: "Finish the commission before dawn",
    need: "Admit the painting is about her brother",
    flaw: "She hides behind technique",
    ghost: "The night the studio flooded and she saved the brushes, not the sketches",
    start: "Guarded, performing competence",
    end: "Shows the unfinished portrait and asks for help",
  });
  const [craft, setCraft] = useState("");

  const pacing = pacingBalance(beats);
  const formatted = useMemo(() => formatScreenplay(draft), [draft]);
  const runtime = estimateRuntime(formatted);
  const ratio = dialogueToActionRatio(formatted);
  const tips = craftSuggestions(formatted);
  const lines = lineByLineFeedback(formatted);
  const arcScore = characterArcScore(arc);

  function chooseFramework(id: string) {
    const next = id as BeatFrameworkId;
    setFramework(next);
    setBeats(beatsFor(next));
  }

  function appendLine() {
    if (!line.trim()) return;
    const prefix =
      element === "slugline"
        ? line
        : element === "character"
          ? line
          : element === "parenthetical"
            ? line
            : element === "transition"
              ? line
              : line;
    setDraft((prev) => `${prev.trim()}\n${prefix}`);
    setLine("");
  }

  async function runCraft() {
    const local = [...tips, ...arcScore.notes].join(" ");
    const result = await requestStudioCritique({
      prompt: buildCraftFeedbackPrompt(draft, arc),
      localBody: local,
    });
    setCraft(result.body);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <GoldButton label="Back to Visual Arts" onPress={onBack} />
      <StudioText title>Screenwriting & Creative Writing Studio</StudioText>
      <StudioText muted>
        Move beats until the pace holds, format a page the way a reader expects, then test whether the character actually changes.
      </StudioText>
      <ChipRow options={TABS} value={tab} onChange={setTab} />

      {tab === "beats" ? (
        <Card>
          <StudioText gold>Interactive Scene & Beat-Sheet Builder</StudioText>
          <ChipRow
            options={Object.entries(BEAT_FRAMEWORKS).map(([id, value]) => ({ id, label: value.name }))}
            value={framework}
            onChange={chooseFramework}
          />
          <Meter
            label="Pacing balance"
            value={pacing.score}
            hint={`Act weights ${pacing.actWeights.map((n) => n.toFixed(1)).join(" / ")}`}
          />
          {pacing.notes.map((note) => (
            <StudioText key={note} muted>
              {note}
            </StudioText>
          ))}
          {beats.map((beat, index) => (
            <View key={beat.id} style={styles.beat}>
              <StudioText gold>
                {index + 1}. {beat.name} · Act {beat.act}
              </StudioText>
              <StudioText muted>{beat.prompt}</StudioText>
              <View style={styles.row}>
                <GoldButton
                  label="Up"
                  disabled={index === 0}
                  onPress={() => setBeats((prev) => moveBeat(prev, index, index - 1))}
                />
                <GoldButton
                  label="Down"
                  disabled={index === beats.length - 1}
                  onPress={() => setBeats((prev) => moveBeat(prev, index, index + 1))}
                />
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      {tab === "page" ? (
        <Card>
          <StudioText gold>Screenplay Formatter & Pacing / Dialogue Coach</StudioText>
          <StudioText muted>
            Industry elements: slugline, action, character, parenthetical, dialogue, transition. About one page per minute.
          </StudioText>
          <ChipRow options={ELEMENTS} value={element} onChange={(id) => setElement(id as ScreenplayElement)} />
          <TextInput
            value={line}
            onChangeText={setLine}
            placeholder={element === "slugline" ? "INT. STUDIO - NIGHT" : "Write the next element"}
            placeholderTextColor={T.muted}
            style={styles.input}
          />
          <GoldButton label="Add formatted element" onPress={appendLine} />
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            placeholderTextColor={T.muted}
            style={[styles.input, styles.area]}
            accessibilityLabel="Screenplay draft"
          />
          <StudioText gold>{runtime.label}</StudioText>
          <Meter
            label="Dialogue share"
            value={Math.round(ratio.ratio * 100)}
            hint={ratio.note}
          />
          {tips.map((tip) => (
            <StudioText key={tip}>{tip}</StudioText>
          ))}
          <StudioText gold>Formatted page</StudioText>
          {formatted.map((item, index) => (
            <StudioText
              key={`${item.formatted}-${index}`}
              style={
                item.element === "character" || item.element === "dialogue" || item.element === "parenthetical"
                  ? styles.centered
                  : undefined
              }
              muted={item.element === "parenthetical"}
              gold={item.element === "slugline" || item.element === "transition"}
            >
              {item.formatted}
            </StudioText>
          ))}
        </Card>
      ) : null}

      {tab === "arc" ? (
        <Card>
          <StudioText gold>Character-Arc Workshop</StudioText>
          {(
            [
              ["name", "Name"],
              ["want", "Want"],
              ["need", "Need"],
              ["flaw", "Fatal flaw"],
              ["ghost", "Ghost / backstory"],
              ["start", "Start state"],
              ["end", "End state"],
            ] as const
          ).map(([key, label]) => (
            <View key={key} style={{ gap: 4 }}>
              <StudioText muted>{label}</StudioText>
              <TextInput
                value={arc[key]}
                onChangeText={(value) => setArc((prev) => ({ ...prev, [key]: value }))}
                placeholderTextColor={T.muted}
                style={styles.input}
              />
            </View>
          ))}
          <Meter label="Arc completeness" value={arcScore.score} />
          {arcScore.notes.map((note) => (
            <StudioText key={note}>{note}</StudioText>
          ))}
          <StudioText gold>Line-by-line craft feedback</StudioText>
          {lines.map((item) => (
            <View key={`${item.index}-${item.text}`} style={styles.beat}>
              <StudioText muted>
                {item.element}: {item.text}
              </StudioText>
              {item.notes.map((note) => (
                <StudioText key={note}>{note}</StudioText>
              ))}
            </View>
          ))}
          <GoldButton label="Ask for craft notes" onPress={() => void runCraft()} />
          {craft ? <StudioText>{craft}</StudioText> : null}
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: T.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  beat: { gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: T.border },
  row: { flexDirection: "row", gap: 8 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    color: T.text,
    paddingHorizontal: 12,
    backgroundColor: T.bg,
  },
  area: { minHeight: 160, paddingVertical: 10, textAlignVertical: "top" },
  centered: { textAlign: "center" },
});
