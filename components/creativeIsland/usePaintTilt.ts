import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { clamp, tiltFromOrientation, type PaintTilt } from "../../features/creativeIsland/paint";

type MotionStatus = "manual" | "requesting" | "listening" | "unavailable";
const LEVEL = { x: 0, y: 0 };

/** Optional browser motion only: older native dev clients remain usable with touch tilt. */
export function usePaintTilt(enabled: boolean) {
  const [tilt, setTilt] = useState<PaintTilt>(LEVEL);
  const [status, setStatus] = useState<MotionStatus>("manual");
  const [message, setMessage] = useState(Platform.OS === "web"
    ? "Use the tilt pad, or enable phone tilt on a supported secure browser."
    : "Touch tilt works here. Phone motion needs a future sensor-enabled development build.");
  const cleanupRef = useRef<(() => void) | null>(null);
  const baseline = useRef<{ beta: number; gamma: number } | null>(null);
  const activeRef = useRef(true);
  const enabledRef = useRef(enabled);
  const requestRef = useRef(0);
  enabledRef.current = enabled;

  const stop = useCallback(() => {
    requestRef.current += 1;
    cleanupRef.current?.();
    cleanupRef.current = null;
    baseline.current = null;
  }, []);

  const disableMotion = useCallback(() => {
    stop();
    setTilt(LEVEL);
    setStatus("manual");
  }, [stop]);

  const setManualTilt = useCallback((value: PaintTilt) => {
    stop();
    setStatus("manual");
    setTilt({ x: clamp(Number.isFinite(value.x) ? value.x : 0, -1, 1), y: clamp(Number.isFinite(value.y) ? value.y : 0, -1, 1) });
  }, [stop]);

  useEffect(() => {
    activeRef.current = true;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        disableMotion();
        setMessage("Tilt paused. Enable it again when you are ready.");
      }
    });
    return () => {
      activeRef.current = false;
      stop();
      sub.remove();
    };
  }, [disableMotion, stop]);

  useEffect(() => {
    if (!enabled) disableMotion();
  }, [enabled, disableMotion]);

  const enableMotion = useCallback(async () => {
    stop();
    if (!enabledRef.current) return;
    const win = Platform.OS === "web" && typeof window !== "undefined" ? window as any : null;
    const motion = win?.DeviceOrientationEvent;
    if (!win || !motion || !win.isSecureContext) {
      setStatus("unavailable");
      setMessage(Platform.OS !== "web"
        ? "This development client has no motion sensor module yet. The touch tilt pad works fully."
        : "Phone tilt needs a supported browser over HTTPS. You can still pour with the touch tilt pad.");
      return;
    }
    const request = requestRef.current;
    setStatus("requesting");
    setMessage("Hold the phone comfortably. That position will become level.");
    try {
      if (typeof motion.requestPermission === "function") {
        const permission = await motion.requestPermission();
        if (permission !== "granted") throw new Error("permission denied");
      }
      if (!activeRef.current || !enabledRef.current || request !== requestRef.current) return;
      if (typeof document !== "undefined" && document.hidden) { disableMotion(); return; }
      let angle = Number(win.screen?.orientation?.angle ?? win.orientation ?? 0) || 0;
      let received = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const listener = (event: any) => {
        if (!activeRef.current || !enabledRef.current || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
        const currentAngle = Number(win.screen?.orientation?.angle ?? win.orientation ?? 0) || 0;
        if (!baseline.current || angle !== currentAngle) {
          baseline.current = { beta: event.beta, gamma: event.gamma };
          angle = currentAngle;
        }
        if (!received) {
          received = true;
          if (timer) clearTimeout(timer);
          setStatus("listening");
          setMessage("Phone tilt is on. Move gently to guide the paint; Level recalibrates.");
        }
        setTilt(tiltFromOrientation(event.beta, event.gamma, baseline.current, angle));
      };
      const visibility = () => {
        if (typeof document !== "undefined" && document.hidden) {
          disableMotion();
          setMessage("Tilt paused while the app was away. Enable it again to continue.");
        }
      };
      win.addEventListener("deviceorientation", listener);
      if (typeof document !== "undefined") document.addEventListener("visibilitychange", visibility);
      cleanupRef.current = () => {
        win.removeEventListener("deviceorientation", listener);
        if (typeof document !== "undefined") document.removeEventListener("visibilitychange", visibility);
        if (timer) clearTimeout(timer);
      };
      timer = setTimeout(() => {
        if (received || !activeRef.current) return;
        stop();
        setTilt(LEVEL);
        setStatus("unavailable");
        setMessage("No motion readings arrived. Use the touch tilt pad to keep painting.");
      }, 2200);
    } catch {
      if (!activeRef.current || request !== requestRef.current) return;
      stop();
      setTilt(LEVEL);
      setStatus("unavailable");
      setMessage("Phone tilt was not enabled. The touch tilt pad still works.");
    }
  }, [disableMotion, stop]);

  const level = useCallback(() => {
    if (status === "listening") {
      baseline.current = null;
      setTilt(LEVEL);
      setMessage("Your current phone position is level.");
    } else setManualTilt(LEVEL);
  }, [status, setManualTilt]);

  return { tilt, status, message, enableMotion, disableMotion, setManualTilt, level };
}
