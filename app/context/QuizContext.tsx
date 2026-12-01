import React from "react";
import { Redirect } from "expo-router";

export default function LegacyQuizContextRoute() {
  return <Redirect href="/(tabs)/quiz" />;
}
