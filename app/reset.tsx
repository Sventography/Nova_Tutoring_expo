import React from "react";
import { Redirect } from "expo-router";

export default function LegacyPasswordReset() {
  return <Redirect href="/sign-in?mode=login" />;
}
