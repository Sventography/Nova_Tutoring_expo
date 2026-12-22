import React, { useMemo, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import type { SubscriptionTier } from "../types";
import {
  APERTURES,
  EXPOSURE_CHALLENGES,
  ISOS,
  LIGHTING_SETUPS,
  LIGHT_THE_FACE_ROUNDS,
  SHOT_TYPES,
  SHUTTERS,
  backgroundBlurPx,
  buildFrameCritiquePrompt,
  challengeById,
  challengeFeedback,
  critiqueStoryboard,
  exposureMeter,
  exposurePlainStatus,
  exposureValue,
  formatAperture,
  formatEv,
  formatShutter,
  gradeLightTheFace,
  lightingById,
  lightingMood,
  lightingRatioCopy,
  motionBlurRating,
  noiseRating,
  sceneEvForChallenge,
  shotById,
  shotTypeLabel,
  verifyChallenge,
  type LightingSetupId,
  type ShotTypeId,
  type StoryboardShot,
} from "./cameraEngine";
import { critiqueMentorLabel, requestStudioCritique } from "./critiqueClient";
import { Card, ChipRow, Collapsible, GoldButton, Meter, Stepper, StudioText } from "./studioUi";
import { VISUAL_ARTS_THEME as T } from "./theme";
import {
  CINEMA_LESSONS,
  nextVisualArtsLessonId,
  visualArtsLessonVideo,
} from "./visualArtsLessons";

const TABS = [
  { id: "exposure", label: "Exposure" },
  { id: "lighting", label: "Lighting" },
  { id: "shots", label: "Shot List" },
];

function stepIndex<T>(list: readonly T[], value: T, dir: number) {
  const i = Math.max(0, list.indexOf(value));
  return list[Math.max(0, Math.min(list.length - 1, i + dir))];
}

function ExposurePreview({
  aperture,
  shutter,
  iso,
  meter,
}: {
  aperture: number;
  shutter: number;
  iso: number;
  meter: number;
}) {
  const blur = backgroundBlurPx(aperture);
  const motion = motionBlurRating(shutter);
  const grain = noiseRating(iso);
  const brightness = Math.max(0.18, Math.min(1, 0.55 + meter * 0.14));
  return (
    <View style={styles.preview} accessibilityLabel="Simulated exposure preview">
      <View style={[styles.previewSky, { opacity: brightness }]} />
      <View
        style={[
          styles.bokeh,
          {
            width: 70 + blur * 2,
            height: 70 + blur * 2,
            borderRadius: 40,
            opacity: 0.25 + blur / 40,
            left: 18,
            top: 22,
          },
        ]}
      />
      <View
        style={[
          styles.subject,
          {
            transform: [{ translateX: motion / 8 }],
            opacity: 0.95,
          },
        ]}
      />
      {Array.from({ length: Math.round(grain / 8) }, (_, i) => (
        <View
          key={i}
          style={[
            styles.grain,
            { left: (i * 37) % 280, top: (i * 53) % 140, opacity: 0.15 + grain / 200 },
          ]}
        />
      ))}
    </View>
  );
}

function LightingFloor({ setupId }: { setupId: LightingSetupId }) {
  const setup = LIGHTING_SETUPS.find((item) => item.id === setupId) ?? LIGHTING_SETUPS[0];
  const map = (p: { x: number; y: number }) => ({ x: 20 + p.x * 260, y: 16 + p.y * 150 });
  const key = map(setup.key);
  const fill = setup.fillPos ? map(setup.fillPos) : null;
  const rim = setup.rim ? map(setup.rim) : null;
  return (
    <Svg width="100%" height={190} viewBox="0 0 300 190" accessibilityLabel={`${setup.name} top-down lighting floorplan`}>
      <Rect x={0} y={0} width={300} height={190} fill="#101014" />
      <Rect x={118} y={78} width={64} height={44} rx={8} fill="#2A241C" stroke={T.gold} />
      <SvgText x={150} y={104} fill={T.text} fontSize={11} textAnchor="middle">
        Subject
      </SvgText>
      <Circle cx={150} cy={168} r={10} fill={T.surface} stroke={T.goldBright} />
      <SvgText x={150} y={186} fill={T.muted} fontSize={10} textAnchor="middle">
        Camera
      </SvgText>
      <Line x1={key.x} y1={key.y} x2={150} y2={100} stroke={T.goldBright} strokeDasharray="4 3" />
      <Circle cx={key.x} cy={key.y} r={12} fill={T.gold} />
      <SvgText x={key.x} y={key.y - 16} fill={T.goldBright} fontSize={10} textAnchor="middle">
        Key
      </SvgText>
      {fill ? (
        <>
          <Line x1={fill.x} y1={fill.y} x2={150} y2={100} stroke={T.muted} strokeDasharray="3 3" />
          <Circle cx={fill.x} cy={fill.y} r={10} fill="#8A7A55" />
          <SvgText x={fill.x} y={fill.y - 14} fill={T.muted} fontSize={10} textAnchor="middle">
            Fill
          </SvgText>
        </>
      ) : null}
      {rim ? (
        <>
          <Line x1={rim.x} y1={rim.y} x2={150} y2={100} stroke={T.gold} strokeDasharray="2 3" />
          <Circle cx={rim.x} cy={rim.y} r={9} fill={T.goldBright} />
          <SvgText x={rim.x} y={rim.y - 14} fill={T.goldBright} fontSize={10} textAnchor="middle">
            Rim
          </SvgText>
        </>
      ) : null}
    </Svg>
  );
}

export default function CinematographyStudio({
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
  const [lessonId, setLessonId] = useState(CINEMA_LESSONS[0].id);
  const [tab, setTab] = useState("exposure");
  const [aperture, setAperture] = useState<(typeof APERTURES)[number]>(2.8);
  const [shutter, setShutter] = useState<(typeof SHUTTERS)[number]>(1 / 60);
  const [iso, setIso] = useState<(typeof ISOS)[number]>(400);
  const [sceneEv, setSceneEv] = useState(sceneEvForChallenge(EXPOSURE_CHALLENGES[0].id));
  const [challengeId, setChallengeId] = useState(EXPOSURE_CHALLENGES[0].id);
  const [challengeResult, setChallengeResult] = useState("");
  const [completed, setCompleted] = useState<string[]>([]);
  const [nerdOpen, setNerdOpen] = useState(false);
  const [setupId, setSetupId] = useState<LightingSetupId>("rembrandt");
  const [keyStops, setKeyStops] = useState(4);
  const [fillStops, setFillStops] = useState(2);
  const [faceRound, setFaceRound] = useState(0);
  const [facePick, setFacePick] = useState<LightingSetupId | null>(null);
  const [shotType, setShotType] = useState<ShotTypeId>("MS");
  const [shotPickerOpen, setShotPickerOpen] = useState(false);
  const [action, setAction] = useState("Mara waits under the station clock.");
  const [shots, setShots] = useState<StoryboardShot[]>([
    { id: "s1", type: "WS", action: "Night platform, Mara small in frame." },
    { id: "s2", type: "MCU", action: "She checks the dark tunnel." },
  ]);
  const [frameCritique, setFrameCritique] = useState("");
  const [frameSource, setFrameSource] = useState<"local" | "ai">("local");

  const lesson = CINEMA_LESSONS.find((item) => item.id === lessonId) ?? CINEMA_LESSONS[0];
  const video = visualArtsLessonVideo("cinematography", lesson.id);
  const nextId = nextVisualArtsLessonId(CINEMA_LESSONS, lesson.id);
  const ev = exposureValue(aperture, shutter, iso);
  const meter = exposureMeter(ev, sceneEv);
  const mood = lightingMood(setupId, keyStops, fillStops);
  const board = critiqueStoryboard(shots);
  const shot = shotById(shotType);
  const challenge = useMemo(() => challengeById(challengeId), [challengeId]);
  const round = LIGHT_THE_FACE_ROUNDS[faceRound % LIGHT_THE_FACE_ROUNDS.length];

  function changeSetting<T>(setter: (value: T) => void, value: T) {
    setter(value);
    setChallengeResult("");
  }

  function chooseChallenge(id: string) {
    setChallengeId(id);
    setSceneEv(sceneEvForChallenge(id));
    setChallengeResult("");
  }

  function runChallenge() {
    const result = verifyChallenge(challenge.id, { aperture, shutter, iso });
    setChallengeResult(`${challengeFeedback(result.ok, result.meter)} ${result.ok ? "" : result.teach}`.trim());
    if (result.ok) {
      setCompleted((prev) => (prev.includes(challenge.id) ? prev : [...prev, challenge.id]));
    }
  }

  async function runFrameCritique() {
    const local = `Coverage ${board.score}. ${board.notes.join(" ")}`;
    const result = await requestStudioCritique({
      prompt: buildFrameCritiquePrompt(shots),
      localBody: local,
    });
    setFrameSource(result.source);
    setFrameCritique(result.body);
  }

  const practice = (
    <View style={styles.practice}>
      <StudioText title>Cinematography & Photography</StudioText>
      <StudioText muted>
        Balance brightness, light a face, and build a shot list that covers a scene.
      </StudioText>
      <ChipRow
        options={TABS}
        value={tab}
        onChange={(id) => {
          setTab(id);
        }}
      />

      {tab === "exposure" ? (
        <Card>
          <StudioText gold>Balance the exposure</StudioText>
          <StudioText muted>Change one control, then watch the preview and the brightness line.</StudioText>
          <Stepper
            label="Aperture"
            display={formatAperture(aperture)}
            onDec={() => changeSetting(setAperture, stepIndex(APERTURES, aperture, -1))}
            onInc={() => changeSetting(setAperture, stepIndex(APERTURES, aperture, 1))}
          />
          <Stepper
            label="Shutter"
            display={formatShutter(shutter)}
            onDec={() => changeSetting(setShutter, stepIndex(SHUTTERS, shutter, 1))}
            onInc={() => changeSetting(setShutter, stepIndex(SHUTTERS, shutter, -1))}
          />
          <Stepper
            label="ISO"
            display={String(iso)}
            onDec={() => changeSetting(setIso, stepIndex(ISOS, iso, -1))}
            onInc={() => changeSetting(setIso, stepIndex(ISOS, iso, 1))}
          />
          <StudioText gold>{exposurePlainStatus(meter)}</StudioText>
          <Meter label="Background blur" value={backgroundBlurPx(aperture)} max={18} />
          <Meter label="Motion blur" value={motionBlurRating(shutter)} />
          <Meter label="Grain" value={noiseRating(iso)} />
          <ExposurePreview aperture={aperture} shutter={shutter} iso={iso} meter={meter} />
          <Collapsible label="For camera nerds ▾" open={nerdOpen} onToggle={() => setNerdOpen((v) => !v)}>
            <StudioText muted>EV = log2(N² / t) − log2(ISO / 100)</StudioText>
            <StudioText>
              Camera {formatEv(ev)} · meter {meter >= 0 ? "+" : ""}
              {meter.toFixed(2)} · scene {sceneEv}
            </StudioText>
          </Collapsible>
          <StudioText gold>Exposure challenges</StudioText>
          <View style={styles.dots} accessibilityLabel={`${completed.length} of 4 challenges complete`}>
            {EXPOSURE_CHALLENGES.map((item) => (
              <View key={item.id} style={[styles.dot, completed.includes(item.id) ? styles.dotOn : null]} />
            ))}
          </View>
          <ChipRow
            options={EXPOSURE_CHALLENGES.map((item) => ({ id: item.id, label: item.title }))}
            value={challengeId}
            onChange={chooseChallenge}
          />
          <StudioText>{challenge.brief}</StudioText>
          <GoldButton label="Check this exposure" onPress={runChallenge} />
          {challengeResult ? <StudioText>{challengeResult}</StudioText> : null}
        </Card>
      ) : null}

      {tab === "lighting" ? (
        <Card>
          <StudioText gold>Light the face</StudioText>
          <ChipRow
            options={LIGHTING_SETUPS.map((item) => ({ id: item.id, label: item.name }))}
            value={setupId}
            onChange={(id) => setSetupId(id as LightingSetupId)}
          />
          <LightingFloor setupId={setupId} />
          <StudioText>{mood.setup.keyAngle}</StudioText>
          <StudioText muted>{mood.setup.fill}</StudioText>
          <Stepper label="Main light brightness" display={String(keyStops)} onDec={() => setKeyStops((v) => Math.max(0, v - 1))} onInc={() => setKeyStops((v) => Math.min(8, v + 1))} />
          <Stepper label="Fill light brightness" display={String(fillStops)} onDec={() => setFillStops((v) => Math.max(0, v - 1))} onInc={() => setFillStops((v) => Math.min(8, v + 1))} />
          <StudioText gold>{lightingRatioCopy(keyStops, fillStops)}</StudioText>
          <StudioText gold>Light the Face</StudioText>
          <StudioText>{round.prompt}</StudioText>
          <ChipRow
            options={round.choices.map((id) => ({ id, label: lightingById(id).name }))}
            value={facePick ?? ""}
            onChange={(id) => setFacePick(id as LightingSetupId)}
          />
          {facePick ? (
            <StudioText>
              {gradeLightTheFace(round.id, facePick) ? "Yes. That shadow matches." : "Not yet. Read the shadow again."}
            </StudioText>
          ) : null}
          <GoldButton
            label="Next lighting clue"
            onPress={() => {
              setFaceRound((value) => value + 1);
              setFacePick(null);
            }}
          />
        </Card>
      ) : null}

      {tab === "shots" ? (
        <Card>
          <StudioText gold>Shot list</StudioText>
          <Collapsible
            label={`Shot type: ${shotTypeLabel(shotType)} ▾`}
            open={shotPickerOpen}
            onToggle={() => setShotPickerOpen((v) => !v)}
          >
            <ChipRow
              options={SHOT_TYPES.map((item) => ({ id: item.id, label: shotTypeLabel(item.id) }))}
              value={shotType}
              onChange={(id) => {
                setShotType(id as ShotTypeId);
                setShotPickerOpen(false);
              }}
            />
          </Collapsible>
          <StudioText>
            {shotTypeLabel(shotType)}: {shot.frame}
          </StudioText>
          <StudioText muted>{shot.use}</StudioText>
          <TextInput
            value={action}
            onChangeText={setAction}
            placeholder="What happens in this shot?"
            placeholderTextColor={T.muted}
            style={styles.input}
          />
          <GoldButton
            label="Add shot to list"
            onPress={() =>
              setShots((prev) => [...prev, { id: `s${Date.now()}`, type: shotType, action }])
            }
          />
          {shots.map((item, index) => (
            <View key={item.id} style={styles.shotRow}>
              <StudioText>
                {index + 1}. {shotTypeLabel(item.type)} — {item.action}
              </StudioText>
              <View style={styles.row}>
                <GoldButton
                  label="Up"
                  disabled={index === 0}
                  onPress={() =>
                    setShots((prev) => {
                      const next = prev.slice();
                      [next[index - 1], next[index]] = [next[index], next[index - 1]];
                      return next;
                    })
                  }
                />
                <GoldButton
                  label="Down"
                  disabled={index === shots.length - 1}
                  onPress={() =>
                    setShots((prev) => {
                      const next = prev.slice();
                      [next[index + 1], next[index]] = [next[index], next[index + 1]];
                      return next;
                    })
                  }
                />
                <GoldButton
                  label="Remove"
                  onPress={() => setShots((prev) => prev.filter((shotItem) => shotItem.id !== item.id))}
                />
              </View>
            </View>
          ))}
          <Meter label="Coverage score" value={board.score} />
          {board.notes.map((note) => (
            <StudioText key={note} muted>
              {note}
            </StudioText>
          ))}
          <GoldButton label="Get feedback on my shot list" onPress={() => void runFrameCritique()} />
          {frameCritique ? (
            <>
              <StudioText gold>{critiqueMentorLabel(frameSource)}</StudioText>
              <StudioText>{frameCritique}</StudioText>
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
          options={CINEMA_LESSONS.map((item) => ({ id: item.id, label: item.title }))}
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
  preview: {
    height: 168,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#101014",
    borderWidth: 1,
    borderColor: T.border,
    justifyContent: "flex-end",
    padding: 8,
  },
  previewSky: { ...StyleSheet.absoluteFillObject, backgroundColor: "#3A3420" },
  bokeh: { position: "absolute", backgroundColor: T.goldBright },
  subject: {
    position: "absolute",
    right: 48,
    bottom: 36,
    width: 36,
    height: 72,
    borderRadius: 16,
    backgroundColor: T.gold,
  },
  grain: { position: "absolute", width: 2, height: 2, backgroundColor: T.text },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    color: T.text,
    paddingHorizontal: 12,
    backgroundColor: T.bg,
  },
  shotRow: { gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: T.border },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dots: { flexDirection: "row", gap: 8 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: T.gold, backgroundColor: T.bg },
  dotOn: { backgroundColor: T.gold },
});
