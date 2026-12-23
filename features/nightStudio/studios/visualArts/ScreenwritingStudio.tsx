import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import type { SubscriptionTier } from "../types";
import {
  BEAT_FRAMEWORKS,
  SCREENPLAY_ELEMENT_HINTS,
  SCREENPLAY_ELEMENT_LABELS,
  actBalanceShares,
  beatOrderIsCorrect,
  buildCraftFeedbackPrompt,
  characterArcScore,
  craftSuggestions,
  defaultBeatOrders,
  dialogueToActionRatio,
  estimateRuntime,
  formatScreenplay,
  formatScreenplayElement,
  moveBeat,
  pacingBalance,
  rememberBeatOrder,
  resetFrameworkBeats,
  shuffledBeats,
  suggestedLineTips,
  type Beat,
  type BeatFrameworkId,
  type BeatOrderMap,
  type CharacterArc,
  type ScreenplayElement,
} from "./writingEngine";
import { critiqueMentorLabel, requestStudioCritique } from "./critiqueClient";
import { Card, ChipRow, Collapsible, GoldButton, Meter, StudioText } from "./studioUi";
import { VISUAL_ARTS_THEME as T } from "./theme";
import {
  WRITING_LESSONS,
  nextVisualArtsLessonId,
  visualArtsLessonVideo,
} from "./visualArtsLessons";

const TABS = [
  { id: "beats", label: "Beat Sheet" },
  { id: "page", label: "Screenplay" },
  { id: "arc", label: "Character Arc" },
];

const ELEMENTS: Array<{ id: ScreenplayElement; label: string }> = [
  { id: "slugline", label: SCREENPLAY_ELEMENT_LABELS.slugline },
  { id: "action", label: SCREENPLAY_ELEMENT_LABELS.action },
  { id: "character", label: SCREENPLAY_ELEMENT_LABELS.character },
  { id: "parenthetical", label: SCREENPLAY_ELEMENT_LABELS.parenthetical },
  { id: "dialogue", label: SCREENPLAY_ELEMENT_LABELS.dialogue },
  { id: "transition", label: SCREENPLAY_ELEMENT_LABELS.transition },
];

const SAMPLE = `INT. NIGHT STUDIO - NIGHT
Mara sets a wet canvas against the gold rail.
MARA
(quiet)
The light is wrong again.
She turns the easel toward the window.`;

