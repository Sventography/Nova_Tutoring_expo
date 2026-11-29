// Pure rules for username and avatar persistence.
// Defaults may fill a brand-new profile. They must never replace a saved value,
// and a device-local or expiring photo URL must never be written as the photo.

const PLACEHOLDER_USERNAMES = new Set([
  "student",
  "nova",
  "nova student",
]);

export function isPlaceholderUsername(
  value: string | null | undefined
): boolean {
  const trimmed = String(value ?? "").trim().toLowerCase();
  return !trimmed || PLACEHOLDER_USERNAMES.has(trimmed);
}

/**
 * Name to store for a brand-new account only.
 * Reading a profile must not use this: an existing name is kept as saved,
 * including names longer than the current signup limit.
 */
export function usernameForNewAccount(
  value: string | null | undefined
): string {
  const trimmed = String(value ?? "").trim();
  return (trimmed || "Student").slice(0, 8);
}

/**
 * Pick the saved name. A blank or placeholder value loses to a real saved
 * name from the server, this device, or the account metadata. A placeholder
 * is used only when nothing else was saved.
 */
export function preferSavedUsername(
  server: string | null | undefined,
  local: string | null | undefined,
  metadata: string | null | undefined
): string | null {
  const values = [server, local, metadata].map((value) =>
    String(value ?? "").trim()
  );

  for (const value of values) {
    if (value && !isPlaceholderUsername(value)) return value;
  }

  for (const value of values) {
    if (value) return value;
  }

  return null;
}

/**
 * Username to write when the server only has a blank or placeholder name
 * and a real saved name is still known. Returns null when no repair is safe.
 */
export function usernameRepair(
  server: string | null | undefined,
  chosen: string | null | undefined
): string | null {
  const next = String(chosen ?? "").trim();
  const current = String(server ?? "").trim();

  if (!next || isPlaceholderUsername(next)) return null;
  if (!isPlaceholderUsername(current)) return null;
  if (next === current) return null;

  return next;
}

export function isEphemeralAvatar(
  value: string | null | undefined
): boolean {
  const raw = String(value ?? "").trim();
  if (!raw) return true;

  return /^(file|content|ph|assets-library|blob|data):/i.test(raw);
}

export function isSignedAvatarUrl(value: string): boolean {
  return (
    /\/storage\/v1\/object\/sign\/avatars\//i.test(value) ||
    /[?&]token=/i.test(value)
  );
}

export function isSafeAvatarKey(
  userId: string | null | undefined,
  key: string | null | undefined
): boolean {
  const owner = String(userId ?? "").trim();
  const objectKey = String(key ?? "").trim();

  if (!owner || !objectKey) return false;
  if (objectKey.includes("..") || objectKey.includes("\\")) return false;

  return new RegExp(
    `^${owner.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\/[A-Za-z0-9._-]+$`,
    "i"
  ).test(objectKey);
}

