import React, { useEffect, useRef, useState } from "react";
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
import { useLessonReward } from "../../features/discover/useLessonReward";
import { requestNovaTake } from "../_lib/discoveryFeedback";
import { exampleFor } from "../_lib/discoveryExamples";
import { DiscoveryCompare, MountainLayers } from "./DiscoveryCompare";
import ShadowLab from "./ShadowLab";
import DiscoveryPractice from "./DiscoveryPractice";
import { LessonScene } from "./LessonScenes";
import { AreaChallenge } from "../../features/immersive/AreaChallenge";

const HANDS_ON = new Set([
  "tech-algorithm", "space-orbit", "film-light", "music-mood", "writing-pov", "writing-payoff",
  "math-chance", "tech-pixels", "film-cut", "math-scale", "art-depth", "space-gravity", "art-color",
  "writing-pacing", "science-shadow", "film-lens", "art-value",
]);

export function discoveryHasHandsOn(id: string) {
  return HANDS_ON.has(id);
}

function interestLabel(interest: Interest) {
  return INTERESTS.find(([id]) => id === interest)?.[1] ?? interest;
}

export function LessonArt({ discovery, step, accent }: { discovery: Discovery; step: 0 | 1 | 2; accent: string }) {
  if (discovery.id === "science-shadow") return <ShadowLab interactive={false} accent={accent} textColor={accent} />;
  if (discovery.id === "art-depth") return <MountainLayers level={step === 0 ? 0 : 3} />;
  if (exampleFor(discovery.id)) return <DiscoveryCompare id={discovery.id} />;
  return <LessonScene discovery={discovery} step={step} accent={accent} />;
}

