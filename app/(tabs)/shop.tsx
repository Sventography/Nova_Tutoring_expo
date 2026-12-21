import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  View,
  Text,
  ScrollView,
  SectionList,
  Pressable,
  Image,
  LayoutAnimation,
  Animated,
  Modal,
  Dimensions,
  useWindowDimensions,
  PanResponder,
  Platform,
  Alert,
  UIManager,
  DeviceEventEmitter,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Linking as RNLinking } from "react-native";
import * as Haptics from "expo-haptics";
import { createStoreSession, getStoreKit } from "../../features/commerce/storeKit";

import { RABBIT_LABEL, PENCIL_TRACE, LANTERN_TRACE } from "../_lib/archiveArtifacts";
import { useCoins } from "../context/CoinsContext";
import { useTheme } from "../context/ThemeContext";
import { useCursor } from "../context/CursorContext";
import { verifiedWalletRequest } from "../../features/commerce/verifiedWalletRequest";
import { verifyShopSession } from "../../features/privacy/eligibility";
import { useUser } from "../context/UserContext";
import { usePurchases } from "../context/PurchasesContext";
import { useDailyDeal } from "../context/DailyDealContext";
import { useCompanion } from "../context/CompanionContext";
import CompanionShopExtras from "../components/CompanionShopExtras";
import CompanionPresence from "../components/CompanionPresence";
import {
  legendaryVisualForId,
  type PresenceMotion,
} from "../components/companionStageArt";
import { useAiPlan } from "../context/AiPlanContext";

import {
  catalog as shopCatalog,
  isRetiredNeonBundle,
  CATEGORY_BORDER,
  dollarsToCoins,
  altImages as shopAltImages,
  type Category,
  type CatalogItem,
} from "../_lib/catalog";
import { hydrateAltImages, hydrateShopCatalog, resolveCatalogArt } from "../_lib/catalogArt";

import { getSizesFor } from "../constants/sizes";
import { isPhoneModel } from "../constants/phoneModels";
import PhoneModelField from "../components/PhoneModelPicker";
import useSelectedSizes from "../utils/useSelectedSizes";

import * as QuickRowNS from "../components/QuickRow";
const QuickRow = (QuickRowNS as any).default ?? (QuickRowNS as any).QuickRow;

import * as SizeSelectorNS from "../components/SizeSelector";
const SizeSelector =
  (SizeSelectorNS as any).default ?? (SizeSelectorNS as any).SizeSelector;

import * as InsufficientCoinsModalNS from "../components/InsufficientCoinsModal";
const InsufficientCoinsModal =
  (InsufficientCoinsModalNS as any).default ??
  (InsufficientCoinsModalNS as any).InsufficientCoinsModal;

import { COMPANIONS } from "../_lib/companionsCatalog";
import { canonId } from "../_lib/canonId";
import {
  COMING_SOON_PLUSHIE_LABEL,
  isComingLaterPlushie,
} from "../_lib/comingLaterPlushie";

import { MerchSpin } from "../../components/merch/MerchSpin";
import { CatalogPhoto } from "../../components/merch/CatalogPhoto";
import { catalogImage, hasIllustratedGallery } from "../../components/merch/productGallery";
import { hasMerchSpin, variantsFor } from "../../features/commerce/merchVariants";
import { MERCH_CHECKOUT_UNAVAILABLE, checkMerchAvailability, merchAppCheckoutEnabled, merchVariantAvailable, openMerchCheckout, type MerchSelection } from "../../features/commerce/merchCheckout";
import { useAuthAlert } from "../_lib/useAuthAlert";
import { showToast } from "../utils/toast";
import { getArgDiscoveryState, markWhiteRabbitDiscovered, markArchiveFlag } from "../utils/argState";

import AddressSheet, { AddressPayload } from "../components/AddressSheet";
import { STAGING_CHECKOUT_CLOSED } from "../../features/commerce/staging";
import { supabase } from "../lib/supabase";

import NovaAiPlansSection from "../components/NovaAiPlansSection";
import {
  fetchNovaAiSubscriptionProducts,
  getNovaAiPurchaseProductId,
  getNovaAiPurchaseTransactionId,
  isNovaAiSubscriptionProductId,
  openNovaAiSubscriptionManagement,
  requestNovaAiSubscriptionPurchase,
  verifyNovaAiSubscriptionOnServer,
} from "../_lib/aiSubscriptionIap";
import {
  fetchOneTimePurchasesEnabled,
  isConsumableOneTimeProduct,
  isOneTimeAppleProductId,
  requestOneTimeApplePurchase,
  verifyOneTimeApplePurchaseOnServer,
} from "../_lib/appleOneTimeIap";
import { coinCreditNote } from "../_lib/coinCreditNote";
import {
  loadRevokedPurchaseAlerts,
  mergeRevokedPurchaseAlerts,
  rememberRevokedPurchaseAlert,
} from "../_lib/revokedPurchaseAlerts";

const catalog = hydrateShopCatalog(shopCatalog);
const altImages = hydrateAltImages(shopAltImages);

// Staging must not initiate payments or finish unverified Apple transactions.
function showStagingCheckoutClosed() {
  Alert.alert("Purchases unavailable in this preview", "This test build does not process payments. Your existing purchases are unchanged.");
}
async function getInAppPurchasesSafe() {
  if (Platform.OS === "web") {
    console.log("[IAP DEBUG] web platform detected; IAP unavailable on web");
    return null;
  }

  try {
    return getStoreKit();
  } catch {
    return null;
  }
}

async function isIapAvailable() {
  const mod = await getInAppPurchasesSafe();
  const available = !!(
    mod &&
    typeof mod.initConnection === "function" &&
    typeof mod.fetchProducts === "function" &&
    typeof mod.requestPurchase === "function" &&
    typeof mod.finishTransaction === "function" &&
    typeof mod.purchaseUpdatedListener === "function" &&
    typeof mod.purchaseErrorListener === "function"
  );

  console.log("[IAP DEBUG] expo-iap availability:", {
    available,
    initConnection: typeof mod?.initConnection,
    fetchProducts: typeof mod?.fetchProducts,
    requestPurchase: typeof mod?.requestPurchase,
    finishTransaction: typeof mod?.finishTransaction,
    purchaseUpdatedListener: typeof mod?.purchaseUpdatedListener,
    purchaseErrorListener: typeof mod?.purchaseErrorListener,
  });

  return available;
}

type QuickItem = {
  id: string;
  name: string;
  kind: "theme" | "cursor";
  owned: boolean;
  equipped: boolean;
};

type CompanionEffectType =
  | "hearts"
  | "stars"
  | "stardust"
  | "sparkles"
  | "orbs"
  | "balloons"
  | "moons"
  | "books"
  | "fire"
  | "party_confetti"
  | "party_streamers"
  | "shield"
  | "legend_fire"
  | "legend_lightning"
  | "legend_bubbles"
  | "legend_sparkles"
  | "legend_spiral"
  | null;

type AskMemoryConfig = {
  tier: string;
  limit: number;
};

type IapUnavailableReason = "module_missing" | "connect_failed";

const REQUIRES_SHIPPING = new Set<Category>([
  "plushies",
  "clothing",
  "tangibles",
]);

// Apple-purchasable Nova Coins are the only in-app spending currency.
// Physical merchandise uses a separate cash checkout because it requires
// shipping; do not imply or create a second in-app currency.
function isPhysicalMerchItem(item: any): boolean {
  const category = item?.category as Category | undefined;

  return !!(
    category &&
    (REQUIRES_SHIPPING.has(category) ||
      (category === "bundle" &&
        !!(item as any)?.meta?.requiresShipping))
  );
}

const NOVA_COIN_COPY = "Nova Coins are the in-app currency for digital items and the only currency you earn by studying.";
const ONE_TIME_UNAVAILABLE_COPY = "New coin packs and one-time digital purchases are unavailable until Nova can verify them.";
const ONE_TIME_PENDING_COPY = "Nova cannot verify one-time Apple purchases yet. If you already paid, keep your Apple receipt for support.";
const PHYSICAL_CHECKOUT_MESSAGE = NOVA_COIN_COPY + " Physical merchandise uses a separate checkout.";

const NEON_BORDER = "#00E5FF";

function showIapUnavailableAlert(
  reason: IapUnavailableReason = "module_missing"
) {
  const message =
    reason === "connect_failed"
      ? "This build found the in-app purchase module, but it could not connect to Apple’s in-app purchase service right now. If you're testing in TestFlight, make sure your in-app purchases are configured correctly in App Store Connect and try again."
      : "This build could not access the native in-app purchase module. If you're in TestFlight, this usually means the archive was built without the IAP native module or the build is missing the required native setup.";

  Alert.alert("In-app purchases unavailable", message);
}

const COMING_SOON_TEXT = "Coming in the next update!";

function characterChoices(it: any): string[] {
  const skus = it?.meta?.characterSkus;
  return skus && typeof skus === "object" ? Object.keys(skus) : [];
}

function characterSku(it: any, label: string | null | undefined): string {
  const skus = it?.meta?.characterSkus || {};
  if (label && skus[label]) return String(skus[label]);
  const first = characterChoices(it)[0];
  return first && skus[first] ? String(skus[first]) : String(it?.id || "");
}

function characterArt(it: any, label: string | null | undefined) {
  const images = it?.meta?.characterImages;
  if (images && label && images[label]) return images[label];
  const first = characterChoices(it)[0];
  return images && first ? images[first] : it?.image;
}

function pillowSizeRows(it: any): { label: string; inches?: number; priceUSD?: number }[] {
  const sizes = it?.meta?.pillowSizes;
  return Array.isArray(sizes) ? sizes : [];
}

function selectedPillowLabel(it: any, stored: string | null | undefined): string {
  const sizes = pillowSizeRows(it);
  if (stored && sizes.some((row) => row.label === stored)) return String(stored);
  const fallback = it?.meta?.defaultPillowSize;
  if (fallback && sizes.some((row) => row.label === fallback)) return String(fallback);
  return sizes[0]?.label || "";
}

function galleryFrames(it: any, label: string | null | undefined): any[] {
  const galleries = it?.meta?.characterGalleries;
  const frames = galleries && label ? galleries[label] : null;
  const source = (frame: any) => (typeof frame === "string" ? resolveCatalogArt(frame) : frame);
  if (Array.isArray(frames) && frames.length) return frames.map(source).filter(Boolean);
  const single = characterArt(it, label);
  const resolved = typeof single === "string" ? resolveCatalogArt(single) : single;
  return resolved ? [resolved] : [];
}

function sizesForShopItem(it: any): string[] {
  for (const key of [it?.id, it?.stripeProductId, it?.productId, it?.stripe?.productId]) {
    if (!key) continue;
    const sizes = getSizesFor(String(key));
    if (sizes.length) return sizes;
  }
  return [];
}

function isAskUpgradeItem(it: any): boolean {
  return (
    it?.category === "ask_memory" ||
    it?.category === "ask_personality"
  );
}

function isComingSoon(it: any): boolean {
  /**
   * Ask upgrades and cash-only legendary companions are active.
   * Ignore any legacy v1 comingSoon flags for those items.
   */
  if (isAskUpgradeItem(it)) return false;

  const companionCoinPrice =
    it?.coinPrice ?? it?.priceCoins ?? 0;
  const companionUsdPrice =
    it?.priceUSD ?? it?.usdPrice ?? 0;

  if (
    it?.category === "companions" &&
    Number(companionCoinPrice) === 0 &&
    Number(companionUsdPrice) > 0
  ) {
    return false;
  }

  return !!(it && it.meta && it.meta.comingSoon);
}

function isLegendaryCompanion(it: any): boolean {
  const coinPrice = (it as any)?.coinPrice ?? (it as any)?.priceCoins ?? 0;
  const usd = (it as any)?.priceUSD ?? 0;
  return it?.category === "companions" && coinPrice === 0 && usd > 0;
}

function getCompanionUsdPrice(it: any): number {
  return (
    (it as any)?.priceUSD ??
    (it as any)?.usdPrice ??
    (it as any)?.meta?.priceUSD ??
    (it as any)?.meta?.usdPrice ??
    3
  );
}


type LegendaryPalette = {
  primary: string;
  secondary: string;
  accent: string;
  dark: string;
  glow: string;
  symbol: string;
};

function getLegendaryPalette(
  rawId: string | null | undefined
): LegendaryPalette {
  const id = canonId(rawId ?? "").replace(/[^a-z0-9]+/g, "_");

  if (id.includes("mecha_owl")) {
    return {
      primary: "#67E8F9",
      secondary: "#FDE047",
      accent: "#ECFEFF",
      dark: "#07131C",
      glow: "rgba(34,211,238,0.36)",
      symbol: "⚡",
    };
  }

  if (id.includes("chrono_fox")) {
    return {
      primary: "#FB923C",
      secondary: "#F43F5E",
      accent: "#FFF7ED",
      dark: "#1C0B09",
      glow: "rgba(251,146,60,0.36)",
      symbol: "⌛",
    };
  }

  if (id.includes("celestra")) {
    return {
      primary: "#A78BFA",
      secondary: "#22D3EE",
      accent: "#F5F3FF",
      dark: "#100A24",
      glow: "rgba(167,139,250,0.38)",
      symbol: "✦",
    };
  }

  if (id.includes("axolotl")) {
    return {
      primary: "#60A5FA",
      secondary: "#F9A8D4",
      accent: "#EFF6FF",
      dark: "#07152A",
      glow: "rgba(96,165,250,0.38)",
      symbol: "◈",
    };
  }

  if (id.includes("astral")) {
    return {
      primary: "#FACC15",
      secondary: "#C084FC",
      accent: "#FFFBEB",
      dark: "#180E25",
      glow: "rgba(250,204,21,0.34)",
      symbol: "★",
    };
  }

  return {
    primary: "#818CF8",
    secondary: "#22D3EE",
    accent: "#EEF2FF",
    dark: "#090B24",
    glow: "rgba(129,140,248,0.40)",
    symbol: "✧",
  };
}

function LegendaryBadge({
  palette,
  compact = false,
}: {
  palette: LegendaryPalette;
  compact?: boolean;
}) {
  return (
    <LinearGradient
      colors={[palette.primary, palette.secondary]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        alignSelf: "center",
        borderRadius: 999,
        paddingHorizontal: compact ? 10 : 14,
        paddingVertical: compact ? 5 : 7,
        marginBottom: compact ? 8 : 12,
        shadowColor: palette.primary,
        shadowOpacity: 0.65,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 0 },
        elevation: 7,
      }}
    >
      <Text
        style={{
          color: "#020617",
          fontSize: compact ? 9 : 11,
          fontWeight: "900",
          letterSpacing: compact ? 1.1 : 1.5,
        }}
      >
        {palette.symbol} LEGENDARY {palette.symbol}
      </Text>
    </LinearGradient>
  );
}

function ComingLaterBadge() {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: "34%",
        backgroundColor: "rgba(15,23,42,0.94)",
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: "rgba(226,232,240,0.88)",
        paddingVertical: 7,
        alignItems: "center",
      }}
    >
      <Text
        style={{
          color: "#f8fafc",
          fontWeight: "900",
          fontSize: 15,
          letterSpacing: 0.4,
        }}
      >
        {COMING_SOON_PLUSHIE_LABEL}
      </Text>
    </View>
  );
}

function ComingSoonRibbon() {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 10,
        right: -34,
        transform: [{ rotate: "20deg" }],
        backgroundColor: "rgba(148,163,184,0.92)",
        paddingVertical: 6,
        paddingHorizontal: 38,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: "rgba(15,23,42,0.35)",
        shadowColor: "#000",
        shadowOpacity: 0.18,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
      }}
    >
      <Text
        style={{
          color: "rgba(15,23,42,0.95)",
          fontWeight: "900",
          fontSize: 10,
          letterSpacing: 0.3,
        }}
      >
        COMING SOON
      </Text>
    </View>
  );
}

function ComingSoonPill({ text }: { text?: string }) {
  return (
    <View
      style={{
        paddingVertical: 8,
        paddingHorizontal: 10,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: "rgba(148,163,184,0.55)",
        backgroundColor: "rgba(15,23,42,0.65)",
        alignItems: "center",
      }}
    >
      <Text
        style={{
          color: "rgba(148,163,184,0.95)",
          fontSize: 11,
          fontWeight: "800",
          textAlign: "center",
        }}
      >
        {text ?? COMING_SOON_TEXT}
      </Text>
    </View>
  );
}

function toThemeCtxId(id: string | null) {
  if (!id) return null;
  const cid = canonId(id);
  const map: Record<string, string> = {
    "theme:neon": "theme:neon",
    "theme:starry": "theme:starry",
    "theme:pink": "theme:pink",
    "theme:dark": "theme:dark",
    "theme:mint": "theme:mint",
    "theme:glitter": "theme:glitter",
    "theme:blackgold": "theme:blackgold",
    "theme:crimson": "theme:crimson",
    "theme:emerald": "theme:emerald",
    "theme:neonpurple": "theme:neonpurple",
    "theme:silver": "theme:silver",
  };
  return map[cid] ?? cid;
}

const track = (event: string, props?: Record<string, any>) => {
  try {
    (globalThis as any).novaTrack?.(event, props ?? {});
  } catch {}
};

const SHOP_PURCHASE_COMPLETED_EVENT = "shop:purchase_completed";

