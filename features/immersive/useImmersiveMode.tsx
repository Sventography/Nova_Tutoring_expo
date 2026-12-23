import React, { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { BackHandler, Platform } from "react-native";
import { useIsFocused } from "@react-navigation/native";

type SetOwner = React.Dispatch<React.SetStateAction<symbol | null>>;
const OwnerContext = createContext<SetOwner | null>(null);
const ActiveContext = createContext(false);

export function ImmersiveProvider({ children }: React.PropsWithChildren) {
  const [owner, setOwner] = useState<symbol | null>(null);
  return (
    <OwnerContext.Provider value={setOwner}>
      <ActiveContext.Provider value={owner !== null}>{children}</ActiveContext.Provider>
    </OwnerContext.Provider>
  );
}

export const useIsImmersive = () => useContext(ActiveContext);

// A backgrounded tab can retain its lesson. Only the focused screen gets to
// hide the navigation or consume Back. Old cleanups cannot cancel a newer owner.
export function useImmersiveMode(active: boolean, onExit: () => void) {
  const isFocused = useIsFocused();
  const setOwner = useContext(OwnerContext);
  const exit = useRef(onExit);
  useLayoutEffect(() => { exit.current = onExit; }, [onExit]);
  useLayoutEffect(() => {
    if (!active || !isFocused) return;
    const token = Symbol();
    setOwner?.(token);
    const subscription = Platform.OS === "android"
      ? BackHandler.addEventListener("hardwareBackPress", () => {
          exit.current();
          return true;
        })
      : undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        // RN Web handles a modal's Escape on keyup. Leave the lesson under it intact.
        if (event.repeat || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
        event.preventDefault();
        exit.current();
      }
    };
    if (Platform.OS === "web" && typeof document !== "undefined") {
      document.addEventListener("keydown", onKey);
    }
    return () => {
      subscription?.remove();
      if (Platform.OS === "web" && typeof document !== "undefined") {
        document.removeEventListener("keydown", onKey);
      }
      setOwner?.(current => current === token ? null : current);
    };
  }, [active, isFocused, setOwner]);
}
