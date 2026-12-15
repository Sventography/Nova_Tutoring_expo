import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTheme, type Tokens } from "../context/ThemeContext";
import { useUser } from "../context/UserContext";
import { INTERESTS, type Discovery, type Interest } from "../_lib/discoveryModel";
import { writingFeedback, type WritingNotes } from "../_lib/discoveryWriting";
import {
  applyCareResult,
  draftSaysOkay,
  initialCareState,
  type CareState,
} from "../_lib/discoveryCareNote";
import { readAskPreference } from "../_lib/askPrivacy";
import { BACKEND_URL } from "../utils/ask";
import DiscoveryPractice from "./DiscoveryPractice";
import { LessonScene } from "./LessonScenes";
import { AreaChallenge } from "../../features/immersive/AreaChallenge";

const HANDS_ON = new Set([
  "tech-algorithm", "space-orbit", "film-light", "music-mood", "writing-pov", "writing-payoff",
  "math-chance", "tech-pixels", "film-cut", "math-scale", "art-depth", "space-gravity", "art-color",
  "writing-pacing",
]);

export function discoveryHasHandsOn(id: string) {
  return HANDS_ON.has(id);
}

function interestLabel(interest: Interest) {
  return INTERESTS.find(([id]) => id === interest)?.[1] ?? interest;
}

export function LessonArt({ discovery, step, accent }: { discovery: Discovery; step: 0 | 1 | 2; accent: string }) {
  return <LessonScene discovery={discovery} step={step} accent={accent} />;
}

export function DiscoverySteps({
  discovery,
  tokens,
  showBack,
  startAt = 0,
  onStepChange,
  handsOn,
  saved,
  saveDisabled,
  onToggleSave,
  onGarden,
  onAsk,
  onBack,
  reflection,
  related,
  onOpenRelated,
}: {
  discovery: Discovery;
  tokens: Tokens;
  showBack: boolean;
  startAt?: number;
  onStepChange?: (step: number) => void;
  handsOn: React.ReactNode;
  saved: boolean;
  saveDisabled: boolean;
  onToggleSave: () => void;
  onGarden: () => void;
  onAsk: () => void;
  onBack: () => void;
  reflection: React.ReactNode;
  related?: Discovery | null;
  onOpenRelated?: (discovery: Discovery) => void;
}) {
  const handsOnLesson = discoveryHasHandsOn(discovery.id);
  const [step, setStep] = useState(startAt);
  const [draft, setDraft] = useState("");
  const [notes, setNotes] = useState<WritingNotes | null>(null);
  const [care, setCare] = useState<CareState>(initialCareState);
  useEffect(() => {
    setStep(startAt);
    setDraft("");
    setNotes(null);
    setCare(initialCareState());
  }, [discovery.id]);

  const ink = { color: tokens.text };
  const muted = { color: tokens.cardText };
  const names = ["Look", "Why it works", "Try it"];
  const accent = lessonAccent(tokens);
  const showAreaChallenge = discovery.id === "math-scale" && step === 0;

  function setStepAndScroll(next: number) {
    setStep(next);
    onStepChange?.(next);
  }

  return (
    <View style={styles.lesson}>
      <Progress step={step} accent={accent} />
      <Text style={[styles.eyebrow, { color: accent }]}>Step {step + 1} of 3 · {names[step]} · {interestLabel(discovery.interest)}</Text>
      {showAreaChallenge ? <AreaChallenge /> : (
        <>
          {!(step === 2 && handsOnLesson) && <LessonArt discovery={discovery} step={step as 0 | 1 | 2} accent={accent} />}
          <Text accessibilityRole="header" style={[styles.title, ink]}>{discovery.title}</Text>
          {step === 0 && <Text style={[styles.body, muted]}>{discovery.hook}</Text>}
          {step === 1 && <Text style={[styles.body, muted]}>{discovery.insight}</Text>}
        </>
      )}
      {step === 2 && (
        <View style={styles.block}>
          {handsOnLesson ? handsOn : (
            <WritingStep
              discovery={discovery}
              tokens={tokens}
              draft={draft}
              notes={notes}
              care={care}
              onCare={setCare}
              onChange={setDraft}
              onReview={() => setNotes(writingFeedback(draft, discovery))}
            />
          )}
          <DiscoveryPractice discoveryId={discovery.id} />
        </View>
      )}
      <View style={styles.row}>
        {step > 0 && <StepButton title="Back" tokens={tokens} onPress={() => setStepAndScroll(step - 1)} />}
        {step < 2 && <StepButton title="Next" primary tokens={tokens} onPress={() => setStepAndScroll(step + 1)} />}
      </View>
      <StepButton
        title={saved ? "Remove from my saved discoveries" : "Save to my discoveries"}
        tokens={tokens}
        disabled={saveDisabled}
        onPress={onToggleSave}
      />
      <StepButton title="Visit my Island interest garden" tokens={tokens} onPress={onGarden} />
      <StepButton title="Explore further with Ask Nova" tokens={tokens} onPress={onAsk} />
      {step === 2 && related && onOpenRelated && (
        <StepButton title={related.title} tokens={tokens} onPress={() => onOpenRelated(related)} />
      )}
      {reflection}
      {showBack && <StepButton title="Back to today's discovery" tokens={tokens} onPress={onBack} />}
    </View>
  );
}

