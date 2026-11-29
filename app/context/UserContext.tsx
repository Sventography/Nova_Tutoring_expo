// app/context/UserContext.tsx

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import { AppState, Platform } from "react-native";
import Constants from "expo-constants";

import type { Session, User as SupabaseUser } from "@supabase/supabase-js";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { clearJournalOwner } from "../_lib/journalStorage";
import { clearArgOwner } from "../utils/argState";
import { supabase } from "../lib/supabase";
import { passwordRecoveryRedirect } from "../_lib/passwordRecovery";
import {
  avatarRepair,
  canonicalAvatarWrite,
  isSafeAvatarKey,
  preferSavedAvatar,
  preferSavedUsername,
  usernameForNewAccount,
  usernameRepair,
} from "../_lib/profileIdentity";

type LocalUserProfile = {
  id: string;

  username?: string | null;
  name?: string | null;
  displayName?: string | null;
  usernameChangedAt?: string | null;

  contactEmail?: string | null;

  avatar?: string | null;
  avatarUrl?: string | null;
  avatarUri?: string | null;
  photoURL?: string | null;
  imageUrl?: string | null;
  avatarKey?: string | null;

  askPersonality?: string | null;
  askMemoryTier?: string | null;
  askMemoryLimit?: number | null;
};

export type AskPersonalityKey =
  | "encouraging"
  | "calm_focus"
  | "coach"
  | "playful"
  | "storyteller";

const ASK_PERSONALITY_KEYS = new Set<AskPersonalityKey>([
  "encouraging",
  "calm_focus",
  "coach",
  "playful",
  "storyteller",
]);

function normalizeAskPersonality(
  value: string | null | undefined
): AskPersonalityKey {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/-/g, "_")
    .replace(/\s+/g, "_");

  const aliases: Record<string, AskPersonalityKey> = {
    default: "encouraging",
    classic: "encouraging",
    classic_tutor: "encouraging",
    calm: "calm_focus",
    focused: "calm_focus",
    focus: "calm_focus",
    motivational_coach: "coach",
    hype_coach: "coach",
    fun: "playful",
    chill: "playful",
    story: "storyteller",
    story_mode: "storyteller",
  };

  const resolved = aliases[normalized] || normalized;

  return ASK_PERSONALITY_KEYS.has(resolved as AskPersonalityKey)
    ? (resolved as AskPersonalityKey)
    : "encouraging";
}

type SignUpResult = {
  needsEmailConfirmation: boolean;
  email: string;
};

type UserContextValue = {
  ready: boolean;

  session: Session | null;
  supabaseUserId: string | null;

  user: LocalUserProfile | null;

  isLoggedIn: boolean;

  username: string | null;
  name: string | null;
  usernameChangedAt: string | null;
  contactEmail: string | null;

  avatar: string | null;
  avatarUrl: string | null;
  avatarUri: string | null;
  photoURL: string | null;
  imageUrl: string | null;

  askPersonality: AskPersonalityKey;
  setAskPersonality: (p: AskPersonalityKey | string) => Promise<void>;

  askMemoryTier: string | null;
  askMemoryLimit: number | null;
  setAskMemoryConfig: (tier: string, limit: number) => Promise<void>;

  setUsername: (name: string) => Promise<void> | void;
  checkUsername: (name: string) => Promise<string>;
  changeUsername: (name: string) => Promise<{
    username: string;
    changed_at?: string | null;
    next_change_at?: string | null;
  }>;
  requestEmailChange: (
    newEmail: string,
    currentPassword: string
  ) => Promise<void>;
  setAvatar: (uri: string | null) => Promise<string | null>;

  updateProfile: (patch: Partial<LocalUserProfile>) => Promise<void>;

  signUpWithEmailPassword: (
    username: string,
    email: string,
    password: string
  ) => Promise<SignUpResult>;

  loginWithEmailPassword: (email: string, password: string) => Promise<void>;

  resetPassword: (email: string) => Promise<void>;

  updatePassword: (newPassword: string) => Promise<void>;

  signOut: () => Promise<void>;

  deleteAccount: (currentPassword: string) => Promise<void>;
};

const UserContext = createContext<UserContextValue | null>(null);

const PROFILE_KEY = "user.profile.v1";
const GUEST_RESET_GUARD_KEY =
  "@nova/guest.reset.guard.v2";

const GUEST_RESET_GUARD_MS =
  8000;

const SUPABASE_JWT_KEY = "auth.supabase.jwt";
const SUPABASE_AUTH_TOKEN_KEY = "@supabase.auth.token";
const PENDING_EMAIL_CHANGE_KEY =
  "nova.auth.pending-email-change.v1";

// Normal HTTPS landing page used by Supabase confirmation emails.
// EXPO_PUBLIC_AUTH_CONFIRMATION_URL can override this without editing code.
const AUTH_CONFIRMATION_PAGE_URL = (
  process.env.EXPO_PUBLIC_AUTH_CONFIRMATION_URL ||
  "https://confirm.sventographystudios.com/auth/confirmed"
).trim();

const PASSWORD_RECOVERY_PAGE_URL = (
  process.env.EXPO_PUBLIC_PASSWORD_RECOVERY_URL ||
  "https://confirm.sventographystudios.com/auth/confirmed"
).trim();

const BACKEND_BASE_URL = (
  process.env.EXPO_PUBLIC_BACKEND_URL ||
  "https://nove-tutoring-backend.onrender.com"
).replace(/\/+$/, "");


const AVATAR_BUCKET = "avatars";
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const SIGNED_AVATAR_SECONDS = 60 * 60 * 24 * 7;
const PROFILE_COLUMNS =
  "id, username, username_changed_at, contact_email, avatar_url, avatar_key, ask_personality, ask_memory_tier, ask_memory_limit";
const PROFILE_COLUMNS_WITHOUT_AVATAR_KEY =
  "id, username, username_changed_at, contact_email, avatar_url, ask_personality, ask_memory_tier, ask_memory_limit";

type ParsedAvatarDataUri = {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  extension: "jpg" | "png" | "webp";
  base64: string;
};

function parseAvatarDataUri(uri: string): ParsedAvatarDataUri {
  const match = String(uri || "").match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([a-z0-9+/=_-]+)$/i
  );

  if (!match) {
    throw new Error(
      "Nova could not read that photo. Please choose a JPEG, PNG, or WebP image."
    );
  }

  const rawMime = match[1].toLowerCase();
  const mimeType =
    rawMime === "image/jpg" ? "image/jpeg" : rawMime;

  const extension =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
      ? "webp"
      : "jpg";

  return {
    mimeType: mimeType as ParsedAvatarDataUri["mimeType"],
    extension,
    base64: match[2],
  };
}

