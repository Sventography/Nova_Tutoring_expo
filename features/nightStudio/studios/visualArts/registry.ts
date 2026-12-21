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
    title: "Painting & Drawing Studio",
    kicker: "Composition, color, value, medium",
    summary: "Drag a focal point, mix a harmony, light a sphere, and critique a study.",
    teaches: ["Rule of thirds", "Color harmony", "Five-step value", "Medium handling"],
  },
  {
    id: "cinematography",
    title: "Cinematography & Photography Studio",
    kicker: "Exposure, lighting, coverage",
    summary: "Link the exposure triangle, read a lighting floorplan, and build a shot list.",
    teaches: ["Exposure triangle", "Key-to-fill ratio", "Shot sizes", "Coverage"],
  },
  {
    id: "screenwriting",
    title: "Screenwriting & Creative Writing Studio",
    kicker: "Beats, format, character",
    summary: "Reorder a beat sheet, format a page, and test want versus need.",
    teaches: ["Beat pacing", "Screenplay format", "Dialogue vs action", "Character arc"],
  },
];