function Progress({ step, accent }: { step: number; accent: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Lesson progress" accessibilityValue={{ min: 0, max: 3, now: step + 1 }} style={styles.progress}>
      {[0, 1, 2].map((index) => (
        <View key={index} style={[styles.progressBar, { backgroundColor: index <= step ? accent : "#24384C" }]} />
      ))}
    </View>
  );
}

function WritingStep({
  discovery, tokens, draft, notes, care, onCare, onChange, onReview,
}: {
  discovery: Discovery;
  tokens: Tokens;
  draft: string;
  notes: WritingNotes | null;
  care: CareState;
  onCare: (next: CareState) => void;
  onChange: (value: string) => void;
  onReview: () => void;
}) {
  const { session } = useUser();
  const [novaNote, setNovaNote] = useState("");
  const [novaBusy, setNovaBusy] = useState(false);
  const ink = { color: tokens.text };
  const muted = { color: tokens.cardText };
  return (
    <View style={styles.block}>
      <Text style={[styles.body, muted]}>{discovery.activity}</Text>
      <TextInput
        accessibilityLabel="Write your response"
        placeholder="Write a few sentences…"
        placeholderTextColor={tokens.cardText}
        value={draft}
        onChangeText={onChange}
        multiline
        maxLength={600}
        style={[styles.input, ink, { borderColor: tokens.border, backgroundColor: tokens.bg }]}
      />
      <StepButton title="See what I wrote" primary tokens={tokens} onPress={onReview} />
      {notes && (
        <View accessibilityLiveRegion="polite" style={[styles.note, { borderColor: tokens.border }]}>
          <Text style={[styles.body, ink]}>{notes.praise}</Text>
          <Text style={[styles.body, ink]}>Try this: {notes.suggestion}</Text>
        </View>
      )}
      {notes && (
        <StepButton title={novaBusy ? "Asking Nova…" : "Nova's take"} tokens={tokens} disabled={novaBusy} onPress={() => {
          setNovaBusy(true);
          const acknowledged = care.acknowledged || draftSaysOkay(draft);
          void requestNovaTake(draft, discovery, session?.access_token, {
            acknowledged,
            shown: care.shown,
            signalSeen: care.signal,
            scoreSeen: care.score,
          }).then((result) => {
            setNovaNote(result.message);
            onCare(applyCareResult(care, result, acknowledged));
          }).catch(() => {
            // A failed request leaves the care note that is already on the step.
          }).finally(() => setNovaBusy(false));
        }} />
      )}
      {!!novaNote && <Text accessibilityLiveRegion="polite" style={[styles.body, muted]}>{novaNote}</Text>}
      {!!care.note && <Text accessibilityLiveRegion="polite" style={[styles.body, muted]}>{care.note}</Text>}
    </View>
  );
}

type NovaTake = { message: string; careNote: string; signal: string; score: number };

async function requestNovaTake(
  entry: string,
  discovery: Discovery,
  token: string | undefined,
  care: { acknowledged: boolean; shown: boolean; signalSeen: string; scoreSeen: number },
): Promise<NovaTake> {
  const fallback = "Nova's take isn't available right now. The note above still stands.";
  const empty = { message: fallback, careNote: "", signal: "", score: 0 };
  if (!token || process.env.EXPO_PUBLIC_ISOLATED_PREVIEW === "true") return empty;
  try {
    const granted = await readAskPreference(token, "GET");
    if (!granted) return { ...empty, message: "Nova's take stays off until you allow tutoring in Ask Nova. The note above still stands." };
    const response = await fetch(`${BACKEND_URL}/api/discovery/feedback`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "X-Nova-AI-Disclosure": "ask-openai-v1",
      },
      body: JSON.stringify({
        lesson_id: discovery.id,
        activity: discovery.activity,
        draft: entry.slice(0, 4000),
        care_note_acknowledged: care.acknowledged,
        care_note_shown: care.shown,
        care_signal_seen: care.signalSeen,
        care_score_seen: care.scoreSeen,
      }),
    });
    if (!response.ok) return empty;
    const json = await response.json();
    const feedback = typeof json?.feedback === "string" ? json.feedback.trim() : "";
    const combined = typeof json?.answer === "string" ? json.answer.trim() : "";
    const careNote = typeof json?.care_note === "string" ? json.care_note.trim() : "";
    const message = feedback || combined;
    return {
      message: message || fallback,
      careNote,
      signal: typeof json?.care_signal === "string" ? json.care_signal : "",
      score: Number.isFinite(Number(json?.care_score)) ? Number(json.care_score) : 0,
    };
  } catch {
    return empty;
  }
}

