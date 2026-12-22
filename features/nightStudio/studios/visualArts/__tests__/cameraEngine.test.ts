import {
  backgroundBlurPx,
  depthOfFieldRating,
  equivalentShutter,
  exposureMeter,
  exposureValue,
  exposuresAreEquivalent,
  keyToFillRatio,
  lightingMood,
  motionBlurRating,
  noiseRating,
  verifyChallenge,
  challengeById,
  challengeFeedback,
  clearChallengeResult,
  exposurePlainStatus,
  lightingRatioCopy,
  sceneEvForChallenge,
  selectExposureChallenge,
  shotTypeLabel,
} from "../cameraEngine";

describe("cameraEngine EV math", () => {
  it("computes EV from aperture, shutter, and ISO", () => {
    const sunny = exposureValue(16, 1 / 100, 100);
    expect(sunny).toBeCloseTo(Math.log2((16 * 16) / 0.01), 5);
    const faster = exposureValue(16, 1 / 200, 100);
    expect(faster).toBeCloseTo(sunny + 1, 5);
    const higherIso = exposureValue(16, 1 / 100, 200);
    expect(higherIso).toBeCloseTo(sunny - 1, 5);
  });

  it("maps the live meter to −3…+3", () => {
    expect(exposureMeter(10, 10)).toBe(0);
    expect(exposureMeter(8, 10)).toBe(2);
    expect(exposureMeter(14, 10)).toBe(-3);
    expect(exposureMeter(4, 12)).toBe(3);
  });
});

describe("cameraEngine reciprocal exposure equivalence", () => {
  it("keeps EV when aperture opens one stop and shutter doubles", () => {
    const oneStopOpen = 4 / Math.SQRT2;
    const nextShutter = equivalentShutter(4, 1 / 60, 100, oneStopOpen, 100);
    expect(nextShutter).toBeCloseTo(1 / 120, 5);
    expect(
      exposuresAreEquivalent(
        { aperture: 4, shutter: 1 / 60, iso: 100 },
        { aperture: oneStopOpen, shutter: nextShutter, iso: 100 },
      ),
    ).toBe(true);
  });

  it("treats ISO doubling as a one-stop trade", () => {
    expect(
      exposuresAreEquivalent(
        { aperture: 5.6, shutter: 1 / 125, iso: 100 },
        { aperture: 5.6, shutter: 1 / 250, iso: 200 },
      ),
    ).toBe(true);
  });
});

describe("cameraEngine DoF / motion / noise ratings", () => {
  it("rates wide apertures as shallower and blurrier", () => {
    expect(depthOfFieldRating(1.4)).toBeLessThan(depthOfFieldRating(16));
    expect(backgroundBlurPx(1.4)).toBeGreaterThan(backgroundBlurPx(16));
  });

  it("rates slow shutters as more motion and high ISO as more grain", () => {
    expect(motionBlurRating(1 / 4000)).toBeLessThan(motionBlurRating(1 / 8));
    expect(noiseRating(100)).toBe(0);
    expect(noiseRating(12800)).toBe(100);
  });
});

describe("cameraEngine challenge verification", () => {
  it("accepts a frozen night runner at EV 4 without blown highlights", () => {
    const aperture = 1.4;
    const shutter = 1 / 250;
    const iso = 3200;
    const ev = exposureValue(aperture, shutter, iso);
    const result = verifyChallenge("night-runner", { aperture, shutter, iso });
    expect(ev).toBeGreaterThan(3);
    expect(result.ok).toBe(true);
  });

  it("rejects a night runner shot that is too slow or overexposed", () => {
    expect(verifyChallenge("night-runner", { aperture: 1.4, shutter: 1 / 30, iso: 1600 }).ok).toBe(false);
    expect(verifyChallenge("night-runner", { aperture: 1.4, shutter: 1 / 250, iso: 12800 }).ok).toBe(false);
  });

  it("computes key-to-fill ratio and mood", () => {
    expect(keyToFillRatio(4, 2).label).toBe("4:1");
    expect(lightingMood("chiaroscuro", 6, 2).contrast).toMatch(/dramatic|noir/);
    expect(lightingRatioCopy(4, 2)).toBe("Main light is 4× brighter than the fill light · dramatic");
  });

  it("documents the portrait isolate shutter and updates challenge scene state immediately", () => {
    const portrait = challengeById("portrait-bokeh");
    expect(portrait.brief).toMatch(/1\/60/);
    expect(portrait.check({ aperture: 2.8, shutter: 1 / 30, iso: 100, meter: 0 })).toBe(false);
    expect(verifyChallenge("portrait-bokeh", { aperture: 2.8, shutter: 1 / 125, iso: 100 }).ok).toBe(true);
    const selected = selectExposureChallenge("deep-landscape");
    expect(selected.sceneEv).toBe(14);
    expect(selected.sceneEv).toBe(sceneEvForChallenge("deep-landscape"));
    expect(selected.challengeResult).toBe("");
    expect(clearChallengeResult({ ...selected, challengeResult: "Nice shot!" }).challengeResult).toBe("");
    expect(challengeFeedback(true, 0)).toBe("Nice shot!");
    expect(challengeFeedback(false, 1.2)).toMatch(/too bright/);
    expect(challengeFeedback(false, 0.4)).toBe("Not yet. Adjust the camera settings and try again.");
    expect(challengeFeedback(false, 0.46)).toMatch(/too bright/);
    expect(challengeFeedback(false, -0.46)).toMatch(/too dark/);
    expect(exposurePlainStatus(0)).toMatch(/just right/);
    expect(exposurePlainStatus(0.4)).toMatch(/just right/);
    expect(exposurePlainStatus(0.46)).toMatch(/too bright/);
    expect(shotTypeLabel("ECU")).toBe("Extreme close-up");
    expect(shotTypeLabel("dutch")).toBe("Tilted");
    expect(shotTypeLabel("OTS")).toBe("Over the shoulder");
  });
});
