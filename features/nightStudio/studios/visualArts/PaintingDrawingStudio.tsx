import { useField } from "../../LabContext";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import * as ImagePicker from "expo-image-picker";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import {
  HARMONY_KINDS,
  LIGHT_DIRECTIONS,
  LIGHT_DIRECTION_LABELS,
  MEDIUM_LESSONS,
  RUBRIC_LABELS,
  VALUE_STEPS,
  VALUE_STEP_LABELS,
  contrastPlainEnglish,
  goldenSpiralCanvasPoints,
  gradeMediumQuiz,
  harmonyContrastReport,
  harmonyKindLabel,
  harmonySwatches,
  hslToHex,
  layerOrderIsCorrect,
  lightDirectionHint,
  mediumById,
  mediumDisplayName,
  mediumQuizFor,
  moveLayerStep,
  scoreArtworkRubric,
  scoreComposition,
  scoreGoldenSpiral,
  scoreLeadingLines,
  shuffledLayering,
  valueOrderHint,
  valueScale,
  type HarmonyKind,
  type LightDirection,
  type MediumId,
  type Point,
} from "./artStudioEngine";
import { Card, ChipRow, Collapsible, GoldButton, Meter, PanSlider, StudioText } from "./studioUi";
import { VISUAL_ARTS_THEME as T } from "./theme";
import {
  PAINTING_LESSONS,
  nextVisualArtsLessonId,
} from "./visualArtsLessons";

const TABS = [
  { id: "compose", label: "Composition" },
  { id: "color", label: "Color & Light" },
  { id: "medium", label: "Medium Lab" },
  { id: "critique", label: "Critique" },
];

const LESSON_TAB: Record<string, string> = {
  composition: "compose",
  "color-light": "color",
  medium: "medium",
  critique: "critique",
};

function OverlayCanvas({
  focal,
  horizon,
  vanishing,
  showThirds,
  showSpiral,
  showLines,
  onFocal,
  onHorizon,
}: {
  focal: Point;
  horizon: number;
  vanishing: Point;
  showThirds: boolean;
  showSpiral: boolean;
  showLines: boolean;
  onFocal: (p: Point) => void;
  onHorizon: (y: number) => void;
}) {
  const size = useRef({ w: 1, h: 1 });
  const drag = useRef<"focal" | "horizon" | null>(null);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const x = evt.nativeEvent.locationX / size.current.w;
          const y = evt.nativeEvent.locationY / size.current.h;
          drag.current = Math.abs(y - horizon) < 0.06 ? "horizon" : "focal";
          if (drag.current === "horizon") onHorizon(y);
          else onFocal({ x, y });
        },
        onPanResponderMove: (evt) => {
          const x = Math.max(0.04, Math.min(0.96, evt.nativeEvent.locationX / size.current.w));
          const y = Math.max(0.06, Math.min(0.94, evt.nativeEvent.locationY / size.current.h));
          if (drag.current === "horizon") onHorizon(y);
          else onFocal({ x, y });
        },
      }),
    [horizon, onFocal, onHorizon],
  );

  const spiral = goldenSpiralCanvasPoints(320, 200, 36)
    .map((point, i) => `${i === 0 ? "M" : "L"} ${point.x} ${point.y}`)
    .join(" ");

  return (
    <View
      {...pan.panHandlers}
      onLayout={(e) => {
        size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
      }}
      style={styles.canvas}
      accessibilityLabel="Composition canvas. Drag the gold subject or the horizon line."
    >
      <Svg width="100%" height="100%" viewBox="0 0 320 200">
        <Rect x={0} y={0} width={320} height={200} fill="#101014" />
        <Rect x={0} y={horizon * 200} width={320} height={200} fill="#1A1814" />
        {showThirds ? (
          <>
            <Line x1={106.6} y1={0} x2={106.6} y2={200} stroke={T.gold} strokeOpacity={0.7} />
            <Line x1={213.3} y1={0} x2={213.3} y2={200} stroke={T.gold} strokeOpacity={0.7} />
            <Line x1={0} y1={66.6} x2={320} y2={66.6} stroke={T.gold} strokeOpacity={0.7} />
            <Line x1={0} y1={133.3} x2={320} y2={133.3} stroke={T.gold} strokeOpacity={0.7} />
            {[106.6, 213.3].map((x) =>
              [66.6, 133.3].map((y) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={4} fill={T.goldBright} />),
            )}
          </>
        ) : null}
        {showSpiral ? <Path d={spiral} stroke={T.goldBright} strokeWidth={2} fill="none" /> : null}
        {showLines ? (
          <>
            <Line x1={vanishing.x * 320} y1={vanishing.y * 200} x2={0} y2={200} stroke={T.muted} />
            <Line x1={vanishing.x * 320} y1={vanishing.y * 200} x2={320} y2={200} stroke={T.muted} />
            <Line x1={vanishing.x * 320} y1={vanishing.y * 200} x2={focal.x * 320} y2={focal.y * 200} stroke={T.gold} />
          </>
        ) : null}
        <Line x1={0} y1={horizon * 200} x2={320} y2={horizon * 200} stroke={T.goldBright} strokeWidth={2} />
        <Circle cx={focal.x * 320} cy={focal.y * 200} r={12} fill={T.gold} stroke={T.goldBright} strokeWidth={2} />
      </Svg>
    </View>
  );
}