function decodeBase64ToArrayBuffer(base64Value: string): ArrayBuffer {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

  const normalized = String(base64Value || "")
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  if (!normalized || normalized.length % 4 !== 0) {
    throw new Error("Nova received invalid avatar image data.");
  }

  const padding = normalized.endsWith("==")
    ? 2
    : normalized.endsWith("=")
    ? 1
    : 0;

  const outputLength =
    (normalized.length / 4) * 3 - padding;

  if (outputLength <= 0 || outputLength > MAX_AVATAR_BYTES) {
    throw new Error(
      "That avatar is too large. Please choose an image under 5 MB."
    );
  }

  const bytes = new Uint8Array(outputLength);
  let outputIndex = 0;

  for (let index = 0; index < normalized.length; index += 4) {
    const char1 = normalized[index];
    const char2 = normalized[index + 1];
    const char3 = normalized[index + 2];
    const char4 = normalized[index + 3];

    const value1 = alphabet.indexOf(char1);
    const value2 = alphabet.indexOf(char2);
    const value3 = char3 === "=" ? 0 : alphabet.indexOf(char3);
    const value4 = char4 === "=" ? 0 : alphabet.indexOf(char4);

    if (
      value1 < 0 ||
      value2 < 0 ||
      (char3 !== "=" && value3 < 0) ||
      (char4 !== "=" && value4 < 0)
    ) {
      throw new Error("Nova received invalid avatar image data.");
    }

    const combined =
      (value1 << 18) |
      (value2 << 12) |
      (value3 << 6) |
      value4;

    if (outputIndex < outputLength) {
      bytes[outputIndex++] = (combined >> 16) & 255;
    }
    if (outputIndex < outputLength) {
      bytes[outputIndex++] = (combined >> 8) & 255;
    }
    if (outputIndex < outputLength) {
      bytes[outputIndex++] = combined & 255;
    }
  }

  return bytes.buffer;
}

async function uploadAvatarToSupabase(
  userId: string,
  dataUri: string
): Promise<{ key: string; publicUrl: string }> {
  const parsed = parseAvatarDataUri(dataUri);
  const fileBody = decodeBase64ToArrayBuffer(parsed.base64);
  // A new object name keeps the previous photo available until this one is saved,
  // and the stored key does not depend on a cache-busting query string.
  const objectPath = `${userId}/avatar-${Date.now()}.${parsed.extension}`;

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(objectPath, fileBody, {
      contentType: parsed.mimeType,
      cacheControl: "0",
      upsert: true,
    });

  if (uploadError) {
    const raw = String(uploadError?.message || uploadError);
    const lower = raw.toLowerCase();

    if (
      lower.includes("bucket") &&
      (lower.includes("not found") || lower.includes("does not exist"))
    ) {
      throw new Error(
        'The Supabase "avatars" Storage bucket has not been created yet.'
      );
    }

    if (
      lower.includes("row-level security") ||
      lower.includes("policy") ||
      lower.includes("unauthorized")
    ) {
      throw new Error(
        "Supabase blocked the avatar upload. Run the avatar Storage setup SQL first."
      );
    }

    throw new Error(`Avatar upload failed: ${raw}`);
  }

  const { data } = supabase.storage
    .from(AVATAR_BUCKET)
    .getPublicUrl(objectPath);

  const publicUrl = String(data?.publicUrl || "").trim();

  if (!publicUrl) {
    throw new Error(
      "Nova uploaded the avatar but could not create its public URL."
    );
  }

  return { key: objectPath, publicUrl };
}

function missingAvatarKey(error: any): boolean {
  return /avatar_key/i.test(String(error?.message || error || ""));
}

const identityRepairs = new Set<string>();

async function selectProfileRow(userId: string): Promise<{ data: any; error: any }> {
  const first = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();

  if (!first.error || !missingAvatarKey(first.error)) return first;

  return supabase
    .from("profiles")
    .select(PROFILE_COLUMNS_WITHOUT_AVATAR_KEY)
    .eq("id", userId)
    .maybeSingle();
}

async function writeProfileRow(
  userId: string,
  row: Record<string, any>
): Promise<{ data: any; error: any }> {
  const first = await supabase
    .from("profiles")
    .update(row)
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (!first.error || !row.avatar_key || !missingAvatarKey(first.error)) {
    return first;
  }

  const { avatar_key: _omitted, ...withoutKey } = row;
  return supabase
    .from("profiles")
    .update(withoutKey)
    .eq("id", userId)
    .select("id")
    .maybeSingle();
}

async function displayAvatarUrl(
  key: string | null,
  durableUrl: string | null
): Promise<string | null> {
  if (key) {
    try {
      const signed = await supabase.storage
        .from(AVATAR_BUCKET)
        .createSignedUrl(key, SIGNED_AVATAR_SECONDS);

      const signedUrl = String(signed.data?.signedUrl || "").trim();
      if (signedUrl) return signedUrl;
    } catch {
      // A private bucket without a signed URL can still fall back to the public URL.
    }

    try {
      const pub = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(key);
      const publicUrl = String(pub.data?.publicUrl || "").trim();
      if (publicUrl) return publicUrl;
    } catch {
      // Keep the durable URL already stored on the profile.
    }
  }

  return durableUrl;
}

function usernameStatusError(status: string): Error {
  const normalized = String(status || "").toLowerCase();

  const messages: Record<string, string> = {
    empty: "Please enter a username.",
    too_short: "Usernames must be at least 3 characters long.",
    too_long: "Usernames can be up to 8 characters long.",
    invalid_chars:
      "Use only letters, numbers, and underscores in your username.",
    taken: "That username is already taken.",
    same: "That is already your username.",
    cooldown:
      "You can change your username only once every 30 days.",
  };

  const error: any = new Error(
    messages[normalized] || "Could not use that username."
  );

  error.code = `USERNAME_${normalized.toUpperCase()}`;
  return error;
}

function cleanEmail(email: string): string {
  return String(email || "").trim().toLowerCase();
}

async function withTimeout<T>(
  promise: Promise<T>,
  milliseconds: number,
  message: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(message));
        }, milliseconds);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

// Profile saves and sign-out share one legacy cache key. Preserve call order
// even when native storage is still finishing the previous account's write.
let profileWrites = Promise.resolve();
function persistProfile(profile: LocalUserProfile | null) {
  const write = profileWrites.then(() => {
    if (profile) return AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    return AsyncStorage.removeItem(PROFILE_KEY);
  });
  profileWrites = write.catch(() => {});
  return write;
}

function isInvalidRefreshTokenError(err: any) {
  const msg = String(err?.message || err || "").toLowerCase();

  return (
    msg.includes("invalid refresh token") ||
    msg.includes("refresh token not found")
  );
}

