import React, { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, Line, Text as SvgText } from "react-native-svg";
import { LessonFlowShell } from "../../v2/LessonFlowShell";
import type { SubscriptionTier } from "../types";
import {
  ASTRONOMY_QUIZZES,
  BORTLE_SCALE,
  CONSTELLATIONS,
  PLANETS,
  SYNODIC_MONTH_DAYS,
  astronomyQuizChipLabel,
  constellationsForSeason,
  eclipseState,
  eclipseTiltHint,
  gradeAstronomyQuiz,
  gradeConnectStars,
  gradeGuessWeight,
  gradeOrbitRace,
  gradePhaseMatch,
  gravityPlainReadout,
  guessWeightTarget,
  keplerPlainReadout,
  lookupConstellation,
  lunarPhase,
  lunarPhaseReadout,
  orbitRacePair,
  phaseMatchTarget,
  seasonLabel,
  telescopeLab,
  type Season,
} from "./astronomyEngine";
import {
  ASTRONOMY_LESSONS,
  codingScienceLessonVideo,
  nextCodingScienceLessonId,
} from "./codingScienceLessons";
import { ChipRow, GoldButton, StepSlider, StudioCard, StudioHeading, StudioMuted, studioStyles as s } from "./studioUi";
import { NIGHT_STUDIO_TOKENS as T } from "./tokens";

