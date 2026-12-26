import { lazy, type ComponentType } from "react";
import type { LabId } from "./labStore";
import type { Ionicons } from "@expo/vector-icons";
export type Lab = {
  id: LabId;
  title: string;
  category: string;
  icon: keyof typeof Ionicons.glyphMap;
  summary: string;
  lessons: number;
  enabled: boolean;
  screen: ComponentType;
};
export const labs: Lab[] = [
  {
    id: "guitar",
    title: "Guitar & Ukulele",
    category: "Music",
    icon: "musical-notes-outline",
    lessons: 3,
    enabled: true,
    summary: "Find each finger position, then switch chords on the beat.",
    screen: lazy(() => import("./studios/music/GuitarUkuleleStudio")),
  },
  {
    id: "piano",
    title: "Piano",
    category: "Music",
    icon: "musical-note-outline",
    lessons: 5,
    enabled: true,
    summary: "Play by ear, read both clefs and build a steady pulse.",
    screen: lazy(() => import("./studios/music/PianoStudio")),
  },
  {
    id: "painting",
    title: "Painting & Drawing",
    category: "Visual arts",
    icon: "color-palette-outline",
    lessons: 4,
    enabled: true,
    summary: "Build a palette, place the subject and critique your own work.",
    screen: lazy(() => import("./studios/visualArts/PaintingDrawingStudio")),
  },
  {
    id: "astronomy",
    title: "Astronomy",
    category: "Science & code",
    icon: "planet-outline",
    lessons: 3,
    enabled: true,
    summary: "Trace constellations and predict the next phase of the Moon.",
    screen: lazy(() => import("./studios/codingScience/AstronomyStudio")),
  },
  {
    id: "film",
    title: "Cinematography",
    category: "Visual arts",
    icon: "videocam-outline",
    lessons: 3,
    enabled: true,
    summary: "Balance exposure, compare portraits and plan a sequence.",
    screen: lazy(() => import("./studios/visualArts/CinematographyStudio")),
  },
  {
    id: "writing",
    title: "Screenwriting",
    category: "Visual arts",
    icon: "create-outline",
    lessons: 3,
    enabled: true,
    summary: "Outline a scene, write dialogue and revise a character arc.",
    screen: lazy(() => import("./studios/visualArts/ScreenwritingStudio")),
  },
  {
    id: "singing",
    title: "Learn to Sing",
    category: "Music",
    icon: "mic-outline",
    lessons: 4,
    enabled: true,
    summary: "Match a pitch or explore the meter without a microphone.",
    screen: lazy(() => import("./studios/music/LearnToSingStudio")),
  },
  {
    id: "anatomy",
    title: "Anatomy & Biology",
    category: "Science & code",
    icon: "body-outline",
    lessons: 3,
    enabled: true,
    summary: "Explore body systems, cell structures and spaced recall.",
    screen: lazy(() => import("./studios/codingScience/AnatomyBiologyStudio")),
  },
  {
    id: "coding",
    title: "Coding Lab",
    category: "Science & code",
    icon: "code-slash-outline",
    lessons: 3,
    enabled: true,
    summary: "Practice small programs and fix bugs in a local teaching interpreter.",
    screen: lazy(() => import("./studios/codingScience/CodingLabStudio")),
  },
];
