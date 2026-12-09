import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useTheme, type Tokens } from "../context/ThemeContext";
import { INTERESTS, type Discovery, type Interest } from "../_lib/discoveryModel";
import { writingFeedback } from "../_lib/discoveryWriting";
import DiscoveryPractice from "./DiscoveryPractice";

const HANDS_ON = new Set([
  "tech-algorithm", "space-orbit", "film-light", "music-mood", "writing-pov", "writing-payoff",
  "math-chance", "tech-pixels", "film-cut", "math-scale", "art-depth", "space-gravity", "art-color",
]);

export function discoveryHasHandsOn(id: string) {
  return HANDS_ON.has(id);
}

function interestLabel(interest: Interest) {
  return INTERESTS.find(([id]) => id === interest)?.[1] ?? interest;
}

export function LessonArt({ interest, accent }: { interest: Interest; accent: string }) {
  const common = { fill: "none", stroke: accent, strokeWidth: 3, strokeLinecap: "round" as const };
  return (
    <Svg width="100%" height={168} viewBox="0 0 320 168" accessibilityRole="image" accessibilityLabel={`${interestLabel(interest)} illustration`}>
      <Rect x="1" y="1" width="318" height="166" rx="20" fill={accent} fillOpacity={0.12} stroke={accent} strokeOpacity={0.35} />
      {interest === "film" && <><Rect x="78" y="36" width="164" height="96" rx="8" {...common} /><Path d="M148 64 L184 84 L148 104 Z" fill={accent} /></>}
      {interest === "art" && <><Circle cx="128" cy="84" r="28" {...common} /><Circle cx="168" cy="70" r="18" {...common} /><Circle cx="176" cy="104" r="16" {...common} /></>}
      {interest === "music" && <><Path d="M110 118 V58 L196 46 V108" {...common} /><Circle cx="98" cy="118" r="14" {...common} /><Circle cx="184" cy="108" r="14" {...common} /></>}
      {interest === "space" && <><Circle cx="160" cy="84" r="28" {...common} /><Path d="M96 84 H224" {...common} /><Path d="M118 56 Q160 84 202 112" {...common} /></>}
      {interest === "astrology" && <Path d="M184 40 A48 48 0 1 0 184 128 A32 32 0 1 1 184 40 Z" fill={accent} fillOpacity={0.85} />}
      {interest === "science" && <Path d="M132 36 H188 M146 36 V78 L110 128 H210 L174 78 V36" {...common} />}
      {interest === "math" && <Path d="M160 40 L214 128 H106 Z" {...common} />}
      {interest === "history" && <Path d="M108 44 H212 V124 H108 Z M108 44 Q160 68 212 44" {...common} />}
      {interest === "technology" && <><Rect x="104" y="48" width="112" height="72" rx="8" {...common} />{[0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => <Circle key={`${row}${col}`} cx={132 + col * 28} cy={68 + row * 18} r="4" fill={accent} />))}</>}
      {interest === "writing" && <><Path d="M108 52 H220 M108 78 H200 M108 104 H214 M108 130 H168" {...common} /></>}
    </Svg>
  );
}

export function DiscoverySteps({
  discovery,
  tokens,
  showBack,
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
  const [step, setStep] = useState(handsOnLesson ? 2 : 0);
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    setStep(discoveryHasHandsOn(discovery.id) ? 2 : 0);
    setDraft("");
    setFeedback("");
  }, [discovery.id]);

  const ink = { color: tokens.text };
  const muted = { color: tokens.cardText };
  const names = ["Look", "Why it works", "Try it"];

  return (
    <View style={[styles.card, { backgroundColor: tokens.card, borderColor: tokens.accent }]}>
      <LessonArt interest={discovery.interest} accent={tokens.accent} />
      <Text style={[styles.eyebrow, { color: tokens.accent }]}>Step {step + 1} of 3 · {names[step]} · {interestLabel(discovery.interest)}</Text>
      <Text accessibilityRole="header" style={[styles.title, ink]}>{discovery.title}</Text>
      {step === 0 && <Text style={[styles.body, muted]}>{discovery.hook}</Text>}
      {step === 1 && <Text style={[styles.body, muted]}>{discovery.insight}</Text>}
      {step === 2 && (
        <View style={styles.block}>
          {handsOnLesson ? handsOn : (
            <View style={styles.block}>
              <Text style={[styles.body, muted]}>{discovery.activity}</Text>
              <TextInput
                accessibilityLabel="Write your response"
                placeholder="Write a few sentences…"
                placeholderTextColor={tokens.cardText}
                value={draft}
                onChangeText={setDraft}
                multiline
                maxLength={600}
                style={[styles.input, ink, { borderColor: tokens.border, backgroundColor: tokens.bg }]}
              />
              <StepButton
                title="See what I wrote"
                primary
                tokens={tokens}
                onPress={() => setFeedback(writingFeedback(draft, discovery))}
              />
              {!!feedback && <Text accessibilityLiveRegion="polite" style={[styles.body, ink]}>{feedback}</Text>}
              <Text style={[styles.small, muted]}>This note stays on screen. Ask Nova is separate and only runs if you choose it.</Text>
            </View>
          )}
          <DiscoveryPractice discoveryId={discovery.id} />
        </View>
      )}
      <View style={styles.row}>
        {step > 0 && <StepButton title="Back" tokens={tokens} onPress={() => setStep((value) => Math.max(0, value - 1))} />}
        {step < 2 && <StepButton title="Next" primary tokens={tokens} onPress={() => setStep((value) => Math.min(2, value + 1))} />}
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
        backgroundColor: primary ? tokens.accent : tokens.card,
        borderColor: primary ? tokens.accent : tokens.border,
        opacity: disabled ? 0.5 : 1,
      }]}
    >
      <Text style={{ color: primary ? "#071018" : tokens.text, fontWeight: "700" }}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, borderRadius: 18, padding: 16, gap: 12 },
  block: { gap: 10 },
  row: { flexDirection: "row", gap: 8 },
  eyebrow: { fontSize: 12, fontWeight: "700", letterSpacing: 0.6 },
  title: { fontSize: 24, fontWeight: "800" },
  body: { fontSize: 16, lineHeight: 24 },
  small: { fontSize: 12, lineHeight: 18 },
  input: { borderWidth: 1, borderRadius: 14, minHeight: 96, padding: 12, fontSize: 16, textAlignVertical: "top" },
  button: { borderWidth: 1, borderRadius: 12, minHeight: 44, paddingHorizontal: 14, paddingVertical: 12, justifyContent: "center", flexGrow: 1 },
});
