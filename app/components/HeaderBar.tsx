// app/components/HeaderBar.tsx

import React, { useEffect } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  Pressable,
  Share,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { usePathname, useRouter } from "expo-router";

import { useCoins } from "../context/CoinsContext";
import { useUser } from "../context/UserContext";
import { useStreak } from "../context/StreakContext";
import { useFx } from "../context/FxProvider";
import { useDailyQuests } from "../context/DailyQuestsContext";
import { useNovaEvents } from "../context/EventsContext";
import { useTheme } from "../context/ThemeContext";

// This module also compiles against React Native types, without the DOM library.
declare const window: { location: { origin: string } };

const COIN_IMG = require("../assets/coin.png");
const ACCOUNT_ROUTE = "/(tabs)/account";

export default function HeaderBar() {
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 12 : (insets?.top ?? 0) + 6;

  const router = useRouter();
  const pathname = usePathname();

  const { enabled: fxOn, toggle: toggleFx } = useFx();
  const { claimableCount, allComplete, bonusClaimed } = useDailyQuests();
  const {
    activeEvent,
    unclaimedRewardCount,
  } = useNovaEvents();
  const { coins = 0 } = useCoins();
  const { tokens } = useTheme();
  const lightHeader = !tokens.isDark;
  const headerBg = lightHeader ? tokens.gradient[0] : "#06121a";
  const headerText = lightHeader ? tokens.titleText : "#e8fbff";
  const headerMuted = lightHeader ? tokens.titleText : "#cfeff6";
  const iconIdle = lightHeader ? tokens.titleText : "#8ecae6";
  const pillBg = lightHeader ? tokens.card : "#0b2030";
  const pillBorder = lightHeader ? tokens.pillBorder : "rgba(0,229,255,0.3)";
  const { loaded, count, todayChecked, markToday } =
    (useStreak() || {}) as any;

  const userCtx = useUser() as any;
  const { user, supabaseUserId, session } = userCtx || {};

  const isLoggedIn = !!supabaseUserId || !!session || !!user;

  // Always display the live balance from CoinsContext.
  // Guests can have coins too, and auth hydration should never force
  // a valid live balance back to zero in the header.
  const displayCoins = Number.isFinite(Number(coins)) ? Number(coins) : 0;

  const pickString = (v: any) =>
    typeof v === "string" && v.trim().length > 0 ? v.trim() : null;

  const scanForAvatar = (obj: any) => {
    if (!obj || typeof obj !== "object") return null;

    const preferred = [
      "avatarUri",
      "avatarUrl",
      "avatar",
      "photoURL",
      "photoUrl",
      "imageUrl",
      "imageURL",
    ];

    for (const k of preferred) {
      const v = pickString((obj as any)[k]);
      if (v) return v;
    }

    return null;
  };

  const rawName =
    pickString(user?.username) ||
    pickString(user?.name) ||
    pickString(user?.contactEmail?.split("@")[0] || "");

  const rawAvatar = scanForAvatar(user);

  const name: string = rawName || "Nova Student";
  const avatar: string | undefined = rawAvatar || undefined;

  useEffect(() => {
    if (
      loaded &&
      isLoggedIn &&
      !todayChecked &&
      typeof markToday === "function"
    ) {
      void markToday().catch(() => {
        // An unavailable streak service must not interrupt account recovery or navigation.
        console.warn("[HeaderBar] Daily streak could not be updated.");
      });
    }
  }, [loaded, todayChecked, markToday, isLoggedIn]);

  const goAccount = () => {
    try {
      (router as any).push?.(ACCOUNT_ROUTE);
    } catch {
      (router as any).replace?.(ACCOUNT_ROUTE);
    }
  };

  const goDailyQuests = () => {
    const returnTo =
      pathname &&
      pathname !== "/daily-quests"
        ? pathname
        : "/ask";

    const target =
      `/daily-quests?returnTo=${encodeURIComponent(
        returnTo
      )}`;

    try {
      (router as any).push?.(
        target
      );
    } catch {
      (router as any).replace?.(
        target
      );
    }
  };

  const goEvents = () => router.push({ pathname: "/events", params: { returnTo: pathname } });

  const onShare = async () => {
    const url =
      Platform.OS === "web" && typeof window !== "undefined"
        ? window.location.origin
        : "https://novatutoring-eoq65leh2-contactnovatutoring-8350s-projects.vercel.app";

    try {
      await Share.share({
        title: "Nova Tutoring",
        message: `Check out Nova Tutoring ✨ ${url}`,
        url: Platform.select({
          ios: url,
          android: url,
          default: url,
        }) as string,
      });
    } catch {}
  };

  const safeStreakCount = Number.isFinite(Number(count))
    ? Math.max(0, Number(count))
    : 0;

  const streakLabel = `${safeStreakCount}🔥`;

  const hit = 8;
  const iconSize = 18;

  return (
    <View style={[S.wrap, { paddingTop: topPad, paddingBottom: 8, backgroundColor: headerBg }]}>
      <View style={S.left}>
      <Pressable
        onPress={goAccount}
        hitSlop={hit}
        style={S.account}
        accessibilityRole="button"
        accessibilityLabel={`${name} ${displayCoins.toLocaleString()} Nova Coins, open account`}
      >
        <View style={S.avatarWrap} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden={true}>
          {avatar ? (
            <Image source={{ uri: avatar }} style={S.avatar} />
          ) : (
            <View style={[S.avatar, S.avatarFallback, { backgroundColor: pillBg }]}>
              <Text style={[S.initial, { color: headerText }]}>{name.slice(0, 1).toUpperCase()}</Text>
            </View>
          )}
        </View>

        <Text style={[S.name, { color: headerText }]} numberOfLines={1}>
          {name}
        </Text>

        <View style={[S.coinPill, { backgroundColor: pillBg, borderColor: pillBorder }]}>
          <Image source={COIN_IMG} style={S.coinImg} resizeMode="contain" />
          <Text style={[S.coinText, { color: headerMuted }]}>
            {displayCoins.toLocaleString()}
          </Text>
        </View>

      </Pressable>
        {isLoggedIn && (
          <Pressable onPress={markToday} hitSlop={hit} style={S.streakPill}
            accessibilityRole="button"
            accessibilityLabel={`${safeStreakCount} day streak, check in today`}>
            <Text style={S.streakText}>{streakLabel}</Text>
          </Pressable>
        )}
      </View>

      <View style={S.right}>
        <Pressable
          onPress={goDailyQuests}
          hitSlop={hit}
          style={[S.iconBtn, lightHeader ? { backgroundColor: tokens.pillBg, borderColor: tokens.pillBorder } : null]}
          accessibilityRole="button"
          accessibilityLabel="Open Daily Quests"
        >
          <Ionicons
            name={
              claimableCount > 0 ||
              (allComplete && !bonusClaimed)
                ? "clipboard"
                : "clipboard-outline"
            }
            size={iconSize}
            color={
              claimableCount > 0 ||
              (allComplete && !bonusClaimed)
                ? (lightHeader ? "#854D0E" : "#FDE047")
                : iconIdle
            }
          />

          {(claimableCount > 0 ||
            (allComplete && !bonusClaimed)) && (
            <View style={S.questBadge}>
              <Text style={S.questBadgeText}>
                {claimableCount +
                  (allComplete && !bonusClaimed ? 1 : 0)}
              </Text>
            </View>
          )}
        </Pressable>

        <Pressable
          onPress={goEvents}
          hitSlop={hit}
          style={[S.iconBtn, lightHeader ? { backgroundColor: tokens.pillBg, borderColor: tokens.pillBorder } : null]}
          accessibilityRole="button"
          accessibilityLabel="Open Nova Events"
        >
          <Ionicons
            name={
              activeEvent
                ? "calendar"
                : "calendar-outline"
            }
            size={iconSize}
            color={
              activeEvent
                ? (lightHeader ? "#6D28D9" : "#C4B5FD")
                : iconIdle
            }
          />

          {unclaimedRewardCount > 0 && (
            <View style={S.eventBadge}>
              <Text style={S.questBadgeText}>
                {unclaimedRewardCount}
              </Text>
            </View>
          )}
        </Pressable>

        <Pressable
          onPress={() => {
            console.log("FX clicked from HeaderBar");
            toggleFx();
          }}
          hitSlop={hit}
          style={[S.iconBtn, lightHeader ? { backgroundColor: tokens.pillBg, borderColor: tokens.pillBorder } : null]}
          accessibilityRole="button"
          accessibilityLabel="Toggle FX"
        >
          <Ionicons
            name={fxOn ? "sparkles" : "sparkles-outline"}
            size={iconSize}
            color={fxOn ? (lightHeader ? "#0F766E" : "#5cfcc8") : iconIdle}
          />
        </Pressable>
      </View>

      <LinearGradient
        colors={[
          "rgba(0,229,255,0)",
          "rgba(0,229,255,0.8)",
          "rgba(0,229,255,0)",
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={S.bottomGlow}
      />
    </View>
  );
}

const S = StyleSheet.create({
  wrap: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingBottom: 8,
    backgroundColor: "#06121a",
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    flexGrow: 1,
    gap: 6,
  },
  account: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    gap: 6,
  },
  right: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  avatarWrap: { marginRight: 8 },
  avatar: { width: 28, height: 28, borderRadius: 20 },
  avatarFallback: {
    backgroundColor: "#0b2030",
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { color: "#e8fbff", fontWeight: "800" },

  name: {
    color: "#e8fbff",
    fontWeight: "800",
    marginRight: 6,
    maxWidth: 160,
  },

  coinPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "#0b2030",
    borderWidth: 1,
    borderColor: "rgba(0,229,255,0.3)",
  },
  coinImg: { width: 16, height: 16, marginRight: 6 },
  coinText: { color: "#cfeff6", fontWeight: "800" },

  streakPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,165,0,0.3)",
    backgroundColor: "rgba(255,165,0,0.08)",
    marginLeft: 6,
  },
  streakText: { color: "#ffa500", fontWeight: "800" },

  iconBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.25)",
    borderWidth: 1,
    borderColor: "rgba(0,229,255,0.2)",
  },

  questBadge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#DC2626",
    borderWidth: 1,
    borderColor: "#FCA5A5",
  },
  questBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "900",
  },
  eventBadge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#7C3AED",
    borderWidth: 1,
    borderColor: "#C4B5FD",
  },

  bottomGlow: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 6,
  },
});