function ValueSphere({ direction }: { direction: LightDirection }) {
  const scale = valueScale(direction);
  const hx = direction === "right" ? 78 : direction === "left" ? 42 : direction === "rim" ? 86 : 60;
  const hy = direction === "top" ? 32 : 48;
  return (
    <Svg width={140} height={140} accessibilityLabel={`Value sphere lit ${LIGHT_DIRECTION_LABELS[direction]}`}>
      <Circle cx={70} cy={70} r={48} fill="#3A3428" />
      <Circle cx={hx} cy={hy} r={direction === "front" ? 22 : 16} fill="#F5D77F" opacity={0.9} />
      <Circle cx={70} cy={78} r={28} fill="#2A241C" opacity={direction === "front" ? 0.28 : 0.55} />
      <Circle cx={direction === "left" ? 88 : 52} cy={86} r={10} fill="#8A7A55" opacity={scale.reflectedLight.value / 10} />
      <Path d="M30 118 Q70 132 110 118" stroke="#09090B" strokeWidth={10} opacity={direction === "front" ? 0.35 : 0.7} />
    </Svg>
  );
}

export default function PaintingDrawingStudio() {
  const [lessonId, setLessonId] = useField("lessonId", PAINTING_LESSONS[0].id);
  const [tab, setTab] = useField("tab", "compose");
  const [focal, setFocal] = useField<Point>("focal", { x: 0.5, y: 0.5 });
  const [horizon, setHorizon] = useField("horizon", 0.5);
  const [vanishing] = useState<Point>({ x: 0.62, y: 0.42 });
  const [showThirds, setShowThirds] = useField("showThirds", true);
  const [showSpiral, setShowSpiral] = useField("showSpiral", false);
  const [showLines, setShowLines] = useField("showLines", false);
  const [detailsOpen, setDetailsOpen] = useField("detailsOpen", false);
  const [colorPane, setColorPane] = useField<"colors" | "light">("colorPane", "colors");
  const [colorDetailsOpen, setColorDetailsOpen] = useField("colorDetailsOpen", false);
  const [hue, setHue] = useField("hue", 38);
  const [sat, setSat] = useField("sat", 62);
  const [lit, setLit] = useField("lit", 52);
  const [harmony, setHarmony] = useField<HarmonyKind>("harmony", "complementary");
  const [direction, setDirection] = useField<LightDirection>("direction", "left");
  const [medium, setMedium] = useField<MediumId>("medium", "oil");
  const [answers, setAnswers] = useField<Record<string, number>>("answers", {});
  const [quiz, setQuiz] = useState<ReturnType<typeof gradeMediumQuiz> | null>(null);
  const [layerSteps, setLayerSteps] = useField("layerSteps", () => shuffledLayering("oil", 3));
  const [layerResult, setLayerResult] = useField("layerResult", "");
  const [photo, setPhoto] = useState<string | null>(null);
  const [title, setTitle] = useField("title", "Night study");
  const [note, setNote] = useField("note", "");
  const [rubric, setRubric] = useField("rubric", { composition: 3, value: 3, color: 3 });
  const [critique, setCritique] = useState("");
  const [lineNotesOpen, setLineNotesOpen] = useField("lineNotesOpen", false);


  const lesson = PAINTING_LESSONS.find((item) => item.id === lessonId) ?? PAINTING_LESSONS[0];
  const nextId = nextVisualArtsLessonId(PAINTING_LESSONS, lesson.id);
  const composition = scoreComposition(focal, horizon);
  const spiralScore = scoreGoldenSpiral(focal);
  const lineScore = scoreLeadingLines(focal, vanishing);
  const swatches = harmonySwatches({ h: hue, s: sat, l: lit }, harmony);
  const contrastPairs = harmonyContrastReport(swatches);
  const values = valueScale(direction);
  const mediumLesson = mediumById(medium);
  const quizItems = mediumQuizFor(medium);
  const scored = scoreArtworkRubric(rubric);
  const photoUrlRef = useRef<string | null>(null);

  function chooseLesson(id: string) { setTab(LESSON_TAB[id] ?? "compose"); setLessonId(id); }

  function revokePhotoUrl(uri: string | null) {
    if (uri && uri.startsWith("blob:") && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(uri);
    }
  }

  function replacePhoto(next: string | null) {
    if (photoUrlRef.current && photoUrlRef.current !== next) revokePhotoUrl(photoUrlRef.current);
    photoUrlRef.current = next && next.startsWith("blob:") ? next : null;
    setPhoto(next);
  }

  useEffect(() => {
    return () => revokePhotoUrl(photoUrlRef.current);
  }, []);

  function chooseMedium(id: string) {
    const next = id as MediumId;
    setMedium(next);
    setQuiz(null);
    setLayerSteps(shuffledLayering(next, next.length + 5));
    setLayerResult("");
  }

  async function pickArtwork() {
    if (Platform.OS === "web") {
      const doc = (globalThis as { document?: Document }).document;
      if (!doc) return;
      const input = doc.createElement("input");
      input.type = "file";
      input.accept = "image/jpeg,image/png,image/webp";
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        replacePhoto(URL.createObjectURL(file));
      };
      input.click();
      return;
    }
    // The system picker grants access to the selected item without broad library access.
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
      if (!result.canceled) replacePhoto(result.assets[0]?.uri ?? null);
    } catch {
      setCritique("Couldn’t open the photo. You can try again or continue with your own scores.");
    }
  }

  function runCritique() {

    const local = [
      `Score ${scored.total}/${scored.max}.`,
      ...scored.notes,
      photo
        ? "Your photo is for reference. The notes use your scores, not the image."
        : "No photo yet. Score the study from memory or add one to look at.",
    ].join(" ");
    setCritique(local);

  }

  const practice = (
    <View style={styles.practice}>
      <StudioText title>Painting & Drawing</StudioText>
      <StudioText muted>
        Place your subject, mix colors that work together, learn light and shadow, then get feedback on your own art.
      </StudioText>
      <ChipRow options={TABS} value={tab} onChange={setTab} />

      {tab === "compose" ? (
        <Card>
          <StudioText gold>Place the subject</StudioText>
          <StudioText muted>Drag the gold disc to move the subject. Drag near the bright line to raise or lower the horizon.</StudioText>
          <View style={styles.row}>
            <GoldButton label="Rule of thirds" selected={showThirds} onPress={() => setShowThirds((v) => !v)} />
            <GoldButton label="Golden spiral" selected={showSpiral} onPress={() => setShowSpiral((v) => !v)} />
            <GoldButton label="Leading lines" selected={showLines} onPress={() => setShowLines((v) => !v)} />
          </View>
          <OverlayCanvas
            focal={focal}
            horizon={horizon}
            vanishing={vanishing}
            showThirds={showThirds}
            showSpiral={showSpiral}
            showLines={showLines}
            onFocal={setFocal}
            onHorizon={setHorizon}
          />
          <StudioText gold>Overall {composition.overall} · thirds exercise</StudioText>
          <StudioText muted>Try centering the subject for symmetry, then shift it to a third for movement. This score measures the exercise, not artistic quality.</StudioText>
          <View style={styles.row}>
            <GoldButton label="Center" onPress={() => setFocal({x: 0.5, y: 0.5})}/>
            <GoldButton label="Upper third" onPress={() => setFocal({x: 2/3, y: 1/3})}/>
            <GoldButton label="Lower horizon" onPress={() => setHorizon(2/3)}/>
          </View>
          <StudioText>{composition.critique}</StudioText>
          <Collapsible label="See detailed scores ▾" open={detailsOpen} onToggle={() => setDetailsOpen((v) => !v)}>
            <Meter label="Rule of thirds" value={composition.thirds} hint="100 means the subject sits on a power point." />
            <Meter label="Balance" value={composition.balance} />
            <Meter label="Tension" value={composition.tension} hint="A little tension keeps the picture awake." />
            <Meter label="Horizon" value={composition.horizon} />
            {showSpiral ? <Meter label="Golden spiral" value={spiralScore} /> : null}
            {showLines ? <Meter label="Leading lines" value={lineScore} /> : null}
          </Collapsible>
        </Card>
      ) : null}

      {tab === "color" ? (
        <Card>
          <StudioText gold>Color and light</StudioText>
          <ChipRow
            options={[
              { id: "colors", label: "Colors" },
              { id: "light", label: "Light & shadow" },
            ]}
            value={colorPane}
            onChange={(id) => setColorPane(id as "colors" | "light")}
          />
          {colorPane === "colors" ? (
            <>
              <PanSlider label="Color" value={hue} min={0} max={360} onChange={setHue} />
              <PanSlider label="Vividness" value={sat} min={8} max={100} onChange={setSat} />
              <PanSlider label="Brightness" value={lit} min={12} max={88} onChange={setLit} />
              <ChipRow
                options={HARMONY_KINDS.map((id) => ({ id, label: harmonyKindLabel(id) }))}
                value={harmony}
                onChange={(id) => setHarmony(id as HarmonyKind)}
              />
              <View style={styles.swatchRow}>
                {swatches.map((swatch) => (
                  <View key={swatch.role} style={styles.swatchWrap}>
                    <View style={[styles.swatch, { backgroundColor: swatch.hex }]} />
                    <StudioText muted>{swatch.role}</StudioText>
                  </View>
                ))}
              </View>
              {contrastPairs.some((pair) => !pair.aa) ? (
                <StudioText>{contrastPlainEnglish(false)}</StudioText>
              ) : (
                <StudioText muted>{contrastPlainEnglish(true)}</StudioText>
              )}
              <Collapsible label="Color details ▾" open={colorDetailsOpen} onToggle={() => setColorDetailsOpen((v) => !v)}>
                <StudioText muted>Base {hslToHex({ h: hue, s: sat, l: lit })}</StudioText>
                {swatches.map((swatch) => (
                  <StudioText key={`${swatch.role}-hex`}>{swatch.role} {swatch.hex}</StudioText>
                ))}
                {contrastPairs.map((pair) => (
                  <StudioText key={`${pair.a}-${pair.b}`}>
                    {pair.a} vs {pair.b}: {pair.ratio.toFixed(2)}. {contrastPlainEnglish(pair.aa)}
                  </StudioText>
                ))}
              </Collapsible>
            </>
          ) : (
            <>
              <ChipRow
                options={LIGHT_DIRECTIONS.map((id) => ({ id, label: LIGHT_DIRECTION_LABELS[id] }))}
                value={direction}
                onChange={(id) => setDirection(id as LightDirection)}
              />
              <ValueSphere direction={direction} />
              <StudioText>{lightDirectionHint(direction)}</StudioText>
              {VALUE_STEPS.map((step) => (
                <Meter
                  key={step}
                  label={VALUE_STEP_LABELS[step]}
                  value={values[step].value}
                  max={10}
                  hint={values[step].note}
                />
              ))}
              <StudioText muted>{valueOrderHint(direction, values)}</StudioText>
            </>
          )}
        </Card>
      ) : null}

      {tab === "medium" ? (
        <Card>
          <StudioText gold>Medium Lab</StudioText>
          <ChipRow
            options={MEDIUM_LESSONS.map((item) => ({ id: item.id, label: mediumDisplayName(item.id) }))}
            value={medium}
            onChange={chooseMedium}
          />
          <StudioText>{mediumDisplayName(medium)}: layering order</StudioText>
          {mediumLesson.layering.map((step, i) => (
            <StudioText key={step}>
              {i + 1}. {step}
            </StudioText>
          ))}
          <StudioText muted>{mediumLesson.drying}</StudioText>
          <StudioText muted>{mediumLesson.blending}</StudioText>
          <StudioText>Watch for: {mediumLesson.mistake}</StudioText>
          <StudioText gold>Layer Order</StudioText>
          <StudioText muted>Put the four steps in the order this medium wants.</StudioText>
          {layerSteps.map((step, index) => (
            <View key={`${step}-${index}`} style={styles.layerRow}>
              <StudioText>{index + 1}. {step}</StudioText>
              <View style={styles.row}>
                <GoldButton
                  label="Up"
                  disabled={index === 0}
                  onPress={() => {
                    setLayerSteps((prev) => moveLayerStep(prev, index, index - 1));
                    setLayerResult("");
                  }}
                />
                <GoldButton
                  label="Down"
                  disabled={index === layerSteps.length - 1}
                  onPress={() => {
                    setLayerSteps((prev) => moveLayerStep(prev, index, index + 1));
                    setLayerResult("");
                  }}
                />
              </View>
            </View>
          ))}
          <GoldButton
            label="Check layer order"
            onPress={() =>
              setLayerResult(
                layerOrderIsCorrect(medium, layerSteps)
                  ? "Layer order holds. Nice work."
                  : "Not yet. Match the numbered list above.",
              )
            }
          />
          {layerResult ? <StudioText>{layerResult}</StudioText> : null}
          <StudioText gold>Quick check</StudioText>
          {quizItems.map((item) => (
            <View key={item.id} style={styles.quiz}>
              <StudioText>{item.prompt}</StudioText>
              {item.choices.map((choice, index) => (
                <GoldButton
                  key={choice}
                  label={choice}
                  selected={answers[item.id] === index}
                  onPress={() => setAnswers((prev) => ({ ...prev, [item.id]: index }))}
                />
              ))}
            </View>
          ))}
          <GoldButton label="Check answers" onPress={() => setQuiz(gradeMediumQuiz(answers, medium))} />
          {quiz ? (
            <StudioText>
              Score {quiz.score}/{quiz.total}. {quiz.results.filter((r) => !r.correct).map((r) => r.teach).join(" ") || "Every rule held."}
            </StudioText>
          ) : null}
        </Card>
      ) : null}

      {tab === "critique" ? (
        <Card>
          <StudioText gold>Look at your own art</StudioText>
          <StudioText muted>
            Add a photo if you want. It stays on this device so you can look at it while you read. Only your notes, title, scores and practice settings are saved here. This tool does not upload or analyze your photo.
          </StudioText>
          <GoldButton label={photo ? "Replace photo" : "Add artwork photo"} onPress={() => void pickArtwork()} />
          {photo && <GoldButton label="Remove photo" onPress={() => replacePhoto(null)} />}
          {photo ? <Image source={{ uri: photo }} style={styles.photo} accessibilityLabel="Artwork photo on this device" /> : null}
          <TextInput
            maxLength={120} accessibilityLabel="Study title"
            value={title}
            onChangeText={setTitle}
            placeholder="Study title"
            placeholderTextColor={T.muted}
            style={styles.input}
          />
          <TextInput
            maxLength={4000} accessibilityLabel="Study notes"
            value={note}
            onChangeText={setNote}
            placeholder="What were you trying to solve?"
            placeholderTextColor={T.muted}
            style={[styles.input, styles.area]}
            multiline
          />
          {(["composition", "value", "color"] as const).map((key) => (
            <View key={key} style={styles.row}>
              <StudioText>{RUBRIC_LABELS[key]}</StudioText>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable key={n} accessibilityRole="button" accessibilityLabel={RUBRIC_LABELS[key] + " " + n + " of 5"} accessibilityState={{selected:rubric[key]===n}} onPress={() => setRubric((prev) => ({ ...prev, [key]: n }))} style={[styles.score, rubric[key] === n ? styles.scoreOn : null]}>
                  <StudioText style={rubric[key] === n ? { color: T.ink } : undefined}>{n}</StudioText>
                </Pressable>
              ))}
            </View>
          ))}
          <GoldButton label="Get local feedback" onPress={() => void runCritique()} />
          {critique ? (
            <>
              <StudioText gold>On-device feedback</StudioText>
              <StudioText>{critique.split("\n")[0]}</StudioText>
              <Collapsible
                label="See line-by-line tips ▾"
                open={lineNotesOpen}
                onToggle={() => setLineNotesOpen((v) => !v)}
              >
                {critique.split("\n").slice(1).filter(Boolean).map((line) => (
                  <StudioText key={line}>{line}</StudioText>
                ))}
                {scored.notes.map((item) => (
                  <StudioText key={item}>{item}</StudioText>
                ))}
              </Collapsible>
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
          options={PAINTING_LESSONS.map((item) => ({ id: item.id, label: item.title }))}
          value={lesson.id}
          onChange={chooseLesson}
        />
      }
      onNextLesson={nextId ? () => chooseLesson(nextId) : undefined}
      renderPractice={() => practice}
    />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: T.bg },
  practice: { gap: 12 },
  canvas: { height: 220, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: T.border },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  swatchRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  swatchWrap: { width: 92, gap: 4 },
  swatch: { height: 52, borderRadius: 8, borderWidth: 1, borderColor: T.border },
  quiz: { gap: 8, paddingVertical: 6 },
  layerRow: { gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: T.border },
  photo: { width: "100%", height: 180, borderRadius: 10, backgroundColor: T.border },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    color: T.text,
    paddingHorizontal: 12,
    backgroundColor: T.bg,
  },
  area: { minHeight: 80, paddingVertical: 10 },
  score: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: T.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.bg,
  },
  scoreOn: { backgroundColor: T.gold },
});