function lessonAccent(tokens: Tokens) {
  return tokens.id === "theme:default" ? "#65EFDA" : tokens.accent;
}

function StepButton({
  title, onPress, tokens, primary, disabled,
}: { title: string; onPress: () => void; tokens: Tokens; primary?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, {
        backgroundColor: primary ? lessonAccent(tokens) : tokens.card,
        borderColor: primary ? lessonAccent(tokens) : tokens.border,
        opacity: disabled ? 0.5 : 1,
      }]}
    >
      <Text style={{ color: primary ? "#071018" : tokens.text, fontWeight: "700", textAlign: "center", fontSize: 16 }}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lesson: { gap: 12 },
  block: { gap: 10 },
  row: { flexDirection: "row", gap: 8 },
  eyebrow: { fontSize: 12, fontWeight: "700", letterSpacing: 0.6 },
  title: { fontSize: 24, fontWeight: "800" },
  body: { fontSize: 16, lineHeight: 24 },
  small: { fontSize: 12, lineHeight: 18 },
  input: { borderWidth: 1, borderRadius: 14, minHeight: 96, padding: 12, fontSize: 16, textAlignVertical: "top" },
  button: { borderWidth: 1, borderRadius: 12, minHeight: 44, paddingHorizontal: 14, paddingVertical: 12, justifyContent: "center", flexGrow: 1 },
  progress: { flexDirection: "row", gap: 6 },
  progressBar: { flex: 1, height: 6, borderRadius: 3 },
  note: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
});

export function PaceSlider() {
  const { tokens } = useTheme();
  const [pace, setPace] = useState(1);
  const lines = pace === 0 ? ["The door opened slowly, and the room beyond it stayed quiet for a long breath."] : pace === 1
    ? ["The door opened.", "She waited.", "Nothing answered."]
    : ["Door.", "Wait.", "Nothing."];
  const note = pace === 0 ? "Long lines ask the reader to linger." : pace === 1 ? "A mix of lengths changes the speed." : "Short lines feel quick, almost breathless.";
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: tokens.text, fontWeight: "700" }}>Sentence pace</Text>
      <View style={{ gap: 6 }}>
        {lines.map((line) => <Text key={line} style={{ color: tokens.text, fontSize: pace === 2 ? 20 : 16, lineHeight: pace === 0 ? 28 : 22 }}>{line}</Text>)}
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {["Slow", "Mixed", "Brisk"].map((label, index) => (
          <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: pace === index }} onPress={() => setPace(index)}
            style={{ flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "center", borderColor: pace === index ? tokens.accent : tokens.border }}>
            <Text style={{ color: tokens.text, fontWeight: "700" }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Text accessibilityLiveRegion="polite" style={{ color: tokens.text }}>{note}</Text>
    </View>
  );
}

const SHOTS = ["A neutral face", "A bowl of soup", "An empty room"];

export function ShotArrange() {
  const { tokens } = useTheme();
  const [order, setOrder] = useState([0, 1, 2]);
  function move(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= order.length) return;
    const copy = order.slice();
    const [item] = copy.splice(index, 1);
    copy.splice(next, 0, item);
    setOrder(copy);
  }
  const middle = SHOTS[order[1]];
  const feedback = middle.includes("soup")
    ? "Soup in the middle makes the face read as hunger."
    : middle.includes("empty")
      ? "The empty room in the middle makes the face read as loneliness."
      : "The face in the middle is reacting to whatever frame you placed first.";
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: tokens.text, fontWeight: "700" }}>Arrange the shots</Text>
      {order.map((shot, index) => (
        <View key={shot} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ color: tokens.text, flex: 1 }}>{index + 1}. {SHOTS[shot]}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Move shot ${index + 1} earlier`} onPress={() => move(index, -1)} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: tokens.accent, fontWeight: "700" }}>Earlier</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Move shot ${index + 1} later`} onPress={() => move(index, 1)} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: tokens.accent, fontWeight: "700" }}>Later</Text>
          </Pressable>
        </View>
      ))}
      <Text accessibilityLiveRegion="polite" style={{ color: tokens.text }}>{feedback}</Text>
    </View>
  );
}
