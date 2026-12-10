import React, { useEffect, useRef, useState } from "react";
import { Canvas as WebCanvas } from "@react-three/fiber";
import { WebGLRenderer, type WebGLRendererParameters } from "three";

export { useFrame, useThree } from "@react-three/fiber";

type CanvasProps = Omit<React.ComponentProps<typeof WebCanvas>, "gl"> & {
  gl?: WebGLRendererParameters;
};

export function Canvas({ gl, ...props }: CanvasProps) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const mounted = useRef(true);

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
            event.preventDefault();
            if (mounted.current) {
              setError(new Error("The 3D view was interrupted. Try again."));
            }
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
