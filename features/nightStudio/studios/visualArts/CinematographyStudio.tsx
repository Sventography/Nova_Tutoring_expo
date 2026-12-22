import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import {
  APERTURES,
  EXPOSURE_CHALLENGES,
  ISOS,
  LIGHTING_SETUPS,
  SHOT_TYPES,
  SHUTTERS,
  backgroundBlurPx,
  buildFrameCritiquePrompt,
  critiqueStoryboard,
  depthOfFieldRating,
  exposureMeter,
  exposureValue,
  formatAperture,
  formatEv,
  formatShutter,
  lightingMood,
  motionBlurRating,
  noiseRating,
  shotById,
  verifyChallenge,
  type LightingSetupId,
  type ShotTypeId,
  type StoryboardShot,
} from "./cameraEngine";
import { requestStudioCritique } from "./critiqueClient";
import { Card, ChipRow, GoldButton, Meter, Stepper, StudioText } from "./studioUi";
import { VISUAL_ARTS_THEME as T } from "./theme";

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
      <StudioText muted>
        DoF {depthOfFieldRating(aperture)} · motion {motion} · grain {grain}
      </StudioText>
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
}: {
  onBack: () => void;
  backLabel?: string;
}) {
  const [tab, setTab] = useState("exposure");
  const [aperture, setAperture] = useState<(typeof APERTURES)[number]>(2.8);
  const [shutter, setShutter] = useState<(typeof SHUTTERS)[number]>(1 / 60);
  const [iso, setIso] = useState<(typeof ISOS)[number]>(400);
  const [sceneEv, setSceneEv] = useState(10);
  const [challengeId, setChallengeId] = useState(EXPOSURE_CHALLENGES[0].id);
  const [challengeResult, setChallengeResult] = useState("");
  const [setupId, setSetupId] = useState<LightingSetupId>("rembrandt");
  const [keyStops, setKeyStops] = useState(4);
  const [fillStops, setFillStops] = useState(2);
  const [shotType, setShotType] = useState<ShotTypeId>("MS");
  const [action, setAction] = useState("Mara waits under the station clock.");
  const [shots, setShots] = useState<StoryboardShot[]>([
    { id: "s1", type: "WS", action: "Night platform, Mara small in frame." },
    { id: "s2", type: "MCU", action: "She checks the dark tunnel." },
  ]);
  const [frameCritique, setFrameCritique] = useState("");

  const ev = exposureValue(aperture, shutter, iso);
  const meter = exposureMeter(ev, sceneEv);
  const mood = lightingMood(setupId, keyStops, fillStops);
  const board = critiqueStoryboard(shots);
  const shot = shotById(shotType);
  const challenge = useMemo(
    () => EXPOSURE_CHALLENGES.find((item) => item.id === challengeId) ?? EXPOSURE_CHALLENGES[0],
    [challengeId],
  );

  function runChallenge() {
    const result = verifyChallenge(challenge.id, { aperture, shutter, iso });
    setSceneEv(challenge.sceneEv);
    setChallengeResult(
      result.ok
        ? `Challenge held. ${result.teach}`
        : `Not yet. Meter ${result.meter.toFixed(2)} at ${formatEv(result.ev)}. ${result.teach}`,
    );
  }

  async function runFrameCritique() {
    const local = `Coverage ${board.score}. ${board.notes.join(" ")}`;
    const result = await requestStudioCritique({
      prompt: buildFrameCritiquePrompt(shots),
      localBody: local,
    });
    setFrameCritique(result.body);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <GoldButton label={backLabel} onPress={onBack} />
      <StudioText title>Cinematography & Photography Studio</StudioText>
      <StudioText muted>
        Link aperture, shutter, and ISO, light a face from a floorplan, then build a shot list that actually covers a scene.
      </StudioText>
      <ChipRow options={TABS} value={tab} onChange={setTab} />

      {tab === "exposure" ? (
        <Card>
          <StudioText gold>Interactive Exposure Triangle</StudioText>
          <StudioText muted>
            EV = log2(N² / t) − log2(ISO / 100). Opening one stop of aperture needs a faster shutter or lower ISO to hold the same exposure.
          </StudioText>
          <Stepper
            label="Aperture"
            display={formatAperture(aperture)}
            onDec={() => setAperture(stepIndex(APERTURES, aperture, -1))}
            onInc={() => setAperture(stepIndex(APERTURES, aperture, 1))}
          />
          <Stepper
            label="Shutter"
            display={formatShutter(shutter)}
            onDec={() => setShutter(stepIndex(SHUTTERS, shutter, 1))}
            onInc={() => setShutter(stepIndex(SHUTTERS, shutter, -1))}
          />
          <Stepper
            label="ISO"
            display={String(iso)}
            onDec={() => setIso(stepIndex(ISOS, iso, -1))}
            onInc={() => setIso(stepIndex(ISOS, iso, 1))}
          />
          <Stepper
            label="Scene EV"
            display={sceneEv.toFixed(0)}
            onDec={() => setSceneEv((v) => Math.max(2, v - 1))}
            onInc={() => setSceneEv((v) => Math.min(16, v + 1))}
          />
          <StudioText gold>
            Camera {formatEv(ev)} · meter {meter >= 0 ? "+" : ""}
            {meter.toFixed(2)}
          </StudioText>
          <Meter label="Exposure meter (−3 to +3)" value={meter + 3} max={6} hint="Center is honest exposure. Plus is over, minus is under." />
          <Meter label="Depth of field" value={depthOfFieldRating(aperture)} hint="Higher means more of the scene stays sharp." />
          <Meter label="Motion blur" value={motionBlurRating(shutter)} />
          <Meter label="Grain / noise" value={noiseRating(iso)} />
          <ExposurePreview aperture={aperture} shutter={shutter} iso={iso} meter={meter} />
          <StudioText gold>Exposure challenges</StudioText>
          <ChipRow
            options={EXPOSURE_CHALLENGES.map((item) => ({ id: item.id, label: item.title }))}
            value={challengeId}
            onChange={setChallengeId}
          />
          <StudioText>{challenge.brief}</StudioText>
          <GoldButton label="Check this exposure" onPress={runChallenge} />
          {challengeResult ? <StudioText>{challengeResult}</StudioText> : null}
        </Card>
      ) : null}

      {tab === "lighting" ? (
        <Card>
          <StudioText gold>Lighting Setup Diagrams</StudioText>
          <ChipRow
            options={LIGHTING_SETUPS.map((item) => ({ id: item.id, label: item.name }))}
            value={setupId}
            onChange={(id) => setSetupId(id as LightingSetupId)}
          />
          <LightingFloor setupId={setupId} />
          <StudioText>{mood.setup.keyAngle}</StudioText>
          <StudioText muted>{mood.setup.fill}</StudioText>
          <Stepper label="Key intensity (stops)" display={String(keyStops)} onDec={() => setKeyStops((v) => Math.max(0, v - 1))} onInc={() => setKeyStops((v) => Math.min(8, v + 1))} />
          <Stepper label="Fill intensity (stops)" display={String(fillStops)} onDec={() => setFillStops((v) => Math.max(0, v - 1))} onInc={() => setFillStops((v) => Math.min(8, v + 1))} />
          <StudioText gold>
            Key-to-fill {mood.ratio.label} · {mood.contrast}
          </StudioText>
          <StudioText>{mood.breakdown}</StudioText>
        </Card>
      ) : null}

      {tab === "shots" ? (
        <Card>
          <StudioText gold>Framing & Shot-List Workshop</StudioText>
          <ChipRow
            options={SHOT_TYPES.map((item) => ({ id: item.id, label: item.id }))}
            value={shotType}
            onChange={(id) => setShotType(id as ShotTypeId)}
          />
          <StudioText>
            {shot.name}: {shot.frame}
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
            label="Add shot to storyboard"
            onPress={() =>
              setShots((prev) => [...prev, { id: `s${Date.now()}`, type: shotType, action }])
            }
          />
          {shots.map((item, index) => (
            <View key={item.id} style={styles.shotRow}>
              <StudioText>
                {index + 1}. {item.type} — {item.action}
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
          <GoldButton label="AI frame critique" onPress={() => void runFrameCritique()} />
          {frameCritique ? <StudioText>{frameCritique}</StudioText> : null}
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: T.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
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
  row: { flexDirection: "row", gap: 8 },
});
