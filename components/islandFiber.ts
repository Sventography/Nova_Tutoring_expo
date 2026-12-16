import React, { useLayoutEffect, useRef, useState } from "react";
import { Canvas as NativeCanvas } from "@react-three/fiber/native";

export { useFrame, useThree } from "@react-three/fiber/native";

type CanvasProps = React.ComponentProps<typeof NativeCanvas> & {
  dpr?: number | [number, number];
  releasing?: boolean;
};

export function Canvas({ releasing = false, onCreated, ...props }: CanvasProps) {
  const [failure, setFailure] = useState<Error | null>(null);
  const alive = useRef(true);
  const paused = useRef(releasing);
  const current = useRef<object | null>(null);
  useLayoutEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useLayoutEffect(() => { paused.current = releasing; }, [releasing]);

  if (failure) throw failure;
  return React.createElement(NativeCanvas, {
    ...props,
    onCreated(state) {
      const renderer = state.gl;
      if (current.current === renderer) return;
      current.current = renderer;
      if (alive.current) onCreated?.(state);
      // Fiber's native adapter draws *and* calls endFrameEXP in render().
      // Gate both operations, including callbacks retained by an old GL view.
      const render = renderer.render.bind(renderer);
      renderer.render = (scene, camera) => {
        if (!alive.current || paused.current || current.current !== renderer) return;
        try {
          render(scene, camera);
        } catch (error) {
          // Frame callbacks run outside React. Bring synchronous JS failures
          // back to the screen's existing retry boundary exactly once.
          current.current = null;
          setFailure(error instanceof Error ? error : new Error("3D rendering was interrupted."));
        }
      };
    },
  });
}
