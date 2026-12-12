import React, { useId } from "react";
import Svg, { ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { lighting, type Setup } from "./model";

const FACE = "M75 99 C70 60 90 35 128 33 C167 32 187 61 181 103 L176 142 C167 166 148 181 128 184 C109 181 89 165 80 143 Z";

function skin(light: number) {
  return `rgb(${Math.round(40 + 211 * light)}, ${Math.round(28 + 158 * light)}, ${Math.round(35 + 104 * light)})`;
}

export default function Portrait({ setup }: { setup: Setup }) {
  const id = useId().replace(/[^a-z0-9_-]/gi, "");
  const face = `${id}-face`;
  const gradient = `${id}-light`;
  const drape = `${id}-drape`;
  const result = lighting(setup);
  const { left, right, forehead, neck, side, noseX, noseY, shadow, triangle, rim } = result;
  const far = side <= 0 ? 1 : -1;
  const x = (distance: number) => 128 + far * distance;
  const trianglePath = `M${x(10)} 110 Q${x(20)} 115 ${x(32)} 111 Q${x(30)} 126 ${x(24)} 132 Q${x(19)} 122 ${x(10)} 110 Z`;
  const cheek = `M128 83 Q${x(16)} 102 ${x(13)} 115 Q${x(12)} 129 ${x(34)} 141 L${x(16)} 186 L${x(71)} 186 L${x(71)} 58 Q${x(32)} 79 128 83 Z`;
  return (
    <Svg testID="lighting-portrait" width="100%" height="100%" viewBox="0 0 256 252"
      accessibilityRole="image" accessibilityLabel={
        `Portrait approximation. ${triangle > 0.55 && shadow > 0.18
          ? `Small bright triangle under the ${far > 0 ? "right" : "left"} eye.`
          : Math.abs(left - right) < 0.08 ? "Both cheeks have similar light."
            : `The ${left > right ? "left" : "right"} cheek is brighter.`}`
      }>
      <Defs>
        <ClipPath id={face}><Path d={FACE} /></ClipPath>
        <LinearGradient id={gradient} x1="0%" x2="100%" y1="30%" y2="56%">
          <Stop offset="0" stopColor={skin(left)} />
          <Stop offset="0.48" stopColor={skin(forehead)} />
          <Stop offset="1" stopColor={skin(right)} />
        </LinearGradient>
        <LinearGradient id={drape} x1="0%" x2="100%" y1="0%" y2="100%">
          <Stop offset="0" stopColor="#293e52" />
          <Stop offset="1" stopColor="#142231" />
        </LinearGradient>
      </Defs>
      <Rect width="256" height="252" fill="#182230" />
      <Ellipse cx="128" cy="129" rx="96" ry="113" fill="#243445" />
      <Path d="M19 252 Q25 219 78 205 L104 193 H152 L178 205 Q231 219 237 252Z" fill={`url(#${drape})`} />
      <Path d="M104 161 H152 L156 198 L128 221 L100 198Z" fill={skin(neck)} />
      <Path d="M99 196 L128 221 L157 196 M128 221 L128 252" fill="none" stroke="#566a7c" strokeWidth="2" />
      <Ellipse cx="77" cy="118" rx="9" ry="17" fill={skin(left * 0.85)} />
      <Ellipse cx="179" cy="118" rx="9" ry="17" fill={skin(right * 0.85)} />
      <Path d={FACE} fill={`url(#${gradient})`} />
      <G clipPath={`url(#${face})`}>
        <Path d={cheek} fill="#201624" opacity={shadow} />
        <Path d={`M126 99 Q122 119 124 128 Q128 132 135 126 L${128 + noseX} ${116 + noseY} Q${125 + noseX} ${109 + noseY} 126 99Z`}
          fill="#251721" opacity={Math.min(0.72, setup.brightness / 150 + shadow * 0.25)} />
        <Path testID="lighting-cheek-triangle" d={trianglePath} fill={skin((far > 0 ? right : left) + (forehead - (far > 0 ? right : left)) * 0.68)}
          opacity={triangle * Math.min(1, shadow * 4)} />
        <Path d="M126 99 Q125 113 120 123 Q127 126 134 123 Q132 117 131 106"
          fill={skin(forehead * 0.88)} opacity={0.55} />
        <Path d="M121 126 Q127 130 135 126" stroke="#4c292b" strokeWidth="1.5" fill="none" />
        <Path d="M111 150 Q121 144 128 147 Q135 145 145 150 Q132 159 126 158 Q118 156 111 150Z"
          fill={skin((left + right) * 0.33)} />
        <Path d="M112 150 Q128 153 144 150" stroke="#542d30" strokeWidth="1.5" fill="none" />
        {rim > 0.05 && <Path d={`M${far > 0 ? 168 : 88} 70 Q${far > 0 ? 188 : 68} 110 ${far > 0 ? 170 : 86} 150`}
          stroke="#fff4d2" strokeWidth={3 + rim * 4} fill="none" opacity={rim} />}
        {[103, 153].map((eye, i) => (
          <G key={eye}>
            <Path d={`M${eye - 13} 94 Q${eye} 86 ${eye + 12} 94`} stroke="#382733" strokeWidth="3" fill="none" />
            <Path d={`M${eye - 11} 104 Q${eye} 95 ${eye + 11} 104 Q${eye} 110 ${eye - 11} 104Z`}
              fill={skin((i === 0 ? left : right) * 0.6 + 0.28)} stroke="#513034" strokeWidth="1.3" />
            <Ellipse cx={eye} cy="103" rx="4.5" ry="4.8" fill="#31242c" />
            <Ellipse cx={eye + side * 2 - 1} cy="102" rx="1.2" ry="1.1" fill="#fff3d7" opacity={setup.brightness / 100} />
          </G>
        ))}
      </G>
      <Path d="M73 108 C57 82 66 48 85 32 C97 17 128 15 147 25 C178 26 191 48 190 78 L182 111 L176 87 Q173 66 160 59 Q116 82 87 67 Q85 84 79 106 Z"
        fill="#29212d" />
      <Path d="M75 75 Q98 35 148 33 M81 64 Q112 33 157 40 M95 65 Q133 58 154 47"
        stroke={skin(0.12 + forehead * 0.25)} strokeWidth="2" strokeLinecap="round" fill="none" />
    </Svg>
  );
}
