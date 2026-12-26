/** Astronomy studio math, sky catalog, field guide, and quizzes. */

export const SYNODIC_MONTH_DAYS = 29.53;

export type Season = "winter" | "spring" | "summer" | "autumn" | "southern";

export type StarPoint = {
  id: string;
  name: string;
  x: number;
  y: number;
  magnitude: number;
};

export type Constellation = {
  id: string;
  name: string;
  season: Season;
  hemisphere: "north" | "south" | "both";
  stars: StarPoint[];
  lines: Array<[string, string]>;
  myth: string;
  astrophysics: string;
  visibility: string;
};

export type Planet = {
  id: string;
  name: string;
  semiMajorAxisAu: number;
  massEarth: number;
  radiusEarth: number;
  gravityMs2: number;
  escapeVelocityKms: number;
};

export type LunarPhase = {
  day: number;
  phaseAngleDeg: number;
  illumination: number;
  illuminationPercent: number;
  name: string;
  waxing: boolean;
  sunEarthMoon: string;
};

export type BortleClass = {
  classNumber: number;
  title: string;
  limitingMagnitude: number;
  sky: string;
  advice: string;
};

export type AstronomyQuiz = {
  id: string;
  prompt: string;
  choices: string[];
  answer: number;
  explanation: string;
  xp: number;
};

