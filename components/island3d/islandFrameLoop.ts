/** Keep the 3D Island's cadence without rounding every late RAF up a refresh. */
export function startIslandFrameLoop(
  paint: () => void,
  fps: number,
  request: typeof requestAnimationFrame = requestAnimationFrame,
  cancel: typeof cancelAnimationFrame = cancelAnimationFrame,
) {
  const interval = 1000 / fps;
  let deadline: number | null = null;
  let stopped = false;
  let frame = 0;

  const tick: FrameRequestCallback = now => {
    if (stopped) return;
    // RAF timestamps are quantized. Allow half a millisecond at a boundary,
    // then advance the original deadline instead of accumulating that error.
    if (deadline === null || now >= deadline - 0.5) {
      deadline = deadline === null
        ? now + interval
        : deadline + Math.max(1, Math.floor((now - deadline + 0.5) / interval) + 1) * interval;
      paint();
    }
    if (!stopped) frame = request(tick);
  };
  frame = request(tick);
  return () => {
    stopped = true;
    cancel(frame);
  };
}