export function extractAvatarObjectKey(
  value: string | null | undefined
): string | null {
  const raw = String(value ?? "").trim();
  if (!raw || isEphemeralAvatar(raw)) return null;

  const fromPath = (pathname: string): string | null => {
    const marker = "/avatars/";
    const index = pathname.toLowerCase().indexOf(marker);
    if (index < 0) return null;

    let key = "";
    try {
      key = decodeURIComponent(pathname.slice(index + marker.length));
    } catch {
      return null;
    }

    key = key.replace(/^\/+/, "");
    if (!/^[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/i.test(key)) return null;
    return key;
  };

  if (/^https?:\/\//i.test(raw)) {
    try {
      return fromPath(new URL(raw).pathname);
    } catch {
      return null;
    }
  }

  if (/^[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/i.test(raw)) return raw;
  return null;
}

export function toPublicAvatarUrl(value: string): string | null {
  if (!/^https?:\/\//i.test(value)) return null;

  try {
    const url = new URL(value);
    const avatarPath = /\/storage\/v1\/object\/(?:public|sign)\/avatars\//i.test(
      url.pathname
    );

    if (!avatarPath) {
      if (isSignedAvatarUrl(value) || url.protocol !== "https:") return null;
      return url.toString();
    }

    url.pathname = url.pathname.replace(
      /\/object\/sign\//i,
      "/object/public/"
    );
    url.search = "";
    url.hash = "";

    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * What may be written to profiles. Null means "do not touch the saved photo".
 * Signed URLs are rewritten to their object key and a stable public URL.
 */
export function canonicalAvatarWrite(
  candidate: string | null | undefined
): { avatar_url?: string; avatar_key?: string } | null {
  if (candidate == null) return null;

  const value = String(candidate).trim();
  if (!value || isEphemeralAvatar(value)) return null;

  const key = extractAvatarObjectKey(value);
  const supabaseAvatar =
    /^https?:\/\//i.test(value) &&
    /\/storage\/v1\/object\/(?:public|sign)\/avatars\//i.test(value);

  if (key && supabaseAvatar) {
    const avatarUrl = toPublicAvatarUrl(value);
    return avatarUrl
      ? { avatar_key: key, avatar_url: avatarUrl }
      : { avatar_key: key };
  }

  if (key && !/^https?:\/\//i.test(value)) {
    return { avatar_key: key };
  }

  if (/^https:\/\//i.test(value) && !isSignedAvatarUrl(value)) {
    return { avatar_url: value };
  }

  return null;
}

export function preferSavedAvatar(input: {
  serverUrl?: string | null;
  serverKey?: string | null;
  localUrl?: string | null;
  localKey?: string | null;
}): { key: string | null; durableUrl: string | null } {
  const serverWrite = canonicalAvatarWrite(input.serverUrl);
  const serverKey =
    (isSafeAvatarKey(extractOwner(input.serverKey), input.serverKey)
      ? String(input.serverKey).trim()
      : null) ||
    serverWrite?.avatar_key ||
    null;

  if (serverKey || serverWrite?.avatar_url) {
    return {
      key: serverKey,
      durableUrl: serverWrite?.avatar_url ?? null,
    };
  }

  const localWrite = canonicalAvatarWrite(input.localUrl);
  const localKey =
    (typeof input.localKey === "string" &&
    /^[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/i.test(input.localKey.trim())
      ? input.localKey.trim()
      : null) ||
    localWrite?.avatar_key ||
    null;

  if (!localKey && !localWrite?.avatar_url) {
    return { key: null, durableUrl: null };
  }

  return {
    key: localKey,
    durableUrl: localWrite?.avatar_url ?? null,
  };
}

function extractOwner(key: string | null | undefined): string | null {
  const match = /^([0-9a-f-]{36})\//i.exec(String(key ?? "").trim());
  return match ? match[1] : null;
}

/**
 * Persist a durable photo when the server has none, or replace a signed URL
 * with the object key and its stable public URL. Never returns an empty write.
 */
export function avatarRepair(
  server: { url?: string | null; key?: string | null },
  preferred: { key: string | null; durableUrl: string | null }
): { avatar_url?: string; avatar_key?: string } | null {
  const serverWrite = canonicalAvatarWrite(server.url);
  const storedKey =
    typeof server.key === "string" &&
    /^[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/i.test(server.key.trim())
      ? server.key.trim()
      : null;

  if (!storedKey && serverWrite?.avatar_key) {
    const row: { avatar_url?: string; avatar_key?: string } = {
      avatar_key: serverWrite.avatar_key,
    };
    if (serverWrite.avatar_url) row.avatar_url = serverWrite.avatar_url;
    return row;
  }

  if (storedKey || serverWrite?.avatar_url) return null;
  if (!preferred.key && !preferred.durableUrl) return null;

  const row: { avatar_url?: string; avatar_key?: string } = {};
  if (preferred.key) row.avatar_key = preferred.key;
  if (preferred.durableUrl) row.avatar_url = preferred.durableUrl;
  return row;
}