function makeLocalPurchaseKey(source: string, sku: string) {
  return `${source}:${sku}:${Date.now()}:${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

function emitShopPurchaseCompleted(payload: {
  purchaseKey: string;
  source: string;
  sku?: string | null;
  category?: string | null;
  inventoryBacked?: boolean;
  ownedCountBefore?: number;
}) {
  try {
    DeviceEventEmitter.emit(SHOP_PURCHASE_COMPLETED_EVENT, {
      ...payload,
      delta: 1,
      completedAt: Date.now(),
    });
  } catch (e) {
    console.warn("[shop] purchase achievement event failed", e);
  }
}

function makeIsOwnedAny(isOwnedFn: (id: string) => boolean) {
  return (raw: string | null | undefined) => {
    if (!raw) return false;
    const a = String(raw);
    const c = canonId(a);

    const swapUnderscoreHyphen = (s: string) =>
      s.includes("_") ? s.replace(/_/g, "-") : s.replace(/-/g, "_");

    const v1 = a;
    const v2 = c;
    const v3 = swapUnderscoreHyphen(a);
    const v4 = swapUnderscoreHyphen(c);

    return isOwnedFn(v1) || isOwnedFn(v2) || isOwnedFn(v3) || isOwnedFn(v4);
  };
}

function makeGrantAny(
  grantFn: (id: string | string[]) => Promise<any> | any
) {
  return async (raw: string | null | undefined) => {
    if (!raw) return;

    const canonicalId = canonId(String(raw)) || String(raw);
    if (!canonicalId) return;

    /*
     * PurchasesContext canonicalizes IDs itself. One awaited grant is safer
     * than four sequential profile writes for underscore/hyphen variants.
     */
    await grantFn(canonicalId);
  };
}

function resolveAskMemoryConfigFromItem(
  it: CatalogItem
): AskMemoryConfig | null {
  const meta = (it as any).meta ?? (it as any).askMemory ?? null;
  if (meta && typeof meta === "object") {
    const tier =
      (meta as any).askMemoryTier ?? (meta as any).tier ?? (meta as any).id;
    const limit =
      (meta as any).askMemoryLimit ?? (meta as any).limit ?? undefined;
    if (tier && typeof limit === "number") {
      return { tier: String(tier), limit };
    }
  }
  return null;
}

function resolveAskPersonalityFromItem(it: CatalogItem): string | null {
  const meta = (it as any).meta ?? null;
  if (meta && typeof meta === "object") {
    const pid =
      (meta as any).personalityId ??
      (meta as any).askPersonality ??
      (meta as any).id;
    return pid ? String(pid) : null;
  }
  return null;
}

type PersonalityExperienceMeta = {
  tagline: string | null;
  bullets: string[];
  previewQuestion: string | null;
  previewAnswer: string | null;
  accent: string;
};

function getPersonalityExperienceMeta(
  item: any
): PersonalityExperienceMeta | null {
  if (!item || item.category !== "ask_personality") {
    return null;
  }

  const meta = item.meta ?? {};
  const bullets = Array.isArray(meta.experienceBullets)
    ? meta.experienceBullets
        .map((value: any) => String(value || "").trim())
        .filter(Boolean)
    : [];

  return {
    tagline: meta.experienceTagline
      ? String(meta.experienceTagline)
      : null,
    bullets,
    previewQuestion: meta.previewQuestion
      ? String(meta.previewQuestion)
      : null,
    previewAnswer: meta.previewAnswer
      ? String(meta.previewAnswer)
      : null,
    accent: meta.personalityAccent
      ? String(meta.personalityAccent)
      : CATEGORY_BORDER.ask_personality,
  };
}

async function updateAskMemoryProfile(
  userId: string | null | undefined,
  cfg: AskMemoryConfig | null
) {
  if (!userId || !cfg) return;
  try {
    const { error } = await supabase
      .from("profiles")
      .update({
        ask_memory_tier: cfg.tier,
        ask_memory_limit: cfg.limit,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId)
      .single();

    if (error) {
      console.warn("[shop] ask_memory update error", error);
    } else {
      console.log(
        "[shop] ask_memory updated",
        cfg.tier,
        cfg.limit,
        "for",
        userId
      );
    }
  } catch (e) {
    console.warn("[shop] ask_memory update exception", e);
  }
}

async function updateAskPersonalityProfile(
  userId: string | null | undefined,
  personalityId: string | null
) {
  if (!userId || !personalityId) return;
  try {
    const { error } = await supabase
      .from("profiles")
      .update({
        ask_personality: personalityId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId)
      .single();

    if (error) {
      console.warn("[shop] ask_personality update error", error);
    } else {
      console.log("[shop] ask_personality updated", personalityId, "for", userId);
    }
  } catch (e) {
    console.warn("[shop] ask_personality update exception", e);
  }
}

function getCompanionAbilityShort(
  id: string | null | undefined
): string | null {
  const v = canonId(id ?? "").replace(/-/g, "_");

  if (v.includes("mecha_owl")) return "+10% achievement coins";
  if (v.includes("chrono_fox")) return "+2 min quiz timer";
  if (v.includes("celestra")) return "+25% streak coins";
  if (v.includes("axolotl_oracle") || v.includes("axolotl"))
    return "Streak shield (1x / 7 days)";
  if (v.includes("astral_nova") || v.includes("astral"))
    return "+500 coins per certificate";
  if (v.includes("aetherwyrm") || v.includes("wyrm"))
    return "+20% coins from all rewards";

  return null;
}

function buildCompanionEffectMap(): Record<string, CompanionEffectType> {
  const map: Record<string, CompanionEffectType> = {};

  const EFFECT_SEQUENCE: CompanionEffectType[] = [
    "hearts",
    "balloons",
    "moons",
    "stardust",
    "sparkles",
    "orbs",
    "stars",
  ];

  let seqIdx = 0;
  let firstPartyAssigned = false;

  (COMPANIONS as any[]).forEach((comp) => {
    const id = canonId(comp?.id ?? "").replace(/-/g, "_");
    const text = `${comp?.title ?? ""} ${comp?.desc ?? ""}`.toLowerCase();
    let type: CompanionEffectType = null;

    if (id.includes("chrono_fox") || text.includes("chrono fox")) {
      type = "legend_fire";
    } else if (id.includes("mecha_owl") || text.includes("mecha owl")) {
      type = "legend_lightning";
    } else if (
      id.includes("axolotl") ||
      text.includes("axolotl") ||
      text.includes("oracle")
    ) {
      type = "shield";
    } else if (id.includes("celestra") || text.includes("celestra")) {
      type = "legend_bubbles";
    } else if (id.includes("astral") || text.includes("astral")) {
      type = "legend_sparkles";
    } else if (
      id.includes("aetherwyrm") ||
      text.includes("aetherwyrm") ||
      text.includes("wyrm")
    ) {
      type = "legend_spiral";
    }

    if (!type) {
      const isParty = text.includes("party");
      if (isParty) {
        if (!firstPartyAssigned) {
          type = "party_confetti";
          firstPartyAssigned = true;
        } else {
          type = "party_streamers";
        }
      } else if (text.includes("balloon")) type = "balloons";
      else if (text.includes("moon") || text.includes("luna")) type = "moons";
      else if (text.includes("stardust") || text.includes("star dust"))
        type = "stardust";
      else if (text.includes("heart") || text.includes("love")) type = "hearts";
      else if (
        text.includes("sparkle") ||
        text.includes("sparkly") ||
        text.includes("glitter")
      )
        type = "sparkles";
      else if (
        text.includes("book") ||
        text.includes("study") ||
        text.includes("reading") ||
        text.includes("reader")
      )
        type = "books";
      else if (
        text.includes("flame") ||
        text.includes("fire") ||
        text.includes("ember")
      )
        type = "fire";
      else if (
        text.includes("orb") ||
        text.includes("nova") ||
        text.includes("star")
      )
        type = "stars";
    }

    if (!type) {
      type = EFFECT_SEQUENCE[seqIdx % EFFECT_SEQUENCE.length];
      seqIdx += 1;
    }

    map[String(comp.id)] = type;
  });

  return map;
}

const COMPANION_EFFECT_MAP = buildCompanionEffectMap();

function getCompanionEffect(id: string): CompanionEffectType {
  return COMPANION_EFFECT_MAP[id] ?? "stars";
}

function isWhiteLegendId(raw: string | null | undefined): boolean {
  const v = canonId(raw ?? "").replace(/[^a-z0-9]+/g, "_");
  return (
    v.includes("mecha_owl") ||
    v.includes("celestra") ||
    v.includes("axolotl_oracle") ||
    v.includes("axolotl")
  );
}

function Section({
  title,
  children,
  pulseAnim,
}: {
  title: string;
  children: React.ReactNode;
  pulseAnim?: Animated.Value | null;
}) {
  const { tokens } = useTheme();
  return (
    <View style={{ marginBottom: 24 }}>
      <View
        style={{
          position: "relative",
          alignSelf: "flex-start",
          borderRadius: 10,
          overflow: "visible",
        }}
      >
        {pulseAnim ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: -8,
              right: -8,
              top: -4,
              bottom: -4,
              borderRadius: 12,
              opacity: pulseAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 1],
              }),
              backgroundColor: "rgba(0,229,255,0.15)",
            }}
          />
        ) : null}

        <Text
          style={{
            color: tokens.titleText as any,
            fontSize: 16,
            fontWeight: "800",
            marginBottom: 10,
            textShadowColor: tokens.isDark
              ? "transparent"
              : (tokens.softShadow as any),
            textShadowOffset: tokens.isDark
              ? undefined
              : ({ width: 0, height: 1 } as any),
            textShadowRadius: tokens.isDark ? 0 : 2,
          }}
        >
          {title}
        </Text>
      </View>

      {children ? (
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          rowGap: 12,
        }}
      >
        {children}
      </View>
      ) : null}
    </View>
  );
}

type ShopRowCard =
  | { kind: "catalog"; item: CatalogItem; color: string; equipable?: "theme" | "cursor" }
  | { kind: "companion"; item: any }
  | { kind: "block"; id: string };

type ShopCatalogRowModel = {
  key: string;
  cards: ShopRowCard[];
};

const ShopCatalogRow = React.memo(function ShopCatalogRow({
  row,
  revision,
  apiRef,
}: {
  row: ShopCatalogRowModel;
  revision: string;
  apiRef: React.MutableRefObject<{
    renderCatalog: (
      it: CatalogItem,
      color: string,
      equipable: "theme" | "cursor" | undefined,
      onOpenDetail: ((item: any) => void) | undefined,
      tokensArg: any
    ) => React.ReactNode;
    renderCompanion: (it: any) => React.ReactNode;
    renderBlock: (id: string) => React.ReactNode;
    tokens: any;
    onOpenDetail: (item: any) => void;
  }>;
}) {
  void revision;
  const api = apiRef.current;
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        rowGap: 12,
        marginBottom: 12,
      }}
    >
      {row.cards.map((card) => {
        if (card.kind === "block") {
          return <View key={card.id} style={{ width: "100%" }}>{api.renderBlock(card.id)}</View>;
        }
        if (card.kind === "companion") {
          return <React.Fragment key={card.item.id}>{api.renderCompanion(card.item)}</React.Fragment>;
        }
        return (
          <React.Fragment key={card.item.id}>
            {api.renderCatalog(card.item, card.color, card.equipable, api.onOpenDetail, api.tokens)}
          </React.Fragment>
        );
      })}
    </View>
  );
});

function packShopRows(
  items: CatalogItem[],
  sectionKey: string,
  color: string,
  equipable: "theme" | "cursor" | undefined,
  isWide: (item: CatalogItem) => boolean,
): ShopCatalogRowModel[] {
  const rows: ShopCatalogRowModel[] = [];
  let pending: ShopRowCard | null = null;
  const flushPending = () => {
    if (!pending || pending.kind !== "catalog") return;
    rows.push({ key: sectionKey + ":" + pending.item.id, cards: [pending] });
    pending = null;
  };
  for (const item of items) {
    const card: ShopRowCard = { kind: "catalog", item, color, equipable };
    if (isWide(item)) {
      flushPending();
      rows.push({ key: sectionKey + ":" + item.id, cards: [card] });
      continue;
    }
    if (!pending) {
      pending = card;
    } else if (pending.kind === "catalog") {
      rows.push({
        key: sectionKey + ":" + pending.item.id + ":" + item.id,
        cards: [pending, card],
      });
      pending = null;
    }
  }
  flushPending();
  return rows;
}

function packCompanionRows(items: any[]): ShopCatalogRowModel[] {
  const rows: ShopCatalogRowModel[] = [];
  for (let i = 0; i < items.length; i += 2) {
    const slice = items.slice(i, i + 2).map((item) => ({ kind: "companion" as const, item }));
    rows.push({ key: "companions:" + slice.map((card) => card.item.id).join(":"), cards: slice });
  }
  return rows;
}

function Card({
  children,
  wide = false,
  color,
  comingSoon,
  legendary = false,
  legendaryPalette,
  muted = false,
}: {
  children: React.ReactNode;
  wide?: boolean;
  color: string;
  comingSoon?: boolean;
  legendary?: boolean;
  legendaryPalette?: LegendaryPalette;
  muted?: boolean;
}) {
  const { tokens } = useTheme();

  if (legendary) {
    const palette =
      legendaryPalette ?? getLegendaryPalette(null);

    return (
      <LinearGradient
        colors={[
          palette.dark,
          "rgba(15,23,42,0.98)",
          palette.dark,
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          width: "48%",
          borderRadius: 18,
          padding: 3,
          borderWidth: 1,
          borderColor: palette.primary,
          shadowColor: palette.primary,
          shadowOpacity: 0.58,
          shadowRadius: 17,
          shadowOffset: { width: 0, height: 0 },
          elevation: 9,
        }}
      >
        <LinearGradient
          colors={[
            "rgba(255,255,255,0.08)",
            palette.glow,
            "rgba(2,6,23,0.96)",
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            flex: 1,
            borderRadius: 15,
            padding: 11,
            overflow: "hidden",
          }}
        >
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              width: 110,
              height: 110,
              borderRadius: 55,
              top: -50,
              right: -45,
              borderWidth: 2,
              borderColor: `${palette.secondary}77`,
              backgroundColor: palette.glow,
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              width: 80,
              height: 80,
              borderRadius: 40,
              bottom: -38,
              left: -30,
              borderWidth: 1,
              borderColor: `${palette.primary}66`,
            }}
          />

          <View style={{ position: "relative" }}>
            {children}
          </View>
        </LinearGradient>
      </LinearGradient>
    );
  }

  return (
    <View
      style={{
        width: wide ? "100%" : "48%",
        borderRadius: 14,
        padding: 12,
        borderWidth: 1,
        borderColor: muted ? "rgba(148,163,184,0.7)" : color,
        backgroundColor: muted
          ? "rgba(71,85,105,0.38)"
          : tokens.isDark
          ? "rgba(255,255,255,0.03)"
          : "rgba(255,255,255,0.60)",
        opacity: muted ? 1 : comingSoon ? 0.62 : 1,
      }}
    >
      <View style={{ position: "relative" }}>
        {comingSoon && !muted ? <ComingSoonRibbon /> : null}
        {children}
      </View>
    </View>
  );
}

type SpinSelection = {
  sku: string;
  onSelect: (sku: string) => void;
  sizePicker: React.ReactNode;
  checkout: React.ReactNode;
};

function ProductMedia({ spin, compact, children, onOpen }: {
  spin?: SpinSelection;
  compact?: boolean;
  children: React.ReactNode;
  onOpen?: () => void;
}) {
  if (!spin) return <>{children}</>;
  const photo = catalogImage(spin.sku)
    ? <CatalogPhoto key={spin.sku} sku={spin.sku} compact={compact} onOpen={onOpen} />
    : hasIllustratedGallery(spin.sku)
      ? <View style={{ backgroundColor: "#f1f5f9" }}>{children}</View>
      : undefined;
  return <MerchSpin sku={spin.sku} compact={compact} photo={photo} onSelect={spin.onSelect} />;
}

function merchDescription(item: CatalogItem) {
  if (item.id === "keychain_nova") return "Choose the original keychain, the Nova logo, Lunis or Nova.";
  if (item.id === "tee_nova_glow") return "Premium tee with a luminous Nova crest.";
  return item.desc;
}

// Display the selection captured at checkout, even if the card later changes.
function merchandiseSummary({ sku, size }: MerchSelection) {
  const options = variantsFor(sku);
  const item = catalog.find(entry => entry.id === (options[0]?.sku ?? sku));
  const choice = options.find(option => option.sku === sku);
  if (item) return [item.title, choice?.label, size].filter(Boolean).join(" · ");
  const pillow = /^pillow_(nova|lunis)_(10|16|22)$/.exec(sku);
  if (pillow) return (pillow[1] === "nova" ? "Nova" : "Lunis") + " Pillow · " + pillow[2] + " inch";
  return sku;
}

// Keyed by option and size. A late reply about one selection can never
// temporarily enable another while the shopper is switching swatches.
function PhysicalOrderButton({ title, sku, choiceLabel, size, needsSize, price, pillowInches, onPress }: {
  title: string;
  sku: string;
  choiceLabel?: string;
  size?: string;
  needsSize: boolean;
  price?: number;
  pillowInches?: number;
  onPress: () => void;
}) {
  const { tokens } = useTheme();
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    if ((needsSize && !size) || !price || !Number.isFinite(price) || price <= 0) return;
    let current = true;
    const timer = setTimeout(() => {
      void merchVariantAvailable({
        sku: pillowInches ? sku + "_" + pillowInches : sku,
        size: pillowInches ? undefined : size,
        catalogCents: Math.round(price * 100),
      }).then(ready => {
        if (current) setAvailable(ready);
      });
    }, 150);
    return () => { current = false; clearTimeout(timer); };
  }, [sku, size, needsSize, price, pillowInches]);

  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) {
    return <Text style={{ color: tokens.text, textAlign: "center" }}>Price unavailable</Text>;
  }
  const priceText = "$" + price.toFixed(Number.isInteger(price) ? 0 : 2);
  if ((needsSize && !size) || !available) {
    return (
      <Text accessibilityLiveRegion="polite" style={{
        color: tokens.text, fontSize: 14, fontWeight: "700", paddingVertical: 12, textAlign: "center",
      }}>
        {priceText} · {needsSize && !size ? (sku === "phone_case" ? "Choose a phone model" : "Choose a size")
          : available === null ? "Checking availability…" : "This option is currently unavailable"}
      </Text>
    );
  }

  const detail = [choiceLabel, size].filter(Boolean).join(" · ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Buy ${title} for ${priceText}`}
      accessibilityHint={detail}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 46, borderRadius: 13, padding: 10, justifyContent: "center",
        backgroundColor: "#62E6D4", opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text style={{ color: "#072635", fontSize: 14, fontWeight: "800", textAlign: "center" }}>
        {[`Buy · ${priceText}`, detail].filter(Boolean).join(" · ")}
      </Text>
    </Pressable>
  );
}

