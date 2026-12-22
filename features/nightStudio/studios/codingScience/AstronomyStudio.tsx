import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Svg, { Circle, Line, Text as SvgText } from "react-native-svg";
import {
  ASTRONOMY_QUIZZES,
  BORTLE_SCALE,
  CONSTELLATIONS,
  PLANETS,
  SYNODIC_MONTH_DAYS,
  compareGravity,
  constellationsForSeason,
  eclipseState,
  gradeAstronomyQuiz,
  keplerCheck,
  lookupConstellation,
  lunarPhase,
  telescopeLab,
  type Season,
} from "./astronomyEngine";
import { ChipRow, GoldButton, StepSlider, StudioCard, StudioHeading, StudioMuted, studioStyles as s } from "./studioUi";
import { NIGHT_STUDIO_TOKENS as T } from "./tokens";

const SEASONS: Season[] = ["winter", "spring", "summer", "autumn", "southern"];

export default function AstronomyStudio({
  onBack,
  backLabel = "Back to studios",
}: {
  onBack?: () => void;
  backLabel?: string;
}) {
  const [season, setSeason] = useState<Season>("winter");
  const [constellationId, setConstellationId] = useState("orion");
  const [starId, setStarId] = useState<string | null>("alnilam");
  const [axis, setAxis] = useState(1);
  const [planetId, setPlanetId] = useState("earth");
  const [lunarDay, setLunarDay] = useState(0);
  const [node, setNode] = useState(0.4);
  const [bortle, setBortle] = useState(5);
  const [aperture, setAperture] = useState(70);
  const [quizId, setQuizId] = useState(ASTRONOMY_QUIZZES[0].id);
  const [choice, setChoice] = useState<number | null>(null);
  const [xp, setXp] = useState(0);
  const [solvedQuizzes, setSolvedQuizzes] = useState<string[]>([]);
  const [quizNote, setQuizNote] = useState("Choose an answer. The explanation appears immediately.");

  const visible = useMemo(() => {
    const seasonal = constellationsForSeason(season);
    return seasonal.length ? seasonal : CONSTELLATIONS;
  }, [season]);
  const constellation = lookupConstellation(constellationId) ?? CONSTELLATIONS[0];
  const star = constellation.stars.find((item) => item.id === starId) ?? null;
  const kepler = keplerCheck(axis);
  const gravity = compareGravity(planetId);
  const phase = lunarPhase(lunarDay);
  const eclipse = eclipseState(lunarDay, node);
  const scope = telescopeLab(aperture, bortle);
  const quiz = ASTRONOMY_QUIZZES.find((item) => item.id === quizId) ?? ASTRONOMY_QUIZZES[0];

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      {onBack ? <GoldButton title={backLabel} onPress={onBack} /> : null}
      <StudioHeading>Astronomy Studio</StudioHeading>
      <StudioMuted>Tap a star, change the season, then test Kepler, gravity, and the Moon with the labs below.</StudioMuted>

      <StudioCard>
        <Text style={s.subhead}>Sky / Constellation explorer</Text>
        <ChipRow>
          {SEASONS.map((item) => (
            <GoldButton
              key={item}
              title={item}
              selected={season === item}
              onPress={() => {
                setSeason(item);
                const next = constellationsForSeason(item)[0] ?? CONSTELLATIONS[0];
                setConstellationId(next.id);
                setStarId(next.stars[0]?.id ?? null);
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
              }}
            />
          ))}
        </ChipRow>
        <Svg width="100%" height={280} viewBox="0 0 100 100" accessibilityLabel={`${constellation.name} star map`}>
          {constellation.lines.map(([from, to]) => {
            const a = constellation.stars.find((item) => item.id === from);
            const b = constellation.stars.find((item) => item.id === to);
            if (!a || !b) return null;
            return <Line key={`${from}-${to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={T.gold} strokeWidth={0.6} />;
          })}
          {constellation.stars.map((item) => (
            <Circle
              key={item.id}
              cx={item.x}
              cy={item.y}
              r={item.id === starId ? 2.6 : 1.8}
              fill={item.id === starId ? T.goldHighlight : T.ivory}
              onPress={() => setStarId(item.id)}
            />
          ))}
          {star ? <SvgText x={star.x + 2} y={star.y - 2} fill={T.goldHighlight} fontSize="4">{star.name}</SvgText> : null}
        </Svg>
        <ChipRow>
          {constellation.stars.map((item) => (
            <GoldButton key={item.id} title={item.name} selected={item.id === starId} onPress={() => setStarId(item.id)} />
          ))}
        </ChipRow>
        <Text style={s.body}>{constellation.visibility}</Text>
        {star ? (
          <Text style={s.body}>
            {star.name} · magnitude {star.magnitude}. Lower magnitude means brighter.
          </Text>
        ) : null}
        <Text style={s.muted}>{constellation.myth}</Text>
        <Text style={s.body}>{constellation.astrophysics}</Text>
      </StudioCard>

      <StudioCard>
        <Text style={s.subhead}>Solar System & Kepler lab</Text>
        <StepSlider label="Semi-major axis (AU)" value={axis} min={0.4} max={8} step={0.2} onChange={setAxis} format={(value) => value.toFixed(1)} />
        <Text accessibilityLiveRegion="polite" style={s.body}>
          T² = a³ → T = {kepler.t.toFixed(3)} years. Check: T² = {kepler.tSquared.toFixed(3)}, a³ = {kepler.aCubed.toFixed(3)}.
        </Text>
        <StudioMuted>Earth is 1 AU and 1 year. A farther circular orbit is longer and slower.</StudioMuted>
        <ChipRow>
          {PLANETS.map((planet) => (
            <GoldButton key={planet.id} title={planet.name} selected={planet.id === planetId} onPress={() => setPlanetId(planet.id)} />
          ))}
        </ChipRow>
        <Text style={s.body}>
          {gravity.planet.name}: surface gravity {gravity.planet.gravityMs2} m/s² ({gravity.gravityVsEarth.toFixed(2)}× Earth), escape velocity {gravity.planet.escapeVelocityKms} km/s ({gravity.escapeVsEarth.toFixed(2)}× Earth). A 60 kg person would weigh about {gravity.weightOnPlanet(60).toFixed(1)} kg-force here.
        </Text>
        <Text style={s.muted}>
          Kepler period for this planet's real axis: {keplerCheck(gravity.planet.semiMajorAxisAu).t.toFixed(2)} years.
        </Text>
      </StudioCard>

      <StudioCard>
        <Text style={s.subhead}>Lunar phase & eclipse simulator</Text>
        <StepSlider
          label="Moon age (days)"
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
            <Circle cx={80 + (phase.waxing ? -1 : 1) * (1 - phase.illumination) * 40} cy={80} r={50} fill={T.obsidian} opacity={phase.illumination > 0.98 ? 0 : 0.92} />
          </Svg>
        </View>
        <Text accessibilityLiveRegion="polite" style={s.body}>
          {phase.name} · illumination {phase.illuminationPercent}% · day {phase.day.toFixed(2)} of {SYNODIC_MONTH_DAYS}
        </Text>
        <Text style={s.muted}>{phase.sunEarthMoon}</Text>
        <StepSlider label="Node alignment (0 = eclipse line)" value={node} min={0} max={1} step={0.05} onChange={setNode} format={(value) => value.toFixed(2)} />
        <Text style={s.body}>{eclipse.explanation}</Text>
      </StudioCard>

      <StudioCard>
        <Text style={s.subhead}>Stargazing field guide</Text>
        <ChipRow>
          {BORTLE_SCALE.map((item) => (
            <GoldButton key={item.classNumber} title={`Bortle ${item.classNumber}`} selected={bortle === item.classNumber} onPress={() => setBortle(item.classNumber)} />
          ))}
        </ChipRow>
        <Text style={s.body}>
          {scope.bortle.title}. Naked-eye limit about magnitude {scope.bortle.limitingMagnitude}. {scope.bortle.sky}
        </Text>
        <Text style={s.muted}>{scope.bortle.advice}</Text>
        <StepSlider label="Telescope aperture (mm)" value={aperture} min={7} max={200} step={1} onChange={setAperture} />
        <Text style={s.body}>
          Aperture limit about magnitude {scope.scopeLimit.toFixed(1)}. Effective tonight about {scope.effectiveLimit.toFixed(1)}. {scope.advice}
        </Text>
      </StudioCard>

      <StudioCard>
        <Text style={s.subhead}>Guided discovery quizzes · {xp} XP</Text>
        <ChipRow>
          {ASTRONOMY_QUIZZES.map((item) => (
            <GoldButton
              key={item.id}
              title={item.id}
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
      </StudioCard>
    </ScrollView>
  );
}
