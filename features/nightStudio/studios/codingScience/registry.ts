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
    summary: "Python, JavaScript, TypeScript, HTML, CSS, Ruby, C++, Swift, and SQL with a safe runner, console, challenges, and a pair-programming coach.",
    load: () => import("./CodingLabStudio"),
  },
  {
    id: "astronomy",
    title: "Astronomy Studio",
    summary: "Tap constellations, run Kepler's third law, compare planetary gravity, and slide through lunar phases and eclipses.",
    load: () => import("./AstronomyStudio"),
  },
  {
    id: "anatomy-biology",
    title: "Anatomy & Biology Studio",
    summary: "Layered body systems, a eukaryotic cell explorer, diagnostic cases, spaced recall, and a biology coach.",
    load: () => import("./AnatomyBiologyStudio"),
  },
];