export const CONSTELLATIONS: Constellation[] = [
  {
    id: "orion",
    name: "Orion",
    season: "winter",
    hemisphere: "both",
    visibility: "Best on northern winter evenings, high in the south. The belt is the landmark.",
    myth: "The hunter Orion strides with a raised club and a lion skin, facing Taurus. In many sky cultures the three belt stars are a line of people, a canoe, or a plow.",
    astrophysics: "Betelgeuse is a red supergiant near the end of its life. Rigel is a blue supergiant. The belt stars Alnitak, Alnilam, and Mintaka are hot, distant, and nearly in a row only from Earth.",
    stars: [
      { id: "betelgeuse", name: "Betelgeuse", x: 28, y: 22, magnitude: 0.5 },
      { id: "bellatrix", name: "Bellatrix", x: 62, y: 24, magnitude: 1.6 },
      { id: "mintaka", name: "Mintaka", x: 58, y: 48, magnitude: 2.2 },
      { id: "alnilam", name: "Alnilam", x: 48, y: 50, magnitude: 1.7 },
      { id: "alnitak", name: "Alnitak", x: 38, y: 52, magnitude: 1.8 },
      { id: "saiph", name: "Saiph", x: 34, y: 78, magnitude: 2.1 },
      { id: "rigel", name: "Rigel", x: 66, y: 80, magnitude: 0.1 },
    ],
    lines: [
      ["betelgeuse", "bellatrix"],
      ["betelgeuse", "alnitak"],
      ["bellatrix", "mintaka"],
      ["mintaka", "alnilam"],
      ["alnilam", "alnitak"],
      ["alnitak", "saiph"],
      ["mintaka", "rigel"],
      ["saiph", "rigel"],
    ],
  },
  {
    id: "ursa-major",
    name: "Ursa Major",
    season: "spring",
    hemisphere: "north",
    visibility: "The Big Dipper rides high on northern spring evenings and is circumpolar for many mid-northern latitudes.",
    myth: "Callisto was placed in the sky as the Great Bear. The seven bright stars are also a dipper, a wagon, and a plough.",
    astrophysics: "The Dipper is an asterism inside Ursa Major. Five of its stars share a moving group; Dubhe and Alkaid do not. Pointer stars Merak and Dubhe aim toward Polaris.",
    stars: [
      { id: "alkaid", name: "Alkaid", x: 18, y: 38, magnitude: 1.9 },
      { id: "mizar", name: "Mizar", x: 32, y: 30, magnitude: 2.2 },
      { id: "alioth", name: "Alioth", x: 46, y: 28, magnitude: 1.8 },
      { id: "megrez", name: "Megrez", x: 58, y: 34, magnitude: 3.3 },
      { id: "phecda", name: "Phecda", x: 56, y: 52, magnitude: 2.4 },
      { id: "merak", name: "Merak", x: 74, y: 54, magnitude: 2.4 },
      { id: "dubhe", name: "Dubhe", x: 76, y: 32, magnitude: 1.8 },
    ],
    lines: [
      ["alkaid", "mizar"],
      ["mizar", "alioth"],
      ["alioth", "megrez"],
      ["megrez", "phecda"],
      ["phecda", "merak"],
      ["merak", "dubhe"],
      ["dubhe", "megrez"],
    ],
  },
  {
    id: "cassiopeia",
    name: "Cassiopeia",
    season: "autumn",
    hemisphere: "north",
    visibility: "A northern autumn W, opposite the Big Dipper across Polaris.",
    myth: "Queen Cassiopeia sits on her throne, sometimes drawn as a vain queen bound to circle the pole.",
    astrophysics: "The W is five bright stars at different distances. Schedar is an orange giant. Gamma Cassiopeiae is a variable shell star that can brighten without warning.",
    stars: [
      { id: "caph", name: "Caph", x: 18, y: 42, magnitude: 2.3 },
      { id: "schedar", name: "Schedar", x: 34, y: 58, magnitude: 2.2 },
      { id: "gamma", name: "Navi", x: 50, y: 40, magnitude: 2.2 },
      { id: "ruchbah", name: "Ruchbah", x: 66, y: 56, magnitude: 2.7 },
      { id: "segin", name: "Segin", x: 82, y: 38, magnitude: 3.4 },
    ],
    lines: [
      ["caph", "schedar"],
      ["schedar", "gamma"],
      ["gamma", "ruchbah"],
      ["ruchbah", "segin"],
    ],
  },
  {
    id: "scorpius",
    name: "Scorpius",
    season: "summer",
    hemisphere: "both",
    visibility: "A southern-summer / northern-summer constellation low in the south for mid-northern observers.",
    myth: "The scorpion that ended Orion. The two figures are placed on opposite sides of the sky so they never share the night.",
    astrophysics: "Antares is a red supergiant whose name means rival of Mars. The tail curves through rich Milky Way star fields toward Shaula and Lesath.",
    stars: [
      { id: "acrab", name: "Acrab", x: 28, y: 22, magnitude: 2.6 },
      { id: "dschubba", name: "Dschubba", x: 34, y: 32, magnitude: 2.3 },
      { id: "antares", name: "Antares", x: 40, y: 44, magnitude: 1.0 },
      { id: "wei", name: "Wei", x: 48, y: 58, magnitude: 2.3 },
      { id: "sargas", name: "Sargas", x: 62, y: 70, magnitude: 1.9 },
      { id: "shaula", name: "Shaula", x: 74, y: 62, magnitude: 1.6 },
      { id: "lesath", name: "Lesath", x: 78, y: 54, magnitude: 2.7 },
    ],
    lines: [
      ["acrab", "dschubba"],
      ["dschubba", "antares"],
      ["antares", "wei"],
      ["wei", "sargas"],
      ["sargas", "shaula"],
      ["shaula", "lesath"],
    ],
  },
  {
    id: "cygnus",
    name: "Cygnus",
    season: "summer",
    hemisphere: "north",
    visibility: "The Northern Cross flies along the summer Milky Way, with Deneb at the tail.",
    myth: "The swan Zeus became, or Orpheus placed among the stars. The long axis is a neck and the crossbar is wings.",
    astrophysics: "Deneb is a remote blue-white supergiant. Albireo, at the beak, is a gold-and-blue double star. Cygnus X-1 is a famous black-hole binary in the same constellation.",
    stars: [
      { id: "deneb", name: "Deneb", x: 50, y: 16, magnitude: 1.3 },
      { id: "sadr", name: "Sadr", x: 50, y: 40, magnitude: 2.2 },
      { id: "gienah", name: "Gienah", x: 28, y: 42, magnitude: 2.5 },
      { id: "delta", name: "Fawaris", x: 72, y: 38, magnitude: 2.9 },
      { id: "albireo", name: "Albireo", x: 50, y: 78, magnitude: 3.1 },
    ],
    lines: [
      ["deneb", "sadr"],
      ["sadr", "albireo"],
      ["gienah", "sadr"],
      ["sadr", "delta"],
    ],
  },
  {
    id: "leo",
    name: "Leo",
    season: "spring",
    hemisphere: "both",
    visibility: "A northern-spring lion. The Sickle is a backwards question mark with Regulus at the period.",
    myth: "The Nemean lion of Heracles. The Sickle is the mane; the triangle to the east is the hindquarters.",
    astrophysics: "Regulus is a hot blue-white star spinning so fast it is flattened. Denebola marks the tail. Many galaxies sit in Leo's bowl, including the Leo Triplet.",
    stars: [
      { id: "regulus", name: "Regulus", x: 28, y: 62, magnitude: 1.4 },
      { id: "eta", name: "Al Jabhah", x: 30, y: 46, magnitude: 3.5 },
      { id: "algieba", name: "Algieba", x: 36, y: 32, magnitude: 2.0 },
      { id: "adhafera", name: "Adhafera", x: 46, y: 24, magnitude: 3.4 },
      { id: "rasalas", name: "Rasalas", x: 40, y: 18, magnitude: 3.9 },
      { id: "zosma", name: "Zosma", x: 62, y: 36, magnitude: 2.6 },
      { id: "chertan", name: "Chertan", x: 60, y: 50, magnitude: 3.3 },
      { id: "denebola", name: "Denebola", x: 80, y: 42, magnitude: 2.1 },
    ],
    lines: [
      ["rasalas", "adhafera"],
      ["adhafera", "algieba"],
      ["algieba", "eta"],
      ["eta", "regulus"],
      ["algieba", "zosma"],
      ["zosma", "denebola"],
      ["denebola", "chertan"],
      ["chertan", "regulus"],
    ],
  },
  {
    id: "southern-cross",
    name: "Southern Cross",
    season: "southern",
    hemisphere: "south",
    visibility: "A southern autumn-winter marker. The long axis points toward the south celestial pole.",
    myth: "Crux is a modern constellation. Many southern cultures saw a stingray, an emu, or a cross in the same four bright stars.",
    astrophysics: "Acrux is a multiple star. The Coalsack, a dark dust cloud, sits beside the Cross. Gacrux is a red giant, warmer in color than the other three.",
    stars: [
      { id: "gacrux", name: "Gacrux", x: 50, y: 18, magnitude: 1.6 },
      { id: "acrux", name: "Acrux", x: 50, y: 78, magnitude: 0.8 },
      { id: "mimosa", name: "Mimosa", x: 28, y: 48, magnitude: 1.3 },
      { id: "imai", name: "Imai", x: 72, y: 46, magnitude: 2.8 },
      { id: "ginan", name: "Ginan", x: 58, y: 58, magnitude: 3.6 },
    ],
    lines: [
      ["gacrux", "acrux"],
      ["mimosa", "imai"],
    ],
  },
];

