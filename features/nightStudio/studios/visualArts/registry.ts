export type VisualArtsStudioId = "painting" | "cinematography" | "screenwriting";

export type VisualArtsStudioModule = {
  id: VisualArtsStudioId;
  title: string;
  kicker: string;
  summary: string;
  teaches: string[];
};

export const VISUAL_ARTS_STUDIO_MODULES: VisualArtsStudioModule[] = [
  {
    id: "painting",
    title: "Painting & Drawing",
    kicker: "Place, mix, light, then look",
    summary: "Place your subject, mix colors that work together, learn light and shadow, then get feedback on your own art.",
    teaches: ["Place the subject", "Mix colors", "Light and shadow", "Your own art"],
  },
  {
    id: "cinematography",
    title: "Cinematography & Photography",
    kicker: "Exposure, lighting, coverage",
    summary: "Balance brightness, light a face, and build a shot list that covers a scene.",
    teaches: ["Exposure", "Light the face", "Shot sizes", "Coverage"],
  },
  {
    id: "screenwriting",
    title: "Screenwriting & Creative Writing",
    kicker: "Beats, format, character",
    summary: "Order the story, format a page, and test whether the character actually changes.",
    teaches: ["Beat order", "Page format", "Dialogue and picture", "Character change"],
  },
];
