// app/AppProviders.tsx
import React, { useEffect } from "react";
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  View,
  Text,
} from "react-native";
import { installBrowserConnectivity, whenBackOnline } from "./_lib/connectivity";
import { journalHasPending, journalSyncFailed, syncJournal } from "./_lib/journalStorage";

import { ThemeProvider } from "./context/ThemeContext";
import { CoinsProvider } from "./context/CoinsContext";
import { PurchasesProvider } from "./context/PurchasesContext";
import { CursorProvider } from "./context/CursorContext";
import { CollectionsProvider } from "./context/CollectionsContext";
import { AchievementsProvider } from "./context/AchievementsContext";
import { ToastProvider } from "./context/ToastContext";
import { CertificatesProvider } from "./context/CertificatesContext";
import { UserProvider, useUser } from "./context/UserContext";
import { CompanionProvider } from "./context/CompanionContext";
import { StreakProvider } from "./context/StreakContext";
import { IslandProvider } from "./context/IslandContext";
import { IslandBuilderProvider } from "./context/IslandBuilderContext";
import { IslandDecorationProvider } from "./context/IslandDecorationContext";
import { IslandKeepsakeProvider } from "./context/IslandKeepsakeContext";
import { StudyProgressProvider } from "./context/StudyProgressContext";
import { DailyDealProvider } from "./context/DailyDealContext";
import { DailyQuestsProvider } from "./context/DailyQuestsContext";
import { EventsProvider } from "./context/EventsContext";

function UserGate({ children }: { children: React.ReactNode }) {
  const { ready } = useUser();

  if (!ready) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>Loading your profile...</Text>
      </View>
    );
  }

  return <>{children}</>;
}

function JournalReconnect() {
  const { ready, session } = useUser();
  const owner = session?.user?.id ?? null;
  useEffect(() => installBrowserConnectivity(), []);
  useEffect(() => {
    if (!ready || !owner) return;
    let stop = false;
    const retry = () => {
      if (!stop) void syncJournal(owner).catch(() => undefined);
    };
    const unsub = whenBackOnline(retry);
    const app = AppState.addEventListener("change", state => {
      if (state !== "active") return;
      void journalHasPending(owner).then(pending => {
        if (!stop && (pending || journalSyncFailed(owner))) retry();
      }).catch(() => undefined);
    });
    void journalHasPending(owner).then(pending => { if (pending) retry(); }).catch(() => undefined);
    return () => { stop = true; unsub(); app.remove(); };
  }, [ready, owner]);
  return null;
}

export function AppProviders(props: any) {
  const { children } = props;

  return (
    <UserProvider>
      <UserGate>
        <JournalReconnect />
        <StudyProgressProvider>
          <IslandProvider>
            <IslandBuilderProvider>
              <CoinsProvider>
                <IslandDecorationProvider>
                  <IslandKeepsakeProvider>
            <PurchasesProvider>
              <DailyDealProvider>
                <CompanionProvider>
                <DailyQuestsProvider>
                  <EventsProvider>
                  <StreakProvider>
                  <ThemeProvider>
                      <CursorProvider>
                        <CollectionsProvider>
                          <CertificatesProvider>
                            <ToastProvider>
                              <AchievementsProvider>
                                {children}
                              </AchievementsProvider>
                            </ToastProvider>
                          </CertificatesProvider>
                        </CollectionsProvider>
                      </CursorProvider>
                  </ThemeProvider>
                </StreakProvider>
                  </EventsProvider>
                </DailyQuestsProvider>
                </CompanionProvider>
              </DailyDealProvider>
            </PurchasesProvider>
                  </IslandKeepsakeProvider>
                </IslandDecorationProvider>
              </CoinsProvider>
            </IslandBuilderProvider>
          </IslandProvider>
        </StudyProgressProvider>
      </UserGate>
    </UserProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#020617",
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: "white",
  },
});

export default AppProviders;
