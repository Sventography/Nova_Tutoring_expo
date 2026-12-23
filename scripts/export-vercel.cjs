const { spawnSync } = require("node:child_process");

const STAGING_REF = "gouhhltupxaycuysdtrw";

function hostedSupabaseRef(url) {
  const hosted = /^https:\/\/([a-z0-9-]+)\.supabase\.co$/i.exec(
    String(url || "").replace(/\/+$/, "")
  );
  return hosted ? hosted[1].toLowerCase() : "";
}

function jwtAnonRef(key) {
  const parts = String(key || "").split(".");
  if (parts.length !== 3) return "";
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (payload?.role !== "anon") return "";
    return String(payload.ref || "").toLowerCase();
  } catch {
    return "";
  }
}

function isPublishableClientKey(key) {
  return /^sb_publishable_[A-Za-z0-9_-]+$/.test(key || "");
}

function previewHost(env) {
  const host = env.VERCEL_BRANCH_URL || env.VERCEL_URL;
  if (!host || !/^[a-z0-9-]+\.vercel\.app$/i.test(host)) {
    throw new Error("A Vercel preview hostname is required for isolated authentication callbacks.");
  }
  return host;
}

function stagingAuthReady(env) {
  const ref = hostedSupabaseRef(env.EXPO_PUBLIC_SUPABASE_URL);
  if (ref !== STAGING_REF) return false;
  // Only a public client key is safe to embed in a static bundle.
  // Publishable keys have no project ref in the string; JWT anon keys must
  // name the same project as the URL. Secrets and mismatched refs are not.
  const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!key || key.startsWith("sb_secret_")) return false;
  return isPublishableClientKey(key) || jwtAnonRef(key) === ref;
}

function previewEnvironment(env) {
  if (env.VERCEL_ENV !== "preview") return env;
  const host = previewHost(env);
  const keepAuth = stagingAuthReady(env);
  if (!keepAuth) {
    console.warn(
      "[export-vercel] This preview is not pointed at the isolated staging project. Building without account sign-in so no other database credentials are embedded."
    );
  }
  const callback = `https://${host}/auth/callback`;
  // There is no approved staging Flask backend. Keep even older callers off
  // production, local LAN services and billable APIs until one is provisioned.
  const disabledBackend = "https://nova-backend-disabled.invalid";
  return {
    ...env,
    EXPO_NO_DOTENV: "1",
    EXPO_PUBLIC_ISOLATED_PREVIEW: "true",
    EXPO_PUBLIC_SUPABASE_URL: keepAuth ? env.EXPO_PUBLIC_SUPABASE_URL : "",
    EXPO_PUBLIC_SUPABASE_ANON_KEY: keepAuth ? env.EXPO_PUBLIC_SUPABASE_ANON_KEY : "",
    EXPO_PUBLIC_BACKEND_URL: disabledBackend,
    EXPO_PUBLIC_API_URL: disabledBackend,
    EXPO_PUBLIC_API_BASE: disabledBackend,
    EXPO_PUBLIC_AUTH_CONFIRMATION_URL: callback,
    EXPO_PUBLIC_PASSWORD_RECOVERY_URL: callback,
    EXPO_PUBLIC_WEB_PASSWORD_RECOVERY_URL: callback,
    EXPO_PUBLIC_ANALYTICS_URL: "",
    EXPO_PUBLIC_STRIPE_PK: "",
    EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: "",
    EXPO_PUBLIC_GARDEN_CHECKS: "false",
    EXPO_PUBLIC_COLLECTOR_REDEMPTION_ENABLED: "false",
    EXPO_PUBLIC_ARCHIVE_VERIFICATION_ENABLED: "false",
    EXPO_PUBLIC_COLLECTOR_STAGING_MODE: "false",
    EXPO_PUBLIC_COLLECTOR_STAGING_WEB_PREVIEW: "false",
    EXPO_PUBLIC_NORAS_LANTERN_PREVIEW: "false",
  };
}

async function exportWeb() {
  const { ensureLfsAssets } = require("./ensure-lfs-assets.cjs");
  await ensureLfsAssets();
  const env = previewEnvironment(process.env);
  const hasUrl = Boolean(env.EXPO_PUBLIC_SUPABASE_URL);
  const hasKey = Boolean(env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
  if (!hasUrl || !hasKey) {
    console.warn(
      "[export-vercel] EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY is not set. The web export will still complete, but account sign-in will be unavailable in this build."
    );
  }
  const expo = require.resolve("expo/bin/cli");
  const run = spawnSync(process.execPath, [expo, "export", "-p", "web", ...process.argv.slice(2)], {
    env,
    stdio: "inherit",
  });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
}

if (require.main === module) {
  exportWeb().catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}

module.exports = { previewEnvironment };
