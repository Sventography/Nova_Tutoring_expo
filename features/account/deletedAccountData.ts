import AsyncStorage from "@react-native-async-storage/async-storage";
import { clearJournalOwner } from "../../app/_lib/journalStorage";
import { clearOwnerContentCache, contentCacheOwnerPrefix } from "../../app/_lib/deviceCache";
import { clearLearningHistoryOwner } from "../learning/historyStore";
import { clearArgOwner } from "../../app/utils/argState";
import { discoveryStorageKey } from "../../app/_lib/discoveryStorageKey";
import { discoveryOpenedKey, discoveryStreakKey } from "../../app/_lib/discoveryEngagement";
import { journeyKey } from "../../app/_lib/journeyKey";
import { profileKey } from "../adaptiveIsland/profileKey";
import { collectionKey } from "../collections/store";
import { withStorageLock } from "../storage/withStorageLock";

import { studioKey } from "../nightStudio/studioKey";
import { clearAdventureOwner } from "../discover/adventureCheckpoint";
import { parentCornerStorageKeys } from "../parentCorner/activity";

const accountSessionKey = "nova.supabase.auth.v3";
const cleanupPrefix = "@nova/deleted-account/v1/";

export function deletedAccountCleanupKey(owner: string) {
  return cleanupPrefix + encodeURIComponent(owner);
}

function storedIdentity(raw: string | null) {
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

async function clearPersistedIdentity(owner: string) {
  const rawSession = await AsyncStorage.getItem(accountSessionKey);
  const session = storedIdentity(rawSession);
  if (session?.user?.id === owner) {
    const keys = [accountSessionKey, accountSessionKey + "-code-verifier", accountSessionKey + "-user"];
    if (session.access_token && (await AsyncStorage.getItem("auth.supabase.jwt")) === session.access_token) {
      keys.push("auth.supabase.jwt");
    }
    await AsyncStorage.multiRemove(keys);
  }
  const profile = storedIdentity(await AsyncStorage.getItem("user.profile.v1"));
  if (profile?.id === owner) await AsyncStorage.removeItem("user.profile.v1");
}

// Only remove keys whose format identifies this account. Older shared keys
// cannot safely be attributed to the deleted user on a shared device.
async function clearOwnerData(owner: string) {
  const keys = await AsyncStorage.getAllKeys();
  const interests = discoveryStorageKey(owner);
  const journey = journeyKey(owner);
  const streak = discoveryStreakKey(owner);
  const exact = new Set([
    profileKey(owner), collectionKey(true, owner, owner),
    "@nova/purchases/" + owner, "@nova/themeId.user." + owner, "@nova/cursor.equipped.v1.user." + owner,
    "@nova/merchStartUntil.v1:" + owner,
    "@nova/verified-quiz/v1/" + encodeURIComponent(owner),
    "@nova/ask/pending-clear/" + encodeURIComponent(owner),
    "@nova/ask/pending-withdrawal/" + encodeURIComponent(owner),
    ...["@nova/companion.active/", "@nova/active-companion/", "@nova/companion.friendship.v1/",
      "@nova/companion.friendship.daily.v1/"].map(prefix => prefix + owner),
    "@nova/companion.pinnedCard.v1/" + owner,
    "@nova/coins:user:" + owner, "@nova/coins:user:" + owner + ":meta:v2",
    "@island/state.v2:" + owner, "@island/daily_login_xp_date.v2:" + owner,
    "@nova/dailyGreeting.v1:" + owner, "@nova/islandGuide.v2:" + owner,
    "@nova/islandAliveSignal.v1:" + owner, "@nova/islandAliveSeen.v1:" + owner,
    "@nova/dailyQuestCelebration.v1:" + owner, "@nova/achievements.quizVariety.v1:" + owner,
    ...["meta", "logs", "axolotlLastUsed"].map(name => "@nova/streak." + name + ".user." + owner + ".v1"),
    ...parentCornerStorageKeys(owner),
  ]);
  const prefixes = ["@nova/study-expedition:completed:v1:", "@nova/spaced-review:v1:",
    "@nova/eventIntro.v1:", "@nova/astral-topic-certificate-bonus:v1:"].map(base => base + owner + ":");
  prefixes.push("@nova/verified-quiz-complete/v1/" + owner + "/");
  prefixes.push(contentCacheOwnerPrefix(owner));
  prefixes.push(journey + "/lesson/");
  exact.add(journey + "/tour.v1");
  prefixes.push("@nova/companion.place.v1/" + owner + "/");
  prefixes.push("@nova/riddle-count/" + owner + "/");
  prefixes.push("@nova/dailyQuests.v1:" + owner + ":");
  prefixes.push("@nova/companion.dailyCheckIn.v1/" + owner + "/");
  prefixes.push("@nova/companion.bondAction.v1/" + owner + "/");
  const owned = keys.filter(key => exact.has(key) || prefixes.some(prefix => key.startsWith(prefix)) ||
    (key.startsWith("@achieve/") && key.endsWith(".user." + owner)));
  await Promise.all([
    withStorageLock(studioKey(owner), () => AsyncStorage.removeItem(studioKey(owner))),
    AsyncStorage.removeItem("@nova/night-studio/tour/v1/account/" + encodeURIComponent(owner)),
    AsyncStorage.removeItem("@nova/night-studio/entitlement/v1/account/" + encodeURIComponent(owner)),
    clearAdventureOwner(owner),
    clearJournalOwner(owner), clearLearningHistoryOwner(owner), clearArgOwner(owner), clearPersistedIdentity(owner),
    clearOwnerContentCache(owner),
    // An in-flight first save might not be present in getAllKeys yet.
    withStorageLock(interests, () => AsyncStorage.removeItem(interests)),
    withStorageLock(journey, () => AsyncStorage.removeItem(journey)),
    withStorageLock("@nova/verified-quiz/v1/" + encodeURIComponent(owner), () =>
      AsyncStorage.removeItem("@nova/verified-quiz/v1/" + encodeURIComponent(owner))),
    withStorageLock(streak, () => AsyncStorage.multiRemove([streak, discoveryOpenedKey(owner)])),
    AsyncStorage.multiRemove(owned),
  ]);
  // A display-cache write that began before deletion can land during the first pass.
  await clearOwnerContentCache(owner);
}

export async function cleanDeletedAccount(owner: string) {
  if (!owner || owner === "guest" || owner === "local") throw Error("Missing deleted account identity.");
  const marker = deletedAccountCleanupKey(owner);
  // A confirmed server deletion can no longer be retried with its old login.
  // Retain a local cleanup receipt across a storage failure or app restart.
  try {
    await AsyncStorage.setItem(marker, "1");
  } catch {
    // Still erase what is accessible even if storage cannot accept a receipt.
  }
  await clearOwnerData(owner);
  await AsyncStorage.removeItem(marker);
}

export async function resumeDeletedAccountCleanup() {
  const keys = await AsyncStorage.getAllKeys();
  await Promise.all(keys.filter(key => key.startsWith(cleanupPrefix)).map(key =>
    cleanDeletedAccount(decodeURIComponent(key.slice(cleanupPrefix.length)))
  ));
}