export function DiscoverySteps({
  discovery,
  tokens,
  showBack,
  completed,
  onComplete,
  completionError,
  onClose,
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
  completed: boolean;
  onComplete: () => void;
  completionError: string;
  onClose: () => void;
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
  const { claimLesson, claimBusy, claimMessage, rewardsEnabled } = useLessonReward();
  const [finished, setFinished] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const shadow = discovery.id === "science-shadow";
  const [step, setStep] = useState(startAt);
  const [draft, setDraft] = useState("");
  const [observation, setObservation] = useState("");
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
  const names = shadow ? ["Look", "Why it works", "Predict", "Try it"] : ["Look", "Why it works", "Try it"];
  const last = step === names.length - 1;
  const predicting = shadow && step === 2;
  const accent = lessonAccent(tokens);

  function setStepAndScroll(next: number) {
    setStep(next);
    onStepChange?.(next);
  }

  function complete() {
    if (claimBusy) return;
    if (!finished || completionError) onComplete();
    setFinished(true);
    if (rewardsEnabled) void claimLesson(discovery.id);
  }

  return (
    <View style={styles.lesson}>
      <View accessibilityRole="progressbar" accessibilityLabel="Lesson progress" accessibilityValue={{ min: 0, max: names.length, now: step + 1 }} style={styles.progress}>
        {names.map((name, index) => (
          <View key={name} style={[styles.progressBar, { backgroundColor: index <= step ? accent : tokens.border }]} />
        ))}
      </View>
      <Text style={[styles.eyebrow, ink]}>Step {step + 1} of {names.length} · {names[step]} · {interestLabel(discovery.interest)}</Text>
      <Text accessibilityRole="header" style={[styles.title, ink]}>{discovery.title}</Text>
      {!last && <LessonArt discovery={discovery} step={step as 0 | 1 | 2} accent={accent} />}
      {step === 0 && <Text style={[styles.body, ink]}>{discovery.hook}</Text>}
      {step === 1 && <Text style={[styles.body, ink]}>{discovery.insight}</Text>}
      {step === 1 && discovery.id === "math-scale" && <AreaChallenge />}
      {last && (shadow ? (
        <>
          <ShadowLab interactive accent={accent} textColor={tokens.text} />
          {!!draft.trim() && <Text style={[styles.body, ink]}>Compare your prediction with the height reading. Did the change surprise you?</Text>}
          <Text style={[styles.body, muted]}>Closer to the lamp, the bunny blocks a wider angle of light. Its shadow grows. Closer to the wall, the shadow shrinks.</Text>
        </>
      ) : discoveryHasHandsOn(discovery.id) ? handsOn : <DiscoveryCompare id={discovery.id} interactive />)}
      {last && shadow && !explaining && (
        <StepButton title="Explain what changed (optional)" tokens={tokens} onPress={() => setExplaining(true)} />
      )}
      {last && shadow && explaining && (
        <View style={styles.block}>
          <Text style={[styles.body, ink]}>How did the rays spread out as you moved the bunny?</Text>
          <TextInput
            accessibilityLabel="Explain the change in shadow size"
            placeholder="My observation (optional)"
            placeholderTextColor={tokens.cardText}
            multiline
            maxLength={600}
            style={[styles.input, ink, { borderColor: tokens.border, backgroundColor: tokens.bg }]}
            value={observation}
            onChangeText={setObservation}
          />
          <Text style={[styles.small, muted]}>This thought stays on this screen until you close the lesson.</Text>
        </View>
      )}
      {last && !shadow && !explaining && (
        <StepButton title="Explain my idea (optional)" tokens={tokens} onPress={() => setExplaining(true)} />
      )}
      {(predicting || (last && explaining && !shadow)) && (
        <WritingStep
          discovery={discovery}
          tokens={tokens}
          draft={draft}
          notes={notes}
          care={care}
          onCare={setCare}
          onChange={(value) => { setDraft(value); setNotes(null); }}
          onReview={() => setNotes(writingFeedback(draft, discovery))}
        />
      )}
      {last && (completed || finished) && (
        <Text accessibilityLiveRegion="polite" style={[styles.body, ink]}>{finished ? "Lesson complete!" : "You’ve completed this lesson before."}</Text>
      )}
      <View style={styles.row}>
        {step > 0 && <StepButton title="Back" tokens={tokens} onPress={() => setStepAndScroll(step - 1)} />}
        {!last ? (
          <StepButton title={predicting ? (draft.trim() ? "Test my prediction" : "Skip to experiment") : "Next"} primary tokens={tokens} onPress={() => setStepAndScroll(step + 1)} />
        ) : !finished ? (
          <StepButton title="Complete lesson" primary tokens={tokens} disabled={claimBusy} onPress={complete} />
        ) : (
          <StepButton title="Return to Discover" primary tokens={tokens} onPress={onClose} />
        )}
      </View>
      {last && finished && (
        <>
          {!!completionError && <Text accessibilityLiveRegion="polite" style={[styles.body, ink]}>{completionError}</Text>}
          {rewardsEnabled && (claimBusy || !!claimMessage) && <Text accessibilityLiveRegion="polite" style={[styles.body, ink]}>{claimBusy ? "Checking lesson reward…" : claimMessage}</Text>}
          {!claimBusy && (completionError || rewardsEnabled) && <StepButton title={completionError ? "Retry saving lesson" : "Check lesson reward"} tokens={tokens} onPress={complete} />}
        </>
      )}
      {last && <DiscoveryPractice discoveryId={discovery.id} />}
      <StepButton
        title={saved ? "Remove from my saved discoveries" : "Save to my discoveries"}
        tokens={tokens}
        disabled={saveDisabled}
        onPress={onToggleSave}
      />
      <Text style={[styles.small, muted]}>Bookmarks appear in Discover → My learning journey on this device. Save to Journal makes a separate note.</Text>
      <StepButton title="Visit my Island interest garden" tokens={tokens} onPress={onGarden} />
      <StepButton title="Explore further with Ask Nova" tokens={tokens} onPress={onAsk} />
      {last && related && onOpenRelated && (
        <StepButton title={related.title} tokens={tokens} onPress={() => onOpenRelated(related)} />
      )}
      {reflection}
      {showBack && <StepButton title="Back to today's discovery" tokens={tokens} onPress={onBack} />}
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
  const pending = useRef<AbortController | null>(null);
  const cancel = () => {
    pending.current?.abort();
    pending.current = null;
  };
  useEffect(() => cancel, []);
  async function getTake() {
    if (pending.current || !draft.trim()) return;
    const controller = new AbortController();
    pending.current = controller;
    setNovaBusy(true);
    setNovaNote("");
    const acknowledged = care.acknowledged || draftSaysOkay(draft);
    const identity = session?.user?.id && !session.user.is_anonymous
      ? { id: session.user.id, token: session.access_token } : null;
    try {
      const result = await requestNovaTake(draft, discovery, identity, {
        acknowledged, shown: care.shown, signalSeen: care.signal, scoreSeen: care.score,
      }, controller);
      if (pending.current !== controller) return;
      setNovaNote(result.message);
      onCare(applyCareResult(care, result, acknowledged));
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setNovaBusy(false);
      }
    }
  }
  const ink = { color: tokens.text };
  const muted = { color: tokens.cardText };
  return (
    <View style={styles.block}>
      <Text style={[styles.body, muted]}>{discovery.activity}</Text>
      <TextInput
        accessibilityLabel="Write your response"
        placeholder="Your idea (optional)"
        placeholderTextColor={tokens.cardText}
        value={draft}
        onChangeText={text => {
          cancel();
          setNovaBusy(false);
          setNovaNote("");
          onChange(text);
        }}
        multiline
        maxLength={600}
        style={[styles.input, ink, { borderColor: tokens.border, backgroundColor: tokens.bg }]}
      />
      <StepButton title="Reflect on my answer" disabled={!draft.trim()} primary tokens={tokens} onPress={onReview} />
      {notes && (
        <View accessibilityLiveRegion="polite" style={[styles.note, { borderColor: tokens.border }]}>
          <Text style={[styles.body, ink]}>{notes.praise}</Text>
          <Text style={[styles.body, ink]}>{notes.suggestion}</Text>
        </View>
      )}
      {notes && (
        <>
          <Text style={[styles.small, muted]}>With your permission, Nova’s take shares this activity and answer with OpenAI and uses your Ask Nova allowance.</Text>
          <StepButton title={novaBusy ? "Asking Nova…" : "Nova’s take"} tokens={tokens} disabled={novaBusy} onPress={() => void getTake()} />
        </>
      )}
      {!!novaNote && <Text accessibilityLiveRegion="polite" style={[styles.body, muted]}>{novaNote}</Text>}
      {!!care.note && <Text accessibilityLiveRegion="polite" style={[styles.body, muted]}>{care.note}</Text>}
    </View>
  );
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
      <Text style={{ color: primary ? (tokens.isDark || tokens.id === "theme:default" ? "#071018" : "#FFFFFF") : tokens.text, fontWeight: "700", textAlign: "center", fontSize: 16 }}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lesson: { gap: 12 },
  block: { gap: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