export const PLANETS: Planet[] = [
  { id: "mercury", name: "Mercury", semiMajorAxisAu: 0.387, massEarth: 0.055, radiusEarth: 0.383, gravityMs2: 3.7, escapeVelocityKms: 4.3 },
  { id: "venus", name: "Venus", semiMajorAxisAu: 0.723, massEarth: 0.815, radiusEarth: 0.949, gravityMs2: 8.87, escapeVelocityKms: 10.36 },
  { id: "earth", name: "Earth", semiMajorAxisAu: 1, massEarth: 1, radiusEarth: 1, gravityMs2: 9.81, escapeVelocityKms: 11.19 },
  { id: "mars", name: "Mars", semiMajorAxisAu: 1.524, massEarth: 0.107, radiusEarth: 0.532, gravityMs2: 3.71, escapeVelocityKms: 5.03 },
  { id: "jupiter", name: "Jupiter", semiMajorAxisAu: 5.203, massEarth: 317.8, radiusEarth: 11.21, gravityMs2: 24.79, escapeVelocityKms: 59.5 },
  { id: "saturn", name: "Saturn", semiMajorAxisAu: 9.537, massEarth: 95.2, radiusEarth: 9.45, gravityMs2: 10.44, escapeVelocityKms: 35.5 },
  { id: "uranus", name: "Uranus", semiMajorAxisAu: 19.191, massEarth: 14.5, radiusEarth: 4.01, gravityMs2: 8.87, escapeVelocityKms: 21.3 },
  { id: "neptune", name: "Neptune", semiMajorAxisAu: 30.07, massEarth: 17.1, radiusEarth: 3.88, gravityMs2: 11.15, escapeVelocityKms: 23.5 },
];

