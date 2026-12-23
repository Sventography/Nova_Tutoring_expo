export type CodingScienceStudioModule = {
  id: "coding-lab" | "astronomy" | "anatomy-biology";
  title: string;
  summary: string;
  load: () => Promise<unknown>;
};

export const CODING_SCIENCE_STUDIO_MODULES: CodingScienceStudioModule[] = [
  {
    id: "coding-lab",
    title: "Multi-Language Coding Lab",
    summary: "Write code, tap Run to see what it does, and try challenges to earn points.",
    load: () => import("./CodingLabStudio"),
  },
  {
    id: "astronomy",
    title: "Astronomy Studio",
    summary: "Tap stars, try planet labs, and slide through Moon phases and eclipses.",
    load: () => import("./AstronomyStudio"),
  },
  {
    id: "anatomy-biology",
    title: "Anatomy & Biology Studio",
    summary: "Tap body and cell parts, solve mystery cases, and practice a memory quiz.",
    load: () => import("./AnatomyBiologyStudio"),
  },
];