const SEASONS: Season[] = ["winter", "spring", "summer", "autumn", "southern"];
const SECTIONS = [
  { id: "constellations", label: "Constellations" },
  { id: "planets", label: "Planets" },
  { id: "moon", label: "Moon" },
  { id: "sky", label: "Sky guide" },
  { id: "quiz", label: "Quiz" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];
type SkyTab = "when" | "story" | "science";

export default function AstronomyStudio({
  onBack,
  backLabel = "Back to studios",
  hideBack = false,
  subscriptionTier: _subscriptionTier = "standard",
}: {
  onBack?: () => void;
  backLabel?: string;
  hideBack?: boolean;
  subscriptionTier?: SubscriptionTier;
}) {
  const [lessonId, setLessonId] = useState(ASTRONOMY_LESSONS[0].id);
  const [section, setSection] = useState<SectionId>("constellations");
  const [season, setSeason] = useState<Season>("winter");
  const [constellationId, setConstellationId] = useState("orion");
  const [starId, setStarId] = useState<string | null>("alnilam");
  const [skyTab, setSkyTab] = useState<SkyTab>("when");
  const [connectTaps, setConnectTaps] = useState<string[]>([]);
  const [connectNote, setConnectNote] = useState("Tap the stars in order to light the gold lines.");
  const [axis, setAxis] = useState(1);
  const [planetId, setPlanetId] = useState("earth");
  const [racePick, setRacePick] = useState<string | null>(null);
  const [raceNote, setRaceNote] = useState("Pick the planet with the longer year.");
  const [weightGuess, setWeightGuess] = useState(60);
  const [weightNote, setWeightNote] = useState("Guess how heavy 60 kg would feel here.");
  const [lunarDay, setLunarDay] = useState(0);
  const [node, setNode] = useState(0.4);
  const [phaseTarget] = useState(() => phaseMatchTarget(7.4));
  const [phaseNote, setPhaseNote] = useState(phaseMatchTarget(7.4).prompt);
  const [bortle, setBortle] = useState(5);
  const [aperture, setAperture] = useState(70);
  const [quizId, setQuizId] = useState(ASTRONOMY_QUIZZES[0].id);
  const [choice, setChoice] = useState<number | null>(null);
  const [xp, setXp] = useState(0);
  const [solvedQuizzes, setSolvedQuizzes] = useState<string[]>([]);
  const [quizNote, setQuizNote] = useState("Choose an answer. The explanation appears immediately.");

  const lesson = ASTRONOMY_LESSONS.find((item) => item.id === lessonId) ?? ASTRONOMY_LESSONS[0];
  const video = codingScienceLessonVideo("astronomy", lesson.id);
  const nextId = nextCodingScienceLessonId(ASTRONOMY_LESSONS, lesson.id);
  const visible = useMemo(() => {
    const seasonal = constellationsForSeason(season);
    return seasonal.length ? seasonal : CONSTELLATIONS;
  }, [season]);
  const constellation = lookupConstellation(constellationId) ?? CONSTELLATIONS[0];
  const star = constellation.stars.find((item) => item.id === starId) ?? null;
  const phase = lunarPhase(lunarDay);
  const eclipse = eclipseState(lunarDay, node);
  const scope = telescopeLab(aperture, bortle);
  const quiz = ASTRONOMY_QUIZZES.find((item) => item.id === quizId) ?? ASTRONOMY_QUIZZES[0];
  const quizIndex = Math.max(0, ASTRONOMY_QUIZZES.findIndex((item) => item.id === quiz.id));
  const race = orbitRacePair("earth", "mars");
  const weightTarget = guessWeightTarget(planetId);
  const connect = gradeConnectStars(constellation.id, connectTaps);

  function tapConnectStar(id: string) {
    const next = [...connectTaps, id];
    const graded = gradeConnectStars(constellation.id, next);
    if (next[next.length - 1] !== graded.order[connectTaps.length]) {
      setConnectTaps([]);
      setConnectNote("That star is out of order. Start again from the first star.");
      return;
    }
    setConnectTaps(next);
    setConnectNote(graded.explanation);
    setStarId(id);
  }

  const practice = (
    <View style={{ gap: 12 }}>
      <StudioHeading>Astronomy Studio</StudioHeading>
      <StudioMuted>Tap a star, try a planet lab, then slide the Moon and check what you learned.</StudioMuted>
      <ChipRow>
        {SECTIONS.map((item) => (
          <GoldButton key={item.id} title={item.label} selected={section === item.id} onPress={() => setSection(item.id)} />
        ))}
      </ChipRow>

      {section === "constellations" ? (
        <StudioCard>
          <Text style={s.subhead}>Constellations</Text>
          <ChipRow>
            {SEASONS.map((item) => (
              <GoldButton
                key={item}
                title={seasonLabel(item)}
                selected={season === item}
                onPress={() => {
                  setSeason(item);
                  const next = constellationsForSeason(item)[0] ?? CONSTELLATIONS[0];
                  setConstellationId(next.id);
                  setStarId(next.stars[0]?.id ?? null);
                  setConnectTaps([]);
                  setConnectNote("Tap the stars in order to light the gold lines.");
                }}
              />
            ))}
          </ChipRow>
          <ChipRow>
            {visible.map((item) => (
              <GoldButton
                key={item.id}
                title={item.name}
                selected={item.id === constellation.id}
                onPress={() => {
                  setConstellationId(item.id);
                  setStarId(item.stars[0]?.id ?? null);
                  setConnectTaps([]);
                  setConnectNote("Tap the stars in order to light the gold lines.");
                }}
              />
            ))}
          </ChipRow>
          <Svg width="100%" height={280} viewBox="0 0 100 100" accessibilityLabel={`${constellation.name} star map`}>
            {constellation.lines.map(([from, to]) => {
              const a = constellation.stars.find((item) => item.id === from);
              const b = constellation.stars.find((item) => item.id === to);
              if (!a || !b) return null;
              const lit = connectTaps.includes(from) && connectTaps.includes(to);
              return (
                <Line
                  key={`${from}-${to}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={lit ? T.goldHighlight : T.gold}
                  strokeWidth={lit ? 1.1 : 0.6}
                />
              );
            })}
            {constellation.stars.map((item) => (
              <React.Fragment key={item.id}>
                <Circle
                  cx={item.x}
                  cy={item.y}
                  r={8}
                  fill="transparent"
                  onPress={() => {
                    setStarId(item.id);
                    tapConnectStar(item.id);
                  }}
                />
                <Circle
                  cx={item.x}
                  cy={item.y}
                  r={item.id === starId || connectTaps.includes(item.id) ? 2.8 : 1.8}
                  fill={item.id === starId || connectTaps.includes(item.id) ? T.goldHighlight : T.ivory}
                />
              </React.Fragment>
            ))}
            {star ? <SvgText x={star.x + 2} y={star.y - 2} fill={T.goldHighlight} fontSize="4">{star.name}</SvgText> : null}
          </Svg>
          <ChipRow>
            {constellation.stars.map((item) => (
              <GoldButton
                key={item.id}
                title={item.name}
                selected={item.id === starId}
                onPress={() => {
                  setStarId(item.id);
                  tapConnectStar(item.id);
                }}
              />
            ))}
          </ChipRow>
          {star ? (
            <Text style={s.body}>
              {star.name} · brightness rank {star.magnitude}. A smaller number means a brighter star.
            </Text>
          ) : null}
          <ChipRow>
            <GoldButton title="When to see" selected={skyTab === "when"} onPress={() => setSkyTab("when")} />
            <GoldButton title="Story" selected={skyTab === "story"} onPress={() => setSkyTab("story")} />
            <GoldButton title="Science" selected={skyTab === "science"} onPress={() => setSkyTab("science")} />
          </ChipRow>
          <Text style={s.body}>
            {skyTab === "when" ? constellation.visibility : skyTab === "story" ? constellation.myth : constellation.astrophysics}
          </Text>
          <Text style={s.gold}>Connect the Stars</Text>
          <Text style={s.body}>{connectNote}</Text>
          <GoldButton
            title="Reset star path"
            onPress={() => {
              setConnectTaps([]);
              setConnectNote("Tap the stars in order to light the gold lines.");
            }}
          />
        </StudioCard>
      ) : null}

      {section === "planets" ? (
        <StudioCard>
          <Text style={s.subhead}>Planets</Text>
          <StepSlider
            label="Try a made-up orbit"
            value={axis}
            min={0.4}
            max={8}
            step={0.2}
            onChange={setAxis}
            format={(value) => `${value.toFixed(1)} AU`}
          />
          <Text accessibilityLiveRegion="polite" style={s.body}>
            {keplerPlainReadout(axis)}
          </Text>
          <Text style={s.muted}>Real planets</Text>
          <ChipRow>
            {PLANETS.map((planet) => (
              <GoldButton key={planet.id} title={planet.name} selected={planet.id === planetId} onPress={() => setPlanetId(planet.id)} />
            ))}
          </ChipRow>
          <Text style={s.body}>{gravityPlainReadout(planetId)}</Text>
          <Text style={s.muted}>{keplerPlainReadout(PLANETS.find((item) => item.id === planetId)?.semiMajorAxisAu ?? 1)}</Text>
          <Text style={s.gold}>Orbit Race</Text>
          <Text style={s.body}>{race.prompt}</Text>
          <ChipRow>
            <GoldButton
              title={race.left.name}
              selected={racePick === race.left.id}
              onPress={() => {
                setRacePick(race.left.id);
                setRaceNote(gradeOrbitRace(race.left.id, race.right.id, race.left.id).explanation);
              }}
            />
            <GoldButton
              title={race.right.name}
              selected={racePick === race.right.id}
              onPress={() => {
                setRacePick(race.right.id);
                setRaceNote(gradeOrbitRace(race.left.id, race.right.id, race.right.id).explanation);
              }}
            />
          </ChipRow>
          <Text style={s.body}>{raceNote}</Text>
          <Text style={s.gold}>Guess Your Weight</Text>
          <Text style={s.body}>{weightTarget.prompt}</Text>
          <StepSlider label="Your guess (kg)" value={weightGuess} min={5} max={180} step={1} onChange={setWeightGuess} />
          <GoldButton
            title="Check weight"
            onPress={() => setWeightNote(gradeGuessWeight(planetId, weightGuess).explanation)}
          />
          <Text style={s.body}>{weightNote}</Text>
        </StudioCard>
      ) : null}

      {section === "moon" ? (
        <StudioCard>
          <Text style={s.subhead}>Moon</Text>
          <StepSlider
            label="Moon day"
            value={lunarDay}
            min={0}
            max={SYNODIC_MONTH_DAYS}
            step={0.25}
            onChange={setLunarDay}
            format={(value) => value.toFixed(2)}
          />
          <View style={{ alignItems: "center" }}>
            <Svg width={160} height={160} viewBox="0 0 160 160" accessibilityLabel={`${phase.name}, ${phase.illuminationPercent} percent illuminated`}>
              <Circle cx={80} cy={80} r={54} fill="#1F1F26" />
              <Circle cx={80} cy={80} r={54} fill={T.goldHighlight} opacity={Math.max(0.08, phase.illumination)} />
              <Circle
                cx={80 + (phase.waxing ? -1 : 1) * (1 - phase.illumination) * 40}
                cy={80}
                r={50}
                fill={T.obsidian}
                opacity={phase.illumination > 0.98 ? 0 : 0.92}
              />
            </Svg>
          </View>
          <Text accessibilityLiveRegion="polite" style={s.body}>
            {lunarPhaseReadout(lunarDay)}
          </Text>
          <Text style={s.muted}>{phase.sunEarthMoon}</Text>
          <StepSlider
            label="Moon's orbit tilt (0 = lined up for an eclipse)"
            value={node}
            min={0}
            max={1}
            step={0.05}
            onChange={setNode}
            format={(value) => value.toFixed(2)}
          />
          <Text style={s.body}>{eclipseTiltHint(node)}</Text>
          <Text style={s.body}>{eclipse.explanation}</Text>
          <Text style={s.gold}>Phase Match</Text>
          <Text style={s.body}>{phaseTarget.prompt}</Text>
          <GoldButton title="Check phase" onPress={() => setPhaseNote(gradePhaseMatch(lunarDay, phaseTarget.name).explanation)} />
          <Text style={s.body}>{phaseNote}</Text>
        </StudioCard>
      ) : null}

      {section === "sky" ? (
        <StudioCard>
          <Text style={s.subhead}>Sky guide</Text>
          <ChipRow>
            {BORTLE_SCALE.map((item) => (
              <GoldButton
                key={item.classNumber}
                title={`Sky ${item.classNumber}`}
                selected={bortle === item.classNumber}
                onPress={() => setBortle(item.classNumber)}
              />
            ))}
          </ChipRow>
          <Text style={s.body}>
            {scope.bortle.title}. Naked-eye limit about magnitude {scope.bortle.limitingMagnitude}. {scope.bortle.sky}
          </Text>
          <Text style={s.muted}>{scope.bortle.advice}</Text>
          <StepSlider label="Telescope size (mm)" value={aperture} min={7} max={200} step={1} onChange={setAperture} />
          <Text style={s.body}>
            This telescope can reach about magnitude {scope.scopeLimit.toFixed(1)}. Tonight's sky lets you see about {scope.effectiveLimit.toFixed(1)}. {scope.advice}
          </Text>
        </StudioCard>
      ) : null}

      {section === "quiz" ? (
        <StudioCard>
          <Text style={s.subhead}>Quiz · {xp} XP</Text>
          <ChipRow>
            {ASTRONOMY_QUIZZES.map((item, index) => (
              <GoldButton
                key={item.id}
                title={astronomyQuizChipLabel(index)}
                selected={item.id === quiz.id}
                onPress={() => {
                  setQuizId(item.id);
                  setChoice(null);
                  setQuizNote("Choose an answer. The explanation appears immediately.");
                }}
              />
            ))}
          </ChipRow>
          <Text style={s.body}>{quiz.prompt}</Text>
          {quiz.choices.map((label, index) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              onPress={() => {
                const graded = gradeAstronomyQuiz(quiz.id, index);
                setChoice(index);
                setQuizNote(graded.explanation);
                if (graded.correct && !solvedQuizzes.includes(quiz.id)) {
                  setSolvedQuizzes((ids) => (ids.includes(quiz.id) ? ids : [...ids, quiz.id]));
                  setXp((value) => value + graded.xp);
                }
              }}
              style={[s.button, choice === index ? s.buttonSelected : s.buttonIdle]}
            >
              <Text style={[s.buttonText, choice === index ? s.buttonTextSelected : null]}>{label}</Text>
            </Pressable>
          ))}
          <Text accessibilityLiveRegion="polite" style={s.body}>
            {quizNote}
          </Text>
          <Text style={s.muted}>Question {quizIndex + 1} of {ASTRONOMY_QUIZZES.length}</Text>
        </StudioCard>
      ) : null}
    </View>
  );

  return (
    <View style={s.screen}>
      {hideBack || !onBack ? null : <GoldButton title={backLabel} onPress={onBack} />}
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
          <ChipRow>
            {ASTRONOMY_LESSONS.map((item) => (
              <GoldButton
                key={item.id}
                title={item.title}
                selected={item.id === lesson.id}
                onPress={() => {
                  setLessonId(item.id);
                  if (item.id === "constellations" || item.id === "planets" || item.id === "moon") setSection(item.id);
                }}
              />
            ))}
          </ChipRow>
        }
        onNextLesson={
          nextId
            ? () => {
                setLessonId(nextId);
                if (nextId === "constellations" || nextId === "planets" || nextId === "moon") setSection(nextId);
              }
            : undefined
        }
        renderPractice={() => practice}
      />
    </View>
  );
}