export const BORTLE_SCALE: BortleClass[] = [
  { classNumber: 1, title: "Excellent dark sky", limitingMagnitude: 7.6, sky: "The Milky Way casts a faint shadow. Zodiacal light is striking.", advice: "Protect this sky. Even a phone screen costs you faint detail." },
  { classNumber: 2, title: "Typical truly dark site", limitingMagnitude: 7.1, sky: "The summer Milky Way is highly structured. Clouds look like holes.", advice: "Let your eyes adapt for 20 minutes. Use a dim red light only." },
  { classNumber: 3, title: "Rural sky", limitingMagnitude: 6.6, sky: "The Milky Way is still complex. Light domes sit on the horizon.", advice: "Face away from the nearest town. Binoculars still go deep." },
  { classNumber: 4, title: "Rural / suburban transition", limitingMagnitude: 6.1, sky: "The Milky Way is obvious overhead but washed near the horizon.", advice: "Star-hop from bright landmarks. Skip the faintest nebulae." },
  { classNumber: 5, title: "Suburban sky", limitingMagnitude: 5.6, sky: "The Milky Way is weak. Clouds are brighter than the sky.", advice: "Planets, the Moon, and bright clusters are the honest targets." },
  { classNumber: 6, title: "Bright suburban", limitingMagnitude: 5.1, sky: "M31 may be gone to the unaided eye. The sky is gray, not black.", advice: "Use averted vision and a hood. A small telescope still shows planets." },
  { classNumber: 7, title: "Suburban / urban transition", limitingMagnitude: 4.6, sky: "The whole sky has a gray-white glow. Only brighter constellations hold.", advice: "Learn Orion, the Dipper, and Cassiopeia. They survive city light." },
  { classNumber: 8, title: "City sky", limitingMagnitude: 4.1, sky: "The sky is pale. Headlines can be read by skyglow.", advice: "Observe the Moon and planets. Travel for deep-sky nights." },
  { classNumber: 9, title: "Inner-city sky", limitingMagnitude: 4.0, sky: "Only the Moon, planets, and a few dozen stars remain.", advice: "A dark-sky trip teaches more than a larger city telescope." },
];

export const ASTRONOMY_QUIZZES: AstronomyQuiz[] = [
  {
    id: "kepler",
    prompt: "If a planet's semi-major axis is 4 AU, what is its orbital period in Earth years, using T^2 = a^3?",
    choices: ["4 years", "8 years", "16 years", "2 years"],
    answer: 1,
    explanation: "a^3 = 64, and T is the square root of 64, so T = 8 years. Farther planets take disproportionately longer.",
    xp: 12,
  },
  {
    id: "quarter-moon",
    prompt: "At first quarter, about how much of the Moon's disk is illuminated?",
    choices: ["0%", "25%", "50%", "100%"],
    answer: 2,
    explanation: "A quarter moon is half lit. The name counts the quarter of the month, not the fraction of the disk.",
    xp: 10,
  },
  {
    id: "new-moon",
    prompt: "A solar eclipse can happen only near which lunar phase?",
    choices: ["Full moon", "New moon", "First quarter", "Waning gibbous"],
    answer: 1,
    explanation: "A solar eclipse needs the Moon between Earth and Sun, which is new moon, and the Moon must also cross the ecliptic.",
    xp: 12,
  },
  {
    id: "orion-belt",
    prompt: "Which three stars form Orion's belt?",
    choices: ["Rigel, Betelgeuse, Bellatrix", "Alnitak, Alnilam, Mintaka", "Deneb, Sadr, Albireo", "Dubhe, Merak, Phecda"],
    answer: 1,
    explanation: "Alnitak, Alnilam, and Mintaka make the short straight belt. Rigel and Betelgeuse are the bright corners.",
    xp: 10,
  },
  {
    id: "bortle",
    prompt: "On the Bortle scale, which class is a truly dark rural sky?",
    choices: ["Class 1–2", "Class 5", "Class 8", "Class 9"],
    answer: 0,
    explanation: "Bortle 1–2 is dark-sky country. Class 8–9 is city sky, where the Milky Way is gone.",
    xp: 10,
  },
  {
    id: "escape",
    prompt: "Why is Jupiter's escape velocity much higher than Earth's?",
    choices: ["Jupiter is closer to the Sun", "Jupiter has more mass packed with a large radius, so surface gravity and escape speed rise", "Jupiter has no atmosphere", "Escape velocity depends only on color"],
    answer: 1,
    explanation: "Escape speed is sqrt(2GM/R). Jupiter's huge mass more than makes up for its larger radius.",
    xp: 12,
  },
];

