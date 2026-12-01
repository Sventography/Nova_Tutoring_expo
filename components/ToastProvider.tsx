import React, { useEffect } from "react";
import { View } from "react-native";
import Toast, { showToast } from "./Toast";
import { setToastRef } from "../lib/toastRef";

export default function ToastProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const unsubscribe = setToastRef((title, points) => {
      showToast(points ? `${title} (+${points})` : title);
    });
    return unsubscribe;
  }, []);

  return <View style={{ flex: 1 }}>{children}<Toast /></View>;
}
