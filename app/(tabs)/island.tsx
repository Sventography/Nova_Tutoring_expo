// app/(tabs)/island.tsx
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  Image,
  Modal,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";

import ShoreAmbience from "../../features/adaptiveIsland/ShoreAmbience";
import {useDistrictView} from "../../features/adaptiveIsland/useDistrictView";
import {districts} from "../../features/adaptiveIsland/districts";
import { PageText, PaperFold } from "../components/PaperFold";
import { canFind, findPage, readPages } from "../_lib/hiddenArchive";
import LazyNovaIslandScene from "../components/island3d/LazyNovaIslandScene";
import type { Island3DDiscovery } from "../components/island3d/NovaIsland3DScene";

import {
  ISLAND_ALIVE_SIGNAL_PREFIX,
  ISLAND_MILESTONES,
  type IslandMilestone,
  useIsland,
} from "../context/IslandContext";
import { useIslandBuilder } from "../context/IslandBuilderContext";
import { useIslandDecorations } from "../context/IslandDecorationContext";
import IslandBuilderPanel from "../components/island3d/IslandBuilderPanel";
import IslandBuilderSceneControls from "../components/island3d/IslandBuilderSceneControls";
import IslandEventPanel from "../components/island3d/IslandEventPanel";
import NovaGuideOverlay from "../components/NovaGuideOverlay";
import { useCompanion } from "../context/CompanionContext";
import { useUser } from "../context/UserContext";
import { useDailyQuests } from "../context/DailyQuestsContext";
import { COMPANIONS } from "../_lib/companionsCatalog";
import {
  ISLAND_DECORATION_CATALOG_BY_ID,
  getIslandDecorationCollectionLabel,
  getIslandDecorationExclusivityLabel,
  getIslandDecorationSourceLabel,
} from "../_lib/islandDecorationCatalog";
import {
  getCommonCompanionFriendshipProfile,
  getFriendshipProgress,
  getIslandKeepsakeForCompanion,
  getIslandResidentForCompanion,
  type CompanionIslandKeepsake,
  type CompanionIslandResident,
} from "../_lib/commonCompanionFriendship";
type IslandPaper = "garden" | "chart" | "notebook";

const ISLAND_GUIDE_PREFIX =
  "@nova/islandGuide.v2:";

const ISLAND_ALIVE_SEEN_PREFIX =
  "@nova/islandAliveSeen.v1:";

const DAILY_QUEST_CELEBRATION_PREFIX =
  "@nova/dailyQuestCelebration.v1:";

function formatIslandCollectionDate(
  timestamp: number | null
): string {
  if (
    !timestamp ||
    !Number.isFinite(timestamp)
  ) {
    return "date unavailable";
  }

  const date = new Date(timestamp);

  if (
    Number.isNaN(
      date.getTime()
    )
  ) {
    return "date unavailable";
  }

  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];

  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

const XP_SOURCES = [
  {
    key: "quiz",
    label: "Quizzes",
    icon: "help-circle-outline",
    color: "#38bdf8",
  },
  {
    key: "brainteasers",
    label: "Brainteasers",
    icon: "bulb-outline",
    color: "#fbbf24",
  },
  {
    key: "ask",
    label: "Ask Nova",
    icon: "chatbubbles-outline",
    color: "#c084fc",
  },
  {
    key: "login",
    label: "Daily login",
    icon: "calendar-outline",
    color: "#34d399",
  },
] as const;

const STARS = [
  [0.08, 0.11, 2],
  [0.17, 0.28, 3],
  [0.26, 0.08, 2],
  [0.37, 0.18, 2],
  [0.48, 0.09, 3],
  [0.59, 0.24, 2],
  [0.69, 0.12, 2],
  [0.79, 0.26, 3],
  [0.9, 0.12, 2],
  [0.95, 0.35, 2],
] as const;

type FriendshipDiscoveryKind =
  | "keepsake"
  | "resident";

type FriendshipDiscovery = {
  key: string;
  kind: FriendshipDiscoveryKind;
  companionId: string;
  companionTitle: string;
  friendshipLevel: number;
  title: string;
  description: string;
  accent: string;
  icon: string;
  image: any | null;
  zone:
    | "grove"
    | "garden"
    | "library"
    | "waterfall"
    | "observatory"
    | "habitat"
    | "open_grass";
};

type FriendshipSummary = {
  companionId: string;
  title: string;
  shortLabel: string;
  accent: string;
  emoji: string;
  points: number;
  level: number;
  stage: string;
  keepsakeUnlocked: boolean;
  residentUnlocked: boolean;
};

function isIslandRequirementUnlocked(
  requirement: string | null | undefined,
  islandLevel: number
): boolean {
  if (!requirement) return true;

  const milestone =
    ISLAND_MILESTONES.find(
      (item) => item.id === requirement
    );

  return milestone
    ? islandLevel >= milestone.level
    : false;
}

function resolvedDiscoveryZone(
  item:
    | CompanionIslandKeepsake
    | CompanionIslandResident,
  islandLevel: number
): FriendshipDiscovery["zone"] {
  if (
    isIslandRequirementUnlocked(
      item.requiresIslandUnlock,
      islandLevel
    )
  ) {
    return item.preferredZone;
  }

  return (
    item.fallbackZone ??
    item.preferredZone
  );
}

function Cloud({
  size,
  opacity,
}: {
  size: number;
  opacity: number;
}) {
  return (
    <View style={{ width: size, height: size * 0.45, opacity }}>
      <View
        style={[
          styles.cloud,
          {
            left: 0,
            bottom: 0,
            width: size * 0.48,
            height: size * 0.28,
          },
        ]}
      />
      <View
        style={[
          styles.cloud,
          {
            left: size * 0.24,
            bottom: 0,
            width: size * 0.44,
            height: size * 0.44,
          },
        ]}
      />
      <View
        style={[
          styles.cloud,
          {
            right: 0,
            bottom: 0,
            width: size * 0.52,
            height: size * 0.31,
          },
        ]}
      />
    </View>
  );
}