export const SEASON_LABELS: Record<Season, string> = {
  winter: "Winter",
  spring: "Spring",
  summer: "Summer",
  autumn: "Fall",
  southern: "Southern sky",
};

export function seasonLabel(season: Season) {
  return SEASON_LABELS[season];
}

const QUIZ_CHIP_TOPICS = ["Orbits", "Phases", "Eclipses", "Belt stars", "Dark sky", "Escape speed"] as const;

export function astronomyQuizChipLabel(index: number) {
  const topic = QUIZ_CHIP_TOPICS[index];
  return topic ? `${index + 1} · ${topic}` : String(index + 1);
}

export function keplerPlainReadout(semiMajorAxisAu: number) {
  const period = keplerPeriodYears(semiMajorAxisAu);
  const au = semiMajorAxisAu.toFixed(1);
  const years = period.toFixed(1);
  const unit = years === "1.0" ? "year" : "years";
  return `At ${au} AU, a planet takes about ${years} Earth ${unit} to go around the Sun.`;
}

export function gravityPlainReadout(planetId: string, earthKg = 60) {
  const gravity = compareGravity(planetId);
  const felt = gravity.weightOnPlanet(earthKg);
  if (planetId === "earth" || Math.abs(felt - earthKg) < 0.6) {
    return `A person who weighs ${earthKg} kg on Earth would feel like ${earthKg} kg here.`;
  }
  return `A person who weighs ${earthKg} kg on Earth would feel about ${Math.round(felt)} kg here.`;
}

export function lunarPhaseReadout(day: number) {
  const phase = lunarPhase(day);
  const dayNumber = Math.max(1, Math.round(phase.day) || 1);
  return `${phase.name} · ${Math.round(phase.illuminationPercent)}% lit · day ${dayNumber} of 30`;
}

export function eclipseTiltHint(nodeAlignment: number) {
  if (Math.abs(nodeAlignment) <= 0.08) {
    return "Tilt is near 0, so the Moon is lined up. A New Moon can make a solar eclipse, and a Full Moon can make a lunar eclipse.";
  }
  return "Eclipses happen when tilt is near 0 (0.08 or less) at New Moon for a solar eclipse, or Full Moon for a lunar eclipse.";
}

export function constellationConnectOrder(constellation: Constellation) {
  return constellation.stars.map((star) => star.id);
}

export function gradeConnectStars(constellationId: string, tappedIds: string[]) {
  const constellation = lookupConstellation(constellationId);
  if (!constellation) throw new RangeError("Unknown constellation");
  const order = constellationConnectOrder(constellation);
  const matched = tappedIds.filter((id, index) => id === order[index]).length;
  const complete = matched === order.length && tappedIds.length === order.length;
  return {
    order,
    matched,
    complete,
    explanation: complete
      ? `You lit every line in ${constellation.name}.`
      : `Tap the next star in order. ${matched} of ${order.length} are lit.`,
  };
}

export function orbitRacePair(leftId: string, rightId: string) {
  const left = planetById(leftId);
  const right = planetById(rightId);
  if (!left || !right) throw new RangeError("Unknown planet");
  const leftPeriod = keplerPeriodYears(left.semiMajorAxisAu);
  const rightPeriod = keplerPeriodYears(right.semiMajorAxisAu);
  const winner = leftPeriod === rightPeriod ? "tie" : leftPeriod > rightPeriod ? left.id : right.id;
  return {
    left,
    right,
    leftPeriod,
    rightPeriod,
    fartherId: winner,
    prompt: `Which planet takes longer to go around the Sun: ${left.name} or ${right.name}?`,
  };
}

export function gradeOrbitRace(leftId: string, rightId: string, pickedId: string) {
  const race = orbitRacePair(leftId, rightId);
  const correct = pickedId === race.fartherId;
  const winner = planetById(race.fartherId);
  return {
    correct,
    explanation: correct
      ? `Yes. ${winner?.name} is farther out, so its year is longer.`
      : `Not yet. The farther planet takes longer. That is ${winner?.name}.`,
  };
}

