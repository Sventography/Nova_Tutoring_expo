import fs from "node:fs";
import path from "node:path";
import { CINEMA_LESSONS, PAINTING_LESSONS, WRITING_LESSONS } from "./visualArtsLessons";
import { lessonVideoEntry } from "../../v2/videoCatalog";

const root = path.resolve(__dirname, "../../../..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("Night Studio Wave 2 visual arts upgrades", () => {
  const painting = read("features/nightStudio/studios/visualArts/PaintingDrawingStudio.tsx");
  const cinema = read("features/nightStudio/studios/visualArts/CinematographyStudio.tsx");
  const writing = read("features/nightStudio/studios/visualArts/ScreenwritingStudio.tsx");
  const hub = read("features/nightStudio/studios/visualArts/NightStudioVisualArtsHub.tsx");
  const critique = read("features/nightStudio/studios/visualArts/critiqueClient.ts");
  const catalog = read("features/nightStudio/v2/videoCatalog.ts");

  it("wraps every Wave 2 studio in the 3-beat LessonFlowShell with catalog videos", () => {
    expect(painting).toContain("LessonFlowShell");
    expect(cinema).toContain("LessonFlowShell");
    expect(writing).toContain("LessonFlowShell");
    expect(PAINTING_LESSONS.length).toBeGreaterThanOrEqual(3);
    expect(CINEMA_LESSONS.length).toBeGreaterThanOrEqual(3);
    expect(WRITING_LESSONS.length).toBeGreaterThanOrEqual(3);
    for (const lesson of [...PAINTING_LESSONS, ...CINEMA_LESSONS, ...WRITING_LESSONS]) {
      expect(lesson.reviewQuestions.length).toBeGreaterThanOrEqual(3);
      expect(lesson.missionPrompt.length).toBeLessThan(120);
    }
    expect(lessonVideoEntry("painting", "composition")?.lessonId).toBe("composition");
    expect(lessonVideoEntry("cinematography", "lighting")?.lessonId).toBe("lighting");
    expect(lessonVideoEntry("screenwriting", "arc")?.lessonId).toBe("arc");
    expect(catalog).toContain("process.env.EXPO_PUBLIC_NIGHT_STUDIO_VIDEO_BASE_URL");
  });

  it("passes subscription tier, honest critique labels, and hides inner Back in FlagshipStudioStage", () => {
    expect(hub).toContain("Three hands-on studios for art, film, and storytelling. Pick one and start creating.");
    expect(hub).toContain("subscriptionTier={subscriptionTier}");
    expect(hub).toContain("hideBack={hideStudioBack}");
    expect(painting).toContain("hideBack");
    expect(painting).toContain("Get feedback");
    expect(painting).toContain("stays on this device");
    expect(cinema).toContain("Get feedback on my shot list");
    expect(writing).toContain("Get writing tips");
    expect(critique).toContain("supabase.auth.getSession");
    expect(critique).toContain("EXPO_PUBLIC_BACKEND_URL");
    expect(critique).toContain("Your art mentor:");
    expect(critique).toContain("Mentor + Ask:");
    expect(painting).not.toContain("Studio mentor");
    expect(cinema).not.toContain("AI frame critique");
  });

  it("keeps Wave 2 copy plain and the requested lab upgrades in place", () => {
    expect(painting).toContain("See detailed scores ▾");
    expect(painting).toContain("harmonyKindLabel");
    expect(painting).toContain("Layer Order");
    expect(painting).toContain("Color details ▾");
    expect(cinema).toContain("For camera nerds ▾");
    expect(cinema).toContain("Main light brightness");
    expect(cinema).toContain("Light the Face");
    expect(cinema).toContain('label="Down"');
    expect(writing).toContain("How your story time is spread: Beginning · Middle · End");
    expect(writing).toContain("See line-by-line tips ▾");
    expect(writing).toContain("Reset order");
    expect(writing).toContain("Beat Order challenge");
    expect(writing).toContain("Edit draft");
    expect(writing).toContain("Preview page");
    expect(writing).toContain("Add to script");
    expect(writing).toContain("How much is dialogue");
    expect(writing).toContain("How complete your character is");
  });
});
