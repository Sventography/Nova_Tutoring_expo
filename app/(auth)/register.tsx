import React from "react";
import { Redirect } from "expo-router";

export default function Register() {
  return <Redirect href="/sign-in?mode=signup" />;
}
