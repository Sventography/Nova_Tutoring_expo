import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

// Native Fiber 9.6.1 schedules disposal 500 ms after its root unmounts.
// Only delay a quick return. A normal trip back to the Island can start now.
const DISPOSAL_WINDOW_MS = Platform.OS === "web" ? 250 : 550;

export function useIslandCanvasLifecycle(focused: boolean) {
  const [state, setState] = useState(() => AppState.currentState);
  const visible = focused && state === "active";
  const [mounted, setMounted] = useState(visible);
  const releasedAt = useRef<number | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener("change", setState);
    setState(AppState.currentState);
    return () => sub.remove();
  }, []);

  useLayoutEffect(() => {
    if (mounted) {
      // Pause immediately, but keep the view through brief iOS interruptions.
      if (focused && state !== "background") return;
      const timer = setTimeout(() => setMounted(false), 48);
      return () => clearTimeout(timer);
    }
    if (!visible) return;
    const elapsed = releasedAt.current == null ? Infinity : Math.max(0, Date.now() - releasedAt.current);
    if (elapsed >= DISPOSAL_WINDOW_MS) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(true), DISPOSAL_WINDOW_MS - elapsed);
    return () => clearTimeout(timer);
  }, [focused, mounted, visible, state]);

  useLayoutEffect(() => {
    if (!mounted) return;
    return () => { releasedAt.current = Date.now(); };
  }, [mounted]);

  return { glMounted: mounted, sceneActive: visible && mounted };
}
