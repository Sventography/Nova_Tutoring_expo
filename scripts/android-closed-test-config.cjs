"use strict";

// These are public service identities, not credentials. Their hosted pairing
// must still be verified before distributing a binary to testers.
module.exports = function validateAndroidClosedTest(env) {
  if (env.EAS_BUILD_PLATFORM && env.EAS_BUILD_PLATFORM !== "android") {
    throw new Error("android-closed-test is an Android-only build profile.");
  }
  const targets = {
    EXPO_PUBLIC_BACKEND_URL: "https://nova106-wallet-staging.onrender.com",
    EXPO_PUBLIC_SUPABASE_URL: "https://gouhhltupxaycuysdtrw.supabase.co",
  };
  for (const [name, expected] of Object.entries(targets)) {
    if (env[name] !== expected) {
      throw new Error(`android-closed-test requires its isolated ${name}; production fallback is disabled.`);
    }
  }
  const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!/^sb_publishable_.+/.test(key) && key.split(".").length !== 3) {
    throw new Error("android-closed-test requires the isolated project's public Supabase client key.");
  }
  if (key.split(".").length === 3) {
    let claims;
    try { claims = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")); } catch {}
    if (claims?.role !== "anon" || claims.ref !== "gouhhltupxaycuysdtrw") {
      throw new Error("android-closed-test requires an anon key identifying the isolated Supabase project.");
    }
  }
  // Opaque publishable keys still require a staging identity check before QA.
};
