import React, { type PropsWithChildren } from "react";
import { ScrollViewStyleReset } from "expo-router/html";

// Expo Router SDK 54 static web document. Keep the default native-like scroll reset.
function isolatedPreviewConnectSrc() {
  if (process.env.EXPO_PUBLIC_ISOLATED_PREVIEW !== "true") return "";
  try {
    const host = new URL(String(process.env.EXPO_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "")).hostname;
    if (!/^[a-z0-9-]+\.supabase\.co$/i.test(host)) return "";
    return `connect-src 'self' blob: data: https://${host} wss://${host}`;
  } catch {
    return "";
  }
}

export default function Root({ children }: PropsWithChildren) {
  const connectSrc = isolatedPreviewConnectSrc();
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        {connectSrc ? (
          <meta httpEquiv="Content-Security-Policy" content={connectSrc} />
        ) : null}
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>Nova Tutoring</title>
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
