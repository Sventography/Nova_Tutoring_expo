import React, { useContext } from "react";

type AchievementsEngineApi = {
  track: (event: string) => void;
};

const retiredEventApi: AchievementsEngineApi = {
  // These historical events have no current server-backed achievement contract.
  track: () => undefined,
};

const AchievementsEngineContext =
  React.createContext<AchievementsEngineApi>(retiredEventApi);

export function AchievementsEngineProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AchievementsEngineContext.Provider value={retiredEventApi}>
      {children}
    </AchievementsEngineContext.Provider>
  );
}

export function useAchievementsEngine(): AchievementsEngineApi {
  return useContext(AchievementsEngineContext);
}
