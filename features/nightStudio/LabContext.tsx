import React, { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import type { LabStore } from "./labStore";

export const LabContext = createContext<LabStore | null>(null);

export function useField<T>(name: string, initial: T | (() => T)): [T, React.Dispatch<React.SetStateAction<T>>] {
  const db = useContext(LabContext);
  if (!db) throw Error("Studio data has not loaded.");
  // A new project or lesson gets its own stable default snapshot.
  const fallback = useMemo<T>(() => (typeof initial === "function" ? (initial as () => T)() : initial), [db, name]);
  const get = useCallback(() => {
    const value = db.read(name);
    return value === undefined ? fallback : (value as T);
  }, [db, name, fallback]);
  const current = useSyncExternalStore(db.subscribe, get, get);
  const update = useCallback(
    (next: React.SetStateAction<T>) => {
      db.put(name, typeof next === "function" ? (next as (current: T) => T)(get()) : next);
    },
    [db, name, get],
  );
  return [current, update];
}
