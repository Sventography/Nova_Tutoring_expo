import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";
import { Canvas, useThree } from "../../components/islandFiber";
import { createStudio, portraitCamera } from "./studio";
import type { Setup } from "./model";

function Subject({ setup }: { setup: Setup }) {
  const studio = useMemo(createStudio, []);
  const invalidate = useThree(s => s.invalidate);
  useLayoutEffect(() => {
    studio.update(setup);
    invalidate();
  }, [studio, setup, invalidate]);
  useEffect(() => () => studio.dispose(), [studio]);
  return <primitive object={studio.root} />;
}

export default function LivePortrait({ setup }: { setup: Setup }) {
  const camera = useMemo(portraitCamera, []);
  const active = useRef(true);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  return (
    <Canvas
      frameloop="demand"
      camera={camera}
      shadows="percentage"
      dpr={[1, 1.5]}
      gl={{ alpha: true, antialias: Platform.OS === "web" }}
      onCreated={({ gl }) => {
        const context = gl.getContext() as { endFrameEXP?: () => void };
        const finish = context?.endFrameEXP;
        if (finish) context.endFrameEXP = () => { if (active.current) finish.call(context); };
      }}
    >
      <Subject setup={setup} />
    </Canvas>
  );
}