export function guessWeightTarget(planetId: string, earthKg = 60) {
  const gravity = compareGravity(planetId);
  return {
    planet: gravity.planet,
    earthKg,
    feltKg: Math.round(gravity.weightOnPlanet(earthKg)),
    prompt: `A person who weighs ${earthKg} kg on Earth visits ${gravity.planet.name}. About how many kg would they feel like here?`,
  };
}

export function gradeGuessWeight(planetId: string, guessKg: number, earthKg = 60) {
  const target = guessWeightTarget(planetId, earthKg);
  const correct = Math.abs(guessKg - target.feltKg) <= 3;
  return {
    correct,
    feltKg: target.feltKg,
    explanation: correct
      ? gravityPlainReadout(planetId, earthKg)
      : `Not yet. ${gravityPlainReadout(planetId, earthKg)}`,
  };
}

export function phaseMatchTarget(day: number) {
  const phase = lunarPhase(day);
  return {
    day: phase.day,
    name: phase.name,
    prompt: `Move the day slider until the Moon looks like a ${phase.name}.`,
  };
}

export function gradePhaseMatch(day: number, targetName: string) {
  const phase = lunarPhase(day);
  const correct = phase.name === targetName;
  return {
    correct,
    explanation: correct
      ? `Yes. That is a ${phase.name}.`
      : `Not yet. Keep sliding until you see a ${targetName}. Right now it is a ${phase.name}.`,
  };
}

export function lookupConstellation(idOrName: string) {
  const needle = idOrName.trim().toLowerCase();
  return CONSTELLATIONS.find((item) => item.id === needle || item.name.toLowerCase() === needle) ?? null;
}

export function constellationsForSeason(season: Season) {
  return CONSTELLATIONS.filter((item) => item.season === season);
}

export function lookupStar(constellationId: string, starId: string) {
  const constellation = lookupConstellation(constellationId);
  return constellation?.stars.find((star) => star.id === starId) ?? null;
}

export function keplerPeriodYears(semiMajorAxisAu: number) {
  if (!Number.isFinite(semiMajorAxisAu) || semiMajorAxisAu <= 0) {
    throw new RangeError("Semi-major axis must be a positive number of AU.");
  }
  return Math.sqrt(semiMajorAxisAu ** 3);
}

export function keplerCheck(semiMajorAxisAu: number) {
  const period = keplerPeriodYears(semiMajorAxisAu);
  return {
    a: semiMajorAxisAu,
    t: period,
    tSquared: period * period,
    aCubed: semiMajorAxisAu ** 3,
    matches: Math.abs(period * period - semiMajorAxisAu ** 3) < 1e-10,
  };
}

export function planetById(id: string) {
  return PLANETS.find((planet) => planet.id === id) ?? null;
}

export function compareGravity(planetId: string) {
  const planet = planetById(planetId);
  if (!planet) throw new RangeError("Unknown planet");
  const earth = planetById("earth")!;
  return {
    planet,
    gravityVsEarth: planet.gravityMs2 / earth.gravityMs2,
    escapeVsEarth: planet.escapeVelocityKms / earth.escapeVelocityKms,
    weightOnPlanet: (earthMassKg: number) => earthMassKg * (planet.gravityMs2 / earth.gravityMs2),
  };
}

export function wrapLunarDay(day: number) {
  if (!Number.isFinite(day)) throw new RangeError("Lunar day must be a finite number.");
  const wrapped = day % SYNODIC_MONTH_DAYS;
  return wrapped < 0 ? wrapped + SYNODIC_MONTH_DAYS : wrapped;
}

export function lunarIllumination(day: number) {
  const wrapped = wrapLunarDay(day);
  const angle = (2 * Math.PI * wrapped) / SYNODIC_MONTH_DAYS;
  return (1 - Math.cos(angle)) / 2;
}

export function lunarPhaseName(day: number) {
  const wrapped = wrapLunarDay(day);
  const frac = wrapped / SYNODIC_MONTH_DAYS;
  if (frac < 0.03 || frac >= 0.97) return "New Moon";
  if (frac < 0.22) return "Waxing Crescent";
  if (frac < 0.28) return "First Quarter";
  if (frac < 0.47) return "Waxing Gibbous";
  if (frac < 0.53) return "Full Moon";
  if (frac < 0.72) return "Waning Gibbous";
  if (frac < 0.78) return "Last Quarter";
  return "Waning Crescent";
}

