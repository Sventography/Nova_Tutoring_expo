import { useUser } from "../../../../app/context/UserContext";
import { makeJournalNote } from "../../../../app/_lib/journalModel";
import { saveJournalNote } from "../../../../app/_lib/journalStorage";
import { useField } from "../../LabContext";
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import {
  BEAT_FRAMEWORKS,
  SCREENPLAY_ELEMENT_HINTS,
  SCREENPLAY_ELEMENT_LABELS,
  actBalanceShares,
  beatOrderIsCorrect,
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
import { Card, ChipRow, Collapsible, GoldButton, Meter, StudioText } from "./studioUi";
import { VISUAL_ARTS_THEME as T } from "./theme";
import {
  WRITING_LESSONS,
  nextVisualArtsLessonId,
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

export default function ScreenwritingStudio() {
  const [lessonId, setLessonId] = useField("lessonId", WRITING_LESSONS[0].id);
  const [tab, setTab] = useField("tab", "beats");
  const [projects, setProjects] = useField("projects", ["Station lights"]);
  const [slot, setSlot] = useField("slot", 0);
  const [history, setHistory] = useField<string[]>("versions." + slot, []);
  const [notice, setNotice] = useState("");
  const writing = React.useRef(false);
  const { session } = useUser();
  const owner = session?.user?.is_anonymous ? null : session?.user?.id ?? null;
  const [framework, setFramework] = useField<BeatFrameworkId>("framework." + slot, "threeAct");
  const [orders, setOrders] = useField<BeatOrderMap>("orders." + slot, () => defaultBeatOrders());
  const [expandedBeat, setExpandedBeat] = useField<string | null>("expandedBeat." + slot, null);
  const [challengeMode, setChallengeMode] = useField("challengeMode." + slot, false);
  const [challengeBeats, setChallengeBeats] = useField<Beat[]>("challengeBeats." + slot, () => shuffledBeats("threeAct", 5));
  const [challengeNote, setChallengeNote] = useField("challengeNote." + slot, "");
  const [draft, setDraft] = useField("draft." + slot, slot === 0 ? SAMPLE : "");
  const [pageMode, setPageMode] = useField<"edit" | "preview">("pageMode." + slot, "edit");
  const [element, setElement] = useField<ScreenplayElement>("element." + slot, "action");
  const [line, setLine] = useField("line." + slot, "");
  const [tipsOpen, setTipsOpen] = useField("tipsOpen", false);
  const [arc, setArc] = useField<CharacterArc>("arc." + slot, slot ? {name:"",want:"",need:"",flaw:"",ghost:"",start:"",end:""} : {
    name: "Mara",
    want: "Finish the commission before dawn",
    need: "Admit the painting is about her brother",
    flaw: "She hides behind technique",
    ghost: "The night the studio flooded and she saved the brushes, not the sketches",
    start: "Guarded, performing competence",
    end: "Shows the unfinished portrait and asks for help",
  });
  const [craft, setCraft] = useState("");

  const lesson = WRITING_LESSONS.find((item) => item.id === lessonId) ?? WRITING_LESSONS[0];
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

  function changeProject(index: number) {
    setSlot(index);
    setCraft("");
    setNotice("");
  }
  function checkpoint() {
    if (draft.trim() && draft !== history[0]) setHistory([draft, ...history].slice(0, 3));
  }
  async function exportPage() {
    if (writing.current || !draft.trim()) return;
    writing.current = true;
    try {
      await saveJournalNote(owner, makeJournalNote(projects[slot] || "Screenplay", draft, "Screenwriting"));
      setNotice("A copy was saved to your Journal.");
    } catch { setNotice("Journal save failed. Your studio draft is still here."); }
    finally { writing.current = false; }
  }

  function appendLine() {
    if (!line.trim()) return;
    const formattedLine = formatScreenplayElement(element, line);
    if (draft.length + formattedLine.length >= 20000) { setNotice("This project has reached its text limit."); return; }
    setDraft((prev) => `${prev.trim()}\n${formattedLine}`);
    setLine("");
  }

  function runCraft() {
    const local = [...tips, ...arcScore.notes].join(" ");
    setCraft(local);
  }

  const practice = (
    <View style={styles.practice}>
      <StudioText title>Screenwriting & Creative Writing</StudioText>
      <StudioText muted>
        Order the story, format a page, and see whether the character actually changes.
      </StudioText>
      <Card>
        <StudioText gold>My projects</StudioText>
        <ChipRow options={projects.map((name,i) => ({id:String(i),label:name || "Untitled"}))} value={String(slot)} onChange={v => changeProject(Number(v))}/>
        <TextInput accessibilityLabel="Project title" maxLength={60} value={projects[slot]} style={styles.input}
          onChangeText={value => setProjects(prev => prev.map((t,i) => i === slot ? value : t))}/>
        {projects.length < 4 && <GoldButton label="New project" onPress={() => {
          setProjects([...projects, "Scene " + (projects.length + 1)]);
          changeProject(projects.length);
        }}/>}
      </Card>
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
          <StudioText muted>Drafts and writing feedback stay here. Only a copy you choose to save goes to your Journal, where normal account sync applies.</StudioText>
          <GoldButton label="Keep a revision" onPress={checkpoint}/>
          {history.map((snapshot,i) => <GoldButton key={i} label={"Restore · " + snapshot.slice(0,24)} onPress={() => {
            setHistory([draft,...history.filter((_,j) => j !== i)].slice(0,3));
            setDraft(snapshot);
          }}/>)}
          <GoldButton label="Save a copy to Journal" onPress={() => void exportPage()}/>
          {!!notice && <StudioText>{notice}</StudioText>}
          <StudioText muted>About one page per minute. Keep picture and talk on their own lines.</StudioText>
          <ChipRow options={ELEMENTS} value={element} onChange={(id) => setElement(id as ScreenplayElement)} />
          <StudioText muted>{SCREENPLAY_ELEMENT_HINTS[element]}</StudioText>
          <TextInput
            maxLength={1500} value={line}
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
              maxLength={20000} value={draft}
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
                maxLength={1000} accessibilityLabel={label}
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
          <GoldButton label="Get local writing tips" onPress={() => void runCraft()} />
          {craft ? (
            <>
              <StudioText gold>On-device feedback</StudioText>
              <StudioText>{craft}</StudioText>
            </>
          ) : null}
        </Card>
      ) : null}
    </View>
  );

  return (
    <View style={styles.shell}>
    <LessonFlowShell
      key={lesson.id}
      title={lesson.title}
      takeaways={lesson.takeaways}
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
