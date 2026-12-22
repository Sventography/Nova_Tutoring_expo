import {
  beatsFor,
  characterArcScore,
  craftSuggestions,
  detectOnTheNose,
  detectPassiveVoice,
  dialogueToActionRatio,
  estimateRuntime,
  formatScreenplay,
  formatScreenplayElement,
  moveBeat,
  pacingBalance,
  parseScreenplayLine,
  BEAT_FRAMEWORK_IDS,
  CLEAN_LINE_NOTE,
  beatOrderIsCorrect,
  defaultBeatOrders,
  rememberBeatOrder,
  resetFrameworkBeats,
  suggestedLineTips,
} from "../writingEngine";

describe("writingEngine screenplay element parsing/formatting", () => {
  it("parses industry elements from a short scene", () => {
    const page = formatScreenplay(`INT. STUDIO - NIGHT
Mara lifts the canvas.
MARA
(quiet)
Hold the lamp higher.
CUT TO:`);
    expect(page.map((line) => line.element)).toEqual([
      "slugline",
      "action",
      "character",
      "parenthetical",
      "dialogue",
      "transition",
    ]);
    expect(page[0].formatted).toBe("INT. STUDIO - NIGHT");
    expect(page[2].formatted).toBe("MARA");
    expect(page[3].formatted).toBe("(quiet)");
  });

  it("formats raw element text", () => {
    expect(formatScreenplayElement("slugline", "ext. harbor - dawn")).toBe("EXT. HARBOR - DAWN");
    expect(formatScreenplayElement("character", "mara")).toBe("MARA");
    expect(formatScreenplayElement("parenthetical", "whisper")).toBe("(whisper)");
    expect(parseScreenplayLine("FADE OUT.", "action")).toBe("transition");
  });

  it("round-trips formatScreenplayElement cleanly through formatScreenplay", () => {
    const samples: Array<{ element: "slugline" | "action" | "character" | "parenthetical" | "dialogue" | "transition"; raw: string }> = [
      { element: "slugline", raw: "ext. harbor - dawn" },
      { element: "action", raw: "Mara lifts the canvas." },
      { element: "character", raw: "mara" },
      { element: "parenthetical", raw: "whisper" },
      { element: "dialogue", raw: "Hold the lamp higher." },
      { element: "transition", raw: "cut to" },
    ];
    for (const sample of samples) {
      const formatted = formatScreenplayElement(sample.element, sample.raw);
      const page =
        sample.element === "dialogue"
          ? formatScreenplay(`MARA\n${formatted}`)
          : formatScreenplay(formatted);
      const last = page[page.length - 1];
      expect(last.element).toBe(sample.element);
      expect(last.formatted).toBe(formatted);
      expect(formatScreenplayElement(last.element, last.formatted)).toBe(formatted);
    }
  });
});

describe("writingEngine runtime estimation and dialogue-to-action ratio", () => {
  it("estimates pages and minutes at about one minute per page", () => {
    const lines = formatScreenplay(Array.from({ length: 55 }, (_, i) => `Action beat ${i}.`).join("\n"));
    const runtime = estimateRuntime(lines);
    expect(runtime.pages).toBeCloseTo(1, 1);
    expect(runtime.minutes).toBeCloseTo(runtime.pages, 5);
  });

  it("flags dialogue-heavy pages", () => {
    const lines = formatScreenplay(`INT. ROOM - DAY
MARA
I feel angry.
JON
As you know, the truth is we should leave.
MARA
I am sad.`);
    const ratio = dialogueToActionRatio(lines);
    expect(ratio.ratio).toBeGreaterThan(0.5);
    expect(detectOnTheNose("I feel angry.")).toBe(true);
    expect(detectPassiveVoice("The canvas was lifted by Mara.")).toBe(true);
    expect(craftSuggestions(lines).join(" ")).toMatch(/slugline|Dialogue|On-the-nose|Passive/i);
  });
});

describe("writingEngine beat pacing balance", () => {
  it("scores a canonical 3-act order higher than a scrambled climax-first sheet", () => {
    const ordered = beatsFor("threeAct");
    const scrambled = moveBeat(ordered, ordered.length - 2, 0);
    const good = pacingBalance(ordered);
    const bad = pacingBalance(scrambled);
    expect(good.score).toBeGreaterThan(bad.score);
    expect(good.climaxIndex).toBeGreaterThan(3);
  });

  it("moves beats without mutating the source list", () => {
    const beats = beatsFor("shortFilm5");
    const moved = moveBeat(beats, 0, 2);
    expect(moved[2].id).toBe(beats[0].id);
    expect(beats[0].id).toBe("hook");
  });

  it("preserves each framework beat order and filters clean line tips", () => {
    expect(BEAT_FRAMEWORK_IDS).toEqual(["threeAct", "saveTheCat", "heroJourney", "shortFilm5"]);
    let orders = defaultBeatOrders();
    const moved = moveBeat(orders.threeAct, 0, 2);
    orders = rememberBeatOrder(orders, "threeAct", moved);
    expect(orders.threeAct[2].id).toBe("setup");
    expect(orders.saveTheCat[0].id).toBe("opening");
    expect(orders.heroJourney).toHaveLength(12);
    expect(orders.shortFilm5).toHaveLength(5);
    orders = resetFrameworkBeats(orders, "threeAct");
    expect(beatOrderIsCorrect("threeAct", orders.threeAct)).toBe(true);
    const page = formatScreenplay(`INT. STUDIO - NIGHT
Mara lifts the canvas.
MARA
I feel angry.`);
    const tips = suggestedLineTips(page);
    expect(tips.every((item) => item.notes.every((note) => note !== CLEAN_LINE_NOTE))).toBe(true);
    expect(tips.some((item) => item.notes.join(" ").toLowerCase().includes("feeling") || item.notes.join(" ").toLowerCase().includes("subtext"))).toBe(true);
  });

  it("scores a complete want-versus-need arc", () => {
    const score = characterArcScore({
      name: "Mara",
      want: "Win the commission",
      need: "Tell the truth",
      flaw: "Hides behind craft",
      ghost: "The flooded studio",
      start: "Guarded",
      end: "Asks for help",
    });
    expect(score.score).toBeGreaterThan(80);
  });
});
