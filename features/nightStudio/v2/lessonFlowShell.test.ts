import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../../..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("LessonFlowShell", () => {
  const shell = read("features/nightStudio/v2/LessonFlowShell.tsx");

  it("exposes the Watch → Practice → Review What You've Learned beats", () => {
    expect(shell).toContain('["Watch", "Practice", "Review What You\'ve Learned"]');
    expect(shell).toContain("NightStudioVideoPlayer");
    expect(shell).toContain("Start Practice →");
    expect(shell).toContain("Review What You've Learned →");
    expect(shell).toContain("missionPrompt");
    expect(shell).toContain("reviewQuestions");
    expect(shell).toContain("mastered");
    expect(shell).toContain("Replay Lesson");
    expect(shell).toContain("Next Lesson");
    expect(shell).toContain("Back to Studio");
  });

  it("keeps Watch takeaways to short gold pills and guards haptics for web/test", () => {
    expect(shell).toContain("takeaways.slice(0, 3)");
    expect(shell).toContain("numberOfLines={1}");
    expect(shell).toContain("nightStudioHaptic");
    const haptics = read("features/nightStudio/v2/haptics.ts");
    expect(haptics).toContain('Platform.OS === "web"');
    expect(haptics).toContain("expo-haptics");
  });

  it("gives instant review feedback and a mastery summary card", () => {
    expect(shell).toContain("correctIndex");
    expect(shell).toContain("explanation");
    expect(shell).toContain("#34D399");
    expect(shell).toContain('testID="night-studio-mastery-summary"');
    expect(shell).toContain("{mastered} / {reviewQuestions.length} mastered");
  });
});