function IslandScene({
  width,
  level,
  selectedId,
  onSelect,
  friendshipDiscoveries,
  selectedDiscoveryKey,
  onSelectDiscovery,
}: {
  width: number;
  level: number;
  selectedId: string;
  onSelect: (milestone: IslandMilestone) => void;
  friendshipDiscoveries: FriendshipDiscovery[];
  selectedDiscoveryKey: string | null;
  onSelectDiscovery: (
    discovery: FriendshipDiscovery
  ) => void;
}) {
  const float = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const cloudOne = useRef(new Animated.Value(-120)).current;
  const cloudTwo = useRef(new Animated.Value(width + 100)).current;

  useEffect(() => {
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, {
          toValue: -8,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(float, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1200,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1200,
          useNativeDriver: true,
        }),
      ])
    );

    const cloudOneLoop = Animated.loop(
      Animated.timing(cloudOne, {
        toValue: width + 120,
        duration: 22000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const cloudTwoLoop = Animated.loop(
      Animated.timing(cloudTwo, {
        toValue: -160,
        duration: 28000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    floatLoop.start();
    pulseLoop.start();
    cloudOneLoop.start();
    cloudTwoLoop.start();

    return () => {
      floatLoop.stop();
      pulseLoop.stop();
      cloudOneLoop.stop();
      cloudTwoLoop.stop();
    };
  }, [cloudOne, cloudTwo, float, pulse, width]);

  const sceneHeight = width >= 560 ? 430 : 380;
  const islandWidth = Math.min(width * 0.82, 500);
  const islandLeft = (width - islandWidth) / 2;
  const grassTop = sceneHeight * 0.49;
  const rockHeight = sceneHeight * 0.34;

  const positions = useMemo(
    () => ({
      study_grove: { left: islandWidth * 0.08, top: grassTop - 31 },
      starlight_garden: { left: islandWidth * 0.22, top: grassTop + 12 },
      nova_library: { left: islandWidth * 0.38, top: grassTop - 42 },
      learning_falls: { left: islandWidth * 0.53, top: grassTop + 16 },
      sky_observatory: { left: islandWidth * 0.68, top: grassTop - 39 },
      companion_habitat: { left: islandWidth * 0.8, top: grassTop + 10 },
    }),
    [grassTop, islandWidth]
  );

  const discoveryPositions = useMemo(
    () => ({
      grove: {
        left: islandWidth * 0.14,
        top: grassTop + 28,
      },
      garden: {
        left: islandWidth * 0.28,
        top: grassTop + 41,
      },
      library: {
        left: islandWidth * 0.41,
        top: grassTop + 28,
      },
      waterfall: {
        left: islandWidth * 0.57,
        top: grassTop + 48,
      },
      observatory: {
        left: islandWidth * 0.69,
        top: grassTop + 20,
      },
      habitat: {
        left: islandWidth * 0.81,
        top: grassTop + 40,
      },
      open_grass: {
        left: islandWidth * 0.48,
        top: grassTop + 53,
      },
    }),
    [grassTop, islandWidth]
  );

  return (
    <View style={[styles.scene, { height: sceneHeight }]}>
      <LinearGradient
        colors={["#07152f", "#0f2f52", "#155e75"]}
        style={StyleSheet.absoluteFill}
      />

      {STARS.map(([x, y, size], index) => (
        <View
          key={index}
          style={{
            position: "absolute",
            left: width * x,
            top: sceneHeight * y,
            width: size,
            height: size,
            borderRadius: size,
            backgroundColor: "#f8fafc",
            opacity: 0.78,
          }}
        />
      ))}

      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 50,
          transform: [{ translateX: cloudOne }],
        }}
      >
        <Cloud size={110} opacity={0.34} />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 112,
          transform: [{ translateX: cloudTwo }],
        }}
      >
        <Cloud size={145} opacity={0.22} />
      </Animated.View>

      <Animated.View
        style={{
          position: "absolute",
          left: islandLeft,
          top: 16,
          width: islandWidth,
          height: sceneHeight - 20,
          transform: [{ translateY: float }],
        }}
      >
        <View
          style={[
            styles.grass,
            {
              top: grassTop,
              width: islandWidth,
              height: islandWidth * 0.27,
              borderRadius: islandWidth,
            },
          ]}
        />

        <View
          style={{
            position: "absolute",
            top: grassTop + islandWidth * 0.18,
            left: islandWidth * 0.12,
            width: 0,
            height: 0,
            borderLeftWidth: islandWidth * 0.38,
            borderRightWidth: islandWidth * 0.38,
            borderTopWidth: rockHeight,
            borderLeftColor: "transparent",
            borderRightColor: "transparent",
            borderTopColor: "#50362d",
          }}
        />

        <View
          style={{
            position: "absolute",
            top: grassTop + islandWidth * 0.18,
            left: islandWidth * 0.31,
            width: 0,
            height: 0,
            borderLeftWidth: islandWidth * 0.19,
            borderRightWidth: islandWidth * 0.19,
            borderTopWidth: rockHeight * 0.88,
            borderLeftColor: "transparent",
            borderRightColor: "transparent",
            borderTopColor: "#6b4a3b",
            opacity: 0.72,
          }}
        />

        {level >= 5 ? (
          <LinearGradient
            colors={["#e0f2fe", "#38bdf8", "rgba(14,116,144,0.2)"]}
            style={{
              position: "absolute",
              top: grassTop + islandWidth * 0.15,
              left: islandWidth * 0.57,
              width: islandWidth * 0.065,
              height: rockHeight * 0.88,
              borderRadius: 999,
            }}
          />
        ) : null}

        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: islandWidth / 2 - 38,
            top: grassTop - 74,
            width: 76,
            height: 76,
            borderRadius: 76,
            backgroundColor: "#22d3ee",
            opacity: pulse.interpolate({
              inputRange: [0, 1],
              outputRange: [0.2, 0.55],
            }),
            transform: [
              {
                scale: pulse.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.88, 1.16],
                }),
              },
            ],
          }}
        />

        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: islandWidth / 2 - 15,
            top: grassTop - 50,
            width: 0,
            height: 0,
            borderLeftWidth: 15,
            borderRightWidth: 15,
            borderBottomWidth: 36,
            borderLeftColor: "transparent",
            borderRightColor: "transparent",
            borderBottomColor: "#67e8f9",
            transform: [{ rotate: "180deg" }],
          }}
        />

        {level >= 1 ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: islandWidth * 0.12,
              top: grassTop - 84,
              width: 68,
              height: 102,
            }}
          >
            <View
              style={{
                position: "absolute",
                left: 28,
                bottom: 0,
                width: 13,
                height: 50,
                borderRadius: 8,
                backgroundColor: "#7c4a2d",
                borderWidth: 1,
                borderColor: "#a66a42",
              }}
            />
            <View
              style={{
                position: "absolute",
                left: 4,
                top: 9,
                width: 50,
                height: 50,
                borderRadius: 30,
                backgroundColor: "#2f9e62",
                borderWidth: 2,
                borderColor: "#71e2a7",
              }}
            />
            <View
              style={{
                position: "absolute",
                right: 0,
                top: 18,
                width: 43,
                height: 43,
                borderRadius: 28,
                backgroundColor: "#238653",
                borderWidth: 2,
                borderColor: "#71e2a7",
              }}
            />
            <View
              style={{
                position: "absolute",
                left: 18,
                top: 0,
                width: 43,
                height: 43,
                borderRadius: 28,
                backgroundColor: "#39ad6e",
                borderWidth: 2,
                borderColor: "#86efac",
              }}
            />
          </View>
        ) : null}

        {ISLAND_MILESTONES.map((milestone) => {
          const unlocked = level >= milestone.level;
          const selected = selectedId === milestone.id;
          const position =
            positions[milestone.id as keyof typeof positions];

          return (
            <Pressable
              key={milestone.id}
              onPress={() => onSelect(milestone)}
              style={({ pressed }) => [
                styles.landmark,
                {
                  left: position.left,
                  top: position.top,
                  borderColor: selected
                    ? "#f8fafc"
                    : unlocked
                    ? "#67e8f9"
                    : "#64748b",
                  backgroundColor: unlocked
                    ? selected
                      ? "rgba(14,165,233,0.94)"
                      : "rgba(2,132,199,0.84)"
                    : "rgba(15,23,42,0.84)",
                  opacity: unlocked ? 1 : 0.72,
                  transform: [
                    { scale: pressed ? 0.92 : selected ? 1.08 : 1 },
                  ],
                },
              ]}
            >
              <Ionicons
                name={
                  unlocked
                    ? (milestone.icon as any)
                    : "lock-closed"
                }
                color={unlocked ? "#f8fafc" : "#94a3b8"}
                size={17}
              />
              <Text style={styles.landmarkLabel} numberOfLines={1}>
                {unlocked ? milestone.shortTitle : `Lv ${milestone.level}`}
              </Text>
            </Pressable>
          );
        })}
        {friendshipDiscoveries.map(
          (discovery, index) => {
            const base =
              discoveryPositions[
                discovery.zone
              ];
            const sameZoneIndex =
              friendshipDiscoveries
                .slice(0, index)
                .filter(
                  (item) =>
                    item.zone ===
                    discovery.zone
                ).length;
            const isReadingResident =
              discovery.kind ===
                "resident" &&
              discovery.companionId.includes(
                "reading_buddy"
              );
            const left =
              isReadingResident
                ? islandWidth * 0.18
                : base.left +
                  (sameZoneIndex % 3) * 27;
            const top =
              isReadingResident
                ? grassTop + 3
                : base.top +
                  Math.floor(
                    sameZoneIndex / 3
                  ) *
                    25;
            const selected =
              selectedDiscoveryKey ===
              discovery.key;

            return (
              <Pressable
                key={discovery.key}
                onPress={() =>
                  onSelectDiscovery(
                    discovery
                  )
                }
                style={({ pressed }) => [
                  styles.discoveryMarker,
                  {
                    left,
                    top,
                    borderColor: selected
                      ? "#f8fafc"
                      : discovery.accent,
                    backgroundColor:
                      discovery.kind ===
                      "resident"
                        ? "rgba(2,8,23,0.88)"
                        : `${discovery.accent}33`,
                    transform: [
                      {
                        scale: pressed
                          ? 0.9
                          : selected
                          ? 1.12
                          : 1,
                      },
                    ],
                  },
                ]}
              >
                {discovery.kind ===
                  "resident" &&
                discovery.image ? (
                  <Image
                    source={
                      discovery.image
                    }
                    style={
                      styles.discoveryResidentImage
                    }
                    resizeMode="contain"
                  />
                ) : (
                  <Ionicons
                    name={
                      discovery.icon as any
                    }
                    color={
                      discovery.accent
                    }
                    size={17}
                  />
                )}

                <View
                  style={[
                    styles.discoveryKindDot,
                    {
                      backgroundColor:
                        discovery.kind ===
                        "resident"
                          ? "#34d399"
                          : "#facc15",
                    },
                  ]}
                />
              </Pressable>
            );
          }
        )}
      </Animated.View>

      <View style={styles.sceneHint}>
        <Ionicons name="hand-left-outline" color="#bae6fd" size={14} />
        <Text style={styles.sceneHintText}>
          Tap landmarks or friendship rewards
        </Text>
      </View>
    </View>
  );
}

class IslandSceneBoundary extends React.Component<
  React.PropsWithChildren<{ onError: () => void; onRetry?: () => void; fallback?: React.ReactNode }>,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <View style={styles.sceneUnavailable}>
        <Text accessibilityRole="header" style={styles.sceneUnavailableTitle}>
          Nova Island needs 3D graphics
        </Text>
        <Text style={styles.sceneUnavailableText}>
          {Platform.OS === "web"
            ? "This browser couldn’t start WebGL. Enable hardware acceleration or open Nova Tutoring on your phone to explore the island in 3D."
            : "3D graphics couldn’t start on this device. Retry to load the island again."}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            this.props.onRetry?.();
            this.setState({ failed: false });
          }}
          style={styles.refresh}
        >
          <Text style={styles.nextText}>Retry 3D</Text>
        </Pressable>
        {this.props.fallback}
      </View>
    );
  }
}

