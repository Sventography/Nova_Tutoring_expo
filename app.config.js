// app.config.js

// Store version and Android versionCode live in app.json. Gradle reads that
// file, and this config reuses it so the binary and Expo config cannot drift.
const appJson = require("./app.json");

// Legacy hosted anon keys carry a project ref. Catch mismatched build inputs
// before Expo embeds them. Modern publishable keys are opaque.
function checkPublicAuthConfig(url, key) {
  if (key?.startsWith("sb_secret_")) {
    throw new Error("The app requires a public Supabase client key.");
  }
  if (!key || key.split(".").length !== 3) return;
  let claims;
  try {
    claims = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("The legacy Supabase client key is malformed.");
  }
  if (claims?.role !== "anon") {
    throw new Error("The app requires a public Supabase anon key.");
  }
  if (url && claims.ref) {
    const hosted = /^([a-z0-9-]+)\.supabase\.co$/i.exec(new URL(url).hostname);
    if (hosted && hosted[1] !== claims.ref) {
      throw new Error("The Supabase URL and public client key identify different projects.");
    }
  }
}

export default ({ config }) => {
  // Only this Android test profile is allowed to use the isolated test services.
  // Fail before embedding production fallbacks when its public inputs are absent.
  if (process.env.EAS_BUILD_PROFILE === "android-closed-test") {
    require("./scripts/android-closed-test-config.cjs")(process.env);
  }
  checkPublicAuthConfig(process.env.EXPO_PUBLIC_SUPABASE_URL?.trim(), process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim());
  // This branch builds the production app only. Staging/preview entitlements
  // belong to the isolated staging app and must not enter this release.
  for (const flag of [
    "EXPO_PUBLIC_COLLECTOR_STAGING_MODE",
    "EXPO_PUBLIC_COLLECTOR_STAGING_WEB_PREVIEW",
    "EXPO_PUBLIC_NORAS_LANTERN_PREVIEW",
  ]) {
    if (process.env[flag] === "true") throw new Error(`${flag} is not allowed in a production app build`);
  }
  const backendUrl =
    process.env.EXPO_PUBLIC_BACKEND_URL ||
    "https://nove-tutoring-backend.onrender.com";

  const apiOrigin = new URL(backendUrl);
  const localHttp = apiOrigin.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(apiOrigin.hostname);
  if ((!localHttp && apiOrigin.protocol !== "https:") || apiOrigin.username || apiOrigin.password ||
      apiOrigin.search || apiOrigin.hash) {
    throw new Error("The Nova backend requires HTTPS or a local loopback HTTP address without embedded credentials.");
  }

  return {
    ...config,

    name: "Nova Tutoring",
    slug: "Nova_Tutoring_expo_3",
    scheme: "nova",

    version: appJson.expo.version,
    orientation: "portrait",
    icon: "./app/assets/favicon.png",
    userInterfaceStyle: "dark",

    splash: {
      image: "./app/assets/favicon.png",
      resizeMode: "contain",
      backgroundColor: "#000000",
    },

    assetBundlePatterns: ["**/*"],

    ios: {
      ...(config.ios || {}),
      supportsTablet: true,
      bundleIdentifier: "com.sventography.novatutoring.ios",
      buildNumber: "109",
      infoPlist: {
        ...(config.ios?.infoPlist || {}),
        NSMicrophoneUsageDescription:
          "Nova uses the microphone so you can ask a question out loud. You can still type questions if you decline.",
      },
    },

    android: {
      ...(config.android || {}),
      package: "com.sventography.novatutoring",
      versionCode: appJson.expo.android.versionCode,
      // expo-image-picker and expo-file-system merge storage and camera into the
      // manifest. Photo picks use the system photo picker, and app files stay in
      // private storage, so those permissions are blocked. SYSTEM_ALERT_WINDOW is
      // omitted here so the debug dev-client manifest can still declare it.
      blockedPermissions: [
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.CAMERA",
      ],
      adaptiveIcon: {
        foregroundImage: "./app/assets/adaptive-icon.png",
        backgroundColor: "#000000",
      },
    },

    web: {
      ...(config.web || {}),
      bundler: "metro",
      output: "static",
      favicon: "./app/assets/favicon.png",
    },

    platforms: ["ios", "android", "web"],

    plugins: [
      "./plugins/withPrivateDatabaseBackup",
      [
        "expo-av",
        {
          microphonePermission:
            "Nova uses the microphone so you can ask a question out loud. You can still type questions if you decline.",
        },
      ],
      "expo-asset",
      "expo-mail-composer",
      "expo-router",
      "expo-web-browser",
      "expo-iap",
      [
        "@stripe/stripe-react-native",
        {
          enableGooglePay: false,
        },
      ],
      [
        "expo-build-properties",
        {
          ios: {
            useFrameworks: "static",
          },
        },
      ],
    ],

    experiments: {
      typedRoutes: true,
    },

    extra: {
      ...(config.extra || {}),

      EXPO_PUBLIC_SUPABASE_URL:
        process.env.EXPO_PUBLIC_SUPABASE_URL || "",

      EXPO_PUBLIC_SUPABASE_ANON_KEY:
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "",

      EXPO_PUBLIC_BACKEND_URL: backendUrl,

      backendBase: backendUrl,

      EXPO_PUBLIC_AUTH_CONFIRMATION_URL:
        process.env.EXPO_PUBLIC_AUTH_CONFIRMATION_URL ||
        "https://confirm.sventographystudios.com/auth/confirmed",

      EXPO_PUBLIC_PASSWORD_RECOVERY_URL:
        process.env.EXPO_PUBLIC_PASSWORD_RECOVERY_URL ||
        "https://confirm.sventographystudios.com/auth/confirmed",

      EXPO_PUBLIC_WEB_PASSWORD_RECOVERY_URL:
        process.env.EXPO_PUBLIC_WEB_PASSWORD_RECOVERY_URL || "",

      EXPO_PUBLIC_DISCORD_INVITE_URL:
        process.env.EXPO_PUBLIC_DISCORD_INVITE_URL ||
        "https://discord.gg/dPKqhhz93Z",

      eas: {
        projectId: "34a00115-306a-4cb6-b58b-97e26409a781",
      },
    },
  };
};
