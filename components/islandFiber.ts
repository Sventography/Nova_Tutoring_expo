import React from "react";
import { Canvas as NativeCanvas } from "@react-three/fiber/native";

export { useFrame, useThree } from "@react-three/fiber/native";

type CanvasProps = React.ComponentProps<typeof NativeCanvas> & {
  dpr?: number | [number, number];
  /** Shared with the web canvas. Native teardown uses the scene's cancelled flag. */
  releasing?: boolean;
};

export function Canvas({ releasing: _releasing, ...props }: CanvasProps) {
  return React.createElement(NativeCanvas, props);
}