export function lunarPhase(day: number): LunarPhase {
  const wrapped = wrapLunarDay(day);
  const illumination = lunarIllumination(wrapped);
  const waxing = wrapped < SYNODIC_MONTH_DAYS / 2;
  const name = lunarPhaseName(wrapped);
  let geometry = "The Moon is beside Earth as seen from the Sun, so we see a half-lit disk.";
  if (name === "New Moon") geometry = "The Moon is between Earth and the Sun. The near side is dark, unless a solar eclipse is lined up.";
  else if (name === "Full Moon") geometry = "Earth is between the Sun and the Moon. The near side is fully lit, unless a lunar eclipse puts it in Earth's shadow.";
  else if (waxing) geometry = "The lit fraction is growing. The Moon is moving from new toward full, east of the Sun in the evening sky.";
  else geometry = "The lit fraction is shrinking. The Moon is moving from full toward new, and rises later each night.";
  return {
    day: wrapped,
    phaseAngleDeg: (wrapped / SYNODIC_MONTH_DAYS) * 360,
    illumination,
    illuminationPercent: Math.round(illumination * 1000) / 10,
    name,
    waxing,
    sunEarthMoon: geometry,
  };
}

export function eclipseState(day: number, nodeAlignment: number) {
  const phase = lunarPhase(day);
  const aligned = Math.abs(nodeAlignment) <= 0.08;
  const solar = aligned && (phase.name === "New Moon");
  const lunar = aligned && (phase.name === "Full Moon");
  return {
    phase,
    aligned,
    solarEclipse: solar,
    lunarEclipse: lunar,
    explanation: solar
      ? "New Moon plus a tilt near 0: the Moon's shadow can fall on Earth. That is a solar eclipse."
      : lunar
        ? "Full Moon plus a tilt near 0: the Moon can pass through Earth's shadow. That is a lunar eclipse."
        : aligned
          ? "The tilt is near 0, but the phase is not New Moon or Full Moon, so no eclipse."
          : "The Moon's orbit is tilted. Eclipses happen when tilt is near 0 (0.08 or less) at New Moon or Full Moon.",
  };
}

export function bortleByClass(classNumber: number) {
  return BORTLE_SCALE.find((item) => item.classNumber === classNumber) ?? null;
}

export function limitingMagnitude(apertureMm: number) {
  if (!Number.isFinite(apertureMm) || apertureMm <= 0) {
    throw new RangeError("Aperture must be a positive number of millimetres.");
  }
  // Teaching formula: larger aperture gathers more light, so fainter stars appear.
  return 2.1 + 5 * Math.log10(apertureMm);
}

export function telescopeLab(apertureMm: number, bortleClass: number) {
  const bortle = bortleByClass(bortleClass);
  if (!bortle) throw new RangeError("Bortle class must be 1 through 9.");
  const scopeLimit = limitingMagnitude(apertureMm);
  const skyLimit = bortle.limitingMagnitude;
  return {
    apertureMm,
    bortle,
    scopeLimit,
    skyLimit,
    effectiveLimit: Math.min(scopeLimit, skyLimit + 2.5),
    advice: skyLimit < 5
      ? "The sky, not the telescope, is the limit. A darker site beats extra aperture."
      : "Aperture helps, but dark adaptation and a stable mount still decide what you notice.",
  };
}

export function gradeAstronomyQuiz(quizId: string, choiceIndex: number) {
  const quiz = ASTRONOMY_QUIZZES.find((item) => item.id === quizId);
  if (!quiz) throw new RangeError("Unknown quiz");
  const correct = choiceIndex === quiz.answer;
  return {
    quiz,
    correct,
    xp: correct ? quiz.xp : 0,
    explanation: quiz.explanation,
  };
}


// One fixed limb and a projected half-ellipse. Its signed radius determines
// the side of the terminator and the illuminated fraction of the disc.
export function moonPath(fraction: number, waxing: boolean) {
  const k = Math.max(0, Math.min(1, fraction));
  if (k === 0) return "M80 26Z";
  const edge = waxing ? 1 : 0;
  const back = k > 0.5 ? edge : 1 - edge;
  const radius = Math.abs(2 * k - 1) * 54;
  return `M80 26 A54 54 0 0 ${edge} 80 134 A${radius} 54 0 0 ${back} 80 26Z`;
}
