// app/_layout.tsx

import "react-native-gesture-handler";
import "react-native-reanimated";

import React from "react";

import { Stack } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ImmersiveProvider } from "../features/immersive/useImmersiveMode";
import CoinCelebration from "../components/CoinCelebration";
import AppProviders from "./AppProviders";
import { AiPlanProvider } from "./context/AiPlanContext";
import AppErrorBoundary from "./components/AppErrorBoundary";
import ThemeOverlay from "./components/ThemeOverlay";
import { FxProvider } from "./context/FxProvider";
import { installCrashReporting } from "./_lib/crashLog";

// Install before the first provider effect. Child effects run before a
// root useEffect, so waiting until then missed startup rejections.
installCrashReporting();

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppErrorBoundary>
        <AppProviders>
          <AiPlanProvider>
            <FxProvider>
              <ImmersiveProvider>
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
                  <Stack.Screen name="quiz/[topic]" options={{ gestureEnabled: false }} />
                </Stack>
                <CoinCelebration />
              </ImmersiveProvider>
            </FxProvider>
          </AiPlanProvider>
        </AppProviders>
      </AppErrorBoundary>
    </GestureHandlerRootView>
  );
}
