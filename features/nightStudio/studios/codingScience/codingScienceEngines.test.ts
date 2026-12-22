import {
  emptyLanguageDrafts,
  firstChallengeId,
  languageDraftOrStarter,
  rememberLanguageDraft,
  resetLanguageDraft,
  starterProgram,
} from "./codingLabEngine";
import {
  SYNODIC_MONTH_DAYS,
  eclipseState,
  eclipseTiltHint,
  gradeGuessWeight,
  gradeOrbitRace,
  gradePhaseMatch,
  gravityPlainReadout,
  keplerPlainReadout,
  lunarPhaseReadout,
  seasonLabel,
} from "./astronomyEngine";
import {
  dueCards,
  emptyLeitner,
  gradeRecall,
  recallAnswersMatch,
  resetLeitnerSession,
  scoreDiagnostic,
} from "./anatomyEngine";

describe("Wave 3 coding lab drafts", () => {
  it("preserves per-language drafts when switching languages", () => {
    let drafts = emptyLanguageDrafts();
    drafts = rememberLanguageDraft(drafts, "python", 'print("keep me")');
    drafts = rememberLanguageDraft(drafts, "javascript", 'console.log("js draft");');
    expect(languageDraftOrStarter(drafts, "python")).toBe('print("keep me")');
    expect(languageDraftOrStarter(drafts, "javascript")).toBe('console.log("js draft");');
    expect(languageDraftOrStarter(drafts, "sql")).toBe(starterProgram("sql"));
    const reset = resetLanguageDraft(drafts, "python");
    expect(reset.source).toBe(starterProgram("python"));
    expect(languageDraftOrStarter(reset.drafts, "javascript")).toBe('console.log("js draft");');
    expect(firstChallengeId("python")).toBe("py-print");
  });
});

describe("Wave 3 astronomy helpers", () => {
  it("explains eclipses, gravity, Kepler, seasons, and moon readout in plain English", () => {
    expect(seasonLabel("autumn")).toBe("Fall");
    expect(seasonLabel("southern")).toBe("Southern sky");
    expect(eclipseState(0, 0).solarEclipse).toBe(true);
    expect(eclipseState(SYNODIC_MONTH_DAYS / 2, 0).lunarEclipse).toBe(true);
    expect(eclipseState(0, 0.2).solarEclipse).toBe(false);
    expect(eclipseTiltHint(0)).toMatch(/New Moon/);
    expect(eclipseTiltHint(0.4)).toMatch(/0\.08/);
    expect(keplerPlainReadout(1)).toBe("At 1.0 AU, a planet takes about 1.0 Earth year to go around the Sun.");
    expect(gravityPlainReadout("earth")).toBe("A person who weighs 60 kg on Earth would feel like 60 kg here.");
    expect(gravityPlainReadout("mars")).toMatch(/would feel about 23 kg here/);
    expect(gravityPlainReadout("mars")).not.toMatch(/kg-force/);
    expect(lunarPhaseReadout(3)).toMatch(/Waxing Crescent/);
    expect(lunarPhaseReadout(3)).toMatch(/% lit/);
    expect(gradeOrbitRace("earth", "mars", "mars").correct).toBe(true);
    expect(gradeGuessWeight("mars", 23).correct).toBe(true);
    expect(gradePhaseMatch(0, "New Moon").correct).toBe(true);
  });
});

describe("Wave 3 anatomy engine fixes", () => {
  it("awards more diagnostic points when fewer hints are revealed", () => {
    const few = scoreDiagnostic("fatigue-lactate", 1, 0);
    const some = scoreDiagnostic("fatigue-lactate", 1, 1);
    const many = scoreDiagnostic("fatigue-lactate", 1, 3);
    expect(few.correct).toBe(true);
    expect(few.points).toBeGreaterThan(many.points);
    expect(some.points).toBeGreaterThanOrEqual(many.points);
    expect(many.points).toBeGreaterThan(0);
    expect(scoreDiagnostic("fatigue-lactate", 0, 0).explanation).toMatch(/Show the next hint/);
    expect(scoreDiagnostic("fatigue-lactate", 0, 0).explanation).not.toMatch(/stronger match/);
  });

  it("accepts recall plurals, articles, and one-character typos", () => {
    expect(recallAnswersMatch("mitochondria", "Mitochondrion")).toBe(true);
    expect(recallAnswersMatch("the mitochondrion", "Mitochondrion")).toBe(true);
    expect(recallAnswersMatch("a ribosome", "Ribosome")).toBe(true);
    expect(recallAnswersMatch("mitochndrion", "Mitochondrion")).toBe(true);
    expect(recallAnswersMatch("alveolus", "Alveoli")).toBe(true);
    expect(recallAnswersMatch("liver", "Mitochondrion")).toBe(false);
    const graded = gradeRecall(emptyLeitner(), "mito", "The Mitochondria");
    expect(graded.correct).toBe(true);
  });

  it("lets Leitner due cards reach an all-done session state", () => {
    let state = emptyLeitner();
    const startDue = dueCards(state, 1_000);
    expect(startDue.length).toBeGreaterThan(0);
    for (const card of startDue) {
      state = gradeRecall(state, card.id, card.answer, 1_000).state;
    }
    expect(dueCards(state, 1_000)).toEqual([]);
    state = resetLeitnerSession(state);
    expect(dueCards(state, 1_000).length).toBeGreaterThan(0);
  });
});