export default function IslandScreen() {
  const { ready, session } = useUser();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#06121a" }}>
        <ActivityIndicator color="#67e8f9" accessibilityLabel="Loading Island" />
      </View>
    );
  }
  const owner = session?.user?.id ?? null;
  return <IslandScreenBody key={owner ?? "guest"} owner={owner} />;
}
function IslandScreenBody({ owner }: { owner: string | null }) {
  const { width, height: windowHeight } = useWindowDimensions();
  const [walking, setWalking] = useState(false);
  const [sceneRetry, setSceneRetry] = useState(0);
  const [sceneHeight, setSceneHeight] = useState(windowHeight);
  const page = useRef<ScrollView>(null);
  const overviewOffset = useRef(0);
  const restoreOverview = useRef(false);
  const onWalkingChange = React.useCallback((active: boolean) => {
    restoreOverview.current = !active;
    setWalking(active);
    if (active) page.current?.scrollTo({ y: 0, animated: false });
  }, []);
  const router = useRouter();
  const dailyQuests =
    useDailyQuests();
  const {
    supabaseUserId,
  } = useUser();
  const {
    activeCompanionId,
    activeCompanion,
    friendshipPoints,
    ownedCompanions,
  } = useCompanion();
  const {
    islandLevel,
    islandXp,
    xpToNext,
    progress,
    islandStage,
    nextUnlock,
    loading,
    ready,
    lastGain,
    lastGainReason,
    lastGainToken,
    todayFromQuiz,
    todayFromBrainteasers,
    todayFromAsk,
    todayFromLogin,
    todayFromOther,
    totalToday,
    refreshIsland,
  } = useIsland();

  const shore=useDistrictView(owner,islandLevel);
  const [focusedDistrict,setFocusedDistrict]=useState<keyof typeof districts|null>(null);
  const focused=focusedDistrict && shore.ids.includes(focusedDistrict)?focusedDistrict:null;
  const islandBuilder = useIslandBuilder();
  const islandDecorations =
    useIslandDecorations();

  const dailyQuestTotalCount =
    Math.max(
      1,
      dailyQuests.quests.length
    );

  const dailyQuestBonusReady =
    dailyQuests.ready &&
    dailyQuests.allComplete &&
    !dailyQuests.bonusClaimed;
  const dailyQuestAllClaimed =
    dailyQuests.ready &&
    dailyQuests.quests.length > 0 &&
    dailyQuests.quests.every(
      (quest) =>
        quest.claimed
    );

  const dailyQuestRewardReady =
    dailyQuests.ready &&
    (
      dailyQuests.claimableCount > 0 ||
      dailyQuestBonusReady
    );

  const openDailyQuests =
    () => {
      try {
        if (Platform.OS !== "web") {
          void Haptics.selectionAsync();
        }
      } catch {}

      router.push(
        "/daily-quests?from=island" as any
      );
    };

  const islandGuideOwner =
    supabaseUserId || "guest";

  const [
    showIslandGuide,
    setShowIslandGuide,
  ] = useState(false);

  const [
    learningPulseToken,
    setLearningPulseToken,
  ] = useState(0);

  const [
    learningPulseSource,
    setLearningPulseSource,
  ] = useState("");

  const [
    reactionMilestoneId,
    setReactionMilestoneId,
  ] = useState<string | null>(
    null
  );

  const [
    dailyQuestCelebrationToken,
    setDailyQuestCelebrationToken,
  ] = useState(0);

  const dailyQuestCelebrationCheckRef =
    useRef("");

  useEffect(() => {
    if (!ready) {
      return;
    }

    let cancelled = false;

    const consumeLearningSignal =
      async () => {
        const signalKey =
          `${ISLAND_ALIVE_SIGNAL_PREFIX}${islandGuideOwner}`;
        const seenKey =
          `${ISLAND_ALIVE_SEEN_PREFIX}${islandGuideOwner}`;

        try {
          const [
            rawSignal,
            rawSeen,
          ] =
            await Promise.all([
              AsyncStorage.getItem(
                signalKey
              ),
              AsyncStorage.getItem(
                seenKey
              ),
            ]);

          if (
            cancelled ||
            !rawSignal
          ) {
            return;
          }

          const parsed =
            JSON.parse(
              rawSignal
            );

          const signalAt =
            Number(
              parsed?.at || 0
            );

          const seenAt =
            Number(
              rawSeen || 0
            );

          const ageMs =
            Date.now() -
            signalAt;

          if (
            !Number.isFinite(
              signalAt
            ) ||
            signalAt <= 0 ||
            signalAt <= seenAt ||
            ageMs < 0 ||
            ageMs >
              24 * 60 * 60 * 1000
          ) {
            return;
          }

          const source =
            String(
              parsed?.source ||
                "other"
            );

          setLearningPulseSource(
            source
          );

          const preferredMilestone =
            source === "quiz"
              ? "nova_library"
              : source === "ask"
              ? "study_grove"
              : source ===
                "brainteasers"
              ? "whisperwind_mill"
              : "starlight_garden";

          const preferred =
            ISLAND_MILESTONES.find(
              (milestone) =>
                milestone.id ===
                preferredMilestone
            );

          setReactionMilestoneId(
            preferred &&
              preferred.level <=
                islandLevel
              ? preferred.id
              : "study_grove"
          );

          setLearningPulseToken(
            signalAt
          );

          await AsyncStorage.setItem(
            seenKey,
            String(
              signalAt
            )
          );
        } catch (error) {
          console.warn(
            "[IslandAlive] could not consume learning signal",
            error
          );
        }
      };

    void consumeLearningSignal();

    return () => {
      cancelled = true;
    };
  }, [
    islandGuideOwner,
    islandLevel,
    ready,
  ]);

  useEffect(() => {
    if (
      !dailyQuests.ready ||
      !dailyQuests.allComplete
    ) {
      return;
    }

    const celebrationKey =
      `${DAILY_QUEST_CELEBRATION_PREFIX}${islandGuideOwner}:${dailyQuests.dateKey}`;

    if (
      dailyQuestCelebrationCheckRef.current ===
      celebrationKey
    ) {
      return;
    }

    dailyQuestCelebrationCheckRef.current =
      celebrationKey;

    let cancelled = false;

    const runCelebrationCheck =
      async () => {
        try {
          const seen =
            await AsyncStorage.getItem(
              celebrationKey
            );

          if (
            cancelled ||
            seen === "seen"
          ) {
            return;
          }

          await AsyncStorage.setItem(
            celebrationKey,
            "seen"
          );

          if (!cancelled) {
            setDailyQuestCelebrationToken(
              Date.now()
            );
          }
        } catch (error) {
          console.warn(
            "[DailyQuestCelebration] state failed",
            error
          );

          if (!cancelled) {
            setDailyQuestCelebrationToken(
              Date.now()
            );
          }
        }
      };

    void runCelebrationCheck();

    return () => {
      cancelled = true;
    };
  }, [
    dailyQuests.ready,
    dailyQuests.allComplete,
    dailyQuests.dateKey,
    islandGuideOwner,
  ]);

  useEffect(() => {
    if (!reactionMilestoneId) {
      return;
    }

    const timer =
      setTimeout(() => {
        setReactionMilestoneId(
          null
        );
      }, 6500);

    return () => {
      clearTimeout(timer);
    };
  }, [reactionMilestoneId]);

  useEffect(() => {
    if (!islandBuilder.ready) {
      return;
    }

    let cancelled = false;

    const showGuideIfNeeded =
      async () => {
        const key =
          `${ISLAND_GUIDE_PREFIX}${islandGuideOwner}`;

        try {
          const seen =
            await AsyncStorage.getItem(
              key
            );

          if (
            cancelled ||
            seen === "seen"
          ) {
            return;
          }

          await AsyncStorage.setItem(
            key,
            "seen"
          );

          if (!cancelled) {
            setShowIslandGuide(
              true
            );
          }
        } catch (error) {
          console.warn(
            "[IslandGuide] state failed",
            error
          );

          if (!cancelled) {
            setShowIslandGuide(
              true
            );
          }
        }
      };

    const timer =
      setTimeout(
        showGuideIfNeeded,
        550
      );

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    islandBuilder.ready,
    islandGuideOwner,
  ]);

  const [
    selectedBuilderPlacementId,
    setSelectedBuilderPlacementId,
  ] = useState<string | null>(null);

  const [
    selectedDecorationPlacementId,
    setSelectedDecorationPlacementId,
  ] = useState<string | null>(null);

  const [paper, setPaper] = useState<IslandPaper | "error" | null>(null);
  const [archiveAvailable, setArchiveAvailable] = useState(false);
  const [libraryNotebookUnlocked, setLibraryNotebookUnlocked] = useState(false);
  const paperRequest = useRef(0);

  useFocusEffect(
    React.useCallback(() => {
      let active = true;
      void readPages(owner).then(found => {
        if (!active) return;
        setLibraryNotebookUnlocked(found.has("notebook") || canFind("notebook", found));
        setArchiveAvailable(found.has("garden"));
      }).catch(() => {
        if (!active) return;
        setLibraryNotebookUnlocked(false);
        setArchiveAvailable(false);
      });
      return () => {
        active = false;
        paperRequest.current++;
        setPaper(null);
      };
    }, [owner])
  );

  async function openPaper(id: IslandPaper) {
    const request = ++paperRequest.current;
    try {
      if (id !== "garden") {
        const found = await readPages(owner);
        if (request !== paperRequest.current || (!found.has(id) && !canFind(id, found))) return;
      }
      if (await findPage(id, owner) && request === paperRequest.current) {
        setPaper(id);
        if (id === "garden") setArchiveAvailable(true);
      }
    } catch {
      if (request === paperRequest.current) setPaper("error");
    }
  }

  useEffect(() => {
    if (
      islandBuilder.isEditing
    ) {
      setSelectedDecorationPlacementId(
        null
      );
    }
  }, [
    islandBuilder.isEditing,
  ]);

  const selectedBuilderPlacement =
    useMemo(
      () =>
        islandBuilder.placements.find(
          (placement) =>
            placement.placementId ===
            selectedBuilderPlacementId
        ) ?? null,
      [
        islandBuilder.placements,
        selectedBuilderPlacementId,
      ]
    );

  const contentWidth = Math.min(Math.max(width - 24, 300), 720);

  const friendshipSummaries =
    useMemo<FriendshipSummary[]>(() => {
      return Object.entries(
        friendshipPoints
      )
        .map(([companionId, points]) => {
          const profile =
            getCommonCompanionFriendshipProfile(
              companionId
            );

          if (!profile) return null;

          const progress =
            getFriendshipProgress(points);

          return {
            companionId: profile.id,
            title: profile.title,
            shortLabel:
              profile.shortLabel,
            accent: profile.accent,
            emoji:
              profile.friendshipEmoji,
            points,
            level: progress.level,
            stage: progress.stage,
            keepsakeUnlocked:
              !!getIslandKeepsakeForCompanion(
                profile.id,
                points
              ),
            residentUnlocked:
              !!getIslandResidentForCompanion(
                profile.id,
                points
              ),
          };
        })
        .filter(item => item !== null)
        .sort(
          (a, b) =>
            b.level - a.level ||
            b.points - a.points
        );
    }, [friendshipPoints]);

  const friendshipDiscoveries =
    useMemo<FriendshipDiscovery[]>(() => {
      const discoveries:
        FriendshipDiscovery[] = [];

      for (const summary of friendshipSummaries) {
        const profile =
          getCommonCompanionFriendshipProfile(
            summary.companionId
          );
        const companion =
          COMPANIONS.find(
            (item) =>
              item.canonId ===
                summary.companionId ||
              item.id ===
                summary.companionId
          );

        if (!profile) continue;

        const keepsake =
          getIslandKeepsakeForCompanion(
            profile.id,
            summary.points
          );

        if (keepsake) {
          discoveries.push({
            key: `${profile.id}:keepsake`,
            kind: "keepsake",
            companionId: profile.id,
            companionTitle:
              profile.title,
            friendshipLevel:
              summary.level,
            title: keepsake.title,
            description:
              keepsake.description,
            accent: profile.accent,
            icon: keepsake.icon,
            image: null,
            zone:
              resolvedDiscoveryZone(
                keepsake,
                islandLevel
              ),
          });
        }

        const resident =
          getIslandResidentForCompanion(
            profile.id,
            summary.points
          );

        if (resident) {
          const residentZone =
            profile.id.includes(
              "reading_buddy"
            ) &&
            isIslandRequirementUnlocked(
              "study_grove",
              islandLevel
            )
              ? "grove"
              : resolvedDiscoveryZone(
                  resident,
                  islandLevel
                );

          discoveries.push({
            key: `${profile.id}:resident`,
            kind: "resident",
            companionId: profile.id,
            companionTitle:
              profile.title,
            friendshipLevel:
              summary.level,
            title: resident.title,
            description:
              resident.description,
            accent: profile.accent,
            icon: "paw-outline",
            image:
              companion?.image ?? null,
            zone: residentZone,
          });
        }
      }

      return discoveries;
    }, [
      friendshipSummaries,
      islandLevel,
    ]);

  const sceneDiscoveries =
    useMemo<Island3DDiscovery[]>(
      () => {
        const base =
          friendshipDiscoveries.map(
            (item) => ({
              key: item.key,
              kind: item.kind,
              title: item.title,
              accent: item.accent,
              zone: item.zone,
              companionId:
                item.companionId,
            })
          );

        const visitorProfile =
          getCommonCompanionFriendshipProfile(
            activeCompanionId
          );

        if (
          !visitorProfile ||
          !activeCompanion
        ) {
          return base;
        }

        const visitorPoints =
          Number(
            friendshipPoints[
              visitorProfile.id
            ] ??
              friendshipPoints[
                activeCompanionId ||
                  ""
              ] ??
              0
          );

        const permanentResident =
          getIslandResidentForCompanion(
            visitorProfile.id,
            visitorPoints
          );

        if (permanentResident) {
          return base;
        }

        return [
          ...base,
          {
            key:
              `equipped-visitor:${visitorProfile.id}`,
            kind:
              "resident" as const,
            title:
              `${visitorProfile.title} is visiting`,
            accent:
              visitorProfile.accent,
            zone:
              "open_grass" as const,
            companionId:
              visitorProfile.id,
          },
        ];
      },
      [
        activeCompanion,
        activeCompanionId,
        friendshipDiscoveries,
        friendshipPoints,
      ]
    );

  const latestUnlockedId = useMemo(
    () =>
      [...ISLAND_MILESTONES]
        .reverse()
        .find((milestone) => islandLevel >= milestone.level)?.id ??
      ISLAND_MILESTONES[0].id,
    [islandLevel]
  );

  const [selectedId, setSelectedId] = useState(latestUnlockedId);
  const [
    selectedDiscoveryKey,
    setSelectedDiscoveryKey,
  ] = useState<string | null>(null);

  /*
   * The 3D viewport reports every touch immediately. While it is active,
   * the surrounding page may not scroll or steal a vertical orbit gesture.
   */
  const [
    sceneInteracting,
    setSceneInteracting,
  ] = useState(false);

  useFocusEffect(
    React.useCallback(() => {
      return () => {
        setSceneInteracting(false);
      };
    }, [])
  );

  const gainAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setSelectedId((current) => {
      const selected = ISLAND_MILESTONES.find(
        (milestone) => milestone.id === current
      );

      return selected && selected.level <= islandLevel
        ? current
        : latestUnlockedId;
    });
  }, [islandLevel, latestUnlockedId]);

  useEffect(() => {
    if (!lastGain || lastGainToken <= 0) return;

    gainAnim.setValue(0);
    const animation = Animated.sequence([
      Animated.spring(gainAnim, {
        toValue: 1,
        friction: 6,
        tension: 90,
        useNativeDriver: true,
      }),
      Animated.delay(1700),
      Animated.timing(gainAnim, {
        toValue: 0,
        duration: 350,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => {
      animation.stop();
      gainAnim.stopAnimation();
    };
  }, [gainAnim, lastGain, lastGainToken]);

  const selected =
    ISLAND_MILESTONES.find((milestone) => milestone.id === selectedId) ??
    ISLAND_MILESTONES[0];

  const selectedUnlocked = islandLevel >= selected.level;


  const selectedDiscovery =
    friendshipDiscoveries.find(
      (item) =>
        item.key ===
        selectedDiscoveryKey
    ) ?? null;

  const selectedDecorationPlacement =
    islandDecorations.committedPlacements.find(
      (placement) =>
        placement.placementId ===
        selectedDecorationPlacementId
    ) ?? null;

  const selectedDecoration =
    selectedDecorationPlacement
      ? ISLAND_DECORATION_CATALOG_BY_ID[
          selectedDecorationPlacement.itemId
        ] ?? null
      : null;

  const selectedDecorationOwnership =
    selectedDecoration
      ? islandDecorations.getOwnershipInfo(
          selectedDecoration.id
        )
      : null;

  const selectedDecorationSince =
    formatIslandCollectionDate(
      selectedDecorationOwnership?.firstAcquiredAt ??
        null
    );

  const selectedDecorationSourceLabel =
    selectedDecoration
      ? getIslandDecorationSourceLabel(
          selectedDecoration
        )
      : null;

  const selectedDecorationCollectionLabel =
    selectedDecoration
      ? getIslandDecorationCollectionLabel(
          selectedDecoration
        )
      : null;

  const selectedDecorationExclusivityLabel =
    selectedDecoration
      ? getIslandDecorationExclusivityLabel(
          selectedDecoration
        )
      : null;

  const seventeenthStarTelescopeIds =
    useMemo(() => {
      const placements =
        islandDecorations.committedPlacements;
      const lanterns =
        placements.filter((placement) => {
          const model =
            ISLAND_DECORATION_CATALOG_BY_ID[
              placement.itemId
            ]?.model;

          return (
            model === "lantern" ||
            model === "star_lantern"
          );
        });

      const telescopeIds =
        new Set<string>();

      for (const telescope of placements) {
        if (
          telescope.itemId !==
          "star_telescope"
        ) {
          continue;
        }

        const nearbyLantern =
          lanterns.some((lantern) => {
            const dx =
              lantern.transform.x -
              telescope.transform.x;
            const dz =
              lantern.transform.z -
              telescope.transform.z;

            return (
              Math.hypot(dx, dz) <= 4.5
            );
          });

        if (nearbyLantern) {
          telescopeIds.add(
            telescope.placementId
          );
        }
      }

      return telescopeIds;
    }, [
      islandDecorations.committedPlacements,
    ]);

  const selectedDecorationDescription =
    selectedDecoration?.description ?? "";

  const sourceValues = {
    quiz: todayFromQuiz,
    brainteasers: todayFromBrainteasers,
    ask: todayFromAsk,
    login: todayFromLogin,
  };

  const inspect = (milestone: IslandMilestone) => {
    try {
      if (Platform.OS !== "web") void Haptics.selectionAsync();
    } catch {}

    setSelectedDiscoveryKey(null);
    setSelectedDecorationPlacementId(
      null
    );
    setSelectedId(milestone.id);
  };

  const inspectDiscovery = (
    discovery: FriendshipDiscovery
  ) => {
    try {
      if (Platform.OS !== "web") {
        void Haptics.selectionAsync();
      }
    } catch {}

    setSelectedDecorationPlacementId(
      null
    );
    setSelectedDiscoveryKey(
      discovery.key
    );
  };

  const visitingProfile =
    getCommonCompanionFriendshipProfile(
      activeCompanionId
    );

  const visitingPoints =
    visitingProfile
      ? Number(
          friendshipPoints[
            visitingProfile.id
          ] ??
            friendshipPoints[
              activeCompanionId ||
                ""
            ] ??
            0
        )
      : 0;

  const visitingResident =
    visitingProfile
      ? getIslandResidentForCompanion(
          visitingProfile.id,
          visitingPoints
        )
      : null;

  const hasTemporaryVisitor =
    !!(
      visitingProfile &&
      activeCompanion &&
      !visitingResident
    );

  const reactionTitle =
    reactionMilestoneId
      ? ISLAND_MILESTONES.find(
          (milestone) =>
            milestone.id ===
            reactionMilestoneId
        )?.shortTitle ??
        "island"
      : null;

  const novaIslandMessage =
    dailyQuestBonusReady
      ? "The Daily Quest chest is blazing with bonus light. You finished every quest — there’s a bonus waiting for you."
      : dailyQuests.claimableCount > 0
      ? `The Daily Quest chest is glowing. You have ${dailyQuests.claimableCount} quest reward${dailyQuests.claimableCount === 1 ? "" : "s"} ready to claim.`
      : learningPulseSource ===
          "quiz" &&
    reactionTitle
      ? `That quiz sent fresh learning energy into the ${reactionTitle}. I love seeing the island react to your progress.`
      : learningPulseSource ===
          "ask" &&
        reactionTitle
      ? `That question woke up the ${reactionTitle}. Curiosity really does power this place.`
      : learningPulseSource ===
          "brainteasers" &&
        reactionTitle
      ? `Nice work — that brainteaser gave the ${reactionTitle} a little extra spark.`
      : hasTemporaryVisitor &&
        visitingProfile
      ? `${visitingProfile.title} stopped by to explore with you. At Friendship Level 6, this companion can become a permanent island resident.`
      : totalToday > 0
      ? `The island is still carrying ${totalToday} XP of learning energy from today. The Study Spirits have plenty to do.`
      : nextUnlock
      ? `Keep learning. I can already feel something forming for Island Level ${nextUnlock.level}.`
      : "The island is awake. Explore for a bit — the Study Spirits are making their rounds.";

  const happeningSeed =
    Math.floor(
      Date.now() /
        (60 * 60 * 1000)
    ) +
    islandLevel;

  const islandHappenings =
    dailyQuestRewardReady
      ? [
          dailyQuestBonusReady
            ? "The Daily Quest chest is blazing with bonus light."
            : "The Daily Quest chest is humming with unclaimed rewards.",
          "The quest board is tracking today’s learning goals.",
          "Study Spirits keep circling the Daily Quest station.",
        ]
      : hasTemporaryVisitor &&
        visitingProfile
      ? [
          `${visitingProfile.title} is visiting the central island.`,
          "Fireflies are drifting through the island air.",
          "Study Spirits are traveling between your unlocked landmarks.",
        ]
      : [
          "Study Spirits are traveling between your unlocked landmarks.",
          "Fireflies are drifting through the island air.",
          "Learning energy is circulating around the central island.",
        ];

  const islandHappening =
    islandHappenings[
      Math.abs(
        happeningSeed
      ) %
        islandHappenings.length
    ];

  const sceneSelectedMilestoneId =
    islandBuilder.isEditing
      ? selectedBuilderPlacement?.itemId ??
        ""
      : reactionMilestoneId ??
        selectedId;

  return (
    <LinearGradient
      colors={["#020617", "#07142a", "#03111f"]}
      style={styles.container}
    >
      <ScrollView
        ref={page}
        onLayout={event => {
          const height = event.nativeEvent.layout.height;
          if (height > 0) setSceneHeight(height);
        }}
        onScroll={event => {
          if (!walking && !restoreOverview.current) {
            overviewOffset.current = Math.max(0, event.nativeEvent.contentOffset.y);
          }
        }}
        scrollEventThrottle={32}
        onContentSizeChange={() => {
          if (!walking && restoreOverview.current) {
            restoreOverview.current = false;
            page.current?.scrollTo({ y: overviewOffset.current, animated: false });
          }
        }}
        contentContainerStyle={walking ? { width: "100%" } : [styles.content, { width: contentWidth }]}
        showsVerticalScrollIndicator={false}
        scrollEnabled={
          !walking && !sceneInteracting
        }
        bounces={
          !walking && !sceneInteracting
        }
        directionalLockEnabled
        disableScrollViewPanResponder={
          walking || sceneInteracting
        }
      >
        <View style={walking && { display: "none" }}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={styles.onlineBadge}>
              <View style={styles.onlineDot} />
              <Text style={styles.onlineText}>ISLAND FOUNDATION ONLINE</Text>
            </View>
            <Text style={styles.title}>Nova Island</Text>
            <Text style={styles.subtitle}>
              Your real learning is shaping a world in the sky.
            </Text>
          </View>

          <View
            style={
              styles.headerActions
            }
          >
            <Pressable
              onPress={() =>
                setShowIslandGuide(
                  true
                )
              }
              style={({
                pressed,
              }) => [
                styles.help,
                {
                  opacity:
                    pressed
                      ? 0.72
                      : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Island Builder help"
            >
              <Ionicons
                name="help"
                color="#c4b5fd"
                size={20}
              />
            </Pressable>

            <Pressable
              onPress={() =>
                void refreshIsland()
              }
              disabled={loading}
              style={({
                pressed,
              }) => [
                styles.refresh,
                {
                  opacity: loading
                    ? 0.55
                    : pressed
                    ? 0.72
                    : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Refresh island"
            >
              {loading ? (
                <ActivityIndicator
                  size="small"
                  color="#67e8f9"
                />
              ) : (
                <Ionicons
                  name="refresh"
                  color="#67e8f9"
                  size={20}
                />
              )}
            </Pressable>
          </View>
        </View>

        <View style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <View>
              <Text style={styles.stage}>
                {ready ? islandStage : loading ? "Waking your island…" : "Progress unavailable. Tap Refresh island to retry."}
              </Text>
              <Text style={styles.level}>Island Level {islandLevel}</Text>
            </View>
            <Text style={styles.xp}>
              {islandXp} / {xpToNext} XP
            </Text>
          </View>

          <View style={styles.track}>
            <LinearGradient
              colors={["#22d3ee", "#38bdf8", "#a78bfa"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[
                styles.fill,
                { width: `${Math.max(0.02, progress) * 100}%` },
              ]}
            />
          </View>

          <View style={styles.nextRow}>
            <Ionicons
              name={nextUnlock ? "lock-open-outline" : "sparkles"}
              color="#bae6fd"
              size={15}
            />
            <Text style={styles.nextText}>
              {nextUnlock
                ? `A mystery discovery awakens at Level ${nextUnlock.level}`
                : "Every foundation landmark is awake"}
            </Text>
          </View>
        </View>

        <Pressable accessibilityRole="button" onPress={() => router.push("/interest-garden" as never)} style={styles.nextRow}>
          <Text style={styles.nextText}>Visit my Island interest garden</Text>
        </Pressable>

        {shore.ids.length>0 && !islandBuilder.isEditing && <View>
          <Pressable accessibilityRole="button" onPress={()=>{setFocusedDistrict(null);shore.setVisit(!shore.visiting);}} style={styles.nextRow}>
            <Text style={styles.nextText}>{shore.visiting?"Return to Island center":"Visit district shore"}</Text>
          </Pressable>
          {shore.visiting && <Text style={styles.nextText}>{shore.ids.map(id=>districts[id].name).join(" · ")}</Text>}
          {shore.visiting && <View style={{gap:4}}>
            {shore.ids.map(id=><Pressable key={id} accessibilityRole="button" accessibilityState={{selected:focused===id}} onPress={()=>setFocusedDistrict(id)} style={[styles.nextRow,{minHeight:44}]}>
              <Text style={styles.nextText}>Look closer at {districts[id].name}</Text></Pressable>)}
            {focused && <Pressable accessibilityRole="button" onPress={()=>router.push({pathname:"/discover",params:{districtLesson:districts[focused].lessons[0],fromShore:"1"}} as never)} style={[styles.nextRow,{minHeight:44}]}><Text style={styles.nextText}>Enter {districts[focused].name} attraction</Text></Pressable>}
          </View>}
          {shore.visiting && <ShoreAmbience key={owner ?? "guest"}/>}
          {shore.visiting && !shore.reduced && <Pressable accessibilityRole="button" onPress={shore.motion||shore.celebrating?shore.stop:shore.play} style={styles.nextRow}>
            <Text style={styles.nextText}>{shore.motion||shore.celebrating?"Skip animation":"Watch the district residents"}</Text>
          </Pressable>}
        </View>}
        {archiveAvailable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Review recovered notes"
            onPress={() => router.push("/archive" as any)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              borderWidth: 1,
              borderColor: "rgba(214,164,71,0.48)",
              backgroundColor: "rgba(97,58,18,0.16)",
              borderRadius: 13,
              paddingHorizontal: 14,
              paddingVertical: 12,
              marginBottom: 10,
            }}
          >
            <Ionicons name="document-text-outline" color="#d6a447" size={21} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#f2d28b", fontWeight: "900", fontSize: 12, letterSpacing: 0.8 }}>N.V. / RETAINED NOTES</Text>
              <Text style={{ color: "#d9c5a0", fontSize: 12, marginTop: 3 }}>Pieces of the same story. Review what you've found.</Text>
            </View>
            <Ionicons name="chevron-forward" color="#d6a447" size={18}/>
          </Pressable>
        ) : null}

        </View>
        <View style={walking ? undefined : styles.sceneCard}>
          <IslandSceneBoundary
            onError={() => {
              setSceneInteracting(false);
              if (walking) onWalkingChange(false);
            }}
            onRetry={() => setSceneRetry((value) => value + 1)}
            fallback={(
              <View style={{ gap: 8, marginTop: 12 }}>
                <Text style={styles.sceneUnavailableText}>
                  The garden paper and library notebook can still be opened here, or you can ask Nova.
                </Text>
                <Pressable accessibilityRole="button" onPress={() => void openPaper("garden")} style={styles.refresh}>
                  <Text style={styles.nextText}>Open the garden paper</Text>
                </Pressable>
                {libraryNotebookUnlocked ? (
                  <Pressable accessibilityRole="button" onPress={() => void openPaper("notebook")} style={styles.refresh}>
                    <Text style={styles.nextText}>Open the library notebook</Text>
                  </Pressable>
                ) : null}
                <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/ask" as never)} style={styles.refresh}>
                  <Text style={styles.nextText}>Ask Nova</Text>
                </Pressable>
              </View>
            )}
          >
          <LazyNovaIslandScene
            key={sceneRetry}
            retryKey={sceneRetry}
            onWalkingChange={onWalkingChange}
            onDistrictPress={setFocusedDistrict}
            focusedDistrict={focused}
            districtIds={shore.ids}
            visitingShore={shore.visiting && !islandBuilder.isEditing}
            reduceResidentMotion={shore.reduced}
            residentMotion={!shore.reduced && shore.motion}
            construction={!shore.reduced && shore.celebrating}
            height={
              walking ? sceneHeight : islandBuilder.isEditing
                ? contentWidth >= 560
                  ? 640
                  : 570
                : contentWidth >= 560
                ? 520
                : 460
            }
            level={islandLevel}
            learningPulseToken={
              learningPulseToken
            }
            dailyQuestReady={
              dailyQuests.ready
            }
            dailyQuestCompletedCount={
              dailyQuests.completedCount
            }
            dailyQuestTotalCount={
              dailyQuestTotalCount
            }
            dailyQuestClaimableCount={
              dailyQuests.claimableCount
            }
            dailyQuestAllComplete={
              dailyQuests.allComplete
            }
            dailyQuestBonusClaimed={
              dailyQuests.bonusClaimed
            }
            dailyQuestAllClaimed={
              dailyQuestAllClaimed
            }
            dailyQuestCelebrationToken={
              dailyQuestCelebrationToken
            }
            onOpenDailyQuests={
              openDailyQuests
            }
            onOpenArgEntryNote={() => void openPaper("garden")}
            libraryNotebookUnlocked={libraryNotebookUnlocked}
            onOpenLibraryNotebook={() => void openPaper("notebook")}
            selectedMilestoneId={
              sceneSelectedMilestoneId
            }
            selectedDiscoveryKey={
              islandBuilder.isEditing
                ? null
                : selectedDiscoveryKey
            }
            selectedDecorationPlacementId={
              islandBuilder.isEditing
                ? null
                : selectedDecorationPlacementId
            }
            discoveries={
              sceneDiscoveries
            }
            legendaryCompanionIds={
              ownedCompanions
            }
            builderPlacements={
              islandBuilder.ready
                ? islandBuilder.placements
                : undefined
            }
            onInteractionChange={
              setSceneInteracting
            }
            onSelectMilestone={(
              milestoneId
            ) => {
              if (
                islandBuilder.isEditing
              ) {
                if (
                  milestoneId ===
                  "__nova_builder_clear_selection__"
                ) {
                  setSelectedBuilderPlacementId(
                    null
                  );
                  return;
                }

                const placement =
                  islandBuilder.placements.find(
                    (item) =>
                      item.itemId ===
                      milestoneId
                  );

                if (placement) {
                  setSelectedBuilderPlacementId(
                    placement.placementId
                  );
                }
                return;
              }

              const milestone =
                ISLAND_MILESTONES.find(
                  (item) =>
                    item.id ===
                    milestoneId
                );

              if (milestone) {
                inspect(milestone);
              }
            }}
            onSelectDiscovery={(
              discoveryKey
            ) => {
              if (
                islandBuilder.isEditing
              ) {
                setSelectedBuilderPlacementId(
                  null
                );
                return;
              }

              const discovery =
                friendshipDiscoveries.find(
                  (item) =>
                    item.key ===
                    discoveryKey
                );

              if (discovery) {
                inspectDiscovery(
                  discovery
                );
              }
            }}
            onSelectDecoration={(
              placementId
            ) => {
              if (
                islandBuilder.isEditing
              ) {
                return;
              }

              if (!placementId) {
                setSelectedDecorationPlacementId(
                  null
                );
                return;
              }

              try {
                if (
                  Platform.OS !==
                  "web"
                ) {
                  void Haptics.selectionAsync();
                }
              } catch {}

              setSelectedDiscoveryKey(
                null
              );
              setSelectedDecorationPlacementId(
                placementId
              );

              if (seventeenthStarTelescopeIds.has(placementId)) {
                void openPaper("chart");
              }
            }}
          />

          <IslandBuilderSceneControls
            selectedPlacementId={
              selectedBuilderPlacementId
            }
          />
          </IslandSceneBoundary>

          <Animated.View
            pointerEvents="none"
            style={[
              styles.gain,
              {
                opacity: gainAnim,
                transform: [
                  {
                    translateY: gainAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-12, 0],
                    }),
                  },
                  {
                    scale: gainAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.86, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <Ionicons name="sparkles" color="#fef08a" size={17} />
            <Text style={styles.gainText}>
              +{lastGain} XP{lastGainReason ? ` · ${lastGainReason}` : ""}
            </Text>
          </Animated.View>
        </View>

        <View style={walking && { display: "none" }}>
        {!islandBuilder.isEditing ? (
          <View
            style={
              styles.alivePanel
            }
          >
            <View
              style={
                styles.aliveNovaRow
              }
            >
              <View
                style={
                  styles.aliveNovaBadge
                }
              >
                <Text
                  style={
                    styles.aliveNovaBadgeText
                  }
                >
                  NOVA
                </Text>
              </View>

              <Text
                style={
                  styles.aliveNovaText
                }
              >
                {novaIslandMessage}
              </Text>
            </View>

            <View
              style={
                styles.aliveActivityRow
              }
            >
              <Ionicons
                name="sparkles"
                color="#fde68a"
                size={15}
              />
              <Text
                style={
                  styles.aliveActivityText
                }
              >
                {islandHappening}
              </Text>
            </View>
          </View>
        ) : null}

        {!islandBuilder.isEditing ? (
          <IslandEventPanel />
        ) : null}

        <IslandBuilderPanel
          selectedPlacementId={
            selectedBuilderPlacementId
          }
          onSelectPlacement={
            setSelectedBuilderPlacementId
          }
        />

        {selectedDecoration &&
          selectedDecorationOwnership ? (
          <View
            style={[
              styles.detail,
              {
                borderColor:
                  selectedDecoration.accent,
              },
            ]}
          >
            <View
              style={[
                styles.detailIcon,
                {
                  backgroundColor:
                    `${selectedDecoration.accent}22`,
                },
              ]}
            >
              <Text
                style={
                  styles.decorationEmoji
                }
              >
                {
                  selectedDecoration.previewEmoji
                }
              </Text>
            </View>

            <View style={{ flex: 1 }}>
              <View
                style={
                  styles.detailTitleRow
                }
              >
                <Text
                  style={
                    styles.detailTitle
                  }
                >
                  {
                    selectedDecoration.title
                  }
                </Text>

                <View
                  style={
                    styles.statusPill
                  }
                >
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color:
                          selectedDecoration.accent,
                      },
                    ]}
                  >
                    {
                      selectedDecoration.rarity.toUpperCase()
                    }
                  </Text>
                </View>
              </View>

              <Text
                style={
                  styles.detailBody
                }
              >
                {
                  selectedDecorationDescription
                }
              </Text>

              <View
                style={
                  styles.decorationMetaRow
                }
              >
                <Text
                  style={[
                    styles.decorationMetaText,
                    {
                      color:
                        selectedDecoration.accent,
                    },
                  ]}
                >
                  {
                    selectedDecorationSourceLabel
                  }
                </Text>
                <Text
                  style={
                    styles.decorationMetaSeparator
                  }
                >
                  ·
                </Text>
                <Text
                  style={
                    styles.decorationMetaText
                  }
                >
                  {
                    selectedDecorationCollectionLabel
                  }
                </Text>

                {selectedDecorationExclusivityLabel ? (
                  <>
                    <Text
                      style={
                        styles.decorationMetaSeparator
                      }
                    >
                      ·
                    </Text>
                    <Text
                      style={[
                        styles.decorationMetaText,
                        styles.decorationLimitedText,
                      ]}
                    >
                      {
                        selectedDecorationExclusivityLabel
                      }
                    </Text>
                  </>
                ) : null}
              </View>

              {selectedDecoration?.eventName ? (
                <Text
                  style={
                    styles.decorationEventText
                  }
                >
                  Event: {
                    selectedDecoration.eventName
                  }
                </Text>
              ) : null}

              <Text
                style={
                  styles.decorationOwnershipText
                }
              >
                Owned:{" "}
                {
                  selectedDecorationOwnership.ownedCount
                }{" "}
                · In your collection since{" "}
                {
                  selectedDecorationSince
                }
                {
                  selectedDecorationOwnership.estimated
                    ? " (estimated)"
                    : ""
                }
              </Text>
            </View>
          </View>
        ) : selectedDiscovery ? (
          <View
            style={[
              styles.detail,
              {
                borderColor:
                  selectedDiscovery.accent,
              },
            ]}
          >
            <View
              style={[
                styles.detailIcon,
                {
                  backgroundColor:
                    `${selectedDiscovery.accent}22`,
                },
              ]}
            >
              {selectedDiscovery.kind ===
                "resident" &&
              selectedDiscovery.image ? (
                <Image
                  source={
                    selectedDiscovery.image
                  }
                  style={
                    styles.detailResidentImage
                  }
                  resizeMode="contain"
                />
              ) : (
                <Ionicons
                  name={
                    selectedDiscovery.icon as any
                  }
                  color={
                    selectedDiscovery.accent
                  }
                  size={25}
                />
              )}
            </View>

            <View style={{ flex: 1 }}>
              <View
                style={
                  styles.detailTitleRow
                }
              >
                <Text
                  style={
                    styles.detailTitle
                  }
                >
                  {selectedDiscovery.title}
                </Text>
                <View
                  style={
                    styles.statusPill
                  }
                >
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color:
                          selectedDiscovery.kind ===
                          "resident"
                            ? "#6ee7b7"
                            : "#fde68a",
                      },
                    ]}
                  >
                    {selectedDiscovery.kind ===
                    "resident"
                      ? "BONDED RESIDENT"
                      : "FRIENDSHIP KEEPSAKE"}
                  </Text>
                </View>
              </View>

              <Text
                style={
                  styles.detailBody
                }
              >
                {
                  selectedDiscovery.description
                }
              </Text>
              <Text
                style={[
                  styles.discoveryFromText,
                  {
                    color:
                      selectedDiscovery.accent,
                  },
                ]}
              >
                From{" "}
                {
                  selectedDiscovery.companionTitle
                }{" "}
                · Friendship Level{" "}
                {
                  selectedDiscovery.friendshipLevel
                }
              </Text>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.detail,
              {
                borderColor:
                  selectedUnlocked
                    ? "rgba(103,232,249,0.62)"
                    : "rgba(148,163,184,0.42)",
              },
            ]}
          >
            <View style={styles.detailIcon}>
              <Ionicons
                name={
                  selectedUnlocked
                    ? (selected.icon as any)
                    : "help-circle-outline"
                }
                color={
                  selectedUnlocked
                    ? "#67e8f9"
                    : "#c4b5fd"
                }
                size={25}
              />
            </View>

            <View style={{ flex: 1 }}>
              <View
                style={
                  styles.detailTitleRow
                }
              >
                <Text
                  style={
                    styles.detailTitle
                  }
                >
                  {selectedUnlocked
                    ? selected.title
                    : "Unknown Discovery"}
                </Text>
                <View
                  style={
                    styles.statusPill
                  }
                >
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color:
                          selectedUnlocked
                            ? "#6ee7b7"
                            : "#cbd5e1",
                      },
                    ]}
                  >
                    {selectedUnlocked
                      ? "AWAKE"
                      : `LEVEL ${selected.level}`}
                  </Text>
                </View>
              </View>
              <Text
                style={styles.detailBody}
              >
                {selectedUnlocked
                  ? selected.description
                  : `Reach Island Level ${selected.level} to reveal what is waiting here.`}
              </Text>
            </View>
          </View>
        )}

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.eyebrow}>TODAY</Text>
            <Text style={styles.sectionTitle}>Learning energy</Text>
          </View>
          <View style={styles.totalPill}>
            <Text style={styles.totalText}>+{totalToday} XP</Text>
          </View>
        </View>

        <View style={styles.sourceGrid}>
          {XP_SOURCES.map((source) => {
            const value = sourceValues[source.key];

            return (
              <View
                key={source.key}
                style={[
                  styles.sourceCard,
                  {
                    borderColor:
                      value > 0 ? `${source.color}99` : "#334155",
                  },
                ]}
              >
                <View
                  style={[
                    styles.sourceIcon,
                    { backgroundColor: `${source.color}20` },
                  ]}
                >
                  <Ionicons
                    name={source.icon as any}
                    color={source.color}
                    size={19}
                  />
                </View>
                <Text style={styles.sourceLabel}>{source.label}</Text>
                <Text style={[styles.sourceValue, { color: source.color }]}>
                  +{value}
                </Text>
              </View>
            );
          })}
        </View>

        {todayFromOther > 0 ? (
          <View style={styles.otherRow}>
            <Ionicons name="add-circle-outline" color="#cbd5e1" size={16} />
            <Text style={styles.otherText}>
              Other learning activities: +{todayFromOther} XP
            </Text>
          </View>
        ) : null}

        <View style={styles.friendshipSection}>
          <View style={styles.friendshipSectionHeader}>
            <View>
              <Text style={styles.eyebrow}>
                ISLAND FRIENDSHIPS
              </Text>
              <Text style={styles.friendshipSectionTitle}>
                Companion discoveries
              </Text>
            </View>

            <View style={styles.discoveryCountPill}>
              <Text style={styles.discoveryCountText}>
                {friendshipDiscoveries.length} placed
              </Text>
            </View>
          </View>

          {friendshipSummaries.length ? (
            <>
              <Text style={styles.friendshipSectionBody}>
                Friendship Level 4 places a themed keepsake on the island.
                Level 6 adds that companion as a permanent resident—even when
                another companion is equipped.
              </Text>

              <View style={styles.friendshipSummaryGrid}>
                {friendshipSummaries.map(
                  (summary) => (
                    <View
                      key={
                        summary.companionId
                      }
                      style={[
                        styles.friendshipSummaryCard,
                        {
                          borderColor:
                            `${summary.accent}66`,
                        },
                      ]}
                    >
                      <View style={styles.friendshipSummaryTop}>
                        <Text
                          style={
                            styles.friendshipSummaryEmoji
                          }
                        >
                          {summary.emoji}
                        </Text>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={
                              styles.friendshipSummaryName
                            }
                          >
                            {summary.shortLabel}
                          </Text>
                          <Text
                            style={[
                              styles.friendshipSummaryStage,
                              {
                                color:
                                  summary.accent,
                              },
                            ]}
                          >
                            Level {summary.level} ·{" "}
                            {summary.stage}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.friendshipUnlockRow}>
                        <View
                          style={[
                            styles.friendshipUnlockPill,
                            {
                              backgroundColor:
                                summary.keepsakeUnlocked
                                  ? "rgba(250,204,21,0.14)"
                                  : "rgba(71,85,105,0.22)",
                            },
                          ]}
                        >
                          <Ionicons
                            name={
                              summary.keepsakeUnlocked
                                ? "gift-outline"
                                : "lock-closed-outline"
                            }
                            color={
                              summary.keepsakeUnlocked
                                ? "#fde68a"
                                : "#64748b"
                            }
                            size={13}
                          />
                          <Text
                            style={[
                              styles.friendshipUnlockText,
                              {
                                color:
                                  summary.keepsakeUnlocked
                                    ? "#fde68a"
                                    : "#94a3b8",
                              },
                            ]}
                          >
                            Keepsake
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.friendshipUnlockPill,
                            {
                              backgroundColor:
                                summary.residentUnlocked
                                  ? "rgba(52,211,153,0.14)"
                                  : "rgba(71,85,105,0.22)",
                            },
                          ]}
                        >
                          <Ionicons
                            name={
                              summary.residentUnlocked
                                ? "paw-outline"
                                : "lock-closed-outline"
                            }
                            color={
                              summary.residentUnlocked
                                ? "#6ee7b7"
                                : "#64748b"
                            }
                            size={13}
                          />
                          <Text
                            style={[
                              styles.friendshipUnlockText,
                              {
                                color:
                                  summary.residentUnlocked
                                    ? "#6ee7b7"
                                    : "#94a3b8",
                              },
                            ]}
                          >
                            Resident
                          </Text>
                        </View>
                      </View>
                    </View>
                  )
                )}
              </View>
            </>
          ) : (
            <Text style={styles.friendshipSectionBody}>
              Spend time with a regular Nova companion to begin its
              friendship journey. Its first island keepsake unlocks at
              Friendship Level 4.
            </Text>
          )}
        </View>

        <View style={styles.roadmap}>
          <Text style={styles.eyebrow}>ISLAND ROADMAP</Text>
          <Text style={styles.roadmapTitle}>The world is ready to grow</Text>
          <Text style={styles.roadmapBody}>
            Nova Island now expands as your learning level rises. New land,
            landmarks, companions, and habitats remain hidden until the moment
            they awaken, so every major level can reveal a genuine surprise.
          </Text>

          <View style={styles.milestones}>
            {ISLAND_MILESTONES.map((milestone) => {
              const unlocked = islandLevel >= milestone.level;

              return (
                <Pressable
                  key={milestone.id}
                  onPress={() => inspect(milestone)}
                  style={({ pressed }) => [
                    styles.milestone,
                    {
                      borderColor: unlocked ? "#67e8f999" : "#334155",
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      unlocked
                        ? (milestone.icon as any)
                        : "help-circle-outline"
                    }
                    color={unlocked ? "#67e8f9" : "#64748b"}
                    size={15}
                  />
                  <Text
                    style={[
                      styles.milestoneText,
                      { color: unlocked ? "#e0f2fe" : "#94a3b8" },
                    ]}
                  >
                    Lv {milestone.level} ·{" "}
                    {unlocked
                      ? milestone.shortTitle
                      : "???"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={styles.footer}>
          Quizzes, brainteasers, Ask Nova, and daily login rewards already
          feed this island. Every point of XP now has somewhere to live. 💫
        </Text>
        </View>
      </ScrollView>

      {paper !== null && (
        <Modal transparent animationType="fade" onRequestClose={() => setPaper(null)}>
          <View style={styles.argNoteBackdrop}>
            <View style={styles.argNoteCard} accessibilityViewIsModal>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 18, paddingRight: 6 }}>
                <View style={styles.argNoteRule} />
                <Pressable accessibilityRole="button" onPress={() => setPaper(null)} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 12 }}>
                  <Text style={styles.argNoteBody}>Close</Text>
                </Pressable>
              </View>
              <ScrollView key={paper} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 20, gap: 10 }}>
                {paper === "error" && (
                  <Text accessibilityRole="alert" style={styles.argNoteBody}>The page didn’t open. Close and try again.</Text>
                )}
                {paper === "garden" && (
                  <>
                    <PageText id="garden" />
                    <PaperFold id="chart" />
                    <PaperFold id="return" />
                  </>
                )}
                {paper === "chart" && (
                  <>
                    <PageText id="chart" />
                    <PaperFold id="signature" />
                  </>
                )}
                {paper === "notebook" && (
                  <>
                    <PageText id="notebook" />
                    <PaperFold id="ticket" />
                  </>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}

      <NovaGuideOverlay
        visible={
          showIslandGuide
        }
        onDismiss={() =>
          setShowIslandGuide(
            false
          )
        }
        pose="welcome"
        eyebrow="ISLAND BUILDER"
        title="Your island is yours to shape"
        message="Your learning grows this world. Here are the basics for exploring, building, and using island features — including your Daily Quest pavilion."
        dismissLabel="Got It"
      >
        <View
          style={
            styles.guideTips
          }
        >
          <View
            style={
              styles.guideTip
            }
          >
            <Ionicons
              name="hand-left-outline"
              color="#67e8f9"
              size={18}
            />
            <Text
              style={
                styles.guideTipText
              }
            >
              Drag to move around and explore your island.
            </Text>
          </View>

          <View
            style={
              styles.guideTip
            }
          >
            <Ionicons
              name="move-outline"
              color="#67e8f9"
              size={18}
            />
            <Text
              style={
                styles.guideTipText
              }
            >
              Use two fingers to orbit, and pinch to zoom.
            </Text>
          </View>

          <View
            style={
              styles.guideTip
            }
          >
            <Ionicons
              name="sparkles-outline"
              color="#67e8f9"
              size={18}
            />
            <Text
              style={
                styles.guideTipText
              }
            >
              Tap items to select them, then use Builder controls to place and adjust decorations.
            </Text>
          </View>

          <View
            style={
              styles.guideTip
            }
          >
            <Ionicons
              name="clipboard-outline"
              color="#fde68a"
              size={18}
            />
            <Text
              style={
                styles.guideTipText
              }
            >
              The Daily Quest pavilion tracks your three daily goals. Its lights turn on as you complete quests, and the chest glows when rewards are ready. After you claim all three quest rewards, the pavilion turns gold for the rest of the day. Tap the pavilion anytime to open Daily Quests.
            </Text>
          </View>

          <View
            style={
              styles.guideTip
            }
          >
            <Ionicons
              name="school-outline"
              color="#67e8f9"
              size={18}
            />
            <Text
              style={
                styles.guideTipText
              }
            >
              Keep learning to raise your Island Level and reveal new places, rewards, and companions.
            </Text>
          </View>
        </View>
      </NovaGuideOverlay>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  alivePanel: {
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor:
      "rgba(103,232,249,0.24)",
    backgroundColor:
      "rgba(15,23,42,0.76)",
    paddingHorizontal: 13,
    paddingVertical: 12,
    gap: 10,
  },
  aliveNovaRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  aliveNovaBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor:
      "rgba(34,211,238,0.14)",
    borderWidth: 1,
    borderColor:
      "rgba(103,232,249,0.28)",
  },
  aliveNovaBadgeText: {
    color: "#67e8f9",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  aliveNovaText: {
    flex: 1,
    color: "#e2e8f0",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  aliveActivityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor:
      "rgba(148,163,184,0.14)",
    paddingTop: 9,
  },
  aliveActivityText: {
    flex: 1,
    color: "#cbd5e1",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },
  content: {
    alignSelf: "center",
    paddingTop: 18,
    paddingHorizontal: 1,
    paddingBottom: 120,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingHorizontal: 4,
    marginBottom: 14,
  },
  onlineBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#67e8f96b",
    backgroundColor: "#0891b21f",
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginBottom: 7,
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 7,
    backgroundColor: "#34d399",
  },
  onlineText: {
    color: "#a5f3fc",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.75,
  },
  title: {
    color: "#f0f9ff",
    fontSize: 31,
    fontWeight: "900",
    letterSpacing: -0.7,
  },
  subtitle: {
    color: "#bae6fd",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 3,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  help: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c4b5fd73",
    backgroundColor: "#7c3aed21",
    alignItems: "center",
    justifyContent: "center",
  },
  refresh: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#67e8f973",
    backgroundColor: "#0891b221",
    alignItems: "center",
    justifyContent: "center",
  },
  progressCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#38bdf87a",
    backgroundColor: "#07142ae0",
    padding: 15,
    marginBottom: 13,
  },
  progressHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
  },
  stage: {
    color: "#67e8f9",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  level: {
    color: "#f0f9ff",
    fontSize: 19,
    fontWeight: "900",
    marginTop: 2,
  },
  xp: {
    color: "#bae6fd",
    fontSize: 12,
    fontWeight: "800",
  },
  track: {
    height: 12,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "#0f172af5",
    borderWidth: 1,
    borderColor: "#67e8f957",
    marginTop: 12,
  },
  fill: {
    height: "100%",
    minWidth: 5,
    borderRadius: 999,
  },
  nextRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 10,
  },
  nextText: {
    flex: 1,
    color: "#cbd5e1",
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
  },
  sceneCard: {
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#67e8f975",
    backgroundColor: "#07152f",
    marginBottom: 12,
    position: "relative",
  },
  sceneUnavailable: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 240,
    gap: 12,
    padding: 24,
  },
  sceneUnavailableTitle: {
    color: "#f8fafc",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  sceneUnavailableText: {
    color: "#bae6fd",
    maxWidth: 380,
    textAlign: "center",
    lineHeight: 20,
  },
  scene: {
    width: "100%",
    overflow: "hidden",
  },
  cloud: {
    position: "absolute",
    borderRadius: 999,
    backgroundColor: "#e0f2fe",
  },
  grass: {
    position: "absolute",
    backgroundColor: "#2f9e62",
    borderWidth: 4,
    borderColor: "#71e2a7",
  },
  landmark: {
    position: "absolute",
    width: 54,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 4,
    paddingVertical: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  landmarkLabel: {
    maxWidth: 47,
    color: "#f8fafc",
    fontSize: 7.8,
    lineHeight: 10,
    fontWeight: "900",
    marginTop: 2,
  },
  sceneHint: {
    position: "absolute",
    left: 12,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: "#02061799",
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  sceneHintText: {
    color: "#bae6fd",
    fontSize: 10,
    fontWeight: "700",
  },
  gain: {
    position: "absolute",
    top: 13,
    right: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#fef08ac2",
    backgroundColor: "#713f12eb",
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  gainText: {
    color: "#fef9c3",
    fontSize: 11,
    fontWeight: "900",
  },
  argNoteBackdrop: {
    flex: 1,
    backgroundColor: "rgba(2,6,23,0.62)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  argNoteCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(202,138,4,0.72)",
    backgroundColor: "#efe3c5",
    paddingHorizontal: 24,
    paddingVertical: 24,
    shadowColor: "#000",
    shadowOpacity: 0.32,
    shadowRadius: 16,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 12,
    transform: [
      {
        rotate: "-0.8deg",
      },
    ],
  },
  argNoteRule: {
    width: 54,
    height: 2,
    backgroundColor: "rgba(202,138,4,0.62)",
    marginBottom: 18,
  },
  argNoteBody: {
    color: "#7c5200",
    fontSize: 15,
    lineHeight: 23,
    fontWeight: "600",
  },
  seventeenthStarBackdrop: {
    flex: 1,
    backgroundColor: "rgba(2,6,23,0.72)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  seventeenthStarCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "#8b5cf6",
    backgroundColor: "rgba(10,6,24,0.97)",
    paddingHorizontal: 24,
    paddingVertical: 26,
    alignItems: "center",
    shadowColor: "#8b5cf6",
    shadowOpacity: 0.72,
    shadowRadius: 20,
    shadowOffset: {
      width: 0,
      height: 0,
    },
    elevation: 16,
  },
  seventeenthStarText: {
    color: "#e0f2fe",
    fontSize: 21,
    lineHeight: 28,
    fontWeight: "900",
    letterSpacing: 0.8,
    textAlign: "center",
  },
  seventeenthStarExpected: {
    color: "#c4b5fd",
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "800",
    letterSpacing: 0.55,
    textAlign: "center",
    marginTop: 8,
  },
  seventeenthStarNova: {
    color: "#dc2626",
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 18,
  },
  detail: {
    flexDirection: "row",
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: "#07142adb",
    padding: 14,
    marginBottom: 20,
  },
  detailIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "#0ea5e92e",
    alignItems: "center",
    justifyContent: "center",
  },
  detailTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  detailTitle: {
    color: "#f0f9ff",
    fontSize: 16,
    fontWeight: "900",
  },
  statusPill: {
    borderRadius: 999,
    backgroundColor: "#3341554d",
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  statusText: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.45,
  },
  detailBody: {
    color: "#cbd5e1",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 5,
  },
  decorationEmoji: {
    fontSize: 25,
  },
  decorationMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 5,
    marginTop: 7,
  },
  decorationMetaText: {
    color: "#cbd5e1",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "800",
  },
  decorationMetaSeparator: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "900",
  },
  decorationOwnershipText: {
    color: "#94a3b8",
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
    marginTop: 5,
  },
  decorationLimitedText: {
    color: "#fde68a",
  },
  decorationEventText: {
    color: "#c4b5fd",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "800",
    marginTop: 5,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 4,
    marginBottom: 10,
  },
  eyebrow: {
    color: "#67e8f9",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.75,
  },
  sectionTitle: {
    color: "#f0f9ff",
    fontSize: 21,
    fontWeight: "900",
    marginTop: 2,
  },
  totalPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#67e8f97a",
    backgroundColor: "#0891b224",
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  totalText: {
    color: "#a5f3fc",
    fontSize: 12,
    fontWeight: "900",
  },
  sourceGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  sourceCard: {
    width: "48%",
    minHeight: 108,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: "#07142ac7",
    padding: 12,
  },
  sourceIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  sourceLabel: {
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 9,
  },
  sourceValue: {
    fontSize: 21,
    fontWeight: "900",
    marginTop: 2,
  },
  otherRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 13,
    backgroundColor: "#0f172ab3",
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginBottom: 13,
  },
  otherText: {
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "700",
  },
  roadmap: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#a78bfa6b",
    backgroundColor: "#1e1b4b61",
    padding: 15,
    marginTop: 8,
  },
  roadmapTitle: {
    color: "#ede9fe",
    fontSize: 19,
    fontWeight: "900",
    marginTop: 3,
  },
  roadmapBody: {
    color: "#c4b5fd",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 7,
  },
  milestones: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 13,
  },
  milestone: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: "#0f172a94",
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  milestoneText: {
    fontSize: 10,
    fontWeight: "800",
  },
  discoveryMarker: {
    position: "absolute",
    width: 38,
    height: 38,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#020617",
    shadowOpacity: 0.52,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  discoveryResidentImage: {
    width: 31,
    height: 31,
  },
  discoveryKindDot: {
    position: "absolute",
    right: -3,
    top: -3,
    width: 9,
    height: 9,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#f8fafc",
  },
  detailResidentImage: {
    width: 36,
    height: 36,
  },
  discoveryFromText: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "800",
    marginTop: 6,
  },
  friendshipSection: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(244,114,182,0.38)",
    backgroundColor: "rgba(76,5,25,0.24)",
    padding: 15,
    marginTop: 9,
    marginBottom: 13,
  },
  friendshipSectionHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 10,
  },
  friendshipSectionTitle: {
    color: "#fdf4ff",
    fontSize: 19,
    fontWeight: "900",
    marginTop: 2,
  },
  discoveryCountPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(244,114,182,0.5)",
    backgroundColor: "rgba(190,24,93,0.14)",
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  discoveryCountText: {
    color: "#f9a8d4",
    fontSize: 9.5,
    fontWeight: "900",
  },
  friendshipSectionBody: {
    color: "#fbcfe8",
    fontSize: 11,
    lineHeight: 17,
    marginTop: 8,
  },
  friendshipSummaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 9,
    marginTop: 12,
  },
  friendshipSummaryCard: {
    width: "48%",
    minHeight: 105,
    borderRadius: 15,
    borderWidth: 1,
    backgroundColor: "rgba(15,23,42,0.72)",
    padding: 10,
  },
  friendshipSummaryTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  friendshipSummaryEmoji: {
    fontSize: 23,
  },
  friendshipSummaryName: {
    color: "#f8fafc",
    fontSize: 11,
    fontWeight: "900",
  },
  friendshipSummaryStage: {
    fontSize: 9,
    lineHeight: 13,
    fontWeight: "800",
    marginTop: 2,
  },
  friendshipUnlockRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: 10,
  },
  friendshipUnlockPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 5,
  },
  friendshipUnlockText: {
    fontSize: 8.5,
    fontWeight: "900",
  },
  guideTips: {
    gap: 10,
  },
  guideTip: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "rgba(103,232,249,0.20)",
    backgroundColor: "rgba(8,145,178,0.08)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  guideTipText: {
    flex: 1,
    color: "#D8F7FF",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },
  footer: {
    color: "#7dd3fc",
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
    marginTop: 18,
    paddingHorizontal: 18,
  },
});