function ItemDetailModal({
  owner,
  visible,
  item,
  owned = false,
  equipped = false,
  onClose,
  onPrimaryAction,
  primaryLabel,
  characterChoice,
  onCharacterChoice,
  pillowSize,
  onPillowSize,
  spin,
  checkoutReady = false,
}: {
  owner: string | null;
  visible: boolean;
  item: any | null;
  owned?: boolean;
  equipped?: boolean;
  onClose: () => void;
  onPrimaryAction?: () => void;
  primaryLabel?: string;
  characterChoice?: string | null;
  onCharacterChoice?: (label: string) => void;
  pillowSize?: string | null;
  onPillowSize?: (label: string) => void;
  spin?: SpinSelection;
  checkoutReady?: boolean;
}) {
  const { tokens } = useTheme();
  const [showAlt, setShowAlt] = useState(false);
  const [galleryFrame, setGalleryFrame] = useState(0);
  const [galleryWidth, setGalleryWidth] = useState(0);
  const galleryRef = useRef<ScrollView | null>(null);
  const galleryFrameRef = useRef(0);
  galleryFrameRef.current = galleryFrame;
  const [showWhiteRabbitTrace, setShowWhiteRabbitTrace] = useState(false);
  const [cursorTrace, setCursorTrace] = useState<string | null>(null);
  const revealCursorTrace = (id: string) => {
    setCursorTrace(id);
    void markArchiveFlag(id === "cursor_star_trail" ? "pencilTraceRead" : "lanternTraceRead", owner).catch(() => undefined);
  };
  const [rabbitHintReady, setRabbitHintReady] = useState(false);

  const readRabbitLabel = async () => {
    if (await markWhiteRabbitDiscovered(owner)) setShowWhiteRabbitTrace(true);
  };

  useEffect(() => {
    setShowAlt(false);
    setGalleryFrame(0);
    setShowWhiteRabbitTrace(false);
    setCursorTrace(null);
    setRabbitHintReady(false);
    if (visible && item?.id === "cursor_glow") void markArchiveFlag("glowDescriptionRead", owner).catch(() => undefined);
    if (visible && item?.id === "cursor_orb") void markArchiveFlag("orbDescriptionRead", owner).catch(() => undefined);
    if (visible && item?.id === "cursor_star_trail") void markArchiveFlag("starDescriptionRead", owner).catch(() => undefined);
    if (!visible || item?.id !== "plushie_bunny_white") return;
    let alive = true;
    void getArgDiscoveryState(owner).then(state => {
      if (alive) setRabbitHintReady(state.whiteRabbitClueUnlocked);
    }).catch(() => {});
    return () => { alive = false; };
  }, [visible, item?.id, owner, characterChoice, spin?.sku]);

  useEffect(() => {
    if (galleryWidth <= 0) return;
    galleryRef.current?.scrollTo({
      x: galleryFrameRef.current * galleryWidth,
      animated: false,
    });
  }, [galleryWidth]);

  if (!item) return null;

  const isLegendaryDetail = isLegendaryCompanion(item);
  const locked = isComingSoon(item);
  const legendaryPalette = getLegendaryPalette(item.id);

  const comingLater = isComingLaterPlushie(item);
  const choices = characterChoices(item);
  const activeCharacter = characterChoice && choices.includes(characterChoice)
    ? characterChoice : choices[0] || null;
  const frames = galleryFrames(item, activeCharacter);
  const pillowSizes = pillowSizeRows(item);
  const activePillowSize = pillowSizes.length
    ? selectedPillowLabel(item, pillowSize)
    : "";
  const hasAlt = !choices.length && !!(item.altImageKey && altImages[item.altImageKey]);
  const imgSrc = showAlt && hasAlt
    ? altImages[item.altImageKey]
    : frames.length
      ? frames[Math.min(galleryFrame, frames.length - 1)]
      : item.image || (hasAlt ? altImages[item.altImageKey] : null);

  const priceCoins = isPhysicalMerchItem(item)
    ? null
    : item.priceCoins ?? item.coinPrice ?? null;
  const pillowPrice = pillowSizes.find((row) => row.label === activePillowSize)?.priceUSD;
  const physicalCheckoutClosed = isPhysicalMerchItem(item) && !checkoutReady;
  const priceUSD = comingLater || (spin && !physicalCheckoutClosed)
    ? null
    : item.category === "companions"
      ? getCompanionUsdPrice(item)
      : pillowPrice ?? item.priceUSD ?? null;

  const abilityShort = getCompanionAbilityShort(item.id);
  const abilityNote = item.ability?.note ?? abilityShort ?? null;
  const personalityExperience =
    getPersonalityExperienceMeta(item);

  const isWhiteLegendDetail =
    item.category === "companions" && isWhiteLegendId(item.id);

  const titleAction = {
    disabled: !["plushie_bunny_white", "cursor_star_trail", "lantern_keychain"].includes(item.id),
    delayLongPress: 1100,
    onLongPress: () => {
      if (item.id === "cursor_star_trail" || item.id === "lantern_keychain") revealCursorTrace(item.id);
      if (item.id === "plushie_bunny_white") void readRabbitLabel();
    },
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.6)",
          alignItems: "center",
          justifyContent: "center",
          padding: spin ? 14 : 24,
        }}
      >
        <View
          style={{
            width: "100%",
            maxHeight: "94%",
            maxWidth: 420,
            borderRadius: 18,
            overflow: "hidden",
            borderWidth: isLegendaryDetail ? 2 : 1,
            borderColor: isLegendaryDetail
              ? legendaryPalette.primary
              : (tokens.border as any),
            backgroundColor: isLegendaryDetail
              ? legendaryPalette.dark
              : tokens.isDark
              ? "rgba(15,23,42,0.98)"
              : "rgba(255,255,255,0.98)",
            opacity: 1,
            shadowColor: isLegendaryDetail
              ? legendaryPalette.primary
              : "#000",
            shadowOpacity: isLegendaryDetail ? 0.68 : 0.18,
            shadowRadius: isLegendaryDetail ? 24 : 10,
            shadowOffset: { width: 0, height: 0 },
            elevation: isLegendaryDetail ? 12 : 4,
          }}
        >
          <LinearGradient
            colors={
              isLegendaryDetail
                ? [
                    legendaryPalette.dark,
                    "#111827",
                    legendaryPalette.dark,
                  ]
                : tokens.isDark
                ? ["#020617", "#020617"]
                : ["#EFF6FF", "#F9FAFB"]
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ padding: 16, flexShrink: 1 }}
          >
            {spin && (
              <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8, gap: 12 }}>
                <Pressable {...titleAction} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
                  <Text accessibilityRole="header" style={{ color: tokens.titleText, fontWeight: "900", fontSize: 19 }}>
                    {item.title}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose}
                  style={{ minWidth: 48, minHeight: 44, justifyContent: "center", alignItems: "center" }}>
                  <Text style={{ color: tokens.text, fontWeight: "800", fontSize: 15 }}>Close</Text>
                </Pressable>
              </View>
            )}
            <ScrollView keyboardShouldPersistTaps="handled">
              {isLegendaryDetail ? (
                <LegendaryBadge palette={legendaryPalette} />
              ) : locked || comingLater ? (
                <View style={{ marginBottom: 12 }}>
                  <ComingSoonPill text={comingLater ? COMING_SOON_PLUSHIE_LABEL : undefined} />
                </View>
              ) : null}

              {owned && !locked ? (
                <View
                  style={{
                    alignSelf: "center",
                    marginBottom: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: equipped ? "#FACC15" : "#22E5FF",
                    backgroundColor: equipped
                      ? "rgba(250,204,21,0.16)"
                      : "rgba(34,229,255,0.13)",
                  }}
                >
                  <Text
                    style={{
                      color: equipped ? "#FDE68A" : "#BFFBFF",
                      fontSize: 12,
                      fontWeight: "900",
                    }}
                  >
                    {equipped ? "EQUIPPED" : "OWNED"}
                  </Text>
                </View>
              ) : null}

              <ProductMedia spin={spin}>
              {imgSrc ? (
                <View
                  onLayout={(event) => {
                    const next = Math.round(event.nativeEvent.layout.width);
                    if (next > 0 && next !== galleryWidth) setGalleryWidth(next);
                  }}
                  style={{
                    width: "100%",
                    height: frames.length > 1 ? 228 : spin ? 276 : 240,
                    borderRadius: 14,
                    overflow: "hidden",
                    borderWidth: isLegendaryDetail ? 2 : spin ? 0 : 1,
                    borderColor: isLegendaryDetail
                      ? legendaryPalette.primary
                      : (tokens.border as any),
                    marginBottom: frames.length > 1 ? 8 : spin ? 0 : 12,
                    backgroundColor: spin ? "#f1f5f9" : isLegendaryDetail
                      ? legendaryPalette.dark
                      : isWhiteLegendDetail
                      ? "#000"
                      : tokens.isDark
                      ? "rgba(15,23,42,0.98)"
                      : "rgba(255,255,255,0.98)",
                  }}
                >
                  {frames.length > 1 && galleryWidth > 0 ? (
                    <ScrollView
                      ref={galleryRef}
                      key={`${item.id}-${activeCharacter}`}
                      horizontal
                      pagingEnabled
                      onContentSizeChange={() => galleryRef.current?.scrollTo({
                        x: galleryFrameRef.current * galleryWidth, animated: false,
                      })}
                      nestedScrollEnabled
                      showsHorizontalScrollIndicator={false}
                      onMomentumScrollEnd={(event) => {
                        const width = event.nativeEvent.layoutMeasurement.width;
                        if (width > 0) {
                          const index = Math.round(event.nativeEvent.contentOffset.x / width);
                          setGalleryFrame(Math.max(0, Math.min(index, frames.length - 1)));
                        }
                      }}
                    >
                      {frames.map((frame, index) => (
                        <Image
                          key={`${item.id}-${activeCharacter}-${index}`}
                          source={frame}
                          accessibilityLabel={
                            index === 0
                              ? `${activeCharacter} pillow illustration`
                              : `${activeCharacter} pillow on a bed`
                          }
                          style={{
                            width: galleryWidth,
                            height: 228,
                            opacity: comingLater ? 0.38 : 1,
                          }}
                          resizeMode="contain"
                        />
                      ))}
                    </ScrollView>
                  ) : (
                    <Image
                      key={
                        choices.length
                          ? `${item.id}-${activeCharacter}`
                          : item.id
                      }
                      source={imgSrc}
                      style={{
                        width: "100%",
                        height: "100%",
                        opacity: comingLater ? 0.38 : locked && !isLegendaryDetail ? 0.72 : 1,
                        transform: [
                          { scale: isLegendaryDetail ? 1.06 : 1 },
                        ],
                      }}
                      resizeMode="contain"
                    />
                  )}
                  {comingLater ? (
                    <View
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        top: 0,
                        bottom: 0,
                        backgroundColor: "rgba(100,116,139,0.62)",
                      }}
                    />
                  ) : null}
                  {comingLater ? <ComingLaterBadge /> : null}
                </View>
              ) : null}

              {frames.length > 1 ? (
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "center",
                    marginBottom: 8,
                    flexWrap: "wrap",
                    gap: 6,
                  }}
                >
                  {frames.map((_, index) => (
                    <Pressable
                      key={`${activeCharacter}-dot-${index}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: index === galleryFrame, disabled: false }}
                      accessibilityLabel={
                        index === 0
                          ? `${activeCharacter} pillow illustration`
                          : `${activeCharacter} pillow on a bed`
                      }
                      onPress={() => {
                        setGalleryFrame(index);
                        if (galleryWidth > 0) {
                          galleryRef.current?.scrollTo({ x: index * galleryWidth, animated: true });
                        }
                      }}
                      style={{
                        minHeight: 44,
                        minWidth: 76,
                        paddingHorizontal: 10,
                        justifyContent: "center",
                        borderRadius: 10,
                        backgroundColor: index === galleryFrame ? "#10213b" : "#dce7ef",
                      }}
                    >
                      <Text style={{
                        fontSize: 14, fontWeight: "700", textAlign: "center",
                        color: index === galleryFrame ? "#55ece2" : "#10213b",
                      }}>{index === 0 ? "Pillow" : "On a bed"}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {frames.length > 1 ? (
                <Text
                  style={{
                    color: spin ? "#10213b" : tokens.text as any,
                    fontSize: 11,
                    textAlign: "center",
                    marginBottom: 12,
                    opacity: 0.75,
                  }}
                >
                  Illustration, final product may vary
                </Text>
              ) : null}

              {hasAlt && (
                <Pressable
                  disabled={locked}
                  onPress={() => setShowAlt((v) => !v)}
                  style={({ pressed }) => ({
                    alignSelf: "center",
                    marginBottom: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 6,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: spin ? "#627187" : tokens.border as any,
                    opacity: locked ? 0.5 : 1,
                    backgroundColor: spin ? "#e2ebf2" : pressed
                      ? tokens.isDark
                        ? "rgba(148,163,184,0.3)"
                        : "rgba(148,163,184,0.2)"
                      : tokens.isDark
                      ? "rgba(15,23,42,0.9)"
                      : "rgba(255,255,255,0.9)",
                  })}
                >
                  <Text
                    style={{
                      color: spin ? "#10213b" : tokens.text as any,
                      fontSize: 12,
                      fontWeight: "800",
                    }}
                  >
                    {item.id === "tee_nova_glow" ? (showAlt ? "Show tee" : "Show glow detail") : "View " + (showAlt ? "front" : "back") + " art"}
                  </Text>
                </Pressable>
              )}
              </ProductMedia>

              {choices.length > 0 ? (
                <View style={{ marginBottom: 12 }}>
                  <Text
                    style={{
                      color: tokens.text as any,
                      fontSize: 12,
                      fontWeight: "800",
                      marginBottom: 6,
                      textAlign: "center",
                    }}
                  >
                    Character
                  </Text>
                  <SizeSelector
                    sizes={choices}
                    value={characterChoice || choices[0]}
                    onChange={(next: string) => onCharacterChoice?.(next)}
                  />
                </View>
              ) : null}

              {pillowSizes.length > 0 ? (
                <View style={{ marginBottom: 12 }}>
                  <Text
                    style={{
                      color: tokens.text as any,
                      fontSize: 12,
                      fontWeight: "800",
                      marginBottom: 6,
                      textAlign: "center",
                    }}
                  >
                    Size
                  </Text>
                  <SizeSelector
                    sizes={pillowSizes.map((row) => row.label)}
                    value={activePillowSize}
                    onChange={(next: string) => onPillowSize?.(next)}
                  />
                </View>
              ) : null}

              {item.id === "phone_case" ? (
                <PhoneModelField
                  value={isPhoneModel(characterChoice) ? characterChoice : null}
                  onChange={(model) => onCharacterChoice?.(model)}
                />
              ) : null}

              {spin?.sizePicker}
              {!spin && <Pressable {...titleAction}>
                <Text
                  style={{
                    color: isLegendaryDetail
                      ? legendaryPalette.accent
                      : (tokens.titleText as any),
                    fontSize: isLegendaryDetail ? 22 : 18,
                    fontWeight: "900",
                    marginBottom: 8,
                    textAlign: "center",
                    letterSpacing: isLegendaryDetail ? 0.8 : 0,
                    textShadowColor: isLegendaryDetail
                      ? legendaryPalette.primary
                      : "transparent",
                    textShadowRadius: isLegendaryDetail ? 12 : 0,
                  }}
                >
                  {item.title}
                </Text>
              </Pressable>}

              {rabbitHintReady &&
              !showWhiteRabbitTrace &&
              item.id === "plushie_bunny_white" ? (
                <Pressable accessibilityRole="button" onPress={() => void readRabbitLabel()}
                  style={{ minHeight: 44, alignSelf: "center", justifyContent: "center" }}>
                  <Text style={{ color: tokens.text, textDecorationLine: "underline" }}>Read the old inventory label</Text>
                </Pressable>
              ) : null}

              {item.id === "cursor_star_trail" && cursorTrace !== item.id ? (
                <Pressable accessibilityRole="button" onPress={() => revealCursorTrace(item.id)}
                  style={{ minHeight: 44, alignSelf: "center", justifyContent: "center" }}>
                  <Text style={{ color: tokens.text, textDecorationLine: "underline" }}>Inspect the pencil marks</Text>
                </Pressable>
              ) : null}

              {cursorTrace === item.id ? (
                <Text selectable style={{ color: tokens.text, textAlign: "center", marginBottom: 12 }}>
                  {item.id === "cursor_star_trail"
                    ? PENCIL_TRACE
                    : LANTERN_TRACE}
                </Text>
              ) : null}

              {showWhiteRabbitTrace &&
              item.id === "plushie_bunny_white" ? (
                <View
                  style={{
                    marginBottom: 12,
                    borderWidth: 1,
                    borderColor: "rgba(245,158,11,0.48)",
                    borderRadius: 10,
                    paddingHorizontal: 11,
                    paddingVertical: 10,
                    backgroundColor: tokens.isDark
                      ? "rgba(120,53,15,0.16)"
                      : "rgba(254,243,199,0.64)",
                  }}
                >
                  <Text
                    style={{
                      color: "#B45309",
                      fontSize: 10,
                      lineHeight: 15,
                      fontWeight: "900",
                      letterSpacing: 0.8,
                      fontFamily: Platform.select({
                        ios: "Menlo",
                        android: "monospace",
                        default: "monospace",
                      }),
                    }}
                  >
                    [N.V.]
                  </Text>
                  <Text
                    style={{
                      color: tokens.isDark
                        ? "#d6a447"
                        : "#7c5200",
                      fontSize: 12,
                      lineHeight: 18,
                      fontWeight: "700",
                      marginTop: 4,
                    }}
                  >
                    {RABBIT_LABEL}
                  </Text>
                </View>
              ) : null}

              {item.desc ? (
                <View style={{ marginBottom: 10 }}>
                  <Text
                    style={{
                      color: tokens.text as any,
                      fontSize: 14,
                      lineHeight: 20,
                      textAlign: "left",
                      opacity: locked ? 0.85 : 1,
                    }}
                  >
                    {item.id === "lantern_keychain"
                      ? "A glowing lantern keychain for your Nova collection."
                      : spin ? merchDescription(item) : item.desc}
                  </Text>
                </View>
              ) : null}

              {personalityExperience ? (
                <View
                  style={{
                    marginTop: 4,
                    marginBottom: 14,
                    borderRadius: 15,
                    borderWidth: 1,
                    borderColor: personalityExperience.accent,
                    backgroundColor: tokens.isDark
                      ? "rgba(2,6,23,0.72)"
                      : "rgba(248,250,252,0.92)",
                    padding: 13,
                  }}
                >
                  {personalityExperience.tagline ? (
                    <Text
                      style={{
                        color: personalityExperience.accent,
                        fontSize: 15,
                        lineHeight: 20,
                        fontWeight: "900",
                        marginBottom: 9,
                      }}
                    >
                      {personalityExperience.tagline}
                    </Text>
                  ) : null}

                  {personalityExperience.bullets.length ? (
                    <View style={{ gap: 7, marginBottom: 13 }}>
                      {personalityExperience.bullets.map(
                        (bullet) => (
                          <View
                            key={bullet}
                            style={{
                              flexDirection: "row",
                              alignItems: "flex-start",
                              gap: 8,
                            }}
                          >
                            <Text
                              style={{
                                color:
                                  personalityExperience.accent,
                                fontSize: 13,
                                fontWeight: "900",
                              }}
                            >
                              ✦
                            </Text>
                            <Text
                              style={{
                                flex: 1,
                                color: tokens.text as any,
                                fontSize: 12,
                                lineHeight: 17,
                                fontWeight: "700",
                              }}
                            >
                              {bullet}
                            </Text>
                          </View>
                        )
                      )}
                    </View>
                  ) : null}

                  {personalityExperience.previewQuestion &&
                  personalityExperience.previewAnswer ? (
                    <View
                      style={{
                        borderTopWidth: 1,
                        borderTopColor:
                          "rgba(148,163,184,0.28)",
                        paddingTop: 12,
                      }}
                    >
                      <Text
                        style={{
                          color: tokens.cardText as any,
                          fontSize: 10,
                          fontWeight: "900",
                          letterSpacing: 0.5,
                          textTransform: "uppercase",
                          marginBottom: 5,
                        }}
                      >
                        Experience preview
                      </Text>

                      <Text
                        style={{
                          color: tokens.text as any,
                          fontSize: 12,
                          lineHeight: 17,
                          fontWeight: "800",
                          marginBottom: 9,
                        }}
                      >
                        You: {personalityExperience.previewQuestion}
                      </Text>

                      <View
                        style={{
                          borderLeftWidth: 3,
                          borderLeftColor:
                            personalityExperience.accent,
                          borderRadius: 10,
                          backgroundColor: tokens.isDark
                            ? "rgba(255,255,255,0.04)"
                            : "rgba(15,23,42,0.04)",
                          padding: 10,
                        }}
                      >
                        <Text
                          selectable
                          style={{
                            color: tokens.text as any,
                            fontSize: 12,
                            lineHeight: 18,
                          }}
                        >
                          {
                            personalityExperience.previewAnswer
                          }
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {abilityNote ? (
                isLegendaryDetail ? (
                  <LinearGradient
                    colors={[
                      `${legendaryPalette.primary}33`,
                      `${legendaryPalette.secondary}22`,
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: legendaryPalette.primary,
                      padding: 12,
                      marginBottom: 12,
                    }}
                  >
                    <Text
                      style={{
                        color: legendaryPalette.secondary,
                        fontSize: 10,
                        fontWeight: "900",
                        letterSpacing: 1.2,
                        marginBottom: 5,
                      }}
                    >
                      LEGENDARY ABILITY
                    </Text>
                    <Text
                      style={{
                        color: legendaryPalette.accent,
                        fontSize: 14,
                        lineHeight: 20,
                        fontWeight: "800",
                      }}
                    >
                      {abilityNote}
                    </Text>
                  </LinearGradient>
                ) : (
                  <Text
                    style={{
                      color: tokens.text as any,
                      fontSize: 13,
                      lineHeight: 18,
                      marginBottom: 10,
                      fontStyle: "italic",
                      opacity: locked ? 0.85 : 1,
                    }}
                  >
                    Ability: {abilityNote}
                  </Text>
                )
              ) : null}

              {(priceCoins || priceUSD) && !locked && !owned && !comingLater ? (
                <View
                  style={{
                    marginTop: 8,
                    marginBottom: 16,
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  {priceCoins ? (
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: tokens.border as any,
                      }}
                    >
                      <Text
                        style={{
                          color: tokens.text as any,
                          fontWeight: "800",
                          fontSize: 13,
                        }}
                      >
                        {(priceCoins as number).toLocaleString()} coins
                      </Text>
                    </View>
                  ) : null}

                  {priceUSD ? (
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: tokens.border as any,
                      }}
                    >
                      <Text
                        style={{
                          color: tokens.text as any,
                          fontWeight: "800",
                          fontSize: 13,
                        }}
                      >
                        ${priceUSD.toFixed(2)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {physicalCheckoutClosed && !comingLater ? (
                <Text
                  accessibilityRole="text"
                  style={{
                    color: tokens.text as any,
                    fontSize: 13,
                    fontWeight: "800",
                    textAlign: "center",
                    marginBottom: 12,
                  }}
                >
                  Checkout unavailable
                </Text>
              ) : null}

              {spin ? spin.checkout : <View
                style={{
                  flexDirection: "row",
                  justifyContent: "center",
                  marginTop: 8,
                  columnGap: 10,
                }}
              >
                {onPrimaryAction && primaryLabel && !locked && !comingLater ? (
                  <Pressable
                    onPress={onPrimaryAction}
                    style={({ pressed }) => ({
                      paddingHorizontal: 18,
                      paddingVertical: 10,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: tokens.border as any,
                      backgroundColor: pressed
                        ? tokens.isDark
                          ? "rgba(56,189,248,0.35)"
                          : "rgba(59,130,246,0.25)"
                        : tokens.isDark
                        ? "rgba(56,189,248,0.25)"
                        : "rgba(59,130,246,0.18)",
                    })}
                  >
                    <Text
                      style={{
                        color: tokens.text as any,
                        fontWeight: "800",
                        fontSize: 14,
                      }}
                    >
                      {primaryLabel}
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={onClose}
                  style={({ pressed }) => ({
                    paddingHorizontal: 18,
                    paddingVertical: 10,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: tokens.border as any,
                    backgroundColor: pressed
                      ? tokens.isDark
                        ? "rgba(148,163,184,0.25)"
                        : "rgba(148,163,184,0.16)"
                      : tokens.isDark
                      ? "rgba(15,23,42,0.9)"
                      : "rgba(255,255,255,0.9)",
                  })}
                >
                  <Text
                    style={{
                      color: tokens.text as any,
                      fontWeight: "800",
                      fontSize: 14,
                    }}
                  >
                    Close
                  </Text>
                </Pressable>
              </View>}
            </ScrollView>
          </LinearGradient>
        </View>
      </View>
    </Modal>
  );
}

function CompanionEffectOverlay({
  type,
  effectKey,
}: {
  type: CompanionEffectType;
  effectKey: number;
}) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!type) return;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 1400,
      useNativeDriver: false,
    }).start();
  }, [type, effectKey, anim]);

  if (!type) return null;

  if (type === "shield") {
    const rings = [0, 1, 2];
    return (
      <>
        {rings.map((idx) => {
          const baseSize = 110 + idx * 26;
          const scale = anim.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1.35],
          });
          const opacity = anim.interpolate({
            inputRange: [0, 0.4, 1],
            outputRange: [0, 0.8 - idx * 0.2, 0],
          });

          return (
            <Animated.View
              key={`shield-${idx}-${effectKey}`}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: baseSize,
                height: baseSize,
                marginLeft: -baseSize / 2,
                marginTop: -baseSize / 2,
                borderRadius: baseSize / 2,
                borderWidth: 2,
                borderColor: `rgba(96,165,250,${0.7 - idx * 0.2})`,
                opacity,
                transform: [{ scale }],
              }}
            />
          );
        })}
      </>
    );
  }

  if (
    type === "legend_fire" ||
    type === "legend_lightning" ||
    type === "legend_bubbles" ||
    type === "legend_sparkles" ||
    type === "legend_spiral"
  ) {
    if (type === "legend_fire") {
      const tongues = [0, 1, 2, 3, 4, 5, 6];
      const embers = [0, 1, 2, 3];

      return (
        <>
          {tongues.map((idx) => {
            const baseHeight = 50 + idx * 4;
            const baseWidth = 12 + (idx % 3) * 2;
            const offsetX = (idx - tongues.length / 2) * 6;

            const translateY = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [8, -baseHeight - 16],
            });

            const scaleY = anim.interpolate({
              inputRange: [0, 0.4, 0.8, 1],
              outputRange: [0.4, 1.2, 0.9, 0.5],
            });

            const opacity = anim.interpolate({
              inputRange: [0, 0.3, 0.8, 1],
              outputRange: [0, 1, 0.8, 0],
            });

            return (
              <Animated.View
                key={`lf-tongue-${idx}-${effectKey}`}
                style={{
                  position: "absolute",
                  bottom: 2,
                  left: "50%",
                  width: baseWidth,
                  height: baseHeight,
                  marginLeft: -baseWidth / 2 + offsetX,
                  borderRadius: baseWidth,
                  opacity,
                  transform: [{ translateY }, { scaleY }],
                  backgroundColor: "rgba(239,68,68,0.9)",
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    position: "absolute",
                    bottom: 0,
                    left: 2,
                    right: 2,
                    top: baseHeight * 0.25,
                    borderRadius: baseWidth,
                    backgroundColor: "rgba(252,211,77,0.95)",
                  }}
                />
              </Animated.View>
            );
          })}

          {embers.map((idx) => {
            const size = 6 + (idx % 2) * 2;
            const baseRadius = 40 + idx * 8;
            const angle = (idx / embers.length) * Math.PI * 2;

            const translateX = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0, Math.cos(angle) * baseRadius],
            });
            const translateY = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -Math.sin(angle) * baseRadius - 30],
            });
            const opacity = anim.interpolate({
              inputRange: [0, 0.2, 1],
              outputRange: [0, 1, 0],
            });

            return (
              <Animated.View
                key={`lf-ember-${idx}-${effectKey}`}
                style={{
                  position: "absolute",
                  left: "50%",
                  bottom: 40,
                  width: size,
                  height: size,
                  marginLeft: -size / 2,
                  borderRadius: size / 2,
                  backgroundColor: "rgba(252,211,77,0.95)",
                  opacity,
                  transform: [{ translateX }, { translateY }],
                }}
              />
            );
          })}
        </>
      );
    }

    if (type === "legend_lightning") {
      const bolts = [0, 1];

      const glowOpacity = anim.interpolate({
        inputRange: [0, 0.3, 0.6, 1],
        outputRange: [0, 0.7, 0.2, 0],
      });

      return (
        <>
          <Animated.View
            style={{
              position: "absolute",
              left: "50%",
              bottom: 10,
              width: 120,
              height: 120,
              marginLeft: -60,
              borderRadius: 60,
              backgroundColor: "rgba(250,250,210,0.35)",
              opacity: glowOpacity,
              transform: [
                {
                  scale: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.6, 1.1],
                  }),
                },
              ],
            }}
          />

          {bolts.map((idx) => {
            const baseX = idx === 0 ? -8 : 10;
            const baseHeight = 90;
            const translateY = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [-10, -100],
            });
            const opacity = anim.interpolate({
              inputRange: [0, 0.25, 0.6, 1],
              outputRange: [0, 1, 0.8, 0],
            });

            return (
              <Animated.View
                key={`ll-bolt-${idx}-${effectKey}`}
                style={{
                  position: "absolute",
                  left: "50%",
                  bottom: 10,
                  marginLeft: baseX,
                  opacity,
                  transform: [{ translateY }],
                }}
              >
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: 6,
                    height: baseHeight * 0.35,
                    borderRadius: 4,
                    backgroundColor: "rgba(250,250,210,1)",
                    transform: [{ rotate: idx === 0 ? "-18deg" : "10deg" }],
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    left: -6,
                    top: baseHeight * 0.3,
                    width: 7,
                    height: baseHeight * 0.32,
                    borderRadius: 4,
                    backgroundColor: "rgba(253,224,71,0.95)",
                    transform: [{ rotate: idx === 0 ? "28deg" : "-22deg" }],
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    left: -2,
                    top: baseHeight * 0.55,
                    width: 5,
                    height: baseHeight * 0.28,
                    borderRadius: 4,
                    backgroundColor: "rgba(234,179,8,0.95)",
                    transform: [{ rotate: idx === 0 ? "-26deg" : "18deg" }],
                  }}
                />
              </Animated.View>
            );
          })}
        </>
      );
    }

    if (type === "legend_bubbles") {
      const bubbles = [0, 1, 2, 3, 4, 5];
      return (
        <>
          {bubbles.map((idx) => {
            const size = 12 + (idx % 3) * 6;
            const offsetX = (idx - 2.5) * 10;
            const translateY = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [4, -110 - idx * 6],
            });
            const opacity = anim.interpolate({
              inputRange: [0, 0.3, 1],
              outputRange: [0, 0.9, 0],
            });

            return (
              <Animated.View
                key={`lb-${idx}-${effectKey}`}
                style={{
                  bottom: 10,
                  left: "50%",
                  width: size,
                  height: size,
                  marginLeft: offsetX - size / 2,
                  position: "absolute",
                  borderRadius: size / 2,
                  borderWidth: 1,
                  borderColor: "rgba(191,219,254,0.9)",
                  backgroundColor: "rgba(59,130,246,0.20)",
                  opacity,
                  transform: [{ translateY }],
                }}
              />
            );
          })}
        </>
      );
    }

    if (type === "legend_sparkles") {
      const sparks = [0, 1, 2, 3, 4, 5];
      return (
        <>
          {sparks.map((idx) => {
            const size = 14 + (idx % 2) * 4;
            const radius = 32 + idx * 4;
            const angle = (idx / sparks.length) * Math.PI * 2;

            const translateX = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0, Math.cos(angle) * radius],
            });
            const translateY = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -Math.sin(angle) * radius],
            });
            const scale = anim.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [0.4, 1.1, 0.4],
            });
            const opacity = anim.interpolate({
              inputRange: [0, 0.3, 1],
              outputRange: [0, 1, 0],
            });

            return (
              <Animated.View
                key={`ls-${idx}-${effectKey}`}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: size,
                  height: size,
                  marginLeft: -size / 2,
                  marginTop: -size / 2,
                  opacity,
                  backgroundColor: "rgba(251,191,36,0.95)",
                  transform: [
                    { translateX },
                    { translateY },
                    { rotate: "45deg" },
                    { scale },
                  ],
                  borderRadius: 4,
                }}
              />
            );
          })}
        </>
      );
    }

    if (type === "legend_spiral") {
      const rings = [0, 1, 2, 3];
      return (
        <>
          {rings.map((idx) => {
            const baseSize = 80 + idx * 16;
            const rotation = anim.interpolate({
              inputRange: [0, 1],
              outputRange: ["0deg", `${40 + idx * 10}deg`],
            });
            const opacity = anim.interpolate({
              inputRange: [0, 0.3, 1],
              outputRange: [0, 0.85 - idx * 0.15, 0],
            });

            return (
              <Animated.View
                key={`lspr-${idx}-${effectKey}`}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: baseSize,
                  height: baseSize,
                  marginLeft: -baseSize / 2,
                  marginTop: -baseSize / 2,
                  borderRadius: baseSize / 2,
                  borderWidth: 2,
                  borderColor: `rgba(129,140,248,${0.9 - idx * 0.18})`,
                  opacity,
                  transform: [{ rotate: rotation }],
                }}
              />
            );
          })}
        </>
      );
    }
  }

  const icons =
    type === "party_confetti"
      ? ["🎉", "🎊", "🎉", "🎊", "🎉", "🎊"]
      : type === "party_streamers"
      ? ["🎊", "🎉", "🎊", "🎉", "🎊", "🎉"]
      : type === "hearts"
      ? ["💜", "🩷", "❤️", "💙", "💜", "🩵"]
      : type === "stardust"
      ? ["✨", "✧", "⋆", "✦", "✨", "⋆"]
      : type === "sparkles"
      ? ["✨", "💫", "✨", "💫", "✨", "💫"]
      : type === "balloons"
      ? ["🎈", "🎈", "🎉", "🎈", "🎈", "🎉"]
      : type === "moons"
      ? ["🌙", "🌘", "🌖", "🌙", "⭐", "🌙"]
      : type === "orbs"
      ? ["💫", "🟣", "🔮", "💫", "🔮", "🟣"]
      : type === "books"
      ? ["📚", "📖", "📘", "📙", "📗", "📕"]
      : type === "fire"
      ? ["🔥", "🔥", "🔥", "✨", "🔥", "🔥"]
      : ["⭐", "🌟", "⭐", "✦", "✧", "⭐"];

  return (
    <>
      {icons.map((icon, index) => {
        const offsetX = (index - icons.length / 2) * 14;

        const translateY = anim.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -110 - index * 10],
        });

        const opacity = anim.interpolate({
          inputRange: [0, 0.3, 1],
          outputRange: [0, 1, 0],
        });
        const translateX = anim.interpolate({
          inputRange: [0, 1],
          outputRange: [0, offsetX],
        });

        const fontSize = type === "books" ? 22 : type === "fire" ? 28 : 26;

        return (
          <Animated.Text
            key={`${type}-${index}-${effectKey}`}
            style={{
              position: "absolute",
              bottom: 4,
              fontSize,
              transform: [{ translateY }, { translateX }],
              opacity,
            }}
          >
            {icon}
          </Animated.Text>
        );
      })}
    </>
  );
}

/* --------------------------------- Screen -------------------------------- */
export default function Shop() {
  const { session, ready } = useUser();
  if (!ready) return <ActivityIndicator accessibilityLabel="Loading Shop" />;
  return <ShopCatalog key={session?.user.id ?? "guest"} />;
}

function ShopCatalog() {
  const { coins, refreshCoins } = useCoins();
  const redeeming = useRef(false);
  const { tokens, setThemeById, themeId } = useTheme();
  const { cursorId, setCursorById } = useCursor();
  const {
    user: currentUser,
    session,
    supabaseUserId,
    setAskPersonality,
    setAskMemoryConfig,
  } = useUser() as any;
  const isAuthenticated =
    !!supabaseUserId &&
    session?.user?.id === supabaseUserId && !session.user.is_anonymous;

  const { purchases, isOwned, grant, reload } = usePurchases();
  const { deal: dailyDeal } = useDailyDeal();
  const {
    activeCompanionId: equippedCompanionId,
    ownedCompanions: ownedCompanionIds,
    equipCompanion,
    clearCompanion,
  } = useCompanion();

    const {
    privacy: aiPrivacy,
    plan: currentAiPlan,
    subscriptionStatus:
      currentAiSubscriptionStatus,
    refresh: refreshAiPlan,
  } = useAiPlan();

  useEffect(() => {
    if (Platform.OS === "android") {
      try {
        if ((UIManager as any)?.setLayoutAnimationEnabledExperimental) {
          (UIManager as any).setLayoutAnimationEnabledExperimental(true);
        }
      } catch {}
    }
  }, []);

  const isOwnedAny = useMemo(() => makeIsOwnedAny(isOwned), [isOwned, purchases]);
  const grantAny = useMemo(() => makeGrantAny(grant), [grant]);

  const dailyDealItem = useMemo(
    () => dailyDeal ? catalog.find(item => item.id === dailyDeal.itemId) || null : null,
    [dailyDeal]
  );
  const dailyDealOwned = !!dailyDealItem && isOwnedAny(dailyDealItem.id);

  const ownsLegacyCursorSet =
    isOwnedAny("cursor_glow") &&
    isOwnedAny("cursor_orb") &&
    isOwnedAny("cursor_star_trail");

  const [need, setNeed] = useState<number>(0);
  const [showInsufficient, setShowInsufficient] = useState(false);
  const [pendingMerch, setPendingMerch] = useState<MerchSelection | null>(null);
  const [merchCheckoutEnabled, setMerchCheckoutEnabled] = useState<boolean | null>(null);
  const [addressSubmitting, setAddressSubmitting] = useState(false);
  const requestingMerch = useRef(false);
  const merchOwner = isAuthenticated && session.user.id === supabaseUserId ? String(supabaseUserId) : "";
  const merchOwnerRef = useRef(merchOwner);
  merchOwnerRef.current = merchOwner;
  useEffect(() => { setPendingMerch(null); }, [merchOwner]);
  useEffect(() => {
    let live = true;
    merchAppCheckoutEnabled().then((enabled) => {
      if (live) setMerchCheckoutEnabled(enabled);
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  const { alert: alertMerch, feedback: merchFeedback } = useAuthAlert();

  const [detailItem, setDetailItem] = useState<any | null>(null);

  const scrollRef = useRef<SectionList<ShopCatalogRowModel> | null>(null);
  const sizeCtl = useSelectedSizes();
  const sizeMap = useRef(sizeCtl.map);
  sizeMap.current = sizeCtl.map;
  const { width: shopWidth } = useWindowDimensions();
  const shopApiRef = useRef({
    renderCatalog: (() => null) as any,
    renderCompanion: (() => null) as any,
    renderBlock: (() => null) as any,
    tokens: null as any,
    onOpenDetail: ((_item: any) => {}) as (item: any) => void,
  });
  const sectionIndexRef = useRef<Record<string, number>>({});

  const themePulse = useRef(new Animated.Value(0)).current;
  const cursorPulse = useRef(new Animated.Value(0)).current;

  const coinsRef = useRef<number>(coins ?? 0);

  const [stripActiveId, setStripActiveId] = useState<string | null>(null);
  const companionAnim = useRef(new Animated.Value(0)).current;
  const companionScale = companionAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.12],
  });

  const [floatingCompanion, setFloatingCompanion] = useState<any | null>(null);
  const windowDims = Dimensions.get("window");
  const FLOAT_SIZE = 80;

  const floatBasePos = useRef({
    x: windowDims.width - FLOAT_SIZE - 16,
    y: windowDims.height - FLOAT_SIZE - 160,
  });

  const [floatPos, setFloatPos] = useState({
    x: floatBasePos.current.x,
    y: floatBasePos.current.y,
  });

  const floatScale = useRef(new Animated.Value(1)).current;
  const floatHop = useRef(new Animated.Value(0)).current;
  const floatShake = useRef(new Animated.Value(0)).current;
  const floatRotate = useRef(new Animated.Value(0)).current;

  const floatRotation = floatRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const shakeX = floatShake.interpolate({
    inputRange: [-1, 1],
    outputRange: [-6, 6],
  });

  const clickModeRef = useRef(0);

  const [activeEffect, setActiveEffect] = useState<CompanionEffectType>(null);
  const [effectKey, setEffectKey] = useState(0);
  const [shopCue, setShopCue] = useState<{
    kind: PresenceMotion;
    token: number;
  }>({ kind: "idle", token: 0 });

  const pinchDistanceRef = useRef<number | null>(null);
  const pinchBaseScaleRef = useRef<number>(1);
  const pinchScaleRef = useRef<number>(1);
  const MIN_FLOAT_SCALE = 0.7;
  const MAX_FLOAT_SCALE = 1.6;

  const [unverifiedOwner, setUnverifiedOwner] = useState<string | null>(null);
  const pendingIapProductIdRef = useRef<string | null>(null);
  const iapPurchaseOwnerIdRef = useRef<string | null>(null);
  const storeSession = useRef<ReturnType<typeof createStoreSession> | null>(null);
  const iapPurchaseInFlightRef = useRef(false);
  const iapPurchaseStartedAtRef = useRef<number | null>(null);
  const purchaseResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [restoringIapPurchases, setRestoringIapPurchases] = useState(false);
  const [
    aiSubscriptionProductsById,
    setAiSubscriptionProductsById,
  ] = useState<Record<string, any>>({});
  const [
    pendingAiSubscriptionProductId,
    setPendingAiSubscriptionProductId,
  ] = useState<string | null>(null);
  const aiSubscriptionProcessingIdsRef =
    useRef<Set<string>>(new Set());
  const aiSubscriptionCompletedIdsRef =
    useRef<Set<string>>(new Set());
  const [oneTimeIapEnabled, setOneTimeIapEnabled] = useState(false);
  const oneTimeIapEnabledRef = useRef(false);
  const oneTimeProcessingIdsRef = useRef<Set<string>>(new Set());
  const oneTimeRefusedIdsRef = useRef<Set<string>>(new Set());
  const oneTimeRevokedAlertIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    oneTimeIapEnabledRef.current = false;
    setOneTimeIapEnabled(false);
    void fetchOneTimePurchasesEnabled().then((enabled) => {
      if (cancelled) return;
      oneTimeIapEnabledRef.current = enabled;
      setOneTimeIapEnabled(enabled);
    });
    oneTimeRevokedAlertIdsRef.current = new Set();
    if (supabaseUserId) {
      const userId = String(supabaseUserId);
      void loadRevokedPurchaseAlerts(userId).then((ids) => {
        if (cancelled) return;
        oneTimeRevokedAlertIdsRef.current = mergeRevokedPurchaseAlerts(
          oneTimeRevokedAlertIdsRef.current,
          ids
        );
      }).catch((error) => {
        console.warn("[IAP] refunded purchase alerts could not load", error);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [supabaseUserId]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4,
      onPanResponderTerminationRequest: () => true,
      onShouldBlockNativeResponder: () => false,
      onPanResponderGrant: (evt) => {
        const touches = (evt.nativeEvent as any).touches || [];
        if (touches.length === 2) {
          const [t1, t2] = touches;
          const dx = t2.pageX - t1.pageX;
          const dy = t2.pageY - t1.pageY;
          const dist = Math.sqrt(dx * dx + dy * dy);
          pinchDistanceRef.current = dist;
          pinchBaseScaleRef.current = pinchScaleRef.current;
        } else {
          pinchDistanceRef.current = null;
        }
      },
      onPanResponderMove: (evt, gesture) => {
        const touches = (evt.nativeEvent as any).touches || [];

        if (touches.length === 2) {
          const [t1, t2] = touches;
          const dx = t2.pageX - t1.pageX;
          const dy = t2.pageY - t1.pageY;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (!pinchDistanceRef.current) {
            pinchDistanceRef.current = dist;
            pinchBaseScaleRef.current = pinchScaleRef.current;
            return;
          }

          const rawRatio = dist / pinchDistanceRef.current;
          let nextScale = pinchBaseScaleRef.current * rawRatio;
          nextScale = Math.max(
            MIN_FLOAT_SCALE,
            Math.min(MAX_FLOAT_SCALE, nextScale)
          );

          pinchScaleRef.current = nextScale;
          floatScale.setValue(nextScale);
        } else if (touches.length === 1) {
          const newX = floatBasePos.current.x + gesture.dx;
          const newY = floatBasePos.current.y + gesture.dy;
          setFloatPos({ x: newX, y: newY });
        }
      },
      onPanResponderRelease: (_evt, gesture) => {
        const minX = 8;
        const maxX = windowDims.width - FLOAT_SIZE - 8;
        const minY = 60;
        const maxY = windowDims.height - FLOAT_SIZE - 40;

        let newX = floatBasePos.current.x + gesture.dx;
        let newY = floatBasePos.current.y + gesture.dy;

        newX = Math.min(Math.max(newX, minX), maxX);
        newY = Math.min(Math.max(newY, minY), maxY);

        floatBasePos.current = { x: newX, y: newY };
        setFloatPos({ x: newX, y: newY });
      },
    })
  ).current;

  useEffect(() => {
    coinsRef.current = coins ?? 0;
  }, [coins]);

  const runPulse = (which: "themes" | "cursors") => {
    const anim = which === "themes" ? themePulse : cursorPulse;
    anim.setValue(0);
    Animated.sequence([
      Animated.timing(anim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: false,
      }),
      Animated.timing(anim, {
        toValue: 0,
        duration: 350,
        useNativeDriver: false,
      }),
      Animated.timing(anim, {
        toValue: 1,
        duration: 160,
        useNativeDriver: false,
      }),
      Animated.timing(anim, {
        toValue: 0,
        duration: 420,
        useNativeDriver: false,
      }),
    ]).start();
  };

  const scrollToSection = (sectionKey: string, meta?: { section?: "themes" | "cursors" }) => {
    const sectionIndex = sectionIndexRef.current[sectionKey] ?? 0;
    track("shop_scroll_to_section", { section: sectionKey, ...meta });
    scrollRef.current?.scrollToLocation({
      sectionIndex,
      itemIndex: 0,
      animated: true,
      viewOffset: 12,
    });
    if (meta?.section) runPulse(meta.section);
  };

  const scrollTo = (y: number, meta?: { section?: "themes" | "cursors" }) => {
    if (meta?.section === "themes") return scrollToSection("theme", meta);
    if (meta?.section === "cursors") return scrollToSection("cursor", meta);
    track("shop_scroll_to_section", { y, ...meta });
    scrollToSection("theme", meta);
  };

  const scrollToCoinPacks = () => {
    scrollToSection("coin_pack");
  };

  useEffect(() => {
    const mountTs = Date.now();
    track("shop_view", { ts: mountTs });
    return () => {
      const durMs = Date.now() - mountTs;
      track("shop_unview", { duration_ms: durMs });
    };
  }, []);

  useEffect(() => {
    track("shop_state_hydrated", {
      coins: coinsRef.current ?? coins ?? 0,
      purchases_count: Object.keys(purchases || {}).length,
      cursor: cursorId,
      theme: themeId,
    });
  }, []);

  const getPurchaseProductId = (purchase: any): string =>
    String(purchase?.productId || purchase?.id || "").trim();

  const clearIapPurchasePendingState = () => {
    iapPurchaseInFlightRef.current = false;
    iapPurchaseStartedAtRef.current = null;
    pendingIapProductIdRef.current = null;
    iapPurchaseOwnerIdRef.current = null;
    setPendingAiSubscriptionProductId(null);

    if (purchaseResetTimerRef.current) {
      clearTimeout(purchaseResetTimerRef.current);
      purchaseResetTimerRef.current = null;
    }
  };

  const processCompletedAiSubscriptionPurchase =
    async (
      purchase: any,
      options?: {
        restored?: boolean;
      }
    ) => {
      if (STAGING_CHECKOUT_CLOSED) return false;
      const restored =
        options?.restored === true;

      const productId =
        getNovaAiPurchaseProductId(
          purchase
        ) ||
        pendingIapProductIdRef.current ||
        "";

      if (
        !isNovaAiSubscriptionProductId(
          productId
        )
      ) {
        return false;
      }

      const transactionId =
        getNovaAiPurchaseTransactionId(
          purchase
        );

      const expectedOwnerId =
        iapPurchaseOwnerIdRef.current ||
        supabaseUserId ||
        null;

      if (
        !supabaseUserId ||
        (
          expectedOwnerId &&
          expectedOwnerId !==
            supabaseUserId
        )
      ) {
        console.warn(
          "[AI IAP] refusing subscription without matching Nova account",
          {
            expectedOwnerId,
            currentOwnerId:
              supabaseUserId ?? null,
            productId,
          }
        );

        if (!restored) {
          Alert.alert(
            "Sign in required",
            "Sign in to the Nova account that started this subscription, then restore Apple purchases."
          );
        }

        clearIapPurchasePendingState();
        return false;
      }

      if (
        !restored &&
        transactionId
      ) {
        if (
          aiSubscriptionProcessingIdsRef.current.has(
            transactionId
          ) ||
          aiSubscriptionCompletedIdsRef.current.has(
            transactionId
          )
        ) {
          console.log(
            "[AI IAP] duplicate subscription delivery ignored",
            { transactionId, productId }
          );

          if (
            aiSubscriptionCompletedIdsRef.current.has(
              transactionId
            ) &&
            pendingIapProductIdRef.current ===
              productId
          ) {
            clearIapPurchasePendingState();
          }

          return true;
        }

        aiSubscriptionProcessingIdsRef.current.add(
          transactionId
        );
      }

      try {
        const verification =
          await verifyNovaAiSubscriptionOnServer({
            purchase,
            expectedProductId:
              productId,
          });

        await refreshAiPlan();

        /*
         * Apple is finished ONLY after our Flask backend has
         * verified and persisted the entitlement.
         */
        try {
          await getStoreKit().finishTransaction({
            purchase,
            isConsumable: false,
          });
        } catch (finishError) {
          /*
           * A restored StoreKit 2 entitlement may already be finished.
           * The backend entitlement is already verified and saved, so a
           * harmless second-finish failure must not undo the restore.
           */
          console.warn(
            "[AI IAP] finishTransaction warning",
            finishError
          );
        }

        if (transactionId) {
          aiSubscriptionCompletedIdsRef.current.add(
            transactionId
          );
        }

        console.log(
          "[AI IAP] verified and entitlement refreshed",
          {
            productId,
            planId:
              verification?.plan_id,
            restored,
          }
        );

        if (!restored) {
          const label = String(
            verification?.purchased_plan_id ||
              verification?.plan_id ||
              "Nova AI"
          );

          Alert.alert(
            "Nova AI updated ✨",
            `${label.charAt(0).toUpperCase()}${label.slice(1)} is now connected to your Nova account.`
          );
        }

        clearIapPurchasePendingState();
        return true;
      } catch (error: any) {
        console.warn(
          "[AI IAP] verification failed",
          error
        );

        /*
         * Never finish an unverified StoreKit transaction.
         * Apple can redeliver the unfinished purchase later.
         */
        if (!restored) {
          const stillProcessing =
            error?.code ===
            "APPLE_VERIFICATION_PENDING";

          Alert.alert(
            stillProcessing
              ? "Purchase still processing"
              : "Subscription verification",
            stillProcessing
              ? "Apple completed the purchase, but Nova is still waiting for confirmation. You do not need to purchase it again. Your plan will update automatically when Apple verification becomes available."
              : error?.message ||
                  "Apple completed the purchase, but Nova could not verify the subscription yet."
          );
        }

        clearIapPurchasePendingState();
        return false;
      } finally {
        if (transactionId) {
          aiSubscriptionProcessingIdsRef.current.delete(
            transactionId
          );
        }

        /*
         * Whether verification succeeds, fails, or times out,
         * never leave the selected plan button locked.
         */
        if (
          !restored &&
          pendingIapProductIdRef.current ===
            productId
        ) {
          clearIapPurchasePendingState();
        }
      }
    };

  async function processCompletedOneTimePurchase(
    purchase: any,
    options?: { restored?: boolean }
  ) {
    if (STAGING_CHECKOUT_CLOSED) return false;
    const restored = options?.restored === true;
    const productId = getPurchaseProductId(purchase);
    if (!isOneTimeAppleProductId(productId)) return false;

    if (!oneTimeIapEnabledRef.current) {
      const enabled = await fetchOneTimePurchasesEnabled();
      oneTimeIapEnabledRef.current = enabled;
      setOneTimeIapEnabled(enabled);
      if (!enabled) return false;
    }

    const transactionId = getNovaAiPurchaseTransactionId(purchase);
    const expectedOwnerId =
      iapPurchaseOwnerIdRef.current || supabaseUserId || null;
    if (
      !supabaseUserId ||
      (expectedOwnerId && expectedOwnerId !== supabaseUserId)
    ) {
      if (!restored) {
        Alert.alert(
          "Sign in required",
          "Sign in to the Nova account that started this purchase, then restore Apple purchases."
        );
      }
      clearIapPurchasePendingState();
      return false;
    }

    if (transactionId) {
      if (oneTimeProcessingIdsRef.current.has(transactionId)) {
        return false;
      }
      oneTimeProcessingIdsRef.current.add(transactionId);
    }

    try {
      const verification = await verifyOneTimeApplePurchaseOnServer({
        purchase,
        expectedProductId: productId,
        restore: restored && !isConsumableOneTimeProduct(productId),
      });
      await Promise.all([refreshCoins(), reload()]);
      try {
        await getStoreKit().finishTransaction({
          purchase,
          isConsumable: isConsumableOneTimeProduct(productId),
        });
      } catch (finishError) {
        console.warn("[IAP] one-time finishTransaction warning", finishError);
      }
      if (!restored) {
        const coins = Number(verification?.coins || 0);
        const debtPaid = Number(verification?.debt_paid || 0);
        const debtNote = coinCreditNote(coins, debtPaid);
        const message = verification?.already_granted
          ? "This Apple purchase is already on your Nova account."
          : debtNote
            ? debtNote
            : coins > 0
              ? `${coins.toLocaleString()} Nova Coins were added to your account.`
              : "This item is now on your Nova account.";
        Alert.alert(
          verification?.already_granted ? "Already purchased" : "Purchase complete",
          message
        );
      }
      clearIapPurchasePendingState();
      return true;
    } catch (error: any) {
      console.warn("[IAP] one-time verification failed", error);
      if (error?.revoked) {
        const seen =
          !!transactionId &&
          oneTimeRevokedAlertIdsRef.current.has(transactionId);
        if (transactionId && supabaseUserId) {
          void rememberRevokedPurchaseAlert(
            String(supabaseUserId),
            transactionId,
            oneTimeRevokedAlertIdsRef.current
          ).catch((error) => {
            console.warn("[IAP] refunded purchase alert could not be saved", error);
          });
        }
        if (!restored && !seen) {
          Alert.alert(
            "Purchase refunded",
            error?.message ||
              "Apple refunded this purchase, so it is not on your Nova account. If Apple reverses the refund, restore purchases to add it back."
          );
        }
        clearIapPurchasePendingState();
        return false;
      }
      if (error?.permanent) {
        const seen =
          !!transactionId &&
          oneTimeRefusedIdsRef.current.has(transactionId);
        if (transactionId) oneTimeRefusedIdsRef.current.add(transactionId);
        if (!restored && !seen) {
          Alert.alert(
            "Purchase verification",
            error?.message ||
              "Nova cannot grant this Apple purchase."
          );
        }
        try {
          await getStoreKit().finishTransaction({
            purchase,
            isConsumable: isConsumableOneTimeProduct(productId),
          });
        } catch (finishError) {
          console.warn("[IAP] one-time finishTransaction warning", finishError);
        }
      } else if (!restored) {
        Alert.alert(
          "Purchase verification",
          error?.message ||
            "Apple completed the purchase, but Nova could not verify it yet. You do not need to buy it again."
        );
      }
      clearIapPurchasePendingState();
      return false;
    } finally {
      if (transactionId) {
        oneTimeProcessingIdsRef.current.delete(transactionId);
      }
    }
  }

  async function buyOneTimeDigitalItem(it: any) {
    if (Platform.OS !== "ios") {
      Alert.alert(
        "App Store purchase",
        "Coin packs, themes, cursors, and other digital items are purchased with Apple In-App Purchase on iOS."
      );
      return;
    }
    if (!isAuthenticated || !supabaseUserId) {
      Alert.alert(
        "Sign in required",
        "Sign in before buying digital items so the purchase is saved to your Nova account."
      );
      return;
    }
    const productId = String(it?.meta?.iapProductId || "").trim();
    if (
      !productId ||
      !isOneTimeAppleProductId(productId) ||
      productId === "bundle_neon"
    ) {
      Alert.alert("One-time purchase unavailable", ONE_TIME_UNAVAILABLE_COPY);
      return;
    }
    if (iapPurchaseInFlightRef.current) {
      const startedAt = iapPurchaseStartedAtRef.current ?? 0;
      if (startedAt && Date.now() - startedAt <= 45000) {
        Alert.alert(
          "Purchase in progress",
          "Please finish or cancel the current Apple purchase first."
        );
        return;
      }
      clearIapPurchasePendingState();
    }

    const session = storeSession.current;
    const available = await isIapAvailable();
    if (!available) {
      showIapUnavailableAlert("module_missing");
      return;
    }
    const connected = await session?.open();
    if (!connected) {
      showIapUnavailableAlert("connect_failed");
      return;
    }

    try {
      iapPurchaseOwnerIdRef.current = String(supabaseUserId);
      iapPurchaseInFlightRef.current = true;
      iapPurchaseStartedAtRef.current = Date.now();
      pendingIapProductIdRef.current = productId;
      await requestOneTimeApplePurchase({
        productId,
        appAccountToken: String(supabaseUserId),
      });
    } catch (error: any) {
      const message = String(error?.message || error || "");
      const code = String(error?.code || "").toLowerCase();
      const cancelled =
        code.includes("cancel") || message.toLowerCase().includes("cancel");
      clearIapPurchasePendingState();
      if (!cancelled) {
        Alert.alert(
          "Purchase error",
          message || "Could not start the Apple purchase."
        );
      }
    }
  }

  const restoreAvailableIapPurchases = async (silent = true) => {
    if (STAGING_CHECKOUT_CLOSED) { if (!silent) showStagingCheckoutClosed(); return 0; }
    if (!isAuthenticated) {
      if (!silent) {
        Alert.alert(
          "Sign in required",
          "Sign in before restoring Apple purchases so they are saved to the correct Nova Tutoring account."
        );
      }
      return 0;
    }

    if (restoringIapPurchases) return 0;

    setRestoringIapPurchases(true);
    try {
      await verifyShopSession(supabase.auth, supabaseUserId);
      const session = storeSession.current;
      const available = await isIapAvailable();
      const connected = available ? await session?.open() : false;

      if (!available || !connected) {
        if (!silent) showIapUnavailableAlert(available ? "connect_failed" : "module_missing");
        return 0;
      }

      const storePurchases = await getStoreKit().getAvailablePurchases();
      if (!Array.isArray(storePurchases) || !storePurchases.length) {
        if (!silent) {
          Alert.alert(
            "No purchases found",
            "Apple did not return any restorable purchases for this account."
          );
        }
        return 0;
      }

      let restoredCount = 0;
      let hasUnsupportedItems = false;
      for (const purchase of storePurchases) {
        if (storeSession.current !== session) return restoredCount;
        const productId =
          getPurchaseProductId(purchase);

        if (
          isNovaAiSubscriptionProductId(
            productId
          )
        ) {
          const ok =
            await processCompletedAiSubscriptionPurchase(
              purchase,
              {
                restored: true,
              }
            );

          if (ok) {
            restoredCount += 1;
          }

          continue;
        }

        if (
          oneTimeIapEnabledRef.current &&
          isOneTimeAppleProductId(productId)
        ) {
          const ok = await processCompletedOneTimePurchase(purchase, {
            restored: true,
          });
          if (ok) restoredCount += 1;
          continue;
        }

        hasUnsupportedItems = true;
      }

      if (hasUnsupportedItems) setUnverifiedOwner(supabaseUserId);
      if (!silent) {
        const summary = oneTimeIapEnabledRef.current
          ? restoredCount
            ? "Your verified Apple purchases were restored."
            : "No Apple purchases were restored."
          : restoredCount
            ? "Your verified subscription was restored."
            : "No subscription was restored.";
        Alert.alert("Restore Apple purchases", hasUnsupportedItems ? summary + " " + ONE_TIME_PENDING_COPY : summary);
      }

      return restoredCount;
    } catch (error) {
      console.warn("[IAP] getAvailablePurchases failed", error);
      if (!silent) {
        Alert.alert(
          "Restore failed",
          "Apple purchases could not be restored right now. Please try again."
        );
      }
      return 0;
    } finally {
      setRestoringIapPurchases(false);
      clearIapPurchasePendingState();
    }
  };

  const buyAiSubscription = async (
    plan: any
  ) => {
    if (STAGING_CHECKOUT_CLOSED) { showStagingCheckoutClosed(); return; }
    if (!isAuthenticated) {
      Alert.alert(
        "Sign in required",
        "Please sign in or create an account before subscribing to Nova AI."
      );
      return;
    }

    if (!aiPrivacy.granted || !(await aiPrivacy.authorize())) {
      Alert.alert("Online tutoring is unavailable", "Check AI privacy in Ask Nova before starting a new subscription.");
      return;
    }

    if (Platform.OS !== "ios") {
      Alert.alert(
        "Apple subscription",
        "Nova AI subscriptions are currently configured for the iOS App Store."
      );
      return;
    }

    const productId = String(
      plan?.appleProductId || ""
    ).trim();

    if (
      !productId ||
      !isNovaAiSubscriptionProductId(
        productId
      )
    ) {
      Alert.alert(
        "Subscription unavailable",
        "This Nova AI plan is missing its App Store product."
      );
      return;
    }

    const activePaidStatuses =
      new Set([
        "active",
        "grace_period",
        "billing_retry",
      ]);

    const hasActivePaidPlan =
      currentAiPlan?.id !== "free" &&
      activePaidStatuses.has(
        String(
          currentAiSubscriptionStatus ||
            ""
        )
      );

    /*
     * Current plan: don't send another StoreKit request.
     */
    if (
      hasActivePaidPlan &&
      String(
        currentAiPlan?.id || ""
      ) ===
        String(
          plan?.id || ""
        )
    ) {
      Alert.alert(
        "Current Nova AI Plan",
        `${currentAiPlan.shortName} is already your active Nova AI plan.`
      );

      return;
    }

    const currentOrder =
      Number(
        currentAiPlan?.sortOrder
      );

    const targetOrder =
      Number(
        plan?.sortOrder
      );

    const isDowngrade =
      hasActivePaidPlan &&
      Number.isFinite(
        currentOrder
      ) &&
      Number.isFinite(
        targetOrder
      ) &&
      targetOrder <
        currentOrder;

    /*
     * Apple schedules a downgrade for the next renewal.
     * Don't treat it like an immediate entitlement purchase.
     */
    if (isDowngrade) {
      Alert.alert(
        "Change Your Nova AI Plan?",
        `You're currently using ${currentAiPlan.shortName}. Apple applies a change to ${plan.shortName} at your next renewal, so you'll keep ${currentAiPlan.shortName} and its benefits until then.`,
        [
          {
            text: "Cancel",
            style: "cancel",
          },
          {
            text:
              "Manage Subscription",
            onPress: () => {
              void openNovaAiSubscriptionManagement()
                .catch(
                  (error: any) => {
                    console.warn(
                      "[AI IAP] could not open Apple subscription management",
                      error
                    );

                    Alert.alert(
                      "Could not open subscriptions",
                      String(
                        error?.message ||
                          "Open your Apple ID subscription settings to manage your Nova AI plan."
                      )
                    );
                  }
                );
            },
          },
        ]
      );

      return;
    }

    if (
      iapPurchaseInFlightRef.current
    ) {
      const startedAt =
        iapPurchaseStartedAtRef.current ??
        0;

      const isStale =
        !startedAt ||
        Date.now() - startedAt >
          45000;

      if (isStale) {
        clearIapPurchasePendingState();
      } else {
        Alert.alert(
          "Purchase in progress",
          "Please finish or cancel the current Apple purchase first."
        );
        return;
      }
    }

    const session = storeSession.current;
    const available =
      await isIapAvailable();

    if (!available) {
      showIapUnavailableAlert(
        "module_missing"
      );
      return;
    }

    const connected =
      await session?.open();

    if (!connected) {
      showIapUnavailableAlert(
        "connect_failed"
      );
      return;
    }

    try {
      let storeProduct =
        aiSubscriptionProductsById[
          productId
        ];

      if (!storeProduct) {
        const products =
          await fetchNovaAiSubscriptionProducts(
            [productId]
          );

        storeProduct =
          products.find(
            (candidate: any) =>
              String(
                candidate?.id ||
                  candidate?.productId ||
                  ""
              ).trim() ===
              productId
          );

        if (storeProduct) {
          setAiSubscriptionProductsById(
            (current) => ({
              ...current,
              [productId]:
                storeProduct,
            })
          );
        }
      }

      if (storeSession.current !== session || iapPurchaseInFlightRef.current) return;
      if (!storeProduct) {
        Alert.alert(
          "Subscription unavailable",
          "Apple has not returned this Nova AI subscription yet. App Store Connect changes can take a little time to appear in testing."
        );
        return;
      }

      pendingIapProductIdRef.current =
        productId;

      iapPurchaseOwnerIdRef.current =
        supabaseUserId;

      iapPurchaseInFlightRef.current =
        true;

      iapPurchaseStartedAtRef.current =
        Date.now();

      setPendingAiSubscriptionProductId(
        productId
      );

      purchaseResetTimerRef.current =
        setTimeout(() => {
          console.warn(
            "[AI IAP] purchase request timed out",
            {
              productId,
            }
          );

          clearIapPurchasePendingState();
        }, 45000);

      console.log(
        "[AI IAP] starting subscription purchase",
        {
          productId,
          planId: plan?.id,
        }
      );

      await requestNovaAiSubscriptionPurchase({
        productId,
        appAccountToken:
          String(supabaseUserId),
      });
    } catch (error: any) {
      const message = String(
        error?.message ||
          error ||
          ""
      );

      const code = String(
        error?.code || ""
      ).toLowerCase();

      const cancelled =
        code.includes("cancel") ||
        message
          .toLowerCase()
          .includes("cancel");

      console.warn(
        "[AI IAP] request failed",
        error
      );

      clearIapPurchasePendingState();

      if (cancelled) {
        return;
      }

      Alert.alert(
        "Subscription error",
        message ||
          "Could not start the Nova AI subscription."
      );
    }
  };

  useEffect(() => {
    let mounted = true;
    let updates: { remove: () => void } | undefined;
    let errors: { remove: () => void } | undefined;
    const startIap = (store: ReturnType<typeof getStoreKit>) => {
      if (STAGING_CHECKOUT_CLOSED || !isAuthenticated) throw new Error("Apple purchases unavailable");

      // Register listeners before starting any purchase request.
      updates =
        store.purchaseUpdatedListener(async (purchase: any) => {
          if (!mounted) return;

          const productId =
            getPurchaseProductId(
              purchase
            );

          if (
            isNovaAiSubscriptionProductId(
              productId
            )
          ) {
            await processCompletedAiSubscriptionPurchase(
              purchase,
              {
                restored: false,
              }
            );
            return;
          }

          if (isOneTimeAppleProductId(productId)) {
            const enabled =
              oneTimeIapEnabledRef.current ||
              (await fetchOneTimePurchasesEnabled());
            oneTimeIapEnabledRef.current = enabled;
            if (mounted) setOneTimeIapEnabled(enabled);
            if (enabled) {
              await processCompletedOneTimePurchase(purchase, {
                restored: false,
              });
              return;
            }
          }

          // Leave unverified one-time transactions pending with Apple.
          setUnverifiedOwner(supabaseUserId);
        });

      errors =
        store.purchaseErrorListener((error: any) => {
          if (!mounted) return;

          const message = String(error?.message || error || "");
          const code = String(error?.code || "").toLowerCase();
          const cancelled =
            code.includes("cancel") || message.toLowerCase().includes("cancel");

          console.warn("[IAP DEBUG] purchaseErrorListener fired", error);
          clearIapPurchasePendingState();

          if (cancelled) {
            track("shop_iap_cancelled", {
              productId: pendingIapProductIdRef.current,
            });
            return;
          }

          Alert.alert("Purchase error", message || "The purchase failed.");
        });

    };
    const session = createStoreSession(startIap, () => {
      updates?.remove();
      errors?.remove();
      updates = undefined;
      errors = undefined;
    });
    storeSession.current = session;

    return () => {
      mounted = false;
      storeSession.current = null;
      session.dispose();

      if (purchaseResetTimerRef.current) {
        clearTimeout(purchaseResetTimerRef.current);
        purchaseResetTimerRef.current = null;
      }

      pendingIapProductIdRef.current = null;
      iapPurchaseOwnerIdRef.current = null;
      iapPurchaseInFlightRef.current = false;
      iapPurchaseStartedAtRef.current = null;

    };
  }, [supabaseUserId, isAuthenticated]);

  function equipThemeImmediate(shopThemeId: string, meta?: Record<string, any>) {
    const cid = canonId(shopThemeId);
    const mapped = toThemeCtxId(cid) ?? cid;
    if (typeof setThemeById === "function") setThemeById(mapped);
    track("shop_equip", { kind: "theme", id: cid, mapped, ...meta });
  }

  function unequipThemeImmediate(meta?: Record<string, any>) {
    const prev = themeId;
    if (typeof setThemeById === "function") {
      setThemeById("theme:dark" as any);
    }
    track("shop_unequip", { kind: "theme", id: prev, ...meta });
  }

  async function equipCursorImmediate(
    shopId: string,
    meta?: Record<string, any>
  ) {
    const cid = canonId(shopId);
    if (typeof setCursorById === "function") {
      await setCursorById(cid);
    }
    track("shop_equip", { kind: "cursor", id: cid, mapped: cid, ...meta });
  }

  async function unequipCursorImmediate(meta?: Record<string, any>) {
    const prev = cursorId;
    if (typeof setCursorById === "function") {
      await setCursorById(null);
    }
    track("shop_unequip", { kind: "cursor", id: prev, ...meta });
  }

  const THEMES_MENU: QuickItem[] = useMemo(() => {
    const eq = canonId(themeId ?? "");
    return [
      {
        id: "theme_neon",
        name: "Neon Nova",
        kind: "theme",
        owned: isOwnedAny("theme_neon"),
        equipped: eq === canonId("theme_neon"),
      },
      {
        id: "theme_starry",
        name: "Starry Night",
        kind: "theme",
        owned: isOwnedAny("theme_starry"),
        equipped: eq === canonId("theme_starry"),
      },
      {
        id: "theme_pink",
        name: "Pink Dawn",
        kind: "theme",
        owned: isOwnedAny("theme_pink"),
        equipped: eq === canonId("theme_pink"),
      },
      {
        id: "theme_dark",
        name: "Dark Nova",
        kind: "theme",
        owned: isOwnedAny("theme_dark"),
        equipped: eq === canonId("theme_dark"),
      },
      {
        id: "theme_mint",
        name: "Mint Breeze",
        kind: "theme",
        owned: isOwnedAny("theme_mint"),
        equipped: eq === canonId("theme_mint"),
      },
      {
        id: "theme_glitter",
        name: "Glitter",
        kind: "theme",
        owned: isOwnedAny("theme_glitter"),
        equipped: eq === canonId("theme_glitter"),
      },
      {
        id: "theme_black_gold",
        name: "Black & Gold",
        kind: "theme",
        owned: isOwnedAny("theme_black_gold"),
        equipped: eq === canonId("theme_black_gold"),
      },
      {
        id: "theme_crimson",
        name: "Crimson Dream",
        kind: "theme",
        owned: isOwnedAny("theme_crimson"),
        equipped: eq === canonId("theme_crimson"),
      },
      {
        id: "theme_emerald",
        name: "Emerald Wave",
        kind: "theme",
        owned: isOwnedAny("theme_emerald"),
        equipped: eq === canonId("theme_emerald"),
      },
      {
        id: "theme_neon_purple",
        name: "Neon Purple",
        kind: "theme",
        owned: isOwnedAny("theme_neon_purple"),
        equipped: eq === canonId("theme_neon_purple"),
      },
      {
        id: "theme_silver",
        name: "Silver Frost",
        kind: "theme",
        owned: isOwnedAny("theme_silver"),
        equipped: eq === canonId("theme_silver"),
      },
    ];
  }, [purchases, themeId, isOwnedAny]);

  const CURSORS_MENU: QuickItem[] = useMemo(() => {
    const eq = canonId(cursorId ?? "");
    return [
      {
        id: "cursor_glow",
        name: "Glow Cursor",
        kind: "cursor",
        owned: isOwnedAny("cursor_glow"),
        equipped: eq === canonId("cursor_glow"),
      },
      {
        id: "cursor_orb",
        name: "Orb Glow",
        kind: "cursor",
        owned: isOwnedAny("cursor_orb"),
        equipped: eq === canonId("cursor_orb"),
      },
      {
        id: "cursor_star_trail",
        name: "Star Trail",
        kind: "cursor",
        owned: isOwnedAny("cursor_star_trail"),
        equipped: eq === canonId("cursor_star_trail"),
      },
    ];
  }, [purchases, cursorId, isOwnedAny]);

  const ownedCompanions = useMemo(
    () =>
      COMPANIONS.filter((c: any) => {
        const cid = canonId(c.id);

        const effectType = getCompanionEffect(c.id);
        const isLegendary =
          effectType === "legend_fire" ||
          effectType === "legend_lightning" ||
          effectType === "legend_bubbles" ||
          effectType === "legend_sparkles" ||
          effectType === "legend_spiral" ||
          effectType === "shield";

        if (isLegendary) return false;

        const fromContext = (ownedCompanionIds || []).some(
          (ownedId: string) => canonId(ownedId) === cid
        );

        const fromPurchases = isOwnedAny(c.id);

        return fromContext || fromPurchases;
      }),
    [ownedCompanionIds, purchases, isOwnedAny]
  );

  const ownedLegendaryCompanions = useMemo(
    () =>
      COMPANIONS.filter((c: any) => {
        const cid = canonId(c.id);
        const effectType =
          getCompanionEffect(c.id);

        const isLegendary =
          effectType === "legend_fire" ||
          effectType === "legend_lightning" ||
          effectType === "legend_bubbles" ||
          effectType === "legend_sparkles" ||
          effectType === "legend_spiral" ||
          effectType === "shield";

        if (!isLegendary) return false;

        const fromContext =
          (ownedCompanionIds || []).some(
            (ownedId: string) =>
              canonId(ownedId) === cid
          );

        const fromPurchases =
          isOwnedAny(c.id);

        return fromContext || fromPurchases;
      }),
    [
      ownedCompanionIds,
      purchases,
      isOwnedAny,
    ]
  );

  function isCompanionOwned(rawId: string | null | undefined): boolean {
    if (!rawId) return false;
    const cid = canonId(rawId);

    return (
      isOwnedAny(rawId) ||
      (ownedCompanionIds || []).some(
        (ownedId: string) => canonId(ownedId) === cid
      )
    );
  }

  function isCompanionEquipped(rawId: string | null | undefined): boolean {
    if (!rawId || !equippedCompanionId) return false;
    return canonId(rawId) === canonId(equippedCompanionId);
  }

  function quickEquip(id: string, kind: "theme" | "cursor") {
    const cid = canonId(id);
    const isCurrentlyEq =
      kind === "theme"
        ? canonId(themeId ?? "") === cid
        : canonId(cursorId ?? "") === cid;

    track("shop_quick_action", {
      action: isCurrentlyEq ? "unequip" : "equip",
      id: cid,
      kind,
      source: "quick_row",
    });

    if (kind === "theme") {
      isCurrentlyEq
        ? unequipThemeImmediate({ source: "quick_row" })
        : equipThemeImmediate(cid, { source: "quick_row" });
    } else {
      isCurrentlyEq
        ? void unequipCursorImmediate({ source: "quick_row" })
        : void equipCursorImmediate(cid, { source: "quick_row" });
    }
  }

  function quickBuy(id: string) {
    const cid = canonId(id);
    const kindGuess: "theme" | "cursor" | "other" = cid.startsWith("theme:")
      ? "theme"
      : cid.startsWith("cursor:")
      ? "cursor"
      : "other";

    track("shop_quick_action", {
      action: "unlock_click",
      id: cid,
      kind: kindGuess,
      source: "quick_row",
    });

    if (kindGuess === "theme")
      return scrollToSection("theme", { section: "themes" });
    if (kindGuess === "cursor")
      return scrollToSection("cursor", { section: "cursors" });

    const it = catalog.find((x) => canonId(x.id) === cid);
    if (it?.priceUSD) {
      void moneyBuy(it);
      return;
    }

    setNeed(1000);
    setShowInsufficient(true);
    track("shop_modal_insufficient_shown", { needed: 1000, via: "quick_row" });
    setTimeout(() => scrollToCoinPacks(), 50);
  }

  const groups = useMemo(() => {
    const byCat: Record<Category, CatalogItem[]> = {
      plushies: [],
      clothing: [],
      tangibles: [],
      cursor: [],
      theme: [],
      bundle: [],
      coin_pack: [],
      ask_memory: [],
      ask_personality: [],
    };

    for (const it of catalog) {
      byCat[it.category].push(it);
    }
    return byCat;
  }, []);

  async function buyWithCoins(it: CatalogItem, meta?: { size?: string; dailyDeal?: boolean }) {
    if (redeeming.current || isRetiredNeonBundle(it?.id)) return;
    if (isComingLaterPlushie(it)) {
      alertMerch(COMING_SOON_PLUSHIE_LABEL, "Plushies stay in the Shop, and they are not for sale yet.");
      return;
    }
    if (isPhysicalMerchItem(it)) {
      alertMerch("Physical merchandise", PHYSICAL_CHECKOUT_MESSAGE);
      return;
    }
    if (!supabaseUserId) {
      alertMerch("Sign in required", "Use your signed-in Nova account to spend Nova Coins.");
      return;
    }
    if (isComingSoon(it) || it.category === "ask_memory" || it.category === "ask_personality") return;
    const price = meta?.dailyDeal && dailyDeal?.itemId === it.id ? dailyDeal.discountedCoinPrice : it.priceCoins ?? 0;
    if (!Number.isSafeInteger(price) || price <= 0) return;
    const owner = supabaseUserId;
    const itemId = canonId(it.id);
    redeeming.current = true;
    try {
      const receipt = await verifiedWalletRequest(owner, "purchase", { item_id: itemId, max_coins: price });
      if (merchOwnerRef.current !== owner) return;
      if (!Number.isSafeInteger(receipt.balance) || receipt.balance < 0) throw Error("Invalid wallet balance");
      if (receipt.status === "insufficient") {
        setNeed(Math.max(1, price - receipt.balance));
        setShowInsufficient(true);
        return;
      }
      if (receipt.status === "price_changed") {
        alertMerch("Price changed", "Reopen the Shop to refresh today's offer before trying again.");
        return;
      }
      if (receipt.status !== "owned" && (receipt.status !== "applied" || receipt.item_id !== itemId)) throw Error("Unconfirmed purchase");
      await Promise.all([refreshCoins(), reload()]);
    } catch {
      if (merchOwnerRef.current === owner) alertMerch("Purchase not confirmed", "Try again to check your ownership. The wallet will not charge twice.");
    } finally { redeeming.current = false; }
  }

  async function handleAddressConfirm(addr: AddressPayload) {
    if (STAGING_CHECKOUT_CLOSED) return;
    if (!pendingMerch || pendingMerch.owner !== merchOwnerRef.current || requestingMerch.current) return;
    requestingMerch.current = true;
    setAddressSubmitting(true);
    try {
      await openMerchCheckout(pendingMerch, addr, async (url) => {
        if (pendingMerch.owner !== merchOwnerRef.current) throw new Error("Account changed.");
        if (Platform.OS === "web") {
          const location = (globalThis as { location?: { assign(url: string): void } }).location;
          if (!location) throw new Error("Checkout navigation is unavailable.");
          location.assign(url);
        } else {
          await RNLinking.openURL(url);
        }
      });
    } catch (error) {
      if (pendingMerch.owner === merchOwnerRef.current) {
        alertMerch("Physical merchandise", error instanceof Error ? error.message : "Checkout is unavailable.");
      }
    } finally {
      setPendingMerch(null);
      setAddressSubmitting(false);
      requestingMerch.current = false;
    }
  }

  async function moneyBuy(it: any, meta?: {
    size?: string; character?: string; variant?: string; stillSelected?: () => boolean;
  }) {
    if (STAGING_CHECKOUT_CLOSED) {
      alertMerch("Purchases unavailable in this preview", "This test build does not process payments.");
      return;
    }
    if (isComingLaterPlushie(it)) {
      alertMerch(COMING_SOON_PLUSHIE_LABEL, "Plushies stay in the Shop, and they are not for sale yet.");
      return;
    }
    if (isComingSoon(it)) {
      alertMerch("Coming soon", COMING_SOON_TEXT);
      return;
    }
    if (!isPhysicalMerchItem(it)) {
      if (!oneTimeIapEnabled) {
        Alert.alert("One-time purchase unavailable", ONE_TIME_UNAVAILABLE_COPY);
        return;
      }
      void buyOneTimeDigitalItem(it);
      return;
    }
    if (merchCheckoutEnabled !== true) return;
    const pillowSizes = Array.isArray(it?.meta?.pillowSizes) ? it.meta.pillowSizes : [];
    const characterOptions = characterChoices(it);
    if (pillowSizes.length && characterOptions.length) {
      const choice = meta?.character || sizeCtl.get(it.id) || characterOptions[0];
      if (!characterOptions.includes(choice)) {
        alertMerch("Choose a character", "Pick Nova or Lunis before checkout.");
        return;
      }
      const requestedSize = meta?.size && pillowSizes.some((row: any) => row.label === meta.size)
        ? meta.size
        : sizeCtl.get(it.id + ":pillowSize");
      const sizeLabel = pillowSizes.some((row: any) => row.label === requestedSize)
        ? requestedSize
        : (it.meta?.defaultPillowSize || pillowSizes[0]?.label);
      if (!sizeLabel || !pillowSizes.some((row: any) => row.label === sizeLabel)) {
        alertMerch("Choose a size", "Pick a size before checkout.");
        return;
      }
      if (requestingMerch.current || pendingMerch) return;
      requestingMerch.current = true;
      try {
        const base = characterSku(it, choice);
        const row = pillowSizes.find((size: any) => size.label === sizeLabel);
        if (!row?.inches || !Number.isFinite(row.priceUSD)) throw new Error("Pillow price unavailable.");
        const sku = `${base}_${row.inches}`;
        const selection = { sku, owner: merchOwner, catalogCents: Math.round(row.priceUSD * 100) };
        await checkMerchAvailability(merchOwner, selection);
        if (merchOwner !== merchOwnerRef.current || meta?.stillSelected?.() === false) return;
        setPendingMerch(selection);
      } catch (error) {
        if (merchOwner !== merchOwnerRef.current) return;
        const message = error instanceof Error ? error.message : "";
        if (message === MERCH_CHECKOUT_UNAVAILABLE) {
          setMerchCheckoutEnabled(false);
          return;
        }
        alertMerch("Physical merchandise", message || "Checkout is unavailable.");
      } finally {
        requestingMerch.current = false;
      }
      return;
    }
    const sku = meta?.variant ?? it.id;
    if (sku !== it.id && !variantsFor(it.id).some(option => option.sku === sku)) {
      alertMerch("Choose an option", "Select an available option for this item.");
      return;
    }
    let pickedSize = meta?.size || sizeCtl.get(it.id) || null;
    if (it?.id === "phone_case") {
      if (!isPhoneModel(pickedSize)) {
        alertMerch("Choose your phone", "Pick a phone model before checkout.");
        return;
      }
    } else {
      const sizes = sizesForShopItem(it);
      if (!pickedSize && sizes.length === 1) pickedSize = sizes[0];
      if (sizes.length && (!pickedSize || !sizes.includes(pickedSize))) {
        alertMerch("Choose a size", "Pick a size before checkout.");
        return;
      }
    }
    if (requestingMerch.current || pendingMerch) return;
    requestingMerch.current = true;
    try {
      if (!Number.isFinite(it.priceUSD)) throw new Error("Price unavailable.");
      const selection = { sku, size: pickedSize || undefined, owner: merchOwner,
        catalogCents: Math.round(it.priceUSD * 100) };
      await checkMerchAvailability(merchOwner, selection);
      if (merchOwner !== merchOwnerRef.current || meta?.stillSelected?.() === false) return;
      setPendingMerch(selection);
    } catch (error) {
      if (merchOwner !== merchOwnerRef.current) return;
      const message = error instanceof Error ? error.message : "";
      if (message === MERCH_CHECKOUT_UNAVAILABLE) {
        setMerchCheckoutEnabled(false);
        return;
      }
      alertMerch("Physical merchandise", message || "Checkout is unavailable.");
    } finally {
      requestingMerch.current = false;
    }
  }

  function equipTheme(it: any) {
    if (!isOwnedAny(it.id)) return;
    equipThemeImmediate(it.id, { source: "card_equip" });
  }

  async function equipCursor(it: any) {
    if (!isOwnedAny(it.id)) return;
    await equipCursorImmediate(it.id, { source: "card_equip" });
  }

  function wiggleAction() {
    floatScale.setValue(pinchScaleRef.current);
    Animated.sequence([
      Animated.timing(floatScale, {
        toValue: pinchScaleRef.current * 1.18,
        duration: 120,
        useNativeDriver: false,
      }),
      Animated.timing(floatScale, {
        toValue: pinchScaleRef.current * 0.95,
        duration: 110,
        useNativeDriver: false,
      }),
      Animated.timing(floatScale, {
        toValue: pinchScaleRef.current * 1.05,
        duration: 110,
        useNativeDriver: false,
      }),
      Animated.timing(floatScale, {
        toValue: pinchScaleRef.current,
        duration: 110,
        useNativeDriver: false,
      }),
    ]).start();
  }

  function hopAction() {
    floatHop.setValue(0);
    Animated.sequence([
      Animated.timing(floatHop, {
        toValue: -14,
        duration: 120,
        useNativeDriver: false,
      }),
      Animated.timing(floatHop, {
        toValue: 0,
        duration: 160,
        useNativeDriver: false,
      }),
    ]).start();
  }

  function spinAction() {
    floatRotate.setValue(0);
    Animated.sequence([
      Animated.timing(floatRotate, {
        toValue: 1,
        duration: 260,
        useNativeDriver: false,
      }),
      Animated.timing(floatRotate, {
        toValue: 0,
        duration: 0,
        useNativeDriver: false,
      }),
    ]).start();
  }

  function shimmyAction() {
    floatShake.setValue(0);
    Animated.sequence([
      Animated.timing(floatShake, {
        toValue: 1,
        duration: 70,
        useNativeDriver: false,
      }),
      Animated.timing(floatShake, {
        toValue: -1,
        duration: 70,
        useNativeDriver: false,
      }),
      Animated.timing(floatShake, {
        toValue: 0.5,
        duration: 60,
        useNativeDriver: false,
      }),
      Animated.timing(floatShake, {
        toValue: 0,
        duration: 60,
        useNativeDriver: false,
      }),
    ]).start();
  }

  function swirlAction() {
    floatScale.setValue(pinchScaleRef.current);
    floatRotate.setValue(0);
    Animated.parallel([
      Animated.sequence([
        Animated.timing(floatScale, {
          toValue: pinchScaleRef.current * 1.2,
          duration: 160,
          useNativeDriver: false,
        }),
        Animated.timing(floatScale, {
          toValue: pinchScaleRef.current * 0.95,
          duration: 140,
          useNativeDriver: false,
        }),
        Animated.timing(floatScale, {
          toValue: pinchScaleRef.current,
          duration: 140,
          useNativeDriver: false,
        }),
      ]),
      Animated.sequence([
        Animated.timing(floatRotate, {
          toValue: 1,
          duration: 400,
          useNativeDriver: false,
        }),
        Animated.timing(floatRotate, {
          toValue: 0,
          duration: 0,
          useNativeDriver: false,
        }),
      ]),
    ]).start();
  }

  function handleFloatingPress() {
    clickModeRef.current = (clickModeRef.current + 1) % 5;
    const mode = clickModeRef.current;

    track("companion_click", { mode, id: floatingCompanion?.id });

    const kinds: PresenceMotion[] = [
      "hop",
      "delight",
      "lean",
      "settle",
      "delight",
    ];
    setShopCue({ kind: kinds[mode], token: Date.now() });
  }

  async function unequipCompanionNow(
    source:
      | "shop_header"
      | "quick_row"
      | "legendary_quick_row"
      | "detail_modal" = "shop_header"
  ) {
    const previousId = equippedCompanionId
      ? canonId(equippedCompanionId)
      : null;

    setFloatingCompanion(null);
    setActiveEffect(null);
    setStripActiveId(null);
    companionAnim.stopAnimation();
    companionAnim.setValue(0);

    await clearCompanion();

    track("companion_unequipped", {
      id: previousId,
      source,
    });

    showToast("Companion unequipped");
  }

  function triggerCompanion(id: string) {
    const comp = COMPANIONS.find((c: any) => canonId(c.id) === canonId(id));
    if (comp) {
      setFloatingCompanion(comp);
      setActiveEffect(getCompanionEffect(comp.id));

      const dims = Dimensions.get("window");
      const startX = dims.width - FLOAT_SIZE - 16;
      const startY = dims.height - FLOAT_SIZE - 160;

      floatBasePos.current = { x: startX, y: startY };
      setFloatPos({ x: startX, y: startY });

      pinchScaleRef.current = 1;
      pinchBaseScaleRef.current = 1;
      floatScale.setValue(1);
      setShopCue({ kind: "delight", token: Date.now() });
    }

    setStripActiveId(id);
    companionAnim.setValue(0);
    track("companion_triggered", { id: canonId(id) });

    equipCompanion(canonId(id)).catch(() => {});

    Animated.sequence([
      Animated.timing(companionAnim, {
        toValue: 1,
        duration: 160,
        useNativeDriver: false,
      }),
      Animated.timing(companionAnim, {
        toValue: 0,
        duration: 220,
        useNativeDriver: false,
      }),
    ]).start(({ finished }) => {
      if (finished) setStripActiveId(previous => previous === id ? null : previous);
    });
  }

  // Card and expanded view share the same state. Color/design and clothing
  // size use separate keys so a size can never be mistaken for a SKU.
  function spinFor(it: CatalogItem, detail = false): SpinSelection | undefined {
    if (!isPhysicalMerchItem(it)) return;
    if (isComingLaterPlushie(it)) {
      if (!hasMerchSpin(it.id)) return;
      return { sku: it.id, onSelect: () => {}, sizePicker: null, checkout: null };
    }
    const variantKey = it.id + ":variant";
    const pillowKey = it.id + ":pillowSize";
    const options = variantsFor(it.id);
    const choice = options.find(row => row.sku === sizeCtl.get(variantKey)) ?? options[0];
    const character = characterChoices(it)[0] && (sizeCtl.get(it.id) || characterChoices(it)[0]);
    const sku = character ? characterSku(it, character) : choice?.sku ?? it.id;
    if (!hasMerchSpin(sku)) return;

    const sizes = sizesForShopItem(it);
    const picked = sizeCtl.get(it.id);
    const size = sizes.includes(picked) ? picked : sizes.length === 1 ? sizes[0] : undefined;
    const pillowSize = selectedPillowLabel(it, sizeCtl.get(pillowKey));
    const pillowOption = pillowSizeRows(it).find(row => row.label === pillowSize);
    const price = pillowSize ? pillowOption?.priceUSD : it.priceUSD;
    const productSize = it.id === "phone_case" ? picked : pillowSize || size;
    const stillSelected = () =>
      [variantKey, it.id, pillowKey].every(key => sizeMap.current[key] === sizeCtl.get(key));

    const checkout = merchCheckoutEnabled === true && !isComingSoon(it) && (
      <PhysicalOrderButton
        key={sku + "/" + productSize + "/" + price}
        sku={sku}
        title={it.title}
        choiceLabel={choice?.label ?? character}
        size={productSize}
        price={price}
        pillowInches={pillowOption?.inches}
        needsSize={sizes.length > 0 || it.id === "phone_case"}
        onPress={() => {
          if (detail) setDetailItem(null);
          void moneyBuy(it, { variant: choice?.sku, character, size: productSize, stillSelected });
        }}
      />
    );

    return {
      sku,
      onSelect: next => {
        if (options.some(option => option.sku === next)) {
          sizeCtl.set(variantKey, next);
          void Haptics.selectionAsync().catch(() => {});
        }
      },
      sizePicker: sizes.length > 0 ? (
        <View style={{ marginVertical: 10 }}>
          <Text style={{ color: tokens.text, fontSize: 13, fontWeight: "700", marginBottom: 6 }}>Size</Text>
          <SizeSelector sizes={sizes} value={size ?? null} onChange={(next: string) => {
            if (!sizes.includes(next)) return;
            sizeCtl.set(it.id, next);
            track("shop_size_change", { sku, sizeKey: it.id, size: next });
            void Haptics.selectionAsync().catch(() => {});
          }} />
        </View>
      ) : null,
      checkout,
    };
  }

  const renderItem = (
    it: CatalogItem,
    color: string,
    equipable: "theme" | "cursor" | undefined,
    onOpenDetail: ((item: any) => void) | undefined,
    tokensArg: any
  ) => {
    const spin = spinFor(it);
    const itemMemoryConfig = resolveAskMemoryConfigFromItem(it);
    const currentMemoryLimit = Number(
      (currentUser as any)?.askMemoryLimit ?? 0
    );

    const ownedByMemoryLevel =
      it.category === "ask_memory" &&
      !!itemMemoryConfig &&
      Number.isFinite(currentMemoryLimit) &&
      currentMemoryLimit >= itemMemoryConfig.limit;

    const owned =
      isOwnedAny(it.id) || ownedByMemoryLevel;

    const comingLater = isComingLaterPlushie(it);
    const choices = characterChoices(it);
    const choice = choices.length ? sizeCtl.get(it.id) || choices[0] : null;
    const pillowSizes = pillowSizeRows(it);
    const pillowSize = pillowSizes.length
      ? selectedPillowLabel(it, sizeCtl.get(it.id + ":pillowSize"))
      : "";
    const pillowPrice = pillowSizes.find((row) => row.label === pillowSize)?.priceUSD;
    const listedPrice = pillowSize ? pillowPrice : it.priceUSD;
    const src = choice
      ? characterArt(it, choice)
      : it.image || (it.altImageKey && altImages[it.altImageKey]) || null;

    const sizeKey = it.id;
    const sizes = sizesForShopItem(it);
    const storedSize = sizeCtl.get(sizeKey);
    const selected = sizes.includes(storedSize) ? storedSize : null;
    const checkoutClosed =
      merchCheckoutEnabled !== true &&
      isPhysicalMerchItem(it) &&
      !comingLater;

    const cid = canonId(it.id);
    const eqTheme = canonId(themeId ?? "");
    const eqCursor = canonId(cursorId ?? "");

    const equipped =
      equipable === "theme"
        ? eqTheme === cid
        : equipable === "cursor"
        ? eqCursor === cid
        : false;

    const tokensLocal = tokensArg;
    const category = it.category;

    const isAskMemory = category === "ask_memory";
    const isAskPersonality = category === "ask_personality";

    const locked = isComingSoon(it) && !owned;

    const displayDesc =
      ownsLegacyCursorSet &&
      it.id === "cursor_star_trail"
        ? `${it.desc || ""} The first trail begins before the pointer moves.`
        : spin ? merchDescription(it) : it.desc;

    const detailItemForDisplay =
      displayDesc === it.desc
        ? it
        : {
            ...it,
            desc: displayDesc,
          };

    const detailsButton = (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          comingLater
            ? `${it.title}, ${COMING_SOON_PLUSHIE_LABEL}, not available yet`
            : "View " + it.title + " details"
        }
        accessibilityHint={comingLater ? "Opens details" : undefined}
        onPress={() => onOpenDetail?.(detailItemForDisplay)}
        style={({ pressed }) => spin ? {
          minHeight: 44, marginBottom: 6, flexDirection: "row", alignItems: "center", gap: 12,
          opacity: pressed ? .75 : 1,
        } : { minHeight: 32, justifyContent: "center" }}
      >
        <Text style={spin ? {
          flex: 1, color: tokensLocal.titleText, fontSize: 18, fontWeight: "900",
        } : {
          color: tokensLocal.text, fontSize: 14, fontWeight: "700", textAlign: "center",
          opacity: comingLater ? 0.5 : locked ? 0.85 : 1,
        }}>
          {it.title}
        </Text>
        {spin && <Text style={{ color: tokensLocal.accent, fontWeight: "800", fontSize: 14 }}>Details  ›</Text>}
      </Pressable>
    );

    return (
      <Card
        key={it.id}
        color={color}
        comingSoon={locked}
        wide={!!spin && shopWidth < 740}
        muted={comingLater}
      >
        {spin && detailsButton}
        <ProductMedia compact spin={spin} onOpen={() => onOpenDetail?.(detailItemForDisplay)}>
        {src ? (
          <Pressable
            importantForAccessibility={comingLater ? "no-hide-descendants" : "auto"}
            accessibilityElementsHidden={comingLater}
            onPress={() => onOpenDetail?.(detailItemForDisplay)}
            onLongPress={() => onOpenDetail?.(detailItemForDisplay)}
            delayLongPress={180}
            style={{
              width: "100%",
              height: spin ? 226 : 110,
              borderRadius: 10,
              overflow: "hidden",
              borderWidth: spin ? 0 : 1,
              borderColor: comingLater ? "rgba(148,163,184,0.55)" : color,
              marginBottom: spin ? 0 : 8,
              backgroundColor: spin ? "#f1f5f9" : tokensLocal.isDark
                ? "rgba(255,255,255,0.02)"
                : "rgba(255,255,255,0.55)",
            }}
          >
            <Image
              key={choice ? `${it.id}-${choice}` : it.id}
              source={src}
              style={{
                width: "100%",
                height: "100%",
                opacity: comingLater ? 0.38 : locked ? 0.72 : 1,
              }}
              resizeMode="contain"
            />
            {comingLater ? (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  bottom: 0,
                  backgroundColor: "rgba(100,116,139,0.62)",
                }}
              />
            ) : null}
            {comingLater ? <ComingLaterBadge /> : null}
          </Pressable>
        ) : null}

        </ProductMedia>
        {!spin && detailsButton}

        {displayDesc ? (
          it.id === "lantern_keychain" ? (
            <View
              style={{
                marginTop: 16,
                paddingHorizontal: 8,
              }}
            >
              <Text
                style={{
                  color: tokensLocal.text as any,
                  fontSize: 12,
                  lineHeight: 16,
                  textAlign: "center",
                  opacity: locked ? 0.8 : 1,
                }}
              >
                {String(displayDesc).split("\n\n")[0]}
              </Text>
              <Text
                style={{
                  color: "#dc2626",
                  fontSize: 12,
                  lineHeight: 16,
                  fontWeight: "800",
                  textAlign: "center",
                  marginTop: 8,
                  opacity: locked ? 0.8 : 1,
                }}
                numberOfLines={4}
              >
                {String(displayDesc).split("\n\n").slice(1).join("\n\n")}
              </Text>
            </View>
          ) : (
            <Text
              style={{
                color: tokensLocal.text as any,
                fontSize: 12,
                lineHeight: 16,
                textAlign: "center",
                marginTop: 16,
                paddingHorizontal: 8,
                opacity: locked ? 0.8 : 1,
              }}
              numberOfLines={isAskPersonality ? 4 : 3}
            >
              {displayDesc}
            </Text>
          )
        ) : null}

        {choices.length > 0 ? (
          <View style={{ marginTop: 10 }}>
            <Text
              style={{
                color: tokensLocal.text as any,
                fontSize: 12,
                marginBottom: 6,
              }}
            >
              Character
            </Text>
            <SizeSelector
              sizes={choices}
              value={choice}
              onChange={async (next: string) => {
                sizeCtl.set(it.id, next);
                try {
                  await Haptics.selectionAsync();
                } catch {}
              }}
            />
          </View>
        ) : null}

        {pillowSizes.length > 0 ? (
          <View style={{ marginTop: 10 }}>
            <Text
              style={{
                color: tokensLocal.text as any,
                fontSize: 12,
                marginBottom: 6,
              }}
            >
              Size
            </Text>
            <SizeSelector
              sizes={pillowSizes.map((row) => row.label)}
              value={pillowSize}
              onChange={async (next: string) => {
                sizeCtl.set(it.id + ":pillowSize", next);
                try {
                  await Haptics.selectionAsync();
                } catch {}
              }}
            />
          </View>
        ) : null}

        {it.id === "phone_case" ? (
          <PhoneModelField
            value={isPhoneModel(storedSize) ? storedSize : null}
            onChange={(model) => sizeCtl.set(it.id, model)}
          />
        ) : null}

        {spin ? spin.sizePicker : sizes.length > 0 ? (
          <View
            style={{ marginTop: 10, opacity: locked ? 0.55 : 1 }}
            pointerEvents={locked ? "none" : "auto"}
          >
            <Text
              style={{
                color: tokensLocal.text as any,
                fontSize: 12,
                marginBottom: 6,
              }}
            >
              Size
            </Text>
            <SizeSelector
              sizes={sizes}
              value={selected}
              onChange={async (s: any) => {
                sizeCtl.set(it.id, s);
                track("shop_size_change", { sku: it.id, sizeKey: it.id, size: s });

                if (it.category === "clothing") {
                  try {
                    await Haptics.selectionAsync();
                  } catch {}
                }
              }}
            />
          </View>
        ) : null}

        <View style={{ height: 8 }} />

        {(isAskMemory || isAskPersonality) && locked ? (
          <ComingSoonPill />
        ) : null}

        {isAskPersonality && onOpenDetail ? (
          <Pressable
            onPress={() => onOpenDetail(it)}
            style={({ pressed }) => ({
              alignItems: "center",
              paddingVertical: 9,
              paddingHorizontal: 10,
              marginBottom: 8,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: color,
              backgroundColor: pressed
                ? "rgba(236,72,153,0.20)"
                : "rgba(236,72,153,0.09)",
            })}
          >
            <Text
              style={{
                color,
                fontWeight: "900",
                fontSize: 12,
              }}
            >
              Preview the experience
            </Text>
          </Pressable>
        ) : null}

        {equipable === "theme" ? (
          owned ? (
            <Pressable
              onPress={() =>
                equipped
                  ? unequipThemeImmediate({ source: "card_button" })
                  : equipTheme(it)
              }
              style={({ pressed }) => ({
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: tokensLocal.border as any,
                backgroundColor: pressed
                  ? tokensLocal.isDark
                    ? "rgba(92,252,200,0.15)"
                    : "rgba(62,211,162,0.15)"
                  : tokensLocal.isDark
                  ? "rgba(92,252,200,0.08)"
                  : "rgba(62,211,162,0.08)",
              })}
            >
              <Text style={{ color: tokensLocal.text as any, fontWeight: "800" }}>
                {equipped ? "Equipped ✓" : "Equip"}
              </Text>
            </Pressable>
          ) : (
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                columnGap: 8,
                opacity: locked ? 0.6 : 1,
              }}
              pointerEvents={locked ? "none" : "auto"}
            >
              <Pressable
                onPress={() => buyWithCoins(it)}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: "center",
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: color,
                  backgroundColor: "transparent",
                  opacity: pressed ? 0.9 : 1,
                })}
              >
                <Text style={{ color: color, fontWeight: "800" }}>
                  {(it.priceCoins ?? 0).toLocaleString()} coins
                </Text>
              </Pressable>

              <Pressable
                onPress={() => moneyBuy(it)}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: "center",
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: color,
                  backgroundColor: "transparent",
                  opacity: pressed ? 0.9 : 1,
                })}
              >
                <Text style={{ color: color, fontWeight: "800" }}>
                  ${it.priceUSD?.toFixed(0)}
                </Text>
              </Pressable>
            </View>
          )
        ) : equipable === "cursor" ? (
          owned ? (
            <Pressable
              onPress={() =>
                equipped
                  ? void unequipCursorImmediate({ source: "card_button" })
                  : void equipCursor(it)
              }
              style={({ pressed }) => ({
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: tokensLocal.border as any,
                backgroundColor: pressed
                  ? tokensLocal.isDark
                    ? "rgba(92,252,200,0.15)"
                    : "rgba(62,211,162,0.15)"
                  : tokensLocal.isDark
                  ? "rgba(92,252,200,0.08)"
                  : "rgba(62,211,162,0.08)",
              })}
            >
              <Text style={{ color: tokensLocal.text as any, fontWeight: "800" }}>
                {equipped ? "Equipped ✓" : "Equip"}
              </Text>
            </Pressable>
          ) : (
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                columnGap: 8,
                opacity: locked ? 0.6 : 1,
              }}
              pointerEvents={locked ? "none" : "auto"}
            >
              <Pressable
                onPress={() => buyWithCoins(it)}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: "center",
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: color,
                  backgroundColor: "transparent",
                  opacity: pressed ? 0.9 : 1,
                })}
              >
                <Text style={{ color: color, fontWeight: "800" }}>
                  {(it.priceCoins ?? 0).toLocaleString()} coins
                </Text>
              </Pressable>

              <Pressable
                onPress={() => moneyBuy(it)}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: "center",
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: color,
                  backgroundColor: "transparent",
                  opacity: pressed ? 0.9 : 1,
                })}
              >
                <Text style={{ color: color, fontWeight: "800" }}>
                  ${it.priceUSD?.toFixed(0)}
                </Text>
              </Pressable>
            </View>
          )
        ) : category === "coin_pack" ? (
          <Pressable
            onPress={() => moneyBuy(it)}
            style={({ pressed }) => ({
              alignItems: "center",
              paddingVertical: 10,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: color,
              backgroundColor: pressed
                ? "rgba(245,158,11,0.15)"
                : "rgba(245,158,11,0.08)",
            })}
          >
            <Text style={{ color: color, fontWeight: "800" }}>
              ${it.priceUSD?.toFixed(0)}
            </Text>
          </Pressable>
        ) : isAskMemory || isAskPersonality ? (
          owned ? (
            <View
              style={{
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: "rgba(34,197,94,0.9)",
                backgroundColor: "rgba(22,163,74,0.16)",
              }}
            >
              <Text
                style={{
                  color: "rgba(22,163,74,0.95)",
                  fontWeight: "800",
                  fontSize: 13,
                }}
              >
                Owned ✓
              </Text>
            </View>
          ) : locked ? (
            <ComingSoonPill />
          ) : (
            <Pressable
              onPress={() => moneyBuy(it)}
              style={({ pressed }) => ({
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: color,
                backgroundColor: pressed
                  ? "rgba(56,189,248,0.20)"
                  : "rgba(56,189,248,0.10)",
              })}
            >
              <Text style={{ color: color, fontWeight: "800" }}>
                ${it.priceUSD?.toFixed(0)}
              </Text>
            </Pressable>
          )
        ) : comingLater || checkoutClosed ? (
          <View
            style={{
              alignItems: "center",
              paddingVertical: 10,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: "rgba(148,163,184,0.55)",
              backgroundColor: "#20324b",
            }}
          >
            <Text style={{ color: "#f8fafc", fontWeight: "900", textAlign: "center" }}>
              {comingLater ? COMING_SOON_PLUSHIE_LABEL : [
                typeof listedPrice === "number" && Number.isFinite(listedPrice) && listedPrice > 0
                  ? "$" + listedPrice.toFixed(2) : "Price unavailable",
                "Checkout unavailable",
              ].join(" · ")}
            </Text>
          </View>
        ) : spin ? spin.checkout : isPhysicalMerchItem(it) ? (
          <View style={{ gap: 8, opacity: locked ? 0.6 : 1 }}>
            <Pressable
              disabled={locked}
              accessibilityRole="button"
              accessibilityState={{ disabled: !!locked, selected: false }}
              accessibilityLabel={`Buy ${it.title} for $${(pillowPrice ?? it.priceUSD)?.toFixed(0)}`}
              onPress={() => {
                if (pillowSizes.length && choices.length) {
                  void moneyBuy(it, { character: choice || choices[0], size: pillowSize });
                  return;
                }
                const chosen = choices.length ? choice : selected;
                void moneyBuy(it, { size: chosen as any });
              }}
              style={({ pressed }) => ({
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: color,
                backgroundColor: "transparent",
                opacity: pressed ? 0.9 : 1,
              })}
            >
              <Text style={{ color: color, fontWeight: "800" }}>
                ${(pillowPrice ?? it.priceUSD)?.toFixed(0)}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              columnGap: 8,
              opacity: locked ? 0.6 : 1,
            }}
            pointerEvents={locked ? "none" : "auto"}
          >
            <Pressable
              onPress={() => {
                buyWithCoins(it, { size: selected as any });
              }}
              style={({ pressed }) => ({
                flex: 1,
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: color,
                backgroundColor: "transparent",
                opacity: pressed ? 0.9 : 1,
              })}
            >
              <Text style={{ color: color, fontWeight: "800" }}>
                {(it.priceCoins ?? 0).toLocaleString()} coins
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void moneyBuy(it, { size: selected as any });
              }}
              style={({ pressed }) => ({
                flex: 1,
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: color,
                backgroundColor: "transparent",
                opacity: pressed ? 0.9 : 1,
              })}
            >
              <Text style={{ color: color, fontWeight: "800" }}>
                ${it.priceUSD?.toFixed(0)}
              </Text>
            </Pressable>
          </View>
        )}
      </Card>
    );
  };

  const isFloatingSquareLegend =
    !!floatingCompanion &&
    isWhiteLegendId(
      (floatingCompanion.canonId || floatingCompanion.id) as string
    );

  const FLOAT_BORDER_RADIUS = isFloatingSquareLegend ? 16 : FLOAT_SIZE / 2;
  const FLOAT_BG_COLOR = isFloatingSquareLegend
    ? "#000"
    : tokens.isDark
    ? "rgba(15,23,42,0.95)"
    : "rgba(255,255,255,0.95)";

  const renderCompanionCard = (it: any) => {
            const cid = canonId(it.id);

            const owned =
              isOwnedAny(it.id) ||
              (ownedCompanionIds || []).some(
                (ownedId: string) => canonId(ownedId) === cid
              );

            const isEquipped =
              equippedCompanionId && canonId(equippedCompanionId) === cid;

            const src = it.image;
            const priceCoins = it.coinPrice ?? 25000;
            const priceUSD = getCompanionUsdPrice(it);

            const effectType = getCompanionEffect(it.id);
            const isLegendary =
              effectType === "legend_fire" ||
              effectType === "legend_lightning" ||
              effectType === "legend_bubbles" ||
              effectType === "legend_sparkles" ||
              effectType === "legend_spiral" ||
              effectType === "shield";

            const isWhiteLegend = isWhiteLegendId(cid);
            const abilityShort = getCompanionAbilityShort(it.id);

            const legendaryPalette = getLegendaryPalette(cid);
            const baseBorderColor = isLegendary
              ? legendaryPalette.primary
              : CATEGORY_BORDER.tangibles;
            const equippedBorderColor = "#FACC15";
            const borderColor = isEquipped ? equippedBorderColor : baseBorderColor;

            const legendImageOpacity = 1;
            const legendTextColor = isLegendary
              ? legendaryPalette.accent
              : (tokens.text as any);

            if (owned && !isLegendary) return null;

            const comingSoon = isComingSoon(it);

            return (
              <Card
                key={it.id}
                color={borderColor}
                comingSoon={comingSoon}
                legendary={isLegendary}
                legendaryPalette={legendaryPalette}
              >
                {isLegendary ? (
                  <LegendaryBadge
                    palette={legendaryPalette}
                    compact
                  />
                ) : null}
                {src ? (
                  <Pressable
                    onPress={() => setDetailItem(it)}
                    onLongPress={() => setDetailItem(it)}
                    delayLongPress={180}
                    style={{
                      width: "100%",
                      height: isLegendary ? 138 : 110,
                      borderRadius: isLegendary ? 14 : 10,
                      overflow: "hidden",
                      borderWidth: isLegendary ? 2 : 1,
                      borderColor,
                      marginBottom: 8,
                      backgroundColor:
                        isLegendary
                          ? legendaryPalette.dark
                          : isLegendary && isWhiteLegend
                          ? "#000"
                          : tokens.isDark
                          ? "rgba(15,23,42,0.98)"
                          : "rgba(255,255,255,0.95)",
                    }}
                  >
                    {isLegendary ? (
                      <LinearGradient
                        pointerEvents="none"
                        colors={[
                          legendaryPalette.glow,
                          "rgba(2,6,23,0.15)",
                          `${legendaryPalette.secondary}22`,
                        ]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{
                          position: "absolute",
                          top: 0,
                          right: 0,
                          bottom: 0,
                          left: 0,
                        }}
                      />
                    ) : null}

                    <Image
                      source={src}
                      style={{
                        width: "100%",
                        height: "100%",
                        opacity: legendImageOpacity,
                        transform: [
                          { scale: isLegendary ? 1.08 : 1 },
                        ],
                      }}
                      resizeMode="contain"
                    />
                  </Pressable>
                ) : null}

                <Text
                  style={{
                    color: legendTextColor,
                    fontSize: isLegendary ? 16 : 14,
                    fontWeight: isLegendary ? "900" : "700",
                    textAlign: "center",
                    letterSpacing: isLegendary ? 0.5 : 0,
                    textShadowColor: isLegendary
                      ? legendaryPalette.primary
                      : "transparent",
                    textShadowRadius: isLegendary ? 9 : 0,
                  }}
                >
                  {it.title}
                </Text>

                {it.desc ? (
                  <Text
                    style={{
                      color: legendTextColor,
                      fontSize: 12,
                      lineHeight: 16,
                      textAlign: "center",
                      marginTop: 8,
                      paddingHorizontal: 6,
                    }}
                    numberOfLines={3}
                  >
                    {it.desc}
                  </Text>
                ) : null}

                {abilityShort && (
                  isLegendary ? (
                    <LinearGradient
                      colors={[
                        `${legendaryPalette.primary}2E`,
                        `${legendaryPalette.secondary}1F`,
                      ]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={{
                        marginTop: 8,
                        borderRadius: 11,
                        borderWidth: 1,
                        borderColor: `${legendaryPalette.primary}AA`,
                        paddingHorizontal: 8,
                        paddingVertical: 8,
                      }}
                    >
                      <Text
                        style={{
                          color: legendaryPalette.secondary,
                          fontSize: 9,
                          fontWeight: "900",
                          letterSpacing: 0.9,
                          textAlign: "center",
                          marginBottom: 3,
                        }}
                      >
                        LEGENDARY ABILITY
                      </Text>
                      <Text
                        style={{
                          color: legendaryPalette.accent,
                          fontSize: 11,
                          lineHeight: 15,
                          fontWeight: "800",
                          textAlign: "center",
                        }}
                        numberOfLines={3}
                      >
                        {abilityShort}
                      </Text>
                    </LinearGradient>
                  ) : (
                    <Text
                      style={{
                        color: legendTextColor,
                        fontSize: 11,
                        fontWeight: "700",
                        marginTop: 6,
                        textAlign: "center",
                      }}
                      numberOfLines={2}
                    >
                      Ability: {abilityShort}
                    </Text>
                  )
                )}

                <View style={{ height: 8 }} />

                {isLegendary ? (
                  owned ? (
                    <Pressable
                      onPress={() => setDetailItem(it)}
                      style={({ pressed }) => ({
                        alignItems: "center",
                        paddingVertical: 10,
                        paddingHorizontal: 10,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: isEquipped
                          ? "#FACC15"
                          : legendaryPalette.primary,
                        backgroundColor: pressed
                          ? legendaryPalette.glow
                          : "rgba(255,255,255,0.04)",
                      })}
                    >
                      <Text
                        style={{
                          color: isEquipped
                            ? "#FDE68A"
                            : legendaryPalette.accent,
                          fontWeight: "900",
                          fontSize: 11,
                          textAlign: "center",
                        }}
                      >
                        {isEquipped
                          ? "EQUIPPED"
                          : "OWNED · TAP TO EQUIP"}
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() =>
                        moneyBuy(
                          {
                            ...it,
                            category: "companions",
                            priceUSD,
                          },
                          {}
                        )
                      }
                      style={({ pressed }) => ({
                        alignItems: "center",
                        paddingVertical: 11,
                        paddingHorizontal: 10,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: legendaryPalette.primary,
                        backgroundColor: pressed
                          ? legendaryPalette.glow
                          : "rgba(255,255,255,0.04)",
                      })}
                    >
                      <Text
                        style={{
                          color: legendaryPalette.accent,
                          fontWeight: "900",
                          fontSize: 12,
                          textAlign: "center",
                        }}
                      >
                        UNLOCK · ${priceUSD.toFixed(2)}
                      </Text>
                    </Pressable>
                  )
                ) : (
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      columnGap: 8,
                    }}
                  >
                    <Pressable
                      onPress={() =>
                        buyWithCoins(
                          { ...it, category: "companions", priceCoins },
                          {}
                        )
                      }
                      style={({ pressed }) => ({
                        flex: 1,
                        alignItems: "center",
                        paddingVertical: 10,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor,
                        backgroundColor: pressed
                          ? "rgba(56,189,248,0.20)"
                          : "rgba(56,189,248,0.10)",
                      })}
                    >
                      <Text
                        style={{
                          color: borderColor,
                          fontWeight: "800",
                          fontSize: 12,
                        }}
                      >
                        {priceCoins.toLocaleString()} coins
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        moneyBuy(
                          { ...it, category: "companions", priceUSD },
                          {}
                        )
                      }
                      style={({ pressed }) => ({
                        flex: 1,
                        alignItems: "center",
                        paddingVertical: 10,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor,
                        backgroundColor: pressed
                          ? "rgba(56,189,248,0.16)"
                          : "transparent",
                      })}
                    >
                      <Text
                        style={{
                          color: borderColor,
                          fontWeight: "800",
                          fontSize: 12,
                        }}
                      >
                        ${priceUSD.toFixed(2)}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </Card>
            );
  };

  const isWideShopCard = (it: CatalogItem) => shopWidth < 740 && !!spinFor(it);
  const visibleCompanions = COMPANIONS.filter((it: any) => {
    const cid = canonId(it.id);
    const effectType = getCompanionEffect(it.id);
    const isLegendary =
      effectType === "legend_fire" ||
      effectType === "legend_lightning" ||
      effectType === "legend_bubbles" ||
      effectType === "legend_sparkles" ||
      effectType === "legend_spiral" ||
      effectType === "shield";
    const owned =
      isOwnedAny(it.id) ||
      (ownedCompanionIds || []).some((ownedId: string) => canonId(ownedId) === cid);
    return !(owned && !isLegendary);
  });
  const catalogSections = [
    { key: "clothing", title: "Clothing", data: packShopRows(groups.clothing, "clothing", CATEGORY_BORDER.clothing, undefined, isWideShopCard) },
    { key: "tangibles", title: "Tangibles", data: packShopRows(groups.tangibles, "tangibles", CATEGORY_BORDER.tangibles, undefined, isWideShopCard) },
    { key: "companions", title: "Companions", data: packCompanionRows(visibleCompanions) },
    { key: "theme", title: "Themes", pulseAnim: themePulse, data: packShopRows(groups.theme, "theme", CATEGORY_BORDER.theme, "theme", isWideShopCard) },
    { key: "cursor", title: "Cursors", pulseAnim: cursorPulse, data: packShopRows(groups.cursor, "cursor", CATEGORY_BORDER.cursor, "cursor", isWideShopCard) },
    { key: "ai-plans", title: "", data: [{ key: "ai-plans", cards: [{ kind: "block" as const, id: "ai-plans" }] }] },
    { key: "ask_personality", title: "Nova AI Experiences", data: packShopRows(groups.ask_personality, "ask_personality", CATEGORY_BORDER.ask_personality, undefined, isWideShopCard) },
    { key: "coin_pack", title: "Coin Packs", data: packShopRows(groups.coin_pack, "coin_pack", CATEGORY_BORDER.coin_pack, undefined, isWideShopCard) },
    { key: "plushies", title: "Plushies", data: packShopRows(groups.plushies, "plushies", CATEGORY_BORDER.plushies, undefined, isWideShopCard) },
  ];
  catalogSections.forEach((section, index) => {
    sectionIndexRef.current[section.key] = index;
  });
  const listRevision = [
    shopWidth,
    merchCheckoutEnabled,
    themeId,
    cursorId,
    coins,
    equippedCompanionId,
    (ownedCompanionIds || []).join(","),
    JSON.stringify(sizeCtl.map),
    oneTimeIapEnabled,
  ].join("|");
  shopApiRef.current = {
    renderCatalog: renderItem,
    renderCompanion: renderCompanionCard,
    renderBlock: (id: string) => id === "ai-plans" ? (
      <NovaAiPlansSection
        storeProductsById={aiSubscriptionProductsById}
        pendingProductId={pendingAiSubscriptionProductId}
        isAuthenticated={isAuthenticated}
        onSelectPlan={(plan) => {
          void buyAiSubscription(plan);
        }}
      />
    ) : null,
    tokens,
    onOpenDetail: setDetailItem,
  };
  const renderCatalogRow = useCallback(({ item }: { item: ShopCatalogRowModel }) => (
    <ShopCatalogRow row={item} revision={listRevision} apiRef={shopApiRef} />
  ), [listRevision]);
  const shopAiIntro = (
        <View style={{ marginBottom: 8 }}>
          <Text
            style={{
              color: tokens.text as any,
              fontSize: 13,
              lineHeight: 19,
              fontWeight: "700",
              opacity: 0.88,
            }}
          >
            These are complete conversation experiences—not just
            different wording. Tap Preview to compare how each Nova
            explains, structures, and continues the same lesson.
          </Text>
        </View>
  );
  const shopListHeader = (
      <View>
        <View
          data-shop-top-header
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={{
              color: tokens.titleText as any,
              fontSize: 24,
              fontWeight: "800",
              textShadowColor: tokens.isDark
                ? "transparent"
                : (tokens.softShadow as any),
              textShadowOffset: tokens.isDark
                ? undefined
                : ({ width: 0, height: 1 } as any),
              textShadowRadius: tokens.isDark ? 0 : 2,
            }}
          >
            Shop
          </Text>

          <View
            style={{
              alignItems: "flex-end",
              rowGap: 6,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: tokens.pillBorder as any,
                backgroundColor: tokens.pillBg as any,
                shadowColor: "#000",
                shadowOpacity: tokens.isDark ? 0.12 : 0.1,
                shadowRadius: 6,
                shadowOffset: { width: 0, height: 2 },
                elevation: 2,
              }}
            >
              <Text
                style={{
                  color: tokens.pillText as any,
                  fontSize: 14,
                  fontWeight: "800",
                }}
              >
                {(coins ?? 0).toLocaleString()} coins
              </Text>
            </View>


          </View>
        </View>

        {dailyDeal && dailyDealItem && !isComingLaterPlushie(dailyDealItem) ? (
          <View style={{
            marginTop:16,marginBottom:6,borderRadius:18,borderWidth:1,
            borderColor:"#FACC15",backgroundColor:"rgba(250,204,21,0.08)",padding:16
          }}>
            <Text style={{color:"#FDE047",fontSize:10,fontWeight:"900",letterSpacing:1.2}}>
              TODAY'S NOVA DEAL · {dailyDeal.discountPercent}% OFF
            </Text>
            <Text style={{color:tokens.titleText as any,fontSize:18,fontWeight:"900",marginTop:5}}>
              {dailyDeal.title}
            </Text>
            <View style={{flexDirection:"row",alignItems:"baseline",columnGap:10,marginTop:6,flexWrap:"wrap"}}>
              <Text style={{color:tokens.cardText as any,fontSize:12,fontWeight:"700",textDecorationLine:"line-through"}}>
                {dailyDeal.originalCoinPrice.toLocaleString()} coins
              </Text>
              <Text style={{color:"#FACC15",fontSize:17,fontWeight:"900"}}>
                {dailyDeal.discountedCoinPrice.toLocaleString()} coins
              </Text>
            </View>
            {dailyDealOwned ? (
              <Text style={{color:"#86EFAC",fontSize:12,fontWeight:"800",marginTop:10}}>Owned ✓</Text>
            ) : (
              <Pressable
                onPress={() => buyWithCoins(dailyDealItem, { dailyDeal: true })}
                style={({pressed}) => ({
                  marginTop:12,alignSelf:"flex-start",paddingHorizontal:15,paddingVertical:9,
                  borderRadius:999,backgroundColor:pressed ? "rgba(8,145,178,0.72)" : "#0891B2"
                })}
              >
                <Text style={{color:"#FFF",fontSize:12,fontWeight:"900"}}>Unlock Today's Deal</Text>
              </Pressable>
            )}
          </View>
        ) : null}

        {supabaseUserId && unverifiedOwner === supabaseUserId && (
          <Text accessibilityRole="alert" style={{color: tokens.cardText as any}}>
            {ONE_TIME_PENDING_COPY}
          </Text>
        )}
        {Platform.OS !== "web" && (
          <Pressable
            disabled={restoringIapPurchases}
            onPress={() => void restoreAvailableIapPurchases(false)}
            accessibilityRole="button"
            accessibilityLabel={
              isAuthenticated
                ? "Restore Apple purchases"
                : "Sign in to restore Apple purchases"
            }
            style={({ pressed }) => ({
              alignSelf: "flex-end",
              marginTop: 10,
              marginBottom: 2,
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: tokens.pillBorder as any,
              backgroundColor: pressed
                ? "rgba(0,229,255,0.14)"
                : (tokens.pillBg as any),
              opacity: restoringIapPurchases ? 0.55 : 1,
            })}
          >
            <Text
              style={{
                color: tokens.pillText as any,
                fontSize: 12,
                fontWeight: "800",
              }}
            >
              {restoringIapPurchases
                ? "Restoring…"
                : isAuthenticated
                ? "Restore Apple Purchases"
                : "Sign In to Restore"}
            </Text>
          </Pressable>
        )}

        {ownedCompanions.length > 0 && (
          <View style={{ marginTop: 16, marginBottom: 12 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 8,
              }}
            >
              <Text
                style={{
                  color: tokens.titleText as any,
                  fontSize: 14,
                  fontWeight: "800",
                }}
              >
                My Companions
              </Text>

              {equippedCompanionId ? (
                <Pressable
                  onPress={() =>
                    void unequipCompanionNow(
                      "shop_header"
                    )
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Show no companion"
                  style={({ pressed }) => ({
                    paddingHorizontal: 11,
                    paddingVertical: 6,
                    minHeight: 44,
                    justifyContent: "center",
                    borderRadius: 999,
                    backgroundColor: pressed ? "#62172b" : "#912337",
                  })}
                >
                  <Text
                    style={{
                      color: "#ffffff",
                      fontSize: 12,
                      fontWeight: "900",
                    }}
                  >
                    NO COMPANION
                  </Text>
                </Pressable>
              ) : (
                <Text
                  style={{
                    color: tokens.text as any,
                    fontSize: 11,
                    fontWeight: "800",
                  }}
                >
                  NONE EQUIPPED
                </Text>
              )}
            </View>

            <CompanionShopExtras />

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {ownedCompanions.map((it: any) => {
                const cid = canonId(it.id);
                const isActive =
                  equippedCompanionId && canonId(equippedCompanionId) === cid;

                const scale =
                  isActive || stripActiveId === it.id ? companionScale : 1;

                const abilityShort = getCompanionAbilityShort(it.id);

                const baseBorderColor = NEON_BORDER;
                const borderColor = isActive ? "#FACC15" : baseBorderColor;

                const isWhiteLegend = isWhiteLegendId(cid);
                const bubbleRadius = isWhiteLegend ? 12 : 36;

                const bubbleBg = isWhiteLegend
                  ? "#000"
                  : tokens.isDark
                  ? "rgba(15,23,42,0.9)"
                  : "rgba(255,255,255,0.9)";

                return (
                  <Animated.View
                    key={it.id}
                    style={{
                      transform: [{ scale }],
                      marginRight: 12,
                    }}
                  >
                    <Pressable
                      onPress={() =>
                        isActive
                          ? void unequipCompanionNow(
                              "quick_row"
                            )
                          : triggerCompanion(it.id)
                      }
                      onLongPress={() => setDetailItem(it)}
                      delayLongPress={350}
                      accessibilityRole="button"
                      accessibilityLabel={`${
                        isActive ? "Unequip" : "Equip"
                      } ${it.shortLabel || it.title}`}
                      accessibilityHint={
                        isActive
                          ? "Tap to show no companion. Press and hold for details."
                          : "Tap to equip. Press and hold for details."
                      }
                      style={({ pressed }) => ({
                        width: 72,
                        height: 72,
                        borderRadius: bubbleRadius,
                        borderWidth: 4,
                        borderColor,
                        overflow: "hidden",
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: pressed
                          ? isWhiteLegend
                            ? "rgba(0,0,0,0.9)"
                            : "rgba(96,165,250,0.24)"
                          : bubbleBg,
                      })}
                    >
                      {it.image ? (
                        <Image
                          source={it.image}
                          style={{ width: "100%", height: "100%" }}
                          resizeMode="contain"
                        />
                      ) : (
                        <View
                          style={{
                            flex: 1,
                            alignItems: "center",
                            justifyContent: "center",
                            paddingHorizontal: 4,
                          }}
                        >
                          <Text
                            style={{
                              color: tokens.text as any,
                              fontSize: 11,
                              fontWeight: "700",
                              textAlign: "center",
                            }}
                            numberOfLines={2}
                          >
                            {it.title}
                          </Text>
                        </View>
                      )}
                    </Pressable>

                    <Text
                      style={{
                        color: tokens.text as any,
                        fontSize: 11,
                        fontWeight: "600",
                        marginTop: 4,
                        maxWidth: 80,
                      }}
                      numberOfLines={1}
                    >
                      {it.shortLabel || it.title}
                    </Text>

                    {abilityShort && (
                      <Text
                        style={{
                          color: tokens.isDark ? "#FDE68A" : "#663d08",
                          fontSize: 11,
                          fontWeight: "700",
                          marginTop: 2,
                          maxWidth: 90,
                        }}
                        numberOfLines={2}
                      >
                        {abilityShort}
                      </Text>
                    )}

                    <Text
                      style={{
                        color: tokens.isDark ? (isActive ? "#FACC15" : "#9FEFFF") : (isActive ? "#65370a" : "#0b426b"),
                        fontSize: 11,
                        fontWeight: "800",
                        marginTop: 2,
                        textAlign: "center",
                      }}
                    >
                      {isActive
                        ? "Tap to unequip"
                        : "Tap to equip"}
                    </Text>
                  </Animated.View>
                );
              })}
            </ScrollView>
          </View>
        )}

        {ownedLegendaryCompanions.length > 0 && (
          <View
            style={{
              marginTop: 4,
              marginBottom: 16,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 8,
              }}
            >
              <Text
                style={{
                  color: tokens.titleText as any,
                  fontSize: 14,
                  fontWeight: "900",
                }}
              >
                My Legendary Companions
              </Text>
              <Text
                style={{
                  color: tokens.isDark ? "#FDE68A" : "#663d08",
                  fontSize: 11,
                  fontWeight: "900",
                  letterSpacing: 0.7,
                }}
              >
                {ownedLegendaryCompanions.length} OWNED
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
            >
              {ownedLegendaryCompanions.map(
                (it: any) => {
                  const cid = canonId(it.id);
                  const isActive =
                    !!equippedCompanionId &&
                    canonId(
                      equippedCompanionId
                    ) === cid;

                  const palette =
                    getLegendaryPalette(cid);

                  const scale =
                    isActive ||
                    stripActiveId === it.id
                      ? companionScale
                      : 1;

                  const abilityShort =
                    getCompanionAbilityShort(
                      it.id
                    );

                  return (
                    <Animated.View
                      key={it.id}
                      style={{
                        width: 104,
                        marginRight: 13,
                        transform: [{ scale }],
                      }}
                    >
                      <Pressable
                        onPress={() =>
                          isActive
                            ? void unequipCompanionNow(
                                "legendary_quick_row"
                              )
                            : triggerCompanion(
                                it.id
                              )
                        }
                        onLongPress={() =>
                          setDetailItem(it)
                        }
                        delayLongPress={350}
                        accessibilityRole="button"
                        accessibilityLabel={`${
                          isActive
                            ? "Unequip"
                            : "Equip"
                        } ${
                          it.shortLabel ||
                          it.title
                        }`}
                        accessibilityHint={
                          isActive
                            ? "Tap to show no companion. Press and hold for details."
                            : "Tap to equip. Press and hold for details."
                        }
                        style={({ pressed }) => ({
                          width: 86,
                          height: 86,
                          borderRadius: 43,
                          borderWidth: isActive
                            ? 5
                            : 4,
                          borderColor: isActive
                            ? "#FACC15"
                            : palette.primary,
                          overflow: "hidden",
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor:
                            pressed
                              ? palette.glow
                              : palette.dark,
                          shadowColor:
                            palette.primary,
                          shadowOpacity: 0.68,
                          shadowRadius: 11,
                          shadowOffset: {
                            width: 0,
                            height: 0,
                          },
                          elevation: 7,
                        })}
                      >
                        <LinearGradient
                          pointerEvents="none"
                          colors={[
                            palette.glow,
                            palette.dark,
                            `${palette.secondary}33`,
                          ]}
                          style={{
                            position: "absolute",
                            top: 0,
                            right: 0,
                            bottom: 0,
                            left: 0,
                          }}
                        />

                        {it.image ? (
                          <Image
                            source={it.image}
                            style={{
                              width: "100%",
                              height: "100%",
                            }}
                            resizeMode="contain"
                          />
                        ) : (
                          <Text
                            style={{
                              color: palette.accent,
                              fontWeight: "900",
                              textAlign: "center",
                              paddingHorizontal: 6,
                            }}
                            numberOfLines={2}
                          >
                            {it.shortLabel ||
                              it.title}
                          </Text>
                        )}
                      </Pressable>

                      <Text
                        style={{
                          color: tokens.text,
                          fontSize: 11,
                          fontWeight: "900",
                          marginTop: 6,
                          maxWidth: 100,
                          textAlign: "center",
                        }}
                        numberOfLines={1}
                      >
                        {it.shortLabel ||
                          it.title}
                      </Text>

                      {abilityShort ? (
                        <Text
                          style={{
                            color: tokens.isDark ? "#e2e8f0" : "#43366f",
                            fontSize: 11,
                            fontWeight: "800",
                            lineHeight: 15,
                            marginTop: 3,
                            maxWidth: 100,
                            textAlign: "center",
                          }}
                          numberOfLines={2}
                        >
                          {abilityShort}
                        </Text>
                      ) : null}

                      <Text
                        style={{
                          color: tokens.isDark ? (isActive ? "#FACC15" : "#C4B5FD") : (isActive ? "#65370a" : "#43366f"),
                          fontSize: 11,
                          fontWeight: "900",
                          marginTop: 3,
                          textAlign: "center",
                        }}
                      >
                        {isActive
                          ? "TAP TO UNEQUIP"
                          : "TAP TO EQUIP"}
                      </Text>
                    </Animated.View>
                  );
                }
              )}
            </ScrollView>
          </View>
        )}

        <View data-quick-rows style={{ marginVertical: 16 }}>
          <QuickRow
            title="Themes"
            items={THEMES_MENU}
            onEquip={quickEquip}
            onBuy={quickBuy}
          />
          <QuickRow
            title="Cursors"
            items={CURSORS_MENU}
            onEquip={quickEquip}
            onBuy={quickBuy}
          />
        </View>
      </View>
  );

  return (
    <LinearGradient
      colors={tokens.gradient as any}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ flex: 1 }}
    >

      <SectionList
        ref={scrollRef}
        style={{ flex: 1, backgroundColor: "transparent" }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: 32,
          paddingTop: 0,
          marginTop: 16,
        }}
        sections={catalogSections}
        extraData={listRevision}
        keyExtractor={(item) => item.key}
        initialNumToRender={6}
        maxToRenderPerBatch={4}
        windowSize={5}
        updateCellsBatchingPeriod={40}
        removeClippedSubviews={Platform.OS !== "web"}
        stickySectionHeadersEnabled={false}
        onScrollToIndexFailed={() => {}}
        ListHeaderComponent={shopListHeader}
        renderSectionHeader={({ section }) => (
          <View>
            {section.key === "ask_personality" ? shopAiIntro : null}
            {section.key === "coin_pack" ? (
              <Text style={{ color: tokens.cardText, marginBottom: 10 }}>
                {NOVA_COIN_COPY}{oneTimeIapEnabled ? "" : ` ${ONE_TIME_UNAVAILABLE_COPY}`}
              </Text>
            ) : null}
            {section.title ? (
              <Section title={section.title} pulseAnim={section.pulseAnim}>
                {null}
              </Section>
            ) : null}
          </View>
        )}
        renderItem={renderCatalogRow}
      />

      <ItemDetailModal
        key={session?.user?.id ?? "guest"}
        owner={session?.user?.id ?? null}
        visible={!!detailItem}
        item={detailItem}
        spin={detailItem ? spinFor(detailItem, true) : undefined}
        owned={
          detailItem?.category === "companions"
            ? isCompanionOwned(detailItem?.id)
            : detailItem
            ? isOwnedAny(detailItem.id)
            : false
        }
        equipped={
          detailItem?.category === "companions"
            ? isCompanionEquipped(detailItem?.id)
            : false
        }
        primaryLabel={
          detailItem?.category === "companions" &&
          isCompanionOwned(detailItem?.id) &&
          isCompanionEquipped(detailItem?.id)
            ? "Unequip Companion"
            : detailItem?.category === "companions" &&
              isCompanionOwned(detailItem?.id) &&
              !isCompanionEquipped(detailItem?.id)
            ? "Equip Companion"
            : detailItem?.category === "companions" &&
              !isCompanionOwned(detailItem?.id)
            ? `Unlock for $${Number(
                getCompanionUsdPrice(detailItem)
              ).toFixed(2)}`
            : detailItem?.category === "ask_personality" &&
              !isOwnedAny(detailItem?.id)
            ? `Unlock for $${Number(
                detailItem?.priceUSD ?? 0
              ).toFixed(2)}`
            : undefined
        }
        onPrimaryAction={
          detailItem?.category === "companions" &&
          isCompanionOwned(detailItem?.id) &&
          isCompanionEquipped(detailItem?.id)
            ? () => {
                setDetailItem(null);
                void unequipCompanionNow(
                  "detail_modal"
                );
              }
            : detailItem?.category === "companions" &&
              isCompanionOwned(detailItem?.id) &&
              !isCompanionEquipped(detailItem?.id)
            ? () => {
                triggerCompanion(detailItem.id);
                setDetailItem(null);
              }
            : detailItem?.category === "companions" &&
              !isCompanionOwned(detailItem?.id)
            ? () => {
                const itemToBuy = {
                  ...detailItem,
                  category: "companions",
                  priceUSD:
                    getCompanionUsdPrice(detailItem),
                };
                setDetailItem(null);
                void moneyBuy(itemToBuy);
              }
            : detailItem?.category === "ask_personality" &&
              !isOwnedAny(detailItem?.id)
            ? () => {
                const itemToBuy = detailItem;
                setDetailItem(null);
                void moneyBuy(itemToBuy);
              }
            : undefined
        }
        onClose={() => setDetailItem(null)}
        characterChoice={
          detailItem ? sizeCtl.get(detailItem.id) || characterChoices(detailItem)[0] || null : null
        }
        onCharacterChoice={(label) => {
          if (detailItem) sizeCtl.set(detailItem.id, label);
        }}
        pillowSize={
          detailItem ? selectedPillowLabel(detailItem, sizeCtl.get(detailItem.id + ":pillowSize")) : null
        }
        onPillowSize={(label) => {
          if (detailItem) sizeCtl.set(detailItem.id + ":pillowSize", label);
        }}
        checkoutReady={merchCheckoutEnabled === true}
      />

      <InsufficientCoinsModal
        visible={showInsufficient}
        needed={need}
        onClose={() => setShowInsufficient(false)}
        onGotoCoins={() => {
          setShowInsufficient(false);
          scrollToCoinPacks();
        }}
      />

      {pendingMerch && pendingMerch.owner === merchOwner && (
        <AddressSheet
          key={merchOwner}
          visible
          merchandise
          merchandiseSummary={merchandiseSummary(pendingMerch)}
          submitting={addressSubmitting}
          primaryLabel="Continue to Stripe"
          onClose={() => { if (!requestingMerch.current) setPendingMerch(null); }}
          onConfirm={handleAddressConfirm}
        />
      )}
      {merchFeedback}
    </LinearGradient>
  );
}
