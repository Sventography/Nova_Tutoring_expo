import React from "react";
import { Image } from "react-native";
import { PortraitExample } from "../../features/lightingLab/PortraitExamples";
import Svg, { Circle, Ellipse, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import type { Discovery } from "../_lib/discoveryModel";

type Kind = "plot" | "pace" | "contrast" | "scale" | "orbit" | "storyboard" | "sound" | "chance" | "sources" | "grid";

function kindFor(id: string): Kind {
  if (id === "writing-pacing" || id === "film-pace") return "pace";
  if (id === "writing-theme" || id === "writing-payoff") return "plot";
  if (id === "art-color" || id === "film-palette") return "contrast";
  if (id === "math-scale" || id === "art-perspective" || id === "art-depth") return "scale";
  if (id.startsWith("space-") || id === "science-force") return "orbit";
  if (id.startsWith("film-") || id.startsWith("writing-")) return "storyboard";
  if (id.startsWith("music-") || id === "science-waves") return "sound";
  if (id === "math-chance" || id.startsWith("math-")) return "chance";
  if (id.startsWith("history-") || id.startsWith("astro-")) return "sources";
  return "grid";
}

export function LessonScene({ discovery, step, accent }: { discovery: Discovery; step: 0 | 1 | 2; accent: string }) {
  const { id } = discovery;
  if (id === "music-mood") {
    if (step === 0) return <Image source={require("../../features/discover/teal-guitar.jpg")}
      style={{ width: "100%", height: 270, borderRadius: 18 }} resizeMode="cover"
      accessible accessibilityLabel="Six strings over the pickups of a teal electric guitar." />;
    return <Svg width="100%" height={202} viewBox="0 0 320 184" accessibilityRole="image"
      accessibilityLabel="C major uses C, E and G. Lower E by one semitone to E flat for C minor.">
      <Rect width={320} height={184} rx={16} fill="#101D2C" />
      {["C major", "C minor"].map((title, row) => (
        <G key={title} transform={`translate(0 ${row * 88})`}>
          <SvgText x={18} y={53} fill="#F6F8FF" fontWeight="bold" fontSize={17}>{title}</SvgText>
          {["C", row ? "E♭" : "E", "G"].map((note, col) => (
            <G key={note}>
              <Circle cx={136 + col * 67} cy={46} r={23} fill={col === 1 ? "#FFCB67" : "#AEFAEC"} />
              <SvgText x={136 + col * 67} y={53} fontWeight="bold" fontSize={20} textAnchor="middle" fill="#122635">{note}</SvgText>
            </G>
          ))}
        </G>
      ))}
      <Path d="M203 76 V103 M196 96 L203 103 210 96" stroke="#FFCB67" strokeWidth={3} fill="none" />
      <SvgText x={18} y={95} fontSize={13} fill="#FFCB67">Lower the third one semitone</SvgText>
    </Svg>;
  }
  if (id === "film-light" || id === "film-lens" || id === "film-cut" || id === "art-value") {
    return <PortraitExample topic={id} step={step} />;
  }
  const kind = kindFor(id);
  const ink = "#E8F1FA";
  const dim = "#8FB4D4";
  const show = step >= 1;
  return (
    <Svg width="100%" height={300} viewBox="0 0 320 248" accessibilityRole="image" accessibilityLabel={labelFor(kind, step)}>
      <Rect width="320" height="248" rx="18" fill="#07111C" />
      <Rect x="10" y="10" width="300" height="228" rx="14" fill="#0E1A28" />
      {kind === "plot" && <PlotScene show={show} accent={accent} ink={ink} dim={dim} />}
      {kind === "pace" && <PaceScene show={show} accent={accent} ink={ink} />}
      {kind === "contrast" && <ContrastScene show={show} ink={ink} />}
      {kind === "scale" && <ScaleScene show={show} accent={accent} ink={ink} />}
      {kind === "orbit" && <OrbitScene show={show} accent={accent} ink={ink} />}
      {kind === "storyboard" && <StoryScene show={show} accent={accent} ink={ink} dim={dim} />}
      {kind === "sound" && <SoundScene show={show} accent={accent} />}
      {kind === "chance" && <ChanceScene show={show} accent={accent} ink={ink} />}
      {kind === "sources" && <SourceScene show={show} accent={accent} ink={ink} dim={dim} />}
      {kind === "grid" && <GridScene show={show} accent={accent} ink={ink} />}
    </Svg>
  );
}

function labelFor(kind: Kind, step: number) {
  const names: Record<Kind, string> = {
    plot: "Two story events beside the idea they share",
    pace: "A long sentence beside three short ones",
    contrast: "The same gray square on a black ground and a white ground",
    scale: "A small square and the larger square made by doubling its side",
    orbit: "A moon path bending around a planet",
    storyboard: "Three frames of a short film sequence",
    sound: "A sound wave that grows, then rests",
    chance: "Coin faces, each flip independent of the last",
    sources: "Two records of the same event, side by side",
    grid: "A coarse grid beside a finer grid",
  };
  return `${names[kind]}. Step ${step + 1}.`;
}

function PlotScene({ show, accent, ink, dim }: { show: boolean; accent: string; ink: string; dim: string }) {
  return (
    <G>
      <Rect x="24" y="28" width="130" height="150" rx="10" fill="#122433" stroke={accent} />
      <Circle cx="70" cy="128" r="16" fill="none" stroke={ink} strokeWidth="3" />
      <Circle cx="112" cy="128" r="16" fill="none" stroke={ink} strokeWidth="3" />
      <Path d="M78 128 H104 M86 112 L104 100 H124" fill="none" stroke={ink} strokeWidth="3" />
      <Circle cx="92" cy="78" r="10" fill={accent} />
      <Path d="M92 88 V112" stroke={accent} strokeWidth="3" />
      <Rect x="166" y="28" width="130" height="150" rx="10" fill="#122433" stroke={dim} />
      <Path d="M196 130 Q214 70 250 90 Q270 100 262 140" fill="#1C4A38" stroke="#7DDBA6" strokeWidth="3" />
      <Circle cx="230" cy="64" r="10" fill="#F2C14E" />
      {show && <>
        <SvgText x="89" y="198" fill={accent} fontSize="13" textAnchor="middle">Plot A</SvgText>
        <SvgText x="231" y="198" fill={ink} fontSize="13" textAnchor="middle">Plot B</SvgText>
        <SvgText x="160" y="228" fill={dim} fontSize="12" textAnchor="middle">Same theme, different events</SvgText>
      </>}
    </G>
  );
}

function PaceScene({ show, accent, ink }: { show: boolean; accent: string; ink: string }) {
  return (
    <G>
      <Rect x="24" y="36" width="272" height="36" rx="8" fill="#122433" />
      <SvgText x="40" y="59" fill={ink} fontSize="13">The door opened slowly, and she waited.</SvgText>
      {["Door.", "Wait.", "Nothing."].map((line, index) => (
        <Rect key={line} x="24" y={88 + index * 36} width={70 + index * 10} height="28" rx="8" fill={accent} />
      ))}
      {show && <SvgText x="160" y="214" fill={ink} fontSize="13" textAnchor="middle">Short lines speed the reader up</SvgText>}
    </G>
  );
}

function ContrastScene({ show, ink }: { show: boolean; ink: string }) {
  return (
    <G>
      <Rect x="28" y="36" width="120" height="140" fill="#101010" />
      <Rect x="172" y="36" width="120" height="140" fill="#F4F4F4" />
      <Rect x="68" y="86" width="40" height="40" fill="#808080" />
      <Rect x="212" y="86" width="40" height="40" fill="#808080" />
      {show && <SvgText x="160" y="206" fill={ink} fontSize="13" textAnchor="middle">Both centers are #808080</SvgText>}
    </G>
  );
}

function ScaleScene({ show, accent, ink }: { show: boolean; accent: string; ink: string }) {
  return (
    <G>
      {[0, 1].map((col) => [0, 1].map((row) => (
        <Rect key={`s${col}${row}`} x={40 + col * 28} y={70 + row * 28} width="26" height="26" fill={accent} fillOpacity={0.35} stroke={accent} />
      )))}
      {[0, 1, 2, 3].map((col) => [0, 1, 2, 3].map((row) => (
        <Rect key={`b${col}${row}`} x={150 + col * 28} y={48 + row * 28} width="26" height="26" fill={accent} fillOpacity={0.2} stroke={accent} />
      )))}
      {show && <>
        <SvgText x="68" y="150" fill={ink} fontSize="12" textAnchor="middle">1×</SvgText>
        <SvgText x="206" y="176" fill={ink} fontSize="12" textAnchor="middle">Side ×2, area ×4</SvgText>
      </>}
    </G>
  );
}

function OrbitScene({ show, accent, ink }: { show: boolean; accent: string; ink: string }) {
  return (
    <G>
      <Circle cx="160" cy="124" r="18" fill="#3D7EA6" />
      <Ellipse cx="160" cy="124" rx="78" ry="36" fill="none" stroke={accent} strokeWidth="2" />
      <Circle cx="226" cy="108" r="8" fill="#E7EEF6" />
      <Path d="M226 108 L206 118" stroke="#F2C14E" strokeWidth="2" />
      {show && <>
        <SvgText x="160" y="128" fill={ink} fontSize="10" textAnchor="middle">pull</SvgText>
        <SvgText x="226" y="96" fill={ink} fontSize="11" textAnchor="middle">sideways</SvgText>
      </>}
    </G>
  );
}

function StoryScene({ show, accent, ink, dim }: { show: boolean; accent: string; ink: string; dim: string }) {
  const frames = [36, 122, 208];
  return (
    <G>
      {frames.map((x, index) => (
        <G key={x}>
          <Rect x={x} y="40" width="76" height="96" rx="6" fill="#101820" stroke={index === 1 ? accent : dim} />
          <Circle cx={x + 38} cy={78} r="12" fill={index === 2 ? "#203040" : "#E7C2A4"} />
          {index === 1 && <Rect x={x + 24} y={100} width="28" height="16" rx="3" fill={accent} />}
        </G>
      ))}
      {show && <SvgText x="160" y="168" fill={ink} fontSize="13" textAnchor="middle">The middle frame changes the meaning</SvgText>}
    </G>
  );
}

function SoundScene({ show, accent }: { show: boolean; accent: string }) {
  return (
    <G>
      <Path d="M28 120 H70 Q90 120 100 80 T130 120 T160 70 T190 120 T230 90 T292 120" fill="none" stroke={accent} strokeWidth="3" />
      {show && <Path d="M190 120 H292" stroke="#F2C14E" strokeWidth="3" />}
    </G>
  );
}

function ChanceScene({ show, accent, ink }: { show: boolean; accent: string; ink: string }) {
  return (
    <G>
      {[0, 1, 2, 3, 4].map((index) => (
        <G key={index}>
          <Circle cx={48 + index * 56} cy="110" r="20" fill={index === 4 && show ? "#1C4A38" : "#122433"} stroke={accent} />
          <SvgText x={48 + index * 56} y="115" fill={ink} fontSize="12" textAnchor="middle">{index === 4 ? "?" : "H"}</SvgText>
        </G>
      ))}
      {show && <SvgText x="160" y="168" fill={ink} fontSize="13" textAnchor="middle">The next flip is still one half</SvgText>}
    </G>
  );
}

function SourceScene({ show, accent, ink, dim }: { show: boolean; accent: string; ink: string; dim: string }) {
  return (
    <G>
      <Rect x="36" y="40" width="110" height="140" rx="6" fill="#F3E6C8" />
      <Rect x="174" y="40" width="110" height="140" rx="6" fill="#F3E6C8" />
      {[0, 1, 2, 3].map((row) => (
        <Line key={row} x1="50" x2="130" y1={64 + row * 18} y2={64 + row * 18} stroke="#8A7048" strokeWidth="2" />
      ))}
      {[0, 1, 2, 3].map((row) => (
        <Line key={`b${row}`} x1="188" x2={row === 2 ? 230 : 268} y1={64 + row * 18} y2={64 + row * 18} stroke="#8A7048" strokeWidth="2" />
      ))}
      {show && <SvgText x="160" y="210" fill={dim} fontSize="13" textAnchor="middle">Compare, don’t pick the longer page</SvgText>}
      {show && <Circle cx="250" cy="100" r="8" fill={accent} />}
    </G>
  );
}

function GridScene({ show, accent, ink }: { show: boolean; accent: string; ink: string }) {
  return (
    <G>
      {[0, 1, 2].map((col) => [0, 1, 2].map((row) => (
        <Rect key={`c${col}${row}`} x={40 + col * 26} y={60 + row * 26} width="24" height="24" fill={row === col ? accent : "#163044"} />
      )))}
      {[0, 1, 2, 3, 4, 5].map((col) => [0, 1, 2, 3, 4, 5].map((row) => (
        <Rect key={`f${col}${row}`} x={168 + col * 16} y={52 + row * 16} width="14" height="14" fill={(row + col) % 5 === 0 ? accent : "#163044"} />
      )))}
      {show && <SvgText x="160" y="210" fill={ink} fontSize="13" textAnchor="middle">More squares, same picture idea</SvgText>}
    </G>
  );
}
