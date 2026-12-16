import { useEffect, useState } from "react";
import { AccessibilityInfo, AppState, Platform } from "react-native";
import { useIsImmersive } from "./useImmersiveMode";

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let live = true;
    if (Platform.OS === "web" && typeof matchMedia === "function") {
      const query = matchMedia("(prefers-reduced-motion: reduce)");
      const apply = () => setReduced(query.matches);
      apply();
      query.addEventListener?.("change", apply);
      return () => {
        live = false;
        query.removeEventListener?.("change", apply);
      };
    }

    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (live) setReduced(!!value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (value) => setReduced(!!value)
    );
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}

/** Keep decorative work off covered screens. A memory warning sheds
 * continuous effects until the next foreground session without changing
 * the learner's theme, companion or FX preference. */
export function useDecorativeMotion() {
  const immersive = useIsImmersive();
  const reduced = usePrefersReducedMotion();
  const [foreground, setForeground] = useState(() =>
    AppState.currentState == null || AppState.currentState === "active"
  );
  const [pressure, setPressure] = useState(false);
  useEffect(() => {
    const app = AppState.addEventListener("change", state => {
      setForeground(state === "active");
      if (state === "active") setPressure(false);
    });
    const memory = Platform.OS === "ios"
      ? AppState.addEventListener("memoryWarning", () => setPressure(true))
      : null;
    return () => { app.remove(); memory?.remove(); };
  }, []);
  return { paused: immersive || !foreground, reduced: reduced || pressure };
}
