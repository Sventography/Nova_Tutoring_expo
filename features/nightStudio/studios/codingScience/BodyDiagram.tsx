import React from "react";
import { Path, G, Ellipse, Circle } from "react-native-svg";
import type { BodyLayer } from "./anatomyEngine";

// Frontal schematic. The viewer's left is the subject's anatomical right.
export function BodyDiagram({ layer }: { layer: BodyLayer }) {
  const heart = <Path d="M51 30 C50 25 46 30 49 34 L54 37 Q60 29 54 29Z" fill="#D36169" stroke="#FFB3A1" />;
  const lungs = (
    <Path d="M48 26Q40 24 39 39Q40 42 48 38Z M52 26Q60 24 61 39Q60 42 52 38Z" fill="#74556B" stroke="#FBA6AB" />
  );
  return (
    <G strokeWidth={0.6}>
      <Path
        fill="#1D2836"
        stroke="#647792"
        d="M46 17 Q50 20 54 17 L55 20 Q66 20 69 25 L75 46 L77 53 L73 54 L69 47 L63 31 L61 43 Q65 55 61 67 L59 87 L65 90 L54 90 L50 59 L46 90 L35 90 L41 87 L39 67 Q35 55 39 43 L37 31 L31 47 L27 54 L23 53 L25 46 L31 25 Q34 20 45 20Z"
      />
      <Ellipse cx={50} cy={10} rx={7.5} ry={9} fill="#27374C" stroke="#647792" />
      {layer === "skeletal" && (
        <G stroke="#ECD7B0" fill="none">
          <Path d="M45 14 C36 -1 64 -1 55 14 L54 17H46Z M46 10H48 M52 10H54 M48 15H52" />
          <Path
            strokeWidth={1.8}
            d="M50 18V52 M34 25L50 22L66 25 M34 25L30 39L26 51 M66 25L70 39L74 51 M42 55L43 72L44 87 M58 55L57 72L56 87"
          />
          {Array.from({ length: 7 }, (_, i) => (
            <Path key={i} d={`M50 ${24 + 2 * i} q-16 -1 -9 4 l9 2 9 -2 q7 -5 -9 -4`} />
          ))}
          <Path d="M50 51 Q33 42 43 56 L50 58 L57 56 Q67 42 50 51Z" />
        </G>
      )}
      {(layer === "respiratory" || layer === "cardiovascular") && lungs}
      {(layer === "muscular" || layer === "cardiovascular") && heart}
      {layer === "respiratory" && (
        <Path d="M50 17V29L43 33 M50 29L57 33 M39 44Q50 39 61 44" stroke="#8CE0DA" fill="none" strokeWidth={1.6} />
      )}
      {layer === "cardiovascular" && (
        <G fill="none" strokeWidth={1.3}>
          <Path
            d="M52 32Q55 24 49 27V51L43 80 M49 51L57 80 M49 27L35 25L28 48 M49 27L65 25L72 48 M52 33L59 30"
            stroke="#FA7A73"
          />
          <Path d="M45 80L47 50V25L46 18 M47 33H52 M47 33L41 30 M55 80L47 50" stroke="#78BBFF" />
        </G>
      )}
      {layer === "muscular" && (
        <G fill="#C56C62" stroke="#F49F80">
          <Path d="M39 44Q50 37 61 44Z M31 26Q28 34 30 39Q37 31 35 26Z M69 26Q72 34 70 39Q63 31 65 26Z" />
          {[43, 57].map((x) => (
            <Ellipse key={x} cx={x} cy={63} rx={3.8} ry={9} />
          ))}
        </G>
      )}
      {layer === "nervous" && (
        <G stroke="#EAC671" fill="none">
          <Path fill="#897152" d="M50 14C37 15 44 0 50 4C57 0 63 16 50 14Z" />
          <Path strokeWidth={1.4} d="M50 5V55L43 85 M50 55L57 85 M50 23L34 26L26 51 M50 23L66 26L74 51" />
          {[28, 33, 38, 43, 48].map((y) => (
            <Path key={y} d={`M42 ${y + 3}l8 -3 8 3`} />
          ))}
        </G>
      )}
      {layer === "digestive" && (
        <G>
          <Path d="M50 16V38Q62 32 58 44Q57 48 49 46L51 43Z" fill="#CB7D7D" stroke="#FCA5A5" strokeWidth={1.4} />
          <Path d="M40 38Q43 34 53 37L44 44L40 43Z" fill="#AF6743" stroke="#FBBF83" />
          <Path d="M41 55V48H59V55H51V59 M45 50H56 M45 53H56" stroke="#E6B282" strokeWidth={1.8} fill="none" />
        </G>
      )}
    </G>
  );
}

export function CellDetail() {
  return (
    <G strokeWidth={1.2}>
      <Circle cx={55} cy={45} r={5} fill="#8364BE" />
      <Ellipse cx={28} cy={40} rx={9} ry={5} fill="#984B31" stroke="#FEAE68" />
      <Path d="M21 40l3 -3 2 6 3 -6 2 6 4 -4" fill="none" stroke="#FFC583" />
      <Path d="M25 59q9 7 18 0 M25 63q9 7 18 0 M25 67q9 7 18 0" stroke="#6DD6CC" fill="none" />
      <Path d="M64 40Q79 60 57 66 M68 40Q83 60 61 68 M72 40Q87 60 65 70" stroke="#809EEA" fill="none" />
      {[0, 1, 2, 3, 4].map((i) => (
        <Circle key={i} cx={63 + i * 2.6} cy={33 + (i % 2) * 3} r={1} fill="#ABDFDA" />
      ))}
      <Circle cx={62} cy={74} r={5} stroke="#C79ED8" fill="#584276" />
    </G>
  );
}
