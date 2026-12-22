import fs from "node:fs";
import path from "node:path";
import { ANATOMY_LESSONS, ASTRONOMY_LESSONS, CODING_LAB_LESSONS } from "./codingScienceLessons";
import { lessonVideoEntry } from "../../v2/videoCatalog";

const root = path.resolve(__dirname, "../../../..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("Night Studio Wave 3 coding and science upgrades", () => {
  const coding = read("features/nightStudio/studios/codingScience/CodingLabStudio.tsx");
  const astro = read("features/nightStudio/studios/codingScience/AstronomyStudio.tsx");
  const anatomy = read("features/nightStudio/studios/codingScience/AnatomyBiologyStudio.tsx");
  const hub = read("features/nightStudio/studios/codingScience/NightStudioCodingScienceHub.tsx");
  const catalog = read("features/nightStudio/v2/videoCatalog.ts");

  it("wraps every Wave 3 studio in the 3-beat LessonFlowShell with catalog videos", () => {
    expect(coding).toContain("LessonFlowShell");
    expect(astro).toContain("LessonFlowShell");
    expect(anatomy).toContain("LessonFlowShell");
    expect(CODING_LAB_LESSONS.length).toBeGreaterThanOrEqual(3);
    expect(ASTRONOMY_LESSONS.length).toBeGreaterThanOrEqual(3);
    expect(ANATOMY_LESSONS.length).toBeGreaterThanOrEqual(3);
    for (const lesson of [...CODING_LAB_LESSONS, ...ASTRONOMY_LESSONS, ...ANATOMY_LESSONS]) {
      expect(lesson.reviewQuestions.length).toBeGreaterThanOrEqual(3);
      expect(lesson.missionPrompt.length).toBeLessThan(120);
    }
    expect(lessonVideoEntry("coding-lab", "run")?.lessonId).toBe("run");
    expect(lessonVideoEntry("astronomy", "moon")?.lessonId).toBe("moon");
    expect(lessonVideoEntry("anatomy-biology", "cases")?.lessonId).toBe("cases");
    expect(catalog).toContain("process.env.EXPO_PUBLIC_NIGHT_STUDIO_VIDEO_BASE_URL");
  });

  it("passes subscription tier and hides inner Back in FlagshipStudioStage", () => {
    expect(hub).toContain("Coding & Science");
    expect(hub).toContain("Write and run code, explore the night sky, and look inside the human body and cells.");
    expect(hub).toContain("subscriptionTier={subscriptionTier}");
    expect(hub).toContain("hideBack={hideStudioBack}");
    expect(coding).toContain("hideBack");
    expect(astro).toContain("hideBack");
    expect(anatomy).toContain("hideBack");
  });

  it("keeps Wave 3 copy plain and the requested lab upgrades in place", () => {
    expect(coding).toContain("Write code, tap Run to see what it does, and try challenges to earn points.");
    expect(coding).toContain("Color preview");
    expect(coding).toContain("Show hint");
    expect(coding).toContain("Reset starter");
    expect(coding).toContain("Check my answer");
    expect(coding).toContain("Coding Coach");
    expect(coding).toContain("Language:");
    expect(coding).not.toContain("AI Pair-Programming Coach");
    expect(coding).not.toContain("Syntax highlight");
    expect(astro).toContain("Constellations");
    expect(astro).toContain("When to see");
    expect(astro).toContain("Connect the Stars");
    expect(astro).toContain("Try a made-up orbit");
    expect(astro).toContain("Moon's orbit tilt (0 = lined up for an eclipse)");
    expect(astro).toContain("Phase Match");
    expect(astro).not.toContain("kg-force");
    expect(anatomy).toContain("Mystery Cases");
    expect(anatomy).toContain("Memory Quiz");
    expect(anatomy).toContain("Show next hint");
    expect(anatomy).toContain("Biology Coach");
    expect(anatomy).toContain("All done for now! Come back later to review.");
    expect(anatomy).toContain("Practice again");
    expect(anatomy).not.toContain("AI Biology Coach");
  });
});
