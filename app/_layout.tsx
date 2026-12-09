// app/_layout.tsx

import "react-native-gesture-handler";
import "react-native-reanimated";

import React, { useEffect } from "react";

import { Stack } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import AppProviders from "./AppProviders";
import { AiPlanProvider } from "./context/AiPlanContext";
import AppErrorBoundary from "./components/AppErrorBoundary";
import ThemeOverlay from "./components/ThemeOverlay";
import { FxProvider } from "./context/FxProvider";
import { installCrashReporting } from "./_lib/crashLog";

export default function RootLayout() {
  useEffect(() => {
    installCrashReporting();
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppErrorBoundary>
        <AppProviders>
          <AiPlanProvider>
            <FxProvider>
                <ThemeOverlay />
                <Stack
                  screenOptions={{
                    headerShown: false,
                    gestureEnabled: true,
                    fullScreenGestureEnabled: true,
                    contentStyle: { backgroundColor: "#06121a" },
                  }}
                >
                  <Stack.Screen name="index" options={{ gestureEnabled: false }} />
                  <Stack.Screen name="(tabs)" options={{ gestureEnabled: false }} />
                </Stack>
              </FxProvider>
          </AiPlanProvider>
        </AppProviders>
      </AppErrorBoundary>
    </GestureHandlerRootView>
  );
}