function formatRawError(error: any): string {
  try {
    if (!error) return "Unknown error";

    if (typeof error === "string") return error;

    if (error?.message) return String(error.message);

    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function toFriendlyAuthError(error: any) {
  const raw = formatRawError(error);
  const msg = raw.toLowerCase();

  if (typeof error?.status === "number" && error.status >= 500 && error.status < 600) {
    return new Error("Nova’s account service is temporarily unavailable. Please try again later.");
  }

  if (msg.includes("network request failed") || msg.includes("failed to fetch") || (msg === "load failed" || msg === "typeerror: load failed")) {
    return new Error("Nova couldn’t reach the account service. Check your connection and try again.");
  }

  if (msg.includes("invalid login credentials")) {
    return new Error("Incorrect email or password.");
  }

  if (msg.includes("email not confirmed")) {
    return new Error("Please confirm your email before logging in.");
  }

  if (
    msg.includes("email_already_registered") ||
    msg.includes("user already registered") ||
    msg.includes("already been registered")
  ) {
    const duplicateEmailError: any = new Error(
      "This email is already in use."
    );
    duplicateEmailError.code = "EMAIL_ALREADY_REGISTERED";
    return duplicateEmailError;
  }

  if (msg.includes("supabase configuration") || msg.includes("missing supabase")) {
    return new Error("Supabase configuration missing from this build.");
  }

  if (msg.includes("username_cooldown")) {
    const detail = raw.includes(":") ? raw.split(":").slice(1).join(":").trim() : "";
    return new Error(
      detail
        ? `You can change your username again after ${detail}.`
        : "You can change your username only once every 30 days."
    );
  }

  if (msg.includes("username_too_short")) {
    return new Error("Usernames must be at least 3 characters long.");
  }

  if (msg.includes("username_too_long")) {
    return new Error("Usernames can be up to 8 characters long.");
  }

  if (msg.includes("username_invalid_chars")) {
    return new Error(
      "Use only letters, numbers, and underscores in your username."
    );
  }

  if (msg.includes("username_taken")) {
    return new Error("That username is already taken.");
  }

  if (msg.includes("username_change_requires_rpc")) {
    return new Error(
      "Username changes must be completed from the Change Username screen."
    );
  }

  if (
    msg.includes("profiles_ask_memory_tier_check") ||
    msg.includes("violates check constraint") ||
    msg.includes("check constraint")
  ) {
    return new Error(
      "Nova could not save that setting. Please try again."
    );
  }

  if (msg.includes("username")) {
    return new Error("That username could not be used.");
  }

  return error instanceof Error ? error : new Error(raw);
}

async function clearSupabaseAuthStorage(reason?: string) {
  try {
    console.log(
      "[UserContext] clearing Supabase auth tokens",
      reason ? `(${reason})` : ""
    );

    const keys = await AsyncStorage.getAllKeys();

    const supaKeys = keys.filter((k) => {
      const low = String(k).toLowerCase();

      return (
        low.startsWith("sb-") ||
        low.includes("supabase") ||
        low.includes("auth-token") ||
        k === SUPABASE_JWT_KEY ||
        k === SUPABASE_AUTH_TOKEN_KEY
      );
    });

    const toRemove = Array.from(
      new Set([SUPABASE_JWT_KEY, SUPABASE_AUTH_TOKEN_KEY, ...supaKeys])
    );

    if (toRemove.length) {
      console.log("[UserContext] removing auth keys:", toRemove);
      await AsyncStorage.multiRemove(toRemove);
    }
  } catch (e) {
    console.warn("[UserContext] clearSupabaseAuthStorage error:", e);
  }
}

async function repairInvalidRefreshToken(where: string) {
  console.warn(`[UserContext] repairInvalidRefreshToken @ ${where}`);

  try {
    await supabase.auth.signOut({ scope: "local" as any });
  } catch {}

  await clearSupabaseAuthStorage(`invalid refresh token @ ${where}`);
}

async function seedProfileIfNeeded(
  userId: string,
  username: string,
  email: string | null
) {
  try {
    /*
     * INSERT, not UPSERT.
     *
     * Upsert with a seed payload rewrites an existing profile when the
     * conflict resolution is "merge", and the seed payload carries the
     * placeholder username and an empty photo. A duplicate primary key must
     * fail the insert and leave the saved row untouched. The photo column is
     * omitted so a new row does not explicitly store an empty avatar.
     */
    const row: Record<string, string> = {
      id: userId,
      username: usernameForNewAccount(username),
      ask_personality: "encouraging",
      updated_at: new Date().toISOString(),
    };

    if (email) row.contact_email = email;

    const { error } = await supabase.from("profiles").insert(row);

    if (!error) return;

    const code = String((error as any)?.code || "");
    const message = String((error as any)?.message || error).toLowerCase();

    if (code === "23505" || message.includes("duplicate key")) return;

    console.warn("[UserContext] seedProfileIfNeeded error:", error);
  } catch (e) {
    console.warn("[UserContext] seedProfileIfNeeded threw:", e);
  }
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<LocalUserProfile | null>(null);
  const profileRef = useRef<LocalUserProfile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const supabaseUserId = session?.user.id ?? null;
  const [ready, setReady] = useState(false);

  const activeSession = useRef<Session | null | undefined>(undefined);
  const ownerVersion = useRef(0);

  const setProfileSnapshot = (next: LocalUserProfile | null) => {
    profileRef.current = next;
    setProfile(next);
  };

  function selectSession(next: Session | null) {
    const owner = next?.user.id ?? null;
    if (activeSession.current === undefined || (activeSession.current?.user.id ?? null) !== owner) {
      ownerVersion.current++;
      if (profileRef.current?.id !== (owner ?? "local")) setProfileSnapshot(null);
    }
    activeSession.current = next;
    setSession(next);
  }

  async function restoreCachedProfile() {
    const version = ownerVersion.current;
    try {
      const stored = await AsyncStorage.getItem(PROFILE_KEY);
      if (!stored || version !== ownerVersion.current || profileRef.current) return;
      const cached = JSON.parse(stored);
      if (cached?.id === (activeSession.current?.user.id ?? "local")) setProfileSnapshot(cached);
    } catch {
      // A missing or malformed cache does not prevent server hydration.
    }
  }

  async function hydrateProfileFromSupabase(
    userId: string,
    authUser?: SupabaseUser | null
  ) {
    const version = ownerVersion.current;
    if (activeSession.current?.user.id !== userId) return;
    try {
      const meta: any = authUser?.user_metadata || {};

      const metaUsername =
        typeof meta.username === "string" ? meta.username : null;

      const authEmail = authUser?.email ?? null;

      let { data: row, error } = await selectProfileRow(userId);

      if (version !== ownerVersion.current) return;
      if (error) {
        console.warn("[UserContext] hydrate profile select error:", error);
        return;
      }

      if (!row) {
        await seedProfileIfNeeded(
          userId,
          metaUsername,
          authEmail
        );

        if (version !== ownerVersion.current) return;
        const reread = await selectProfileRow(userId);
        if (version !== ownerVersion.current) return;
        if (reread.error) {
          console.warn("[UserContext] hydrate profile reread error:", reread.error);
          return;
        }
        row = reread.data;
      }

      let local: LocalUserProfile | null = null;
      if (profileRef.current?.id === userId) {
        local = profileRef.current;
      } else {
        try {
          const stored = await AsyncStorage.getItem(PROFILE_KEY);
          const parsed = stored ? JSON.parse(stored) : null;
          if (parsed?.id === userId) local = parsed;
        } catch {
          local = null;
        }
      }

      if (version !== ownerVersion.current) return;
      const savedUsername = preferSavedUsername(
        row?.username,
        local?.username ?? local?.name ?? local?.displayName,
        metaUsername
      );
      const savedAvatar = preferSavedAvatar({
        serverUrl: row?.avatar_url,
        serverKey: row?.avatar_key,
        localUrl:
          local?.avatarUrl ??
          local?.avatarUri ??
          local?.avatar ??
          local?.photoURL ??
          local?.imageUrl,
        localKey: local?.avatarKey,
      });
      const avatarShown = await displayAvatarUrl(
        savedAvatar.key,
        savedAvatar.durableUrl
      );

      let askMemoryLimit: number | null = null;

      if (typeof row?.ask_memory_limit === "number") {
        askMemoryLimit = row.ask_memory_limit;
      } else if (typeof row?.ask_memory_limit === "string") {
        const parsed = parseInt(row.ask_memory_limit, 10);
        askMemoryLimit = Number.isFinite(parsed) ? parsed : null;
      }

      const next: LocalUserProfile = {
        id: userId,

        username: savedUsername,
        name: savedUsername,
        displayName: savedUsername,
        usernameChangedAt: row?.username_changed_at ?? null,

        contactEmail: authEmail ?? row?.contact_email ?? null,

        avatar: avatarShown,
        avatarUrl: avatarShown,
        avatarUri: avatarShown,
        photoURL: avatarShown,
        imageUrl: avatarShown,
        avatarKey: savedAvatar.key,

        askPersonality: normalizeAskPersonality(row?.ask_personality),
        askMemoryTier: row?.ask_memory_tier ?? "free",
        askMemoryLimit,
      };

      if (row) {
        const repair: Record<string, string> = {};
        const repairedUsername = usernameRepair(row.username, savedUsername);
        if (repairedUsername) repair.username = repairedUsername;

        const repairedAvatar = avatarRepair(
          { url: row.avatar_url, key: row.avatar_key },
          savedAvatar
        );
        if (repairedAvatar?.avatar_key && isSafeAvatarKey(userId, repairedAvatar.avatar_key)) {
          repair.avatar_key = repairedAvatar.avatar_key;
        }
        if (repairedAvatar?.avatar_url) repair.avatar_url = repairedAvatar.avatar_url;

        const repairSignature = `${userId}:${JSON.stringify(repair)}`;
        if (Object.keys(repair).length && !identityRepairs.has(repairSignature)) {
          identityRepairs.add(repairSignature);
          repair.updated_at = new Date().toISOString();
          const { error: repairError } = await writeProfileRow(userId, repair);
          if (repairError) {
            console.warn("[UserContext] identity repair error:", repairError);
          }
        }
      }

      if (
        row &&
        authEmail &&
        cleanEmail(String(row.contact_email || "")) !== cleanEmail(authEmail)
      ) {
        const { error: emailSyncError } = await supabase
          .from("profiles")
          .update({
            contact_email: cleanEmail(authEmail),
            updated_at: new Date().toISOString(),
          })
          .eq("id", userId);

        if (emailSyncError) {
          console.warn(
            "[UserContext] contact email sync error:",
            emailSyncError
          );
        }
      }

      if (version !== ownerVersion.current) return;
      setProfileSnapshot(next);
      await persistProfile(next);
    } catch (e) {
      console.warn("[UserContext] hydrateProfileFromSupabase error:", e);
    }
  }

  useEffect(() => {
    let cancelled = false;

    const failSafe = setTimeout(() => {
      if (!cancelled) {
        console.warn("[UserContext] init failsafe setReady(true)");
        setReady(true);
      }
    }, 5000);

    (async () => {
      try {
        let sess: Session | null = null;

        try {
          const { data, error } = await supabase.auth.getSession();

          if (cancelled || activeSession.current !== undefined) return;
          if (error) {
            console.warn("[UserContext] getSession error:", error);

            if (isInvalidRefreshTokenError(error)) {
              await repairInvalidRefreshToken("getSession");
            }
          } else {
            sess = data?.session ?? null;
          }
        } catch (e) {
          if (cancelled || activeSession.current !== undefined) return;
          console.warn("[UserContext] getSession threw:", e);

          if (isInvalidRefreshTokenError(e)) {
            await repairInvalidRefreshToken("getSession_throw");
          }
        }

        if (cancelled || activeSession.current !== undefined) return;
        selectSession(sess);
        const version = ownerVersion.current;
        await restoreCachedProfile();
        if (cancelled || version !== ownerVersion.current) return;
        if (sess?.access_token) {
          await AsyncStorage.setItem(SUPABASE_JWT_KEY, sess.access_token);
        } else {
          await AsyncStorage.removeItem(SUPABASE_JWT_KEY);
        }
        if (sess?.user && version === ownerVersion.current) {
          await hydrateProfileFromSupabase(sess.user.id, sess.user);
        }
      } catch (e) {
        console.warn("[UserContext] init error:", e);
      } finally {
        clearTimeout(failSafe);

        if (!cancelled) {
          setReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(failSafe);
    };
  }, []);

  useEffect(() => {
    /*
     * Keep this callback synchronous. Supabase auth operations can wait for
     * auth-state listeners, so awaiting storage or database work inside the
     * callback can leave signInWithPassword() or updateUser() spinning.
     */
    const { data } = supabase.auth.onAuthStateChange((_event, sess) => {
      console.log("[UserContext] onAuthStateChange:", _event);

      selectSession(sess ?? null);
      const version = ownerVersion.current;
      const authUser = sess?.user ?? null;

      setReady(true);

      /*
       * Run storage and profile hydration after the auth callback returns.
       * This avoids blocking the auth method that emitted the event.
       */
      setTimeout(() => {
        void (async () => {
          try {
            if (version !== ownerVersion.current || activeSession.current?.access_token !== sess?.access_token) return;
            if (_event === "INITIAL_SESSION") await restoreCachedProfile();
            if (version !== ownerVersion.current || activeSession.current?.access_token !== sess?.access_token) return;
            if (sess?.access_token) {
              await AsyncStorage.setItem(
                SUPABASE_JWT_KEY,
                sess.access_token
              );
            } else {
              await AsyncStorage.removeItem(SUPABASE_JWT_KEY);
            }

            if (authUser) {
              const pendingEmailChange = cleanEmail(
                (await AsyncStorage.getItem(
                  PENDING_EMAIL_CHANGE_KEY
                )) || ""
              );

              if (version !== ownerVersion.current) return;
              if (
                pendingEmailChange &&
                cleanEmail(authUser.email || "") ===
                  pendingEmailChange
              ) {
                await AsyncStorage.removeItem(
                  PENDING_EMAIL_CHANGE_KEY
                );
              }

              await hydrateProfileFromSupabase(
                authUser.id,
                authUser
              );
            }
          } catch (error) {
            console.warn(
              "[UserContext] deferred auth-state work warning:",
              error
            );

            if (version === ownerVersion.current && isInvalidRefreshTokenError(error)) {
              await repairInvalidRefreshToken(
                "deferred_onAuthStateChange"
              );
              if (version === ownerVersion.current) selectSession(null);
            }
          }
        })();
      }, 0);
    });

    return () => {
      try {
        data?.subscription?.unsubscribe();
      } catch {}
    };
  }, []);

  /*
   * Email confirmation and password-recovery links temporarily leave Nova.
   * Refresh the authenticated user whenever Nova returns to the foreground
   * so a newly changed email appears without requiring an app restart.
   */
  useEffect(() => {
    let active = true;

    async function refreshAuthenticatedUser() {
      const version = ownerVersion.current;
      try {
        const { data, error } = await supabase.auth.refreshSession();

        if (error) {
          console.warn(
            "[UserContext] foreground refreshSession error:",
            error
          );
          return;
        }

        const refreshedSession = data.session ?? null;
        const authUser = data.user ?? refreshedSession?.user ?? null;

        if (!active || version !== ownerVersion.current || !refreshedSession || !authUser) {
          return;
        }

        selectSession(refreshedSession);

        if (refreshedSession.access_token) {
          await AsyncStorage.setItem(
            SUPABASE_JWT_KEY,
            refreshedSession.access_token
          );
        }

        const pendingEmailChange = cleanEmail(
          (await AsyncStorage.getItem(PENDING_EMAIL_CHANGE_KEY)) || ""
        );

        if (
          pendingEmailChange &&
          cleanEmail(authUser.email || "") === pendingEmailChange
        ) {
          await AsyncStorage.removeItem(PENDING_EMAIL_CHANGE_KEY);
        }

        await hydrateProfileFromSupabase(authUser.id, authUser);
        setReady(true);
      } catch (error) {
        console.warn(
          "[UserContext] foreground auth refresh warning:",
          error
        );
      }
    }

    const subscription = AppState.addEventListener(
      "change",
      (nextState) => {
        if (nextState === "active") {
          void refreshAuthenticatedUser();
        }
      }
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const updateProfile = async (patch: Partial<LocalUserProfile>) => {
    /*
     * Build the visible/local profile from the latest committed snapshot.
     *
     * IMPORTANT:
     * The local object may contain many profile fields, but the Supabase write
     * below must contain ONLY fields explicitly present in `patch`.
     *
     * This prevents an unrelated action such as changing Nova personality
     * from accidentally resubmitting stale Ask-memory data.
     */
    const version = ownerVersion.current;
    if ((activeSession.current?.user.id ?? null) !== supabaseUserId) return;
    const previous =
      profileRef.current || {
        id: supabaseUserId || "local",
      };

    const hasOwn = (
      key: keyof LocalUserProfile
    ): boolean =>
      Object.prototype.hasOwnProperty.call(
        patch,
        key
      );

    const avatarFields = [
      "avatar",
      "avatarUrl",
      "avatarUri",
      "photoURL",
      "imageUrl",
    ] as const;
    const hasAvatarPatch = avatarFields.some((key) => hasOwn(key));
    let avatarCandidate: string | null | undefined;
    if (hasOwn("avatar")) avatarCandidate = patch.avatar;
    else if (hasOwn("avatarUrl")) avatarCandidate = patch.avatarUrl;
    else if (hasOwn("avatarUri")) avatarCandidate = patch.avatarUri;
    else if (hasOwn("photoURL")) avatarCandidate = patch.photoURL;
    else if (hasOwn("imageUrl")) avatarCandidate = patch.imageUrl;

    const canonicalAvatar = hasAvatarPatch
      ? canonicalAvatarWrite(
          typeof avatarCandidate === "string" ? avatarCandidate : null
        )
      : null;
    const candidateKey = isSafeAvatarKey(supabaseUserId, patch.avatarKey)
      ? String(patch.avatarKey).trim()
      : isSafeAvatarKey(supabaseUserId, canonicalAvatar?.avatar_key)
        ? canonicalAvatar?.avatar_key ?? null
        : null;
    const patchedKey = candidateKey;
    const ownedAvatar =
      canonicalAvatar?.avatar_key && !candidateKey
        ? null
        : canonicalAvatar;
    const displayPhoto =
      typeof avatarCandidate === "string" &&
      /^https:\/\//i.test(avatarCandidate.trim())
        ? avatarCandidate.trim()
        : ownedAvatar?.avatar_url ?? null;

    /*
     * Username changes belong to change_username(). A generic profile patch
     * must not copy a blank or placeholder name over the saved one.
     * An empty, local, or expiring photo must not replace the saved photo.
     */
    const next: LocalUserProfile = {
      ...previous,
      ...patch,
      id: supabaseUserId ?? "local",
      username: previous.username,
      name: previous.name,
      displayName: previous.displayName,
      usernameChangedAt: previous.usernameChangedAt,
    };

    if (hasAvatarPatch || hasOwn("avatarKey")) {
      if (!ownedAvatar && !patchedKey) {
        next.avatar = previous.avatar;
        next.avatarUrl = previous.avatarUrl;
        next.avatarUri = previous.avatarUri;
        next.photoURL = previous.photoURL;
        next.imageUrl = previous.imageUrl;
        next.avatarKey = previous.avatarKey;
      } else {
        const shown = displayPhoto ?? previous.avatarUrl ?? previous.avatar ?? null;
        next.avatar = shown;
        next.avatarUrl = shown;
        next.avatarUri = shown;
        next.photoURL = shown;
        next.imageUrl = shown;
        next.avatarKey = patchedKey ?? previous.avatarKey ?? null;
      }
    }

    // Optimistic local update.
    setProfileSnapshot(next);
    await persistProfile(next);

    // Guests keep only local profile state.
    if (!supabaseUserId || version !== ownerVersion.current) {
      return;
    }

    const row: any = {
      updated_at: new Date().toISOString(),
    };

    /*
     * Identity fields remain intentionally excluded.
     * Username changes use change_username().
     * Login-email changes use Supabase Auth.
     * Avatar writes accept only a durable https URL or this user's storage key.
     * Null, file, blob, and data URIs are ignored so they cannot clear a photo.
     */

    if (ownedAvatar?.avatar_url) {
      row.avatar_url = ownedAvatar.avatar_url;
    }

    if (patchedKey) {
      row.avatar_key = patchedKey;
    }

    // --------------------------------------------------------
    // Ask personality
    // --------------------------------------------------------

    if (
      hasOwn("askPersonality") &&
      typeof patch.askPersonality === "string" &&
      patch.askPersonality.trim()
    ) {
      row.ask_personality =
        normalizeAskPersonality(
          patch.askPersonality
        );
    }

    // --------------------------------------------------------
    // Legacy permanent Ask-memory ownership
    // --------------------------------------------------------

    if (
      hasOwn("askMemoryTier") &&
      typeof patch.askMemoryTier === "string" &&
      patch.askMemoryTier.trim()
    ) {
      row.ask_memory_tier =
        patch.askMemoryTier.trim();
    }

    if (
      hasOwn("askMemoryLimit") &&
      typeof patch.askMemoryLimit === "number" &&
      Number.isFinite(
        patch.askMemoryLimit
      )
    ) {
      row.ask_memory_limit =
        patch.askMemoryLimit;
    }

    try {
      const { data: saved, error } = await writeProfileRow(
        supabaseUserId,
        row
      );

      if (error || !saved?.id) {
        console.warn(
          "[UserContext] updateProfile error:",
          error
        );

        throw error ?? new Error("Profile not ready");
      }

      // Keep local storage aligned with the completed server write.
      if (version === ownerVersion.current && profileRef.current === next) await persistProfile(next);
    } catch (error) {
      console.warn(
        "[UserContext] updateProfile threw:",
        error
      );

      /*
       * The optimistic UI should never remain on a setting that the server
       * rejected. Restore the last committed profile before surfacing the
       * friendly error.
       */
      if (version !== ownerVersion.current || profileRef.current !== next) throw toFriendlyAuthError(error);
      setProfileSnapshot(previous);

      try {
        await persistProfile(
          previous
        );
      } catch (rollbackError) {
        console.warn(
          "[UserContext] profile rollback warning:",
          rollbackError
        );
      }

      throw toFriendlyAuthError(
        error
      );
    }
  };

  const checkUsername = async (name: string): Promise<string> => {
    const candidate = String(name || "").trim();

    const { data, error, status } = await supabase.rpc("check_username", {
      desired_username: candidate,
    });

    if (error) {
      throw toFriendlyAuthError({ message: error.message, status });
    }

    return String(data || "error").trim().toLowerCase();
  };

  const changeUsername = async (name: string) => {
    if (!supabaseUserId) {
      throw new Error("You must be signed in to change your username.");
    }

    const candidate = String(name || "").trim();
    const status = await checkUsername(candidate);

    if (status !== "ok" && status !== "same") {
      throw usernameStatusError(status);
    }

    const { data, error } = await supabase.rpc("change_username", {
      desired_username: candidate,
    });

    if (error) {
      throw toFriendlyAuthError(error);
    }

    const savedName = String((data as any)?.username || candidate);
    try {
      // Keep signup metadata aligned with the saved name so a later profile
      // create cannot treat the original signup name as the current one.
      await supabase.auth.updateUser({ data: { username: savedName } });
    } catch (metadataError) {
      console.warn(
        "[UserContext] username metadata sync warning:",
        metadataError
      );
    }

    await hydrateProfileFromSupabase(
      supabaseUserId,
      session?.user ?? null
    );

    return {
      username: String((data as any)?.username || candidate),
      changed_at: (data as any)?.changed_at ?? null,
      next_change_at: (data as any)?.next_change_at ?? null,
    };
  };

  // Kept as a compatibility alias for older components.
  const setUsername = async (name: string) => {
    await changeUsername(name);
  };

  const requestEmailChange = async (
    newEmail: string,
    currentPassword: string
  ) => {
    if (!session?.user?.id) {
      throw new Error("You must be signed in to change your login email.");
    }

    const currentEmail = cleanEmail(session.user.email || "");
    const normalizedEmail = cleanEmail(newEmail);
    const password = String(currentPassword || "");

    if (!currentEmail) {
      throw new Error("Nova could not determine your current login email.");
    }

    if (!password) {
      throw new Error("Enter your current password.");
    }

    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      throw new Error("Enter a valid email address.");
    }

    if (currentEmail === normalizedEmail) {
      throw new Error("That is already your login email.");
    }

    /*
     * Verify the current password before requesting the sensitive change.
     * This creates a fresh session for the same account and does not create
     * a second account or erase any progress.
     */
    const {
      data: verificationData,
      error: verificationError,
    } = await withTimeout(
      supabase.auth.signInWithPassword({
        email: currentEmail,
        password,
      }),
      12000,
      "Nova could not verify your password in time. Please try again."
    );

    if (verificationError) {
      const lower = String(
        verificationError?.message || verificationError
      ).toLowerCase();

      if (lower.includes("invalid login credentials")) {
        throw new Error("Your current password is incorrect.");
      }

      throw toFriendlyAuthError(verificationError);
    }

    if (
      !verificationData.user ||
      verificationData.user.id !== session.user.id
    ) {
      throw new Error(
        "Nova could not verify that password for this account."
      );
    }

    if (verificationData.session) {
      if (activeSession.current?.user.id !== verificationData.user.id) throw new Error("The active account changed.");
      selectSession(verificationData.session);

      if (verificationData.session.access_token) {
        await AsyncStorage.setItem(
          SUPABASE_JWT_KEY,
          verificationData.session.access_token
        );
      }
    }

    /*
     * Save the target before Supabase sends the message. The app uses this
     * when it returns to the foreground to refresh the same user's session.
     */
    await AsyncStorage.setItem(
      PENDING_EMAIL_CHANGE_KEY,
      normalizedEmail
    );

    let updateResult: any;

    try {
      updateResult = await withTimeout(
        supabase.auth.updateUser({
          email: normalizedEmail,
        }),
        12000,
        "Nova did not receive a response from Supabase in time."
      );
    } catch (error) {
      /*
       * The server may still have accepted the request before the local
       * response timed out, so keep the pending email and tell the user to
       * check the inbox before sending another request.
       */
      throw new Error(
        "Nova did not receive a response in time. Check the new inbox first—the confirmation email may still have been sent."
      );
    }

    if (updateResult.error) {
      await AsyncStorage.removeItem(PENDING_EMAIL_CHANGE_KEY);
      throw toFriendlyAuthError(updateResult.error);
    }
  };

  const setAvatar = async (
    uri: string | null
  ): Promise<string | null> => {
    if (!supabaseUserId) {
      throw new Error(
        "You must be signed in to save an avatar."
      );
    }

    // An empty value must not delete the saved photo.
    if (!uri) {
      return (
        profileRef.current?.avatarUri ??
        profileRef.current?.avatarUrl ??
        profileRef.current?.avatar ??
        null
      );
    }

    let objectKey: string | null = null;
    let durableUrl: string | null = null;

    if (uri.startsWith("data:image/")) {
      const uploaded = await uploadAvatarToSupabase(
        supabaseUserId,
        uri
      );
      objectKey = uploaded.key;
      durableUrl = uploaded.publicUrl;
    } else if (/^https?:\/\//i.test(uri)) {
      const canonical = canonicalAvatarWrite(uri);
      if (
        canonical?.avatar_key &&
        !isSafeAvatarKey(supabaseUserId, canonical.avatar_key)
      ) {
        throw new Error("That photo does not belong to this account.");
      }
      if (!canonical?.avatar_url && !canonical?.avatar_key) {
        throw new Error(
          "That photo link expires or is only stored on this device. Please choose the photo again."
        );
      }
      objectKey = canonical?.avatar_key ?? null;
      durableUrl = canonical?.avatar_url ?? null;
    } else {
      throw new Error(
        "That photo was only available temporarily. Please choose it again so Nova can upload it permanently."
      );
    }

    const shown =
      (await displayAvatarUrl(objectKey, durableUrl)) || durableUrl;

    await updateProfile({
      avatar: shown,
      avatarUrl: shown,
      avatarUri: shown,
      photoURL: shown,
      imageUrl: shown,
      avatarKey: objectKey,
    });

    return shown;
  };

  const setAskPersonality = async (
    p: AskPersonalityKey | string
  ) => {
    const normalized = normalizeAskPersonality(p);

    await updateProfile({
      askPersonality: normalized,
    });
  };

  const setAskMemoryConfig = async (
    tier: string,
    limit: number
  ) => {
    const normalizedTier =
      String(tier || "free").trim().toLowerCase() || "free";

    const parsedLimit = Number(limit);

    if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
      throw new Error("Nova received an invalid Ask memory limit.");
    }

    const requestedLimit = Math.floor(parsedLimit);
    const currentLimit = Number(
      profileRef.current?.askMemoryLimit ?? 0
    );

    /**
     * A lower tier can never overwrite a higher memory purchase.
     * This also protects users who restore multiple tiers out of order.
     */
    const nextLimit = Math.max(
      Number.isFinite(currentLimit) ? currentLimit : 0,
      requestedLimit
    );

    const nextTier =
      nextLimit > requestedLimit
        ? profileRef.current?.askMemoryTier || normalizedTier
        : normalizedTier;

    await updateProfile({
      askMemoryTier: nextTier,
      askMemoryLimit: nextLimit,
    });
  };

  const signUpWithEmailPassword = async (
    username: string,
    email: string,
    password: string
  ) => {
    try {
      const normalizedUsername = usernameForNewAccount(username);
      const normalizedEmail = cleanEmail(email);

      const usernameStatus = await checkUsername(normalizedUsername);

      if (usernameStatus !== "ok") {
        throw usernameStatusError(usernameStatus);
      }

      try {
        await supabase.auth.signOut({ scope: "local" as any });
      } catch {}

      await clearSupabaseAuthStorage("before signUp");

      selectSession(null);
      setProfileSnapshot(null);

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: AUTH_CONFIRMATION_PAGE_URL,
          data: {
            username: normalizedUsername,
          },
        },
      });

      if (error) {
        throw error;
      }

      /*
       * With email-confirmation enabled, Supabase may intentionally avoid
       * returning an obvious duplicate-email error. In that case it can
       * return a user object whose identities array is empty. Treat that as
       * an existing account and do not send the user to the confirmation
       * screen, because no new confirmation code was created.
       */
      const returnedIdentities = data.user?.identities;

      if (
        data.user &&
        Array.isArray(returnedIdentities) &&
        returnedIdentities.length === 0
      ) {
        const duplicateEmailError: any = new Error(
          "This email is already in use."
        );
        duplicateEmailError.code = "EMAIL_ALREADY_REGISTERED";
        throw duplicateEmailError;
      }

      const authUser = data.user ?? null;
      const sess = data.session ?? null;
      if (!authUser?.id || (sess && (!sess.access_token || sess.user?.id !== authUser.id))) {
        throw new Error("Nova could not confirm the registration response. Try signing in before registering again.");
      }
      const needsEmailConfirmation = !sess;

      selectSession(sess);
      const version = ownerVersion.current;

      if (sess?.access_token) {
        await AsyncStorage.setItem(SUPABASE_JWT_KEY, sess.access_token);
      } else {
        await AsyncStorage.removeItem(SUPABASE_JWT_KEY);
      }

      if (version !== ownerVersion.current) throw new Error("The active account changed.");
      if (authUser && sess) {
        await seedProfileIfNeeded(
          authUser.id,
          normalizedUsername,
          normalizedEmail
        );

        if (version !== ownerVersion.current) throw new Error("The active account changed.");
        const next: LocalUserProfile = {
          id: authUser.id,

          username: normalizedUsername,
          name: normalizedUsername,
          displayName: normalizedUsername,
          usernameChangedAt: null,

          contactEmail: normalizedEmail,

          avatar: null,
          avatarUrl: null,
          avatarUri: null,
          photoURL: null,
          imageUrl: null,

          askPersonality: "encouraging",
          askMemoryTier: "free",
          askMemoryLimit: 0,
        };

        setProfileSnapshot(next);
        await persistProfile(next);

        await hydrateProfileFromSupabase(authUser.id, authUser);
      } else {
        setProfileSnapshot(null);
        await persistProfile(null);
      }

      setReady(true);

      return {
        needsEmailConfirmation,
        email: normalizedEmail,
      };
    } catch (e) {
      setReady(true);
      throw toFriendlyAuthError(e);
    }
  };

  const loginWithEmailPassword = async (email: string, password: string) => {
    try {
      const normalizedEmail = cleanEmail(email);

      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        throw error;
      }

      const authUser = data.user ?? null;
      const sess = data.session ?? null;

      if (!authUser?.id || !sess?.access_token || sess.user?.id !== authUser.id) {
        throw new Error("Nova could not start your session. Please try signing in again.");
      }

      selectSession(sess);
      const version = ownerVersion.current;
      await AsyncStorage.setItem(SUPABASE_JWT_KEY, sess.access_token);
      if (version !== ownerVersion.current) throw new Error("The active account changed.");
      setReady(true);
      void hydrateProfileFromSupabase(authUser.id, authUser);
      await AsyncStorage.removeItem(PENDING_EMAIL_CHANGE_KEY);
    } catch (e) {
      setReady(true);
      throw toFriendlyAuthError(e);
    }
  };

  const resetPassword = async (email: string) => {
    try {
      const browserWindow = (globalThis as typeof globalThis & {
        window?: { location: { origin: string } };
      }).window;
      const trimmed = cleanEmail(email);

      if (!trimmed) {
        throw new Error("Please enter an email address first.");
      }

      const { error } = await supabase.auth.resetPasswordForEmail(
        trimmed,
        {
          redirectTo: passwordRecoveryRedirect({
            platform: Platform.OS,
            browserOrigin: browserWindow?.location.origin,
            webRedirect: process.env.EXPO_PUBLIC_WEB_PASSWORD_RECOVERY_URL ||
              Constants.expoConfig?.extra?.EXPO_PUBLIC_WEB_PASSWORD_RECOVERY_URL,
            nativeRedirect: PASSWORD_RECOVERY_PAGE_URL,
          }),
        }
      );

      if (error) {
        throw error;
      }
    } catch (e) {
      throw toFriendlyAuthError(e);
    }
  };

  const updatePassword = async (newPassword: string) => {
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        throw error;
      }
    } catch (e) {
      throw toFriendlyAuthError(e);
    }
  };

  const signOut = async () => {
    /*
     * A signed-out guest must start from an isolated local profile, not from
     * stale data left by an earlier account or development build. Clear only
     * guest/device-global commerce and customization keys; signed-in user keys
     * and Supabase data remain untouched.
     */
    try {
      await AsyncStorage.setItem(
        GUEST_RESET_GUARD_KEY,
        String(
          Date.now() +
            GUEST_RESET_GUARD_MS
        )
      );

      await AsyncStorage.multiRemove([
        /*
         * Current + legacy anonymous coin wallets.
         */
        "@nova/coins:guest",
        "@nova/coins:guest:meta:v2",
        "@nova/coins:guest:v2",
        "@nova/coins:guest:v2:meta:v2",
        "@nova/coins:guest:v3",
        "@nova/coins:guest:v3:meta:v2",
        "@nova/coins:guest:v4",
        "@nova/coins:guest:v4:meta:v2",

        /*
         * Anonymous achievement progress.
         * User-scoped keys such as .user.<uuid> are untouched.
         */
        "@achieve/unlocked.v1.guest",
        "@achieve/quizCount.v1.guest",
        "@achieve/askCount.v1.guest",
        "@achieve/flashcardCount.v1.guest",
        "@achieve/brainteaserCount.v1.guest",
        "@achieve/relaxMinutes.v1.guest",
        "@achieve/purchaseCount.v1.guest",
        "@achieve/purchaseKeys.v1.guest",
        "@nova/achievements.quizFlags.v1",

        "@nova/purchases/guest",
        "@nova/purchases",
        "@nova/purchases.v2",
        "@nova/companion.active/guest",
        "@nova/active-companion/guest",
        "@nova/companion.friendship.v1/guest",
        "@nova/companion.friendship.daily.v1/guest",
        "@nova/themeId.guest",
        "@nova/cursor.equipped.v1.guest",
      ]);
    } catch (error) {
      console.warn(
        "[UserContext] guest profile cleanup warning:",
        error
      );
    }

    // Update the visible app state after guest storage is clean.
    selectSession(null);
    setProfileSnapshot(null);
    setReady(true);

    // Supabase sign-out is best effort and must never trap the UI.
    try {
      const result: any = await Promise.race([
        supabase.auth.signOut({ scope: "local" as any }),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("Supabase local sign-out timed out")),
            2500
          )
        ),
      ]);

      if (result?.error) {
        console.warn("[UserContext] local signOut error:", result.error);
      }
    } catch (e) {
      console.warn("[UserContext] signOut warning:", e);
    }

    // Always clear every locally stored authentication value.
    await Promise.allSettled([
      clearSupabaseAuthStorage("signOut"),
      persistProfile(null),
      AsyncStorage.removeItem(
        "nova.auth.pending-confirmation-email.v1"
      ),
      AsyncStorage.removeItem(PENDING_EMAIL_CHANGE_KEY),
    ]);
  };

  const deleteAccount = async (currentPassword: string) => {
    const currentSession = session;
    const currentUser = currentSession?.user ?? null;
    const currentEmail = cleanEmail(currentUser?.email || "");
    const password = String(currentPassword || "");

    if (!currentUser?.id || !currentSession?.access_token) {
      throw new Error("You must be signed in to delete your account.");
    }

    if (!currentEmail) {
      throw new Error(
        "Nova could not determine the login email for this account."
      );
    }

    if (!password) {
      throw new Error("Enter your current password.");
    }

    /*
     * Require the password again before this irreversible action. This
     * refreshes the session for the same account without creating a new one.
     */
    const {
      data: verificationData,
      error: verificationError,
    } = await withTimeout(
      supabase.auth.signInWithPassword({
        email: currentEmail,
        password,
      }),
      12000,
      "Nova could not verify your password in time. Please try again."
    );

    if (verificationError) {
      const lower = String(
        verificationError?.message || verificationError
      ).toLowerCase();

      if (lower.includes("invalid login credentials")) {
        throw new Error("Your current password is incorrect.");
      }

      throw toFriendlyAuthError(verificationError);
    }

    if (
      !verificationData.user ||
      verificationData.user.id !== currentUser.id
    ) {
      throw new Error(
        "Nova could not verify that password for this account."
      );
    }

    const accessToken =
      verificationData.session?.access_token ||
      currentSession.access_token;

    let response: Response;

    try {
      response = await withTimeout(
        fetch(`${BACKEND_BASE_URL}/api/account/delete`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            confirmation: "DELETE_MY_ACCOUNT",
          }),
        }),
        30000,
        "Nova did not receive a response from the deletion service in time."
      );
    } catch (error) {
      throw error instanceof Error
        ? error
        : new Error("Could not contact the account-deletion service.");
    }

    const rawBody = await response.text();

    let payload: any = null;

    try {
      payload = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      throw new Error(
        payload?.error ||
          payload?.message ||
          rawBody ||
          "Nova could not permanently delete this account."
      );
    }

    /*
     * The server has removed the Auth user and linked database data.
     * Clear all local identity state without waiting for another remote call.
     */
    selectSession(null);
    setProfileSnapshot(null);
    setReady(true);

    await Promise.allSettled([
      clearSupabaseAuthStorage("permanent account deletion"),
      clearJournalOwner(currentUser.id),
      clearArgOwner(currentUser.id),
      AsyncStorage.multiRemove([
        "@nova/journal/v1/user/" + encodeURIComponent(currentUser.id),
        "@nova/journal/v1/user/" + encodeURIComponent(currentUser.id) + "/draft",
      ]),
      persistProfile(null),
      AsyncStorage.removeItem(
        "nova.auth.pending-confirmation-email.v1"
      ),
      AsyncStorage.removeItem(PENDING_EMAIL_CHANGE_KEY),
    ]);
  };

  const flatUsername =
    profile?.username ?? profile?.name ?? profile?.displayName ?? null;

  const flatName = profile?.name ?? profile?.username ?? null;
  const flatUsernameChangedAt = profile?.usernameChangedAt ?? null;

  const flatContactEmail = profile?.contactEmail ?? null;

  const flatAvatar =
    profile?.avatar ??
    profile?.avatarUrl ??
    profile?.avatarUri ??
    profile?.photoURL ??
    profile?.imageUrl ??
    null;

  const value: UserContextValue = {
    ready,

    session,
    supabaseUserId,

    user: profile,

    isLoggedIn: !!session?.user?.id,

    username: flatUsername,
    name: flatName,
    usernameChangedAt: flatUsernameChangedAt,
    contactEmail: flatContactEmail,

    avatar: flatAvatar,
    avatarUrl: profile?.avatarUrl ?? null,
    avatarUri: profile?.avatarUri ?? null,
    photoURL: profile?.photoURL ?? null,
    imageUrl: profile?.imageUrl ?? null,

    askPersonality: normalizeAskPersonality(profile?.askPersonality),
    setAskPersonality,

    askMemoryTier: profile?.askMemoryTier ?? "free",
    askMemoryLimit: profile?.askMemoryLimit ?? 5,
    setAskMemoryConfig,

    setUsername,
    checkUsername,
    changeUsername,
    requestEmailChange,
    setAvatar,

    updateProfile,

    signUpWithEmailPassword,
    loginWithEmailPassword,

    resetPassword,
    updatePassword,

    signOut,
    deleteAccount,
  };

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUser() {
  const ctx = useContext(UserContext);

  if (!ctx) {
    throw new Error("useUser must be used inside <UserProvider>");
  }

  return ctx;
}
