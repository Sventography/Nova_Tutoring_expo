import fs from "node:fs";
import path from "node:path";
import {
  FLAGSHIP_STUDIOS,
  FLAGSHIP_WAVES,
  resolveNightStudioDeepLink,
} from "./flagshipCatalog";
import {
  emptyDemoClock,
  isDemoExpired,
  pauseDemoClock,
  resumeDemoClock,
  startDemoClock,
} from "./demoTimer";

const root = path.resolve(__dirname, "../..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("Night Studio hub integration", () => {
  const screen = read("app/night-studio.tsx");
  const stage = read("features/nightStudio/FlagshipStudioStage.tsx");
  const deck = read("features/nightStudio/FlagshipStudioDeck.tsx");
  const layout = read("app/(tabs)/_layout.tsx");
  const bar = read("app/components/ScrollableTabBar.tsx");
  const discover = read("app/(tabs)/discover.tsx");

  it("wires all nine flagship studios across the three waves", () => {
    expect(FLAGSHIP_WAVES.map((wave) => wave.title)).toEqual([
      "Music & Performance",
      "Visual Arts, Film & Storytelling",
      "Coding & Science",
    ]);
    expect(FLAGSHIP_STUDIOS.map((studio) => studio.id)).toEqual([
      "learn-to-sing",
      "guitar-ukulele",
      "piano",
      "painting",
      "cinematography",
      "screenwriting",
      "coding-lab",
      "astronomy",
      "anatomy-biology",
    ]);
    expect(screen).toContain("FlagshipStudioDeck");
    expect(screen).toContain("FlagshipStudioStage");
    expect(deck).toContain("night-studio-card-");
    for (const studio of FLAGSHIP_STUDIOS) {
      expect(stage).toContain("studio.id");
      expect(studio.title.length).toBeGreaterThan(0);
    }
  });

  it("lazy-loads all three wave hubs instead of importing them eagerly", () => {
    expect(stage).toMatch(/lazy\(\(\) => import\("\.\/studios\/music\/NightStudioMusicHub"\)\)/);
    expect(stage).toMatch(/lazy\(\(\) => import\("\.\/studios\/visualArts\/NightStudioVisualArtsHub"\)\)/);
    expect(stage).toMatch(/lazy\(\(\) => import\("\.\/studios\/codingScience\/NightStudioCodingScienceHub"\)\)/);
    expect(stage).toContain("Suspense");
    expect(screen).not.toMatch(/from ["'].*NightStudioMusicHub["']/);
    expect(screen).not.toMatch(/from ["'].*NightStudioVisualArtsHub["']/);
    expect(screen).not.toMatch(/from ["'].*NightStudioCodingScienceHub["']/);
    expect(screen).not.toMatch(/from ["'].*LearnToSingStudio["']/);
    expect(screen).not.toMatch(/from ["'].*CodingLabStudio["']/);
  });

  it("preserves the B2B banner on the Night Studio home scroll", () => {
    expect(screen).toContain("<NightStudioB2BBanner");
    const rewardIndex = screen.indexOf("{owner && save && save.done.map(reward)}");
    const bannerIndex = screen.indexOf("<NightStudioB2BBanner");
    expect(rewardIndex).toBeGreaterThanOrEqual(0);
    expect(bannerIndex).toBeGreaterThan(rewardIndex);
  });

  it("starts the demo timer for interactive studios and opens the paywall when expired", () => {
    expect(screen).toContain("openFlagshipStudio");
    expect(screen).toContain("demo.startLesson(studio.wave, studio.id)");
    expect(screen).toContain("demo.pauseLesson");
    expect(screen).toContain("if (demo.expired)");
    expect(screen).toContain("setPaywall(true)");
    expect(screen).toContain("DemoPaywallModal");
    expect(screen).toContain("subscriptionTier={demo.subscriptionTier}");

    const started = startDemoClock(emptyDemoClock(), "codingScience", "coding-lab", 1_000);
    expect(started.started).toBe(true);
    const paused = pauseDemoClock(started, 31_000);
    expect(paused.paused).toBe(true);
    expect(isDemoExpired(paused, 31_000 + 900_000)).toBe(false);
    const resumed = resumeDemoClock(paused, 100_000);
    expect(isDemoExpired(resumed, 100_000 + 600_000)).toBe(true);
  });

  it("deep-links Discover Coding Basics into the Multi-Language Coding Lab", () => {
    expect(discover).toContain("Coding Basics");
    expect(discover).toContain('studio: "coding-lab"');
    expect(discover).toContain('topic: "coding"');
    expect(discover).toContain("ts: String(Date.now())");
    expect(screen).toContain("resolveNightStudioDeepLink");
    expect(resolveNightStudioDeepLink({ studio: "coding-lab" })?.id).toBe("coding-lab");
    expect(resolveNightStudioDeepLink({ topic: "coding" })?.id).toBe("coding-lab");
    expect(resolveNightStudioDeepLink({ module: "coding-basics" })?.id).toBe("coding-lab");
  });

  it("adds zero new bottom-nav tabs", () => {
    const tabNames = [...layout.matchAll(/name="([^"]+)"/g)].map((match) => match[1]);
    expect(tabNames).toContain("night-studio");
    expect(tabNames).not.toContain("coding-lab");
    expect(tabNames).not.toContain("piano");
    expect(tabNames).not.toContain("astronomy");
    expect(bar).toContain('"night-studio"');
    expect(bar).not.toContain("coding-lab");
    expect(screen).not.toMatch(/Tabs/);
  });
});