export default function ScreenwritingStudio({
  onBack,
  backLabel = "Back to Visual Arts",
  hideBack = false,
  subscriptionTier: _subscriptionTier = "standard",
}: {
  onBack: () => void;
  backLabel?: string;
  hideBack?: boolean;
  subscriptionTier?: SubscriptionTier;
}) {
  const [lessonId, setLessonId] = useState(WRITING_LESSONS[0].id);
  const [tab, setTab] = useState("beats");
  const [framework, setFramework] = useState<BeatFrameworkId>("threeAct");
  const [orders, setOrders] = useState<BeatOrderMap>(() => defaultBeatOrders());
  const [expandedBeat, setExpandedBeat] = useState<string | null>(null);
  const [challengeMode, setChallengeMode] = useState(false);
  const [challengeBeats, setChallengeBeats] = useState<Beat[]>(() => shuffledBeats("threeAct", 5));
  const [challengeNote, setChallengeNote] = useState("");
  const [draft, setDraft] = useState(SAMPLE);
  const [pageMode, setPageMode] = useState<"edit" | "preview">("edit");
  const [element, setElement] = useState<ScreenplayElement>("action");
  const [line, setLine] = useState("");
  const [tipsOpen, setTipsOpen] = useState(false);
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
  const [craftSource, setCraftSource] = useState<"local" | "ai">("local");

  const lesson = WRITING_LESSONS.find((item) => item.id === lessonId) ?? WRITING_LESSONS[0];
  const video = visualArtsLessonVideo("screenwriting", lesson.id);
  const nextId = nextVisualArtsLessonId(WRITING_LESSONS, lesson.id);
  const beats = orders[framework];
  const pacing = pacingBalance(beats);
  const shares = actBalanceShares(pacing.actWeights);
  const formatted = useMemo(() => formatScreenplay(draft), [draft]);
  const runtime = estimateRuntime(formatted);
  const ratio = dialogueToActionRatio(formatted);
  const tips = craftSuggestions(formatted);
  const lineTips = suggestedLineTips(formatted);
  const arcScore = characterArcScore(arc);

  function chooseFramework(id: string) {
    const next = id as BeatFrameworkId;
    setOrders((prev) => rememberBeatOrder(prev, framework, beats));
    setFramework(next);
    setExpandedBeat(null);
    setChallengeMode(false);
    setChallengeBeats(shuffledBeats(next, next.length + 4));
    setChallengeNote("");
  }

  function updateBeats(next: Beat[]) {
    setOrders((prev) => rememberBeatOrder(prev, framework, next));
  }

  function appendLine() {
    if (!line.trim()) return;
    const formattedLine = formatScreenplayElement(element, line);
    setDraft((prev) => `${prev.trim()}\n${formattedLine}`);
    setLine("");
  }

  async function runCraft() {
    const local = [...tips, ...arcScore.notes].join(" ");
    const result = await requestStudioCritique({
      prompt: buildCraftFeedbackPrompt(draft, arc),
      localBody: local,
    });
    setCraftSource(result.source);
    setCraft(result.body);
  }

  const practice = (
    <View style={styles.practice}>
      <StudioText title>Screenwriting & Creative Writing</StudioText>
      <StudioText muted>
        Order the story, format a page, and see whether the character actually changes.
      </StudioText>
      <ChipRow options={TABS} value={tab} onChange={setTab} />

      {tab === "beats" ? (
        <Card>
          <StudioText gold>Beat sheet</StudioText>
          <ChipRow
            options={Object.entries(BEAT_FRAMEWORKS).map(([id, value]) => ({ id, label: value.name }))}
            value={framework}
            onChange={chooseFramework}
          />
          <StudioText muted>How your story time is spread: Beginning · Middle · End</StudioText>
          <Meter label="Beginning" value={shares.beginning} />
          <Meter label="Middle" value={shares.middle} />
          <Meter label="End" value={shares.end} />
          <Meter label="Pacing" value={pacing.score} />
          {pacing.notes.map((note) => (
            <StudioText key={note} muted>
              {note}
            </StudioText>
          ))}
          <View style={styles.row}>
            <GoldButton
              label="Reset order"
              onPress={() => setOrders((prev) => resetFrameworkBeats(prev, framework))}
            />
            <GoldButton
              label={challengeMode ? "Leave Beat Order" : "Beat Order challenge"}
              selected={challengeMode}
              onPress={() => {
                setChallengeMode((value) => !value);
                setChallengeBeats(shuffledBeats(framework, Date.now() % 1000 || 7));
                setChallengeNote("");
              }}
            />
          </View>
          {(challengeMode ? challengeBeats : beats).map((beat, index) => (
            <View key={beat.id} style={styles.beat}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setExpandedBeat((current) => (current === beat.id ? null : beat.id))}
              >
                <StudioText gold>
                  {index + 1}. {beat.name} · Act {beat.act}
                </StudioText>
              </Pressable>
              {expandedBeat === beat.id ? <StudioText muted>{beat.prompt}</StudioText> : null}
              <View style={styles.row}>
                <GoldButton
                  label="Up"
                  disabled={index === 0}
                  onPress={() =>
                    challengeMode
                      ? setChallengeBeats((prev) => moveBeat(prev, index, index - 1))
                      : updateBeats(moveBeat(beats, index, index - 1))
                  }
                />
                <GoldButton
                  label="Down"
                  disabled={index === (challengeMode ? challengeBeats.length : beats.length) - 1}
                  onPress={() =>
                    challengeMode
                      ? setChallengeBeats((prev) => moveBeat(prev, index, index + 1))
                      : updateBeats(moveBeat(beats, index, index + 1))
                  }
                />
              </View>
            </View>
          ))}
          {challengeMode ? (
            <>
              <GoldButton
                label="Check beat order"
                onPress={() =>
                  setChallengeNote(
                    beatOrderIsCorrect(framework, challengeBeats)
                      ? "Beat order holds. The story spine is in place."
                      : "Not yet. Put the beats back in story order.",
                  )
                }
              />
              {challengeNote ? <StudioText>{challengeNote}</StudioText> : null}
            </>
          ) : null}
        </Card>
      ) : null}

      {tab === "page" ? (
        <Card>
          <StudioText gold>Screenplay page</StudioText>
          <StudioText muted>About one page per minute. Keep picture and talk on their own lines.</StudioText>
          <ChipRow options={ELEMENTS} value={element} onChange={(id) => setElement(id as ScreenplayElement)} />
          <StudioText muted>{SCREENPLAY_ELEMENT_HINTS[element]}</StudioText>
          <TextInput
            value={line}
            onChangeText={setLine}
            placeholder={element === "slugline" ? "INT. STUDIO - NIGHT" : "Write the next line"}
            placeholderTextColor={T.muted}
            style={styles.input}
          />
          <GoldButton label="Add to script" onPress={appendLine} />
          <ChipRow
            options={[
              { id: "edit", label: "Edit draft" },
              { id: "preview", label: "Preview page" },
            ]}
            value={pageMode}
            onChange={(id) => setPageMode(id as "edit" | "preview")}
          />
          {pageMode === "edit" ? (
            <TextInput
              value={draft}
              onChangeText={setDraft}
              multiline
              placeholderTextColor={T.muted}
              style={[styles.input, styles.area]}
              accessibilityLabel="Screenplay draft"
            />
          ) : (
            formatted.map((item, index) => (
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
            ))
          )}
          <StudioText gold>{runtime.label}</StudioText>
          <Meter
            label="How much is dialogue"
            value={Math.round(ratio.ratio * 100)}
            hint={ratio.note}
          />
          {tips.map((tip) => (
            <StudioText key={tip}>{tip}</StudioText>
          ))}
        </Card>
      ) : null}

      {tab === "arc" ? (
        <Card>
          <StudioText gold>Character Change</StudioText>
          {(
            [
              ["name", "Name"],
              ["want", "Want"],
              ["need", "Need"],
              ["flaw", "Flaw"],
              ["ghost", "Backstory (a past event that shaped them)"],
              ["start", "Start"],
              ["end", "End"],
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
          <Meter label="How complete your character is" value={arcScore.score} />
          {arcScore.notes.map((note) => (
            <StudioText key={note}>{note}</StudioText>
          ))}
          <Collapsible label="See line-by-line tips ▾" open={tipsOpen} onToggle={() => setTipsOpen((v) => !v)}>
            {lineTips.length === 0 ? (
              <StudioText muted>No line needs a tip right now.</StudioText>
            ) : (
              lineTips.map((item) => (
                <View key={`${item.index}-${item.text}`} style={styles.beat}>
                  <StudioText muted>
                    {SCREENPLAY_ELEMENT_LABELS[item.element]}: {item.text}
                  </StudioText>
                  {item.notes.map((note) => (
                    <StudioText key={note}>{note}</StudioText>
                  ))}
                </View>
              ))
            )}
          </Collapsible>
          <GoldButton label="Get writing tips" onPress={() => void runCraft()} />
          {craft ? (
            <>
              <StudioText gold>{critiqueMentorLabel(craftSource)}</StudioText>
              <StudioText>{craft}</StudioText>
            </>
          ) : null}
        </Card>
      ) : null}
    </View>
  );

  return (
    <View style={styles.shell}>
      {hideBack ? null : <GoldButton label={backLabel} onPress={onBack} />}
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
        <ChipRow
          options={WRITING_LESSONS.map((item) => ({ id: item.id, label: item.title }))}
          value={lesson.id}
          onChange={(id) => {
            setLessonId(id);
            setTab(id);
          }}
        />
      }
      onNextLesson={
        nextId
          ? () => {
              setLessonId(nextId);
              setTab(nextId);
            }
          : undefined
      }
      renderPractice={() => practice}
    />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: T.bg },
  practice: { gap: 12 },
  beat: { gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: T.border },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
