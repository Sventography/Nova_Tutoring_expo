import React from "react";
import { Stack } from "expo-router";

export default function QuizStack() {
  // QuizShell owns the exit warning, including on a guest attempt.
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="[topic]" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
