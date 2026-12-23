import React, { useEffect, useRef, useState } from "react";
import { Canvas as WebCanvas } from "@react-three/fiber";
import { WebGLRenderer, type WebGLRendererParameters } from "three";

export { useFrame, useThree } from "@react-three/fiber";

type CanvasProps = Omit<React.ComponentProps<typeof WebCanvas>, "gl"> & {
  gl?: WebGLRendererParameters;
  /** True while this view is being closed on purpose. Context loss then is not a failure. */
  releasing?: boolean;
};

export function Canvas({ gl, releasing = false, ...props }: CanvasProps) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const mounted = useRef(true);
  // Updated during render so a context-loss event from the following unmount sees it.
  const releasingRef = useRef(releasing);
  releasingRef.current = releasing;

  useEffect(() => {
    mounted.current = true;
    setReady(true);
    return () => {
      mounted.current = false;
    };
  }, []);

  if (error) throw error;
  if (!ready) return null;

  return (
    <WebCanvas
      {...props}
      gl={async (defaults) => {
        try {
          const renderer = new WebGLRenderer({ ...defaults, ...gl });
          renderer.domElement.addEventListener("webglcontextlost", (event) => {
            // Removing the canvas when the tab blurs also fires this event.
            // That is not a failure, and it must not stick the Retry screen.
            if (releasingRef.current || !mounted.current) return;
            event.preventDefault();
            setError(new Error("The 3D view was interrupted. Try again."));
          });
          return renderer;
        } catch (cause) {
          if (mounted.current) {
            setError(cause instanceof Error ? cause : new Error(String(cause)));
          }
          // The error boundary unmounts the Canvas. Leave Fiber's setup pending
          // so a failed renderer cannot start its render loop.
          return new Promise<never>(() => {});
        }
      }}
    />
  );
}
