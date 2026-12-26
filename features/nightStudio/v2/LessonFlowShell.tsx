import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StudioText } from "../StudioText";
import { NIGHT_STUDIO_THEME as T } from "../theme";
import { nightStudioHaptic } from "./haptics";
import { Guide } from "./Guide";
import { answerOnce, freshAttempt, optionOrder, type LessonReviewQuestion } from "./review";
import { useField } from "../LabContext";

export const LESSON_FLOW_STEPS = ["Learn", "Practice", "Review"] as const;
export type LessonFlowShellProps = {
  title: string;
  onLeavePractice?: () => void;
  takeaways: readonly string[];
  missionPrompt: string;
  reviewQuestions: LessonReviewQuestion[];
  children?: React.ReactNode;
  renderPractice?: () => React.ReactNode;
  watchAccessory?: React.ReactNode;
  onReplayLesson?: () => void;
  onNextLesson?: () => void;
  onBackToStudio?: () => void;
};

export function LessonFlowShell({
  title,
  onLeavePractice,
  takeaways,
  missionPrompt,
  reviewQuestions,
  children,
  renderPractice,
  watchAccessory,
  onReplayLesson,
  onNextLesson,
  onBackToStudio,
}: LessonFlowShellProps) {
  const prefix = reviewQuestions[0].id;
  const [stepIndex, setStepIndex] = useField(prefix + ".step", 0);
  const [attempt, setAttempt] = useField(prefix + ".review", freshAttempt);
  const [best, setBest] = useField(prefix + ".best", 0);
  const { answers } = attempt;
  const step = LESSON_FLOW_STEPS[stepIndex] ?? "Learn";
  const mastered = useMemo(
    () => reviewQuestions.filter((question) => answers[question.id] === question.correctIndex).length,
    [answers, reviewQuestions],
  );
  const answered = reviewQuestions.filter((q) => answers[q.id] !== undefined).length;
  React.useEffect(() => {
    if (mastered > best) setBest(mastered);
  }, [mastered, best, setBest]);

  async function goTo(next: number) {
    void nightStudioHaptic("selection");
    if (step === "Practice" && next !== 1) onLeavePractice?.();
    if (next === 2) setAttempt((current) => current);
    setStepIndex(Math.max(0, Math.min(LESSON_FLOW_STEPS.length - 1, next)));
  }

  function choose(question: LessonReviewQuestion, optionIndex: number) {
    if (answers[question.id] !== undefined) return;
    const correct = optionIndex === question.correctIndex;
    void nightStudioHaptic(correct ? "success" : "warning");
    setAttempt((current) => answerOnce(current, question.id, optionIndex));
  }

  function replay() {
    void nightStudioHaptic("impact");
    setAttempt(freshAttempt());
    setStepIndex(0);
    onReplayLesson?.();
  }

  return (
    <View style={styles.root} testID="night-studio-lesson-flow">
      <ScrollView key={step} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <LinearGradient colors={["#14110A", "#0E0F14"]} style={styles.top}>
          <StudioText style={styles.kicker}>LESSON</StudioText>
          <StudioText accessibilityRole="header" style={styles.title}>
            {title}
          </StudioText>
          <View style={styles.steps} accessibilityRole="tablist">
            {LESSON_FLOW_STEPS.map((label, index) => {
              const on = index === stepIndex;
              return (
                <Pressable
                  key={label}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => void goTo(index)}
                  style={({ pressed }) => [styles.step, on && styles.stepOn, pressed && styles.pressed]}
                >
                  <StudioText style={[styles.stepText, on && styles.stepTextOn]}>
                    {index + 1} {label}
                  </StudioText>
                </Pressable>
              );
            })}
          </View>
        </LinearGradient>

        <View style={styles.body}>
          {step === "Learn" ? (
            <View style={styles.beat} testID="night-studio-beat-watch">
              {watchAccessory}
              <Guide tips={takeaways} />
              <Pressable
                accessibilityRole="button"
                onPress={() => void goTo(1)}
                style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
              >
                <StudioText style={styles.ctaText}>Start Practice →</StudioText>
              </Pressable>
            </View>
          ) : null}

          {step === "Practice" ? (
            <View style={styles.beat} testID="night-studio-beat-practice">
              <View style={styles.mission}>
                <StudioText style={styles.missionText}>{missionPrompt}</StudioText>
              </View>
              {renderPractice ? renderPractice() : children}
              <Pressable
                accessibilityRole="button"
                onPress={() => void goTo(2)}
                style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
              >
                <StudioText style={styles.ctaText}>Review What You've Learned →</StudioText>
              </Pressable>
            </View>
          ) : null}

          {step === "Review" ? (
            <View style={styles.beat} testID="night-studio-beat-review">
              {reviewQuestions.map((question) => {
                const picked = answers[question.id];
                return (
                  <View key={question.id} style={styles.question}>
                    <StudioText style={styles.prompt}>{question.prompt}</StudioText>
                    {optionOrder(question, attempt.seed).map((optionIndex) => {
                      const option = question.options[optionIndex];
                      const selected = picked === optionIndex;
                      const revealed = picked !== undefined;
                      const correct = optionIndex === question.correctIndex;
                      return (
                        <Pressable
                          key={`${question.id}-${optionIndex}`}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: revealed, selected }}
                          disabled={revealed}
                          onPress={() => choose(question, optionIndex)}
                          style={({ pressed }) => [
                            styles.option,
                            selected && correct && styles.optionCorrect,
                            selected && !correct && styles.optionMiss,
                            revealed && correct && styles.optionCorrect,
                            pressed && !revealed && styles.pressed,
                          ]}
                        >
                          <StudioText style={styles.optionText}>
                            {revealed && correct ? "✓ " : selected ? "Your answer · " : ""}
                            {option}
                          </StudioText>
                        </Pressable>
                      );
                    })}
                    {picked !== undefined ? (
                      <StudioText style={styles.explain}>{question.explanation}</StudioText>
                    ) : null}
                  </View>
                );
              })}
              <View style={styles.summary} testID="night-studio-mastery-summary">
                <StudioText style={styles.summaryTitle}>
                  {mastered} of {reviewQuestions.length} correct · Best {best}
                </StudioText>
                <View style={styles.summaryRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={replay}
                    style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                  >
                    <StudioText style={styles.secondaryText}>Replay Lesson</StudioText>
                  </Pressable>
                  {answered === reviewQuestions.length && onNextLesson ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={onNextLesson}
                      style={({ pressed }) => [styles.ctaSmall, pressed && styles.pressed]}
                    >
                      <StudioText style={styles.ctaText}>Next Lesson</StudioText>
                    </Pressable>
                  ) : null}
                  {onBackToStudio ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={onBackToStudio}
                      style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                    >
                      <StudioText style={styles.secondaryText}>Back to Studio</StudioText>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  top: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: T.hairline,
  },
  kicker: { color: T.gold, fontSize: 11, fontWeight: "800", letterSpacing: 1.6 },
  title: { color: T.champagne, fontSize: 26, lineHeight: 32, fontWeight: "800" },
  steps: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  step: {
    borderWidth: 1,
    borderColor: T.hairline,
    backgroundColor: T.card,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 44,
    justifyContent: "center",
    maxWidth: "100%",
  },
  stepOn: { backgroundColor: T.gold, borderColor: T.gold },
  stepText: { color: T.champagne, fontSize: 12, fontWeight: "800" },
  stepTextOn: { color: T.ink },
  body: { padding: 18, gap: 16, paddingBottom: 40 },
  beat: { gap: 14 },
  pills: { gap: 8 },
  pill: {
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.card,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pillText: { color: T.champagne, fontWeight: "700" },
  cta: { minHeight: 50, borderRadius: 14, backgroundColor: T.gold, alignItems: "center", justifyContent: "center" },
  ctaSmall: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: T.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  ctaText: { color: T.ink, fontWeight: "800" },
  mission: {
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.surface,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  missionText: { color: T.champagne, fontWeight: "700", lineHeight: 22 },
  question: {
    gap: 8,
    borderWidth: 1,
    borderColor: T.hairline,
    backgroundColor: T.card,
    borderRadius: 16,
    padding: 14,
  },
  prompt: { color: T.text, fontWeight: "800" },
  option: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: T.hairline,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: "center",
  },
  optionCorrect: { borderColor: "#34D399", backgroundColor: "rgba(52,211,153,0.12)" },
  optionMiss: { borderColor: T.gold, backgroundColor: "rgba(212,175,55,0.12)" },
  optionText: { color: T.text },
  explain: { color: T.champagne, fontSize: 14, lineHeight: 20 },
  summary: {
    gap: 12,
    borderWidth: 1,
    borderColor: T.gold,
    backgroundColor: T.surface,
    borderRadius: 18,
    padding: 16,
  },
  summaryTitle: { color: T.champagne, fontSize: 20, fontWeight: "800" },
  summaryRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  secondary: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: { color: T.champagne, fontWeight: "800" },
  pressed: { opacity: 0.78 },
});
