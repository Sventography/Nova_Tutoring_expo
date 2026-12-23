import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { buildJournalCopy } from "../_lib/journalModel";
import { saveJournalCopy } from "../_lib/journalStorage";
import { recordPractice } from "../../features/parentCorner/activityStore";
import { discoveryNote } from "../_lib/discoveryReflection";
import { useFocusEffect, useRouter, useLocalSearchParams } from "expo-router";
import { useTheme, type Tokens } from "../context/ThemeContext";
import { useUser } from "../context/UserContext";
import {
  discoveryOpenedKey,
  discoveryStreakKey,
  localDateKey,
  readDiscoveryProgress,
  recordDiscoveryOpen,
  emptyDiscoveryStreak,
  surpriseDiscovery,
  visibleDiscoveryStreak,
  type DiscoveryStreakState,
} from "../_lib/discoveryEngagement";
import { updateStoredJourney } from "../../features/discover/journeyStorage";
import { withStorageLock } from "../../features/storage/withStorageLock";
import { StudyStage } from "../../features/immersive/StudyStage";
import LearningAdventure from "../components/LearningAdventure";
import DiscoveryLabs from "../components/DiscoveryLabs";
import DiscoveryTour from "../components/DiscoveryTour";
import { DiscoverySteps, LessonArt, PaceSlider, ShotArrange } from "../components/DiscoverySteps";
import { browseDiscoveries } from "../_lib/discoveryBrowse";
import { districts } from "../../features/adaptiveIsland/districts";
import { ADVENTURES, orderedAdventures, type Adventure } from "../_lib/adventureModel";
import {
  emptyJourney,
  journeyKey,
  normalizeJourney,
  setDiscoverySaved,
  markCompleted,
  relatedDiscoveries,
  dailyDetour,
  type DailyDetour,
  type Journey,
} from "../_lib/journeyModel";
import {
  INTERESTS,
  DISCOVERIES,
  dailyDiscovery,
  localDay,
  normalizeInterests,
  discoveryStorageKey,
  jumpModel,
  type Interest,
  type Discovery,
} from "../_lib/discoveryModel";

const ON_ACCENT = "#071018";
const CARD_H = 188;
const CARD_GAP = 12;

const QUICK_LESSONS = [
  { id: "music-mood", label: "Play a chord", icon: "musical-notes", tint: "#73EDDA", bg: "#114144" },
  { id: "film-light", label: "Light a portrait", icon: "camera", tint: "#FFCE81", bg: "#44334A" },
  { id: "math-scale", label: "Scale a square", icon: "grid", tint: "#C2B2FF", bg: "#322C60" },
] as const;

const STUDY_TOOLS = [
  ["Ask Nova", "/ask"],
  ["Flashcards", "/flashcards"],
  ["Quizzes", "/quiz"],
  ["Brainteasers", "/brainteasers"],
  ["My Journal", "/journal"],
  ["Night Studio", "/night-studio"],
  ["Learn to Sing", "/singing-coach"],
  ["My Island", "/island"],
] as const;

type CatalogSection = {
  key: string;
  title: string;
  interest: Interest;
  count: number;
  yours: boolean;
  data: Discovery[][];
};

function interestLabel(interest: Interest) {
  return INTERESTS.find(([id]) => id === interest)?.[1] ?? interest;
}

function streakText(state: DiscoveryStreakState, today: string): string {
  const count = visibleDiscoveryStreak(state, today);
  if (count <= 0) return "Start a streak";
  return `${count}-day streak`;
}

function groupSections(items: readonly Discovery[], interests: readonly Interest[]): CatalogSection[] {
  const preferred = new Set(interests);
  const map = new Map<Interest, Discovery[]>();
  for (const item of items) {
    const bucket = map.get(item.interest);
    if (bucket) bucket.push(item);
    else map.set(item.interest, [item]);
  }
  return [...map.entries()].map(([interest, discoveries]) => ({
    key: interest,
    interest,
    title: interestLabel(interest),
    count: discoveries.length,
    yours: preferred.has(interest),
    data: [discoveries],
  }));
}

export default function DiscoverScreen() {
  const { ready, session } = useUser();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator accessibilityLabel="Loading Discover" />
      </View>
    );
  }
  const owner = session?.user?.id ?? null;
  return <DiscoverBody key={discoveryStorageKey(owner)} owner={owner} />;
}

function DiscoverBody({ owner }: { owner: string | null }) {
  const { districtLesson, districtAdventure, fromShore } = useLocalSearchParams<{
    districtLesson?: string;
    districtAdventure?: string;
    fromShore?: string;
  }>();
  const { tokens } = useTheme();
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const listRef = useRef<ScrollView>(null);
  const [lessonStep, setLessonStep] = useState(0);
  const [scene, setScene] = useState("");
  const [interests, setInterests] = useState<Interest[]>([]);
  const [draft, setDraft] = useState<Interest[]>([]);
  const [editing, setEditing] = useState(false);
  const originalInterests = useRef<Interest[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [interestsReady, setInterestsReady] = useState(false);
  const [interestRetry, setInterestRetry] = useState(0);
  const [journeyRetry, setJourneyRetry] = useState(0);
  const [progressRevision, setProgressRevision] = useState(0);
  const [progressError, setProgressError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [day, setDay] = useState(localDay);
  const [chosen, setChosen] = useState<Discovery | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [completedLessons, setCompletedLessons] = useState<string[]>([]);
  const [completionFailure, setCompletionFailure] = useState<string | null>(null);
  const [adventure, setAdventure] = useState<Adventure | null>(null);
  const [journey, setJourney] = useState<Journey>(emptyJourney);
  const [journeyReady, setJourneyReady] = useState(false);
  const [journeyStatus, setJourneyStatus] = useState("");
  const [journeyBusy, setJourneyBusy] = useState(false);
  const journeyQueue = useRef<Promise<void>>(Promise.resolve());
  const personalKey = journeyKey(owner);
  const [savedOnly, setSavedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState<Interest | "all">("all");
  const [streak, setStreak] = useState<DiscoveryStreakState>(emptyDiscoveryStreak);
  const [opened, setOpened] = useState<string[]>([]);
  const [today, setToday] = useState(() => localDateKey());
  const [retryVisit, setRetryVisit] = useState<string | null>(null);
  const openedRef = useRef<string[]>([]);
  const mounted = useRef(false);
  const key = discoveryStorageKey(owner);
  const catalogIds = useMemo(() => new Set(DISCOVERIES.map((item) => item.id)), []);

  useEffect(() => {
    if (districtLesson && Object.values(districts).some((d) => d.lessons.includes(districtLesson))) {
      const match = DISCOVERIES.find((d) => d.id === districtLesson) ?? null;
      setChosen(match);
      if (match) {
        setAdventure(null);
        setLessonStep(0);
        setExpanded(true);
      }
    }
    if (districtAdventure && Object.values(districts).some((d) => d.adventure === districtAdventure)) {
      setExpanded(false);
      setAdventure(ADVENTURES.find((a) => a.id === districtAdventure) ?? null);
    }
  }, [districtLesson, districtAdventure]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    function onStorage(event: StorageEvent) {
      if (event.storageArea !== window.localStorage) return;
      // A null key means this origin's storage was cleared.
      if (event.key === null || event.key === key) setInterestRetry(n => n + 1);
      if (event.key === null || event.key === personalKey) setJourneyRetry(n => n + 1);
      if (event.key === null || event.key === discoveryOpenedKey(owner) || event.key === discoveryStreakKey(owner)) {
        setProgressRevision(n => n + 1);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key, personalKey, owner]);

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!live) return;
        const next = normalizeInterests(raw ? JSON.parse(raw) : []);
        setInterests(next);
        setInterestsReady(true);
        setStatus("");
      })
      .catch(() => {
        if (live) {
          setInterestsReady(false);
          setStatus("Could not load your interests. You can still explore; existing preferences have not been overwritten.");
        }
      })
      .finally(() => {
        if (live) setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [key, interestRetry]);

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(personalKey)
      .then((raw) => {
        if (!live) return;
        const next = normalizeJourney(raw ? JSON.parse(raw) : null);
        setJourney(next);
        setJourneyReady(true);
        setJourneyStatus("");
      })
      .catch(() => {
        if (!live) return;
        setJourney(emptyJourney());
        setJourneyReady(true);
        setJourneyStatus("Your saved journey could not be loaded. Use Retry loading below; existing data has not been overwritten.");
      });
    return () => {
      live = false;
    };
  }, [personalKey, journeyRetry]);

  const updateJourney = useCallback((change: (old: Journey) => Journey) => {
    if (!journeyReady) {
      setJourneyStatus("Your journey is not available yet. You can still explore.");
      return;
    }
    setJourneyBusy(true);
    const task = journeyQueue.current.then(async () => {
      const next = await updateStoredJourney(personalKey, change);
      if (!mounted.current) return;
      setJourney(next);
      setJourneyStatus("");
    }).catch(() => {
      if (mounted.current) setJourneyStatus("Could not save your journey. Please try again.");
    });
    journeyQueue.current = task;
    void task.then(() => {
      if (mounted.current && journeyQueue.current === task) setJourneyBusy(false);
    });
  }, [journeyReady, personalKey]);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let live = true;
    readDiscoveryProgress(AsyncStorage, owner, catalogIds).then(({ streak, opened }) => {
      if (!live) return;
      openedRef.current = opened;
      setStreak(streak);
      setOpened(opened);
      setProgressError(false);
    }).catch(() => {
      if (live) setProgressError(true);
    });
    return () => { live = false; };
  }, [owner, catalogIds, progressRevision]);

  useFocusEffect(useCallback(() => {
    setDay(localDay());
    setToday(localDateKey());
  }, []));

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        setDay(localDay());
        setToday(localDateKey());
      }
    });
    return () => sub.remove();
  }, []);

  const save = useCallback(async () => {
    if (saving || !interestsReady) return;
    setSaving(true);
    setStatus("");
    try {
      const before = originalInterests.current;
      const next = await withStorageLock(key, async () => {
        const stored = await AsyncStorage.getItem(key);
        const current = normalizeInterests(stored ? JSON.parse(stored) : []);
        const added = draft.filter(id => !before.includes(id) && !current.includes(id));
        const kept = current.filter(id => !before.includes(id) || draft.includes(id));
        const merged = [...kept, ...added];
        await AsyncStorage.setItem(key, JSON.stringify(merged));
        return merged;
      });
      setInterests(next);
      setEditing(false);
      setChosen(null);
    } catch {
      setStatus("Could not save your interests. Try again.");
    } finally {
      setSaving(false);
    }
  }, [saving, interestsReady, key, draft]);

  const daily = useMemo(() => dailyDiscovery(interests, day), [interests, day]);
  const current = chosen ?? daily;
  const detour = useMemo(
    () => (interestsReady ? dailyDetour(interests, day) : undefined),
    [interestsReady, interests, day],
  );
  const ordered = useMemo(
    () => browseDiscoveries(DISCOVERIES, { query, subject, savedOnly, saved: journey.saved, interests }),
    [query, subject, savedOnly, journey.saved, interests],
  );
  const sections = useMemo(() => groupSections(ordered, interests), [ordered, interests]);
  const adventures = useMemo(() => orderedAdventures(interests), [interests]);
  const savedDiscoveries = useMemo(
    () => journey.saved.map((id) => DISCOVERIES.find((d) => d.id === id)).filter((d): d is Discovery => !!d),
    [journey.saved],
  );
  const cardWidth = useMemo(() => {
    const page = Math.min(windowWidth, 880);
    const inner = Math.max(280, page - 32);
    if (windowWidth >= 960) return Math.min(640, inner - 24);
    return Math.round(Math.min(300, inner * 0.84));
  }, [windowWidth]);

  const recordVisit = useCallback((id: string) => {
    const date = localDateKey();
    setToday(date);
    void recordDiscoveryOpen(AsyncStorage, owner, id, catalogIds, date, () => mounted.current)
      .then(({ streak, opened }) => {
        if (!mounted.current) return;
        openedRef.current = opened;
        setOpened(opened);
        setStreak(streak);
        setRetryVisit(null);
      }).catch(() => { if (mounted.current) setRetryVisit(id); });
  }, [catalogIds, owner]);

  const lastDistrictVisit = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!districtLesson) { lastDistrictVisit.current = undefined; return; }
    if (districtLesson !== lastDistrictVisit.current && catalogIds.has(districtLesson) &&
        Object.values(districts).some(d => d.lessons.includes(districtLesson))) {
      lastDistrictVisit.current = districtLesson;
      recordVisit(districtLesson);
    }
  }, [catalogIds, recordVisit, districtLesson]);

  const lessonPrefix = personalKey + "/lesson/";
  useEffect(() => {
    let active = true;
    void AsyncStorage.getAllKeys().then(keys => {
      if (!active) return;
      const ids = keys.filter(k => k.startsWith(lessonPrefix))
        .map(k => k.slice(lessonPrefix.length)).filter(id => catalogIds.has(id));
      setCompletedLessons(old => [...new Set([...old, ...ids])]);
    }).catch(() => {});
    return () => { active = false; };
  }, [lessonPrefix, catalogIds]);

  const finishLesson = (id: string) => {
    if (!catalogIds.has(id)) return;
    setCompletionFailure(null);
    // A completion marker is local learning history, never proof of a wallet credit.
    void AsyncStorage.setItem(lessonPrefix + id, "done")
      .then(() => setCompletedLessons(old => old.includes(id) ? old : [...old, id]))
      .catch(() => setCompletionFailure(id));
  };

  const openDiscovery = useCallback((discovery: Discovery) => {
    setChosen(discovery);
    setLessonStep(0);
    setExpanded(true);
    recordVisit(discovery.id);
  }, [recordVisit]);

  const surprise = useCallback(() => {
    const seen = new Set([...openedRef.current, ...opened, ...journey.saved]);
    const pick = surpriseDiscovery(DISCOVERIES, seen);
    if (pick) openDiscovery(pick);
  }, [journey.saved, openDiscovery, opened]);

  const openJournal = useCallback(() => {
    router.push("/journal" as never);
  }, [router]);

  const backToday = useCallback(() => {
    setExpanded(false);
    setChosen(null);
    listRef.current?.scrollTo({ y: 0, animated: false });
  }, []);

  if (!loaded) {
    return (
      <View style={[s.page, s.center, { backgroundColor: tokens.bg }]}>
        <ActivityIndicator color={tokens.accent} />
      </View>
    );
  }

  const studying = expanded || !!adventure;
  const savedCurrent = journey.saved.includes(current.id);
  const ink = { color: tokens.text };
  const muted = { color: tokens.cardText };

  return (
    <View style={[s.page, { backgroundColor: tokens.bg }]}>
      <ScrollView
        ref={listRef}
        style={[s.frame, studying && { display: "none" }]}
        contentContainerStyle={s.list}
        keyboardShouldPersistTaps="handled"
      >
          <View style={s.header}>
            <DiscoveryTour storageKey={personalKey + "/tour.v1"} />
            {fromShore === "1" && (
              <ActionButton title="Return to my district view" tokens={tokens} onPress={() => router.navigate("/island" as never)} />
            )}
            <View style={[s.card, s.featured, { backgroundColor: tokens.card, borderColor: tokens.accent }]}>
              <LessonArt discovery={current} step={0} accent={tokens.accent} />
              <Text style={[s.eyebrow, { color: tokens.accent }]}>
                {chosen ? "EXPLORE" : "TODAY’S DISCOVERY"} · {interestLabel(current.interest)}
              </Text>
              <Text accessibilityRole="header" style={[s.featuredTitle, ink]}>{displayTitle(current)}</Text>
              <Text style={[s.body, muted]}>{current.hook}</Text>
              <ActionButton
                primary
                tokens={tokens}
                title="Start this lesson"
                onPress={() => openDiscovery(current)}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Learn to Sing. Match notes with your voice and get pitch coaching."
              onPress={() => router.push("/singing-coach" as never)}
              style={[s.card, { backgroundColor: tokens.card, borderColor: tokens.border }]}
            >
              <Text style={[s.eyebrow, { color: tokens.accent }]}>MUSIC</Text>
              <Text accessibilityRole="header" style={[s.heading, ink]}>Learn to Sing</Text>
              <Text style={[s.body, muted]}>Sing into the microphone, match the target note, and get warm pitch coaching.</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Coding Basics. Open the Multi-Language Coding Lab in Night Studio."
              testID="discover-coding-basics"
              onPress={() => router.push({ pathname: "/night-studio", params: { studio: "coding-lab", topic: "coding", module: "coding-lab", ts: String(Date.now()) } } as never)}
              style={[s.card, { backgroundColor: tokens.card, borderColor: tokens.border }]}
            >
              <Text style={[s.eyebrow, { color: tokens.accent }]}>CODING</Text>
              <Text accessibilityRole="header" style={[s.heading, ink]}>Coding Basics</Text>
              <Text style={[s.body, muted]}>Read the error, change one thing, and run again in the Night Studio Multi-Language Coding Lab.</Text>
            </Pressable>

            <View style={s.block}>
              <Text accessibilityRole="header" style={[s.heading, ink]}>Learn by doing</Text>
              <View style={s.quickRow}>
                {QUICK_LESSONS.map(({ id, label, icon, tint, bg }) => {
                  const lesson = DISCOVERIES.find(item => item.id === id);
                  if (!lesson) return null;
                  const standard = tokens.id === "theme:default";
                  return (
                    <Pressable key={id} accessibilityRole="button" accessibilityLabel={label}
                      onPress={() => openDiscovery(lesson)}
                      style={({ pressed }) => [s.quickTile, { opacity: pressed ? .7 : 1 }]}>
                      <LinearGradient colors={standard ? [bg, "#0B1B31"] : [tokens.card, tokens.card]}
                        style={[s.quickContent, { borderColor: standard ? tint + "55" : tokens.border }]}>
                        <Ionicons name={icon} size={25} color={standard ? tint : tokens.accent} />
                        <Text style={[s.quickLabel, ink]}>{label}</Text>
                      </LinearGradient>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={s.streakRow}>
              <View style={[s.streakPill, { borderColor: tokens.border, backgroundColor: tokens.card, flex: 1 }]}>
                {retryVisit && <Pressable accessibilityRole="button" onPress={() => recordVisit(retryVisit)}>
                  <Text style={{ color: tokens.accent }}>Retry saving streak</Text>
                </Pressable>}
                <Text accessibilityLabel={streakText(streak, today)} style={[s.streakLabel, ink]}>{streakText(streak, today)}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={surprise}
                style={[s.streakPill, { borderColor: tokens.accent, backgroundColor: tokens.accent }]}
              >
                <Text style={[s.streakLabel, { color: tokens.isDark ? ON_ACCENT : "#FFFFFF" }]}>Surprise me</Text>
              </Pressable>
            </View>
            <ActionButton
              tokens={tokens}
              title="Visit my Island interest garden"
              onPress={() => router.push({ pathname: "/interest-garden", params: { lesson: current.id } } as never)}
            />

            <TextInput
              accessibilityLabel="Search discovery topics"
              placeholder="Search discoveries…"
              placeholderTextColor={tokens.cardText}
              value={query}
              onChangeText={setQuery}
              maxLength={100}
              returnKeyType="search"
              style={[s.search, ink, { borderColor: tokens.border, backgroundColor: tokens.card }]}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow} keyboardShouldPersistTaps="handled">
              {([["all", "All topics"], ...INTERESTS] as const).map(([id, name]) => (
                <FilterChip key={id} title={name} selected={subject === id} tokens={tokens} onPress={() => setSubject(id)} />
              ))}
              <FilterChip
                title={savedOnly ? "Show all discoveries" : "Show saved only"}
                selected={savedOnly}
                disabled={!journeyReady}
                tokens={tokens}
                onPress={() => setSavedOnly((value) => !value)}
              />
              <FilterChip
                title="Clear filters"
                selected={false}
                tokens={tokens}
                onPress={() => {
                  setQuery("");
                  setSubject("all");
                  setSavedOnly(false);
                }}
              />
            </ScrollView>
            <Text accessibilityLiveRegion="polite" style={[s.small, muted]}>
              {ordered.length} {ordered.length === 1 ? "discovery" : "discoveries"} found
            </Text>

            <View>
              <Text accessibilityRole="header" style={[s.heading, ink]}>School & study tools</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>
                {STUDY_TOOLS.map(([title, path]) => (
                  <FilterChip key={path} title={title} selected={false} tokens={tokens} onPress={() => router.push(path as never)} />
                ))}
              </ScrollView>
            </View>

            <View style={[s.card, { backgroundColor: tokens.card, borderColor: tokens.border }]}>
              <Text accessibilityRole="header" style={[s.heading, ink]}>Your interests</Text>
              <Text style={[s.body, muted]}>
                {interests.length
                  ? interests.map(interestLabel).join(" · ")
                  : "Explore everything or pick the subjects you love. You can change these whenever you like."}
              </Text>
              {!interestsReady ? (
                <ActionButton tokens={tokens} title="Retry loading interests" onPress={() => setInterestRetry((n) => n + 1)} />
              ) : !editing ? (
                <ActionButton
                  tokens={tokens}
                  title={interests.length ? "Edit interests" : "Choose interests"}
                  onPress={() => {
                    originalInterests.current = interests;
                    setDraft(interests);
                    setEditing(true);
                  }}
                />
              ) : (
                <>
                  <View style={s.wrap}>
                    {INTERESTS.map(([id, name]) => {
                      const selected = draft.includes(id);
                      return (
                        <FilterChip
                          key={id}
                          title={name}
                          selected={selected}
                          disabled={saving}
                          tokens={tokens}
                          onPress={() => setDraft((old) => old.includes(id) ? old.filter((item) => item !== id) : [...old, id])}
                        />
                      );
                    })}
                  </View>
                  <View style={s.wrap}>
                    <ActionButton tokens={tokens} title="Save interests" disabled={saving} onPress={() => void save()} />
                    <ActionButton tokens={tokens} title="Cancel" disabled={saving} onPress={() => setEditing(false)} />
                  </View>
                  <Text style={[s.small, muted]}>Saved only on this device for your current account or guest profile.</Text>
                </>
              )}
              {!!status && <Text accessibilityLiveRegion="polite" style={ink}>{status}</Text>}
            </View>

            <View style={[s.card, { backgroundColor: tokens.card, borderColor: tokens.border }]}>
              <Text accessibilityRole="header" style={[s.heading, ink]}>My learning journey</Text>
              <Text style={[s.body, ink]}>{journey.saved.length} saved discoveries · {completedLessons.length} lessons completed · {journey.completed.length} adventures explored</Text>
              <Text style={[s.small, muted]}>A private collection of things you chose to explore, stored on this device. No streaks or rankings.</Text>
              {!!journeyStatus && <Text accessibilityLiveRegion="polite" style={ink}>{journeyStatus}</Text>}
              {!!journeyStatus && (
                <ActionButton tokens={tokens} title="Retry loading journey" onPress={() => setJourneyRetry((n) => n + 1)} />
              )}
              {progressError ? (
                <ActionButton tokens={tokens} title="Retry loading progress" onPress={() => setProgressRevision((n) => n + 1)} />
              ) : null}
              {savedDiscoveries.length > 0 && (
                <FlatList
                  horizontal
                  data={savedDiscoveries}
                  keyExtractor={(item) => item.id}
                  showsHorizontalScrollIndicator={false}
                  style={s.savedList}
                  initialNumToRender={6}
                  maxToRenderPerBatch={8}
                  windowSize={5}
                  removeClippedSubviews={Platform.OS === "android"}
                  renderItem={({ item }) => (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => openDiscovery(item)}
                      style={({ pressed }) => [s.savedChip, { borderColor: tokens.border, backgroundColor: tokens.bg, opacity: pressed ? 0.78 : 1 }]}
                    >
                      <Text numberOfLines={2} style={[s.buttonText, ink]}>{displayTitle(item)}</Text>
                    </Pressable>
                  )}
                />
              )}
              {journey.completed.length > 0 && (
                <Text style={[s.small, muted]}>Completed adventures are available to replay below.</Text>
              )}
            </View>

            <View style={s.block}>
              <Text accessibilityRole="header" style={[s.heading, ink]}>Choose your own learning adventure</Text>
              <Text style={[s.body, muted]}>Step into a story, make decisions, and see what your choices teach you.</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>
                {adventures.map((item) => (
                  <AdventureCard
                    key={item.id}
                    adventure={item}
                    width={Math.min(cardWidth, 360)}
                    explored={journey.completed.includes(item.id)}
                    tokens={tokens}
                    onOpen={() => setAdventure(item)}
                  />
                ))}
              </ScrollView>
            </View>

            <View style={s.block}>
              <Text accessibilityRole="header" style={[s.heading, ink]}>Follow another rabbit hole</Text>
              <Text style={[s.small, muted]}>Explore any subject, even outside your interests. No missed-day penalties.</Text>
            </View>
            {sections.map((section) => (
              <View key={section.key}>
                <View style={[s.sectionHead, { backgroundColor: tokens.bg }]}>
                  <Text accessibilityRole="header" style={[s.heading, ink]}>{section.title}</Text>
                  <Text style={[s.small, muted]}>
                    {section.yours ? "In your interests · " : ""}{section.count} {section.count === 1 ? "topic" : "topics"}
                  </Text>
                </View>
                <DiscoveryCarousel
                  items={section.data[0]}
                  cardWidth={cardWidth}
                  activeId={current.id}
                  savedIds={journey.saved}
                  onOpen={openDiscovery}
                  tokens={tokens}
                />
              </View>
            ))}
            {!sections.length && (
              <Text style={[s.body, ink]}>No discoveries match these filters. Try another topic or clear the filters.</Text>
            )}
          </View>
      </ScrollView>
      {adventure ? (
        <StudyStage
          title="Adventure"
          exitLabel="Leave adventure and return to Discover"
          onExit={() => setAdventure(null)}
          scrollKey={scene}
        >
          <LearningAdventure
            key={adventure.id}
            owner={owner}
            adventure={adventure}
            onSceneChange={setScene}
            onExit={() => setAdventure(null)}
            completed={journey.completed.includes(adventure.id)}
            saving={journeyBusy}
            ready={journeyReady}
            saveStatus={journeyStatus}
            onRetryLoad={() => setJourneyRetry((n) => n + 1)}
            onComplete={() => {
              const alreadyDone = journey.completed.includes(adventure.id);
              updateJourney((old) => markCompleted(old, adventure.id));
              if (!alreadyDone) {
                void recordPractice(owner, { kind: "adventure", topic: adventure.title, outcome: "completed", durationSeconds: 0 });
              }
            }}
          />
        </StudyStage>
      ) : expanded ? (
        <StudyStage
          key={current.id}
          title={current.id === "math-scale" ? "Scaling squares" : "Discover"}
          exitLabel="Close lesson and return to Discover"
          onExit={() => setExpanded(false)}
          scrollKey={lessonStep}
        >
          <DiscoverySteps
            key={current.id}
            discovery={current}
            completed={completedLessons.includes(current.id)}
            completionError={completionFailure === current.id ? "Couldn’t save progress on this device. Try saving again." : ""}
            onComplete={() => finishLesson(current.id)}
            onClose={() => setExpanded(false)}
            onStepChange={setLessonStep}
            tokens={tokens}
            showBack={current.id !== daily.id}
            handsOn={<>
              {current.id === "space-gravity" && <GravityLab />}
              {current.id === "art-color" && <ColorLab />}
              {current.id === "film-cut" && <ShotArrange />}
              {current.id === "writing-pacing" && <PaceSlider />}
              <DiscoveryLabs key={`lab-${current.id}`} discoveryId={current.id} />
            </>}
            saved={savedCurrent}
            saveDisabled={!journeyReady || journeyBusy}
            onToggleSave={() => updateJourney(old => setDiscoverySaved(old, current.id, !savedCurrent))}
            onGarden={() => router.push({ pathname: "/interest-garden", params: { lesson: current.id } } as never)}
            onAsk={() => router.push({ pathname: "/ask", params: { discovery: current.id } } as never)}
            onBack={backToday}
            reflection={<DiscoveryReflection discoveryId={current.id} owner={owner} onOpenJournal={openJournal} />}
            related={relatedDiscoveries(current.id)[0] ?? null}
            onOpenRelated={openDiscovery}
          />
        </StudyStage>
      ) : null}
    </View>
  );
}

function displayTitle(item: Discovery) {
  return item.id === "math-scale" ? "What happens when you double each side?" : item.title;
}

const DiscoveryCard = memo(function DiscoveryCard({
  discovery,
  width,
  active,
  saved,
  onOpen,
  tokens,
}: {
  discovery: Discovery;
  width: number;
  active: boolean;
  saved: boolean;
  onOpen: (discovery: Discovery) => void;
  tokens: Tokens;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => onOpen(discovery)}
      style={({ pressed }) => [
        s.topicCard,
        {
          width,
          backgroundColor: tokens.card,
          borderColor: active ? tokens.accent : tokens.border,
          borderTopColor: tokens.accent,
          opacity: pressed ? 0.78 : 1,
        },
      ]}
    >
      <Text style={[s.eyebrow, { color: tokens.accent }]}>
        {interestLabel(discovery.interest)}{saved ? " · Saved" : ""}
      </Text>
      <Text numberOfLines={2} style={[s.cardTitle, { color: tokens.text }]}>{displayTitle(discovery)}</Text>
      <Text numberOfLines={2} style={[s.cardHook, { color: tokens.cardText }]}>{discovery.hook}</Text>
      <Text style={[s.small, { color: tokens.cardText }]}>
        {active ? "Currently exploring above" : "Open discovery"}
      </Text>
    </Pressable>
  );
});

const DiscoveryCarousel = memo(function DiscoveryCarousel({
  items,
  cardWidth,
  activeId,
  savedIds,
  onOpen,
  tokens,
}: {
  items: Discovery[];
  cardWidth: number;
  activeId: string;
  savedIds: readonly string[];
  onOpen: (discovery: Discovery) => void;
  tokens: Tokens;
}) {
  const saved = useMemo(() => new Set(savedIds), [savedIds]);
  const stride = cardWidth + CARD_GAP;
  const renderItem = useCallback(({ item }: { item: Discovery }) => (
    <DiscoveryCard
      discovery={item}
      width={cardWidth}
      active={item.id === activeId}
      saved={saved.has(item.id)}
      onOpen={onOpen}
      tokens={tokens}
    />
  ), [activeId, cardWidth, onOpen, saved, tokens]);
  return (
    <FlatList
      horizontal
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      showsHorizontalScrollIndicator={false}
      directionalLockEnabled
      nestedScrollEnabled
      initialNumToRender={Math.min(6, items.length)}
      maxToRenderPerBatch={6}
      windowSize={13}
      removeClippedSubviews={Platform.OS === "android"}
      getItemLayout={(_, index) => ({ length: stride, offset: stride * index, index })}
      style={s.carousel}
    />
  );
});

const AdventureCard = memo(function AdventureCard({
  adventure,
  width,
  explored,
  tokens,
  onOpen,
}: {
  adventure: Adventure;
  width: number;
  explored: boolean;
  tokens: Tokens;
  onOpen: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={[s.topicCard, { width, backgroundColor: tokens.card, borderColor: tokens.border, borderTopColor: tokens.accent }]}
    >
      <Text style={[s.eyebrow, { color: tokens.accent }]}>{interestLabel(adventure.interest)}</Text>
      <Text style={[s.cardTitle, { color: tokens.text }]}>{adventure.title}</Text>
      <Text numberOfLines={3} style={[s.cardHook, { color: tokens.cardText }]}>{adventure.description}</Text>
      <Text style={[s.small, { color: tokens.cardText }]}>{explored ? "Explored · replay anytime" : "Begin adventure · free"}</Text>
    </Pressable>
  );
});

function DetourCard({
  detour,
  tokens,
  onOpen,
}: {
  detour: DailyDetour;
  tokens: Tokens;
  onOpen: (discovery: Discovery) => void;
}) {
  return (
    <View style={[s.card, { backgroundColor: tokens.card, borderColor: tokens.border, flex: 1 }]}>
      <Text accessibilityRole="header" style={[s.heading, { color: tokens.text }]}>A Little Further Afield</Text>
      <Text style={[s.small, { color: tokens.cardText }]}>Afield means away from familiar places or subjects. Follow your curiosity somewhere new.</Text>
      <Text style={[s.eyebrow, { color: tokens.accent }]}>
        {interestLabel(detour.discovery.interest)} · Connected to {interestLabel(detour.connectedFrom.interest)}
      </Text>
      <Text style={[s.cardTitle, { color: tokens.text }]}>{displayTitle(detour.discovery)}</Text>
      <Text numberOfLines={3} style={[s.body, { color: tokens.cardText }]}>{detour.discovery.hook}</Text>
      <Text style={[s.small, { color: tokens.cardText }]}>Related discovery in your interests: {detour.connectedFrom.title}</Text>
      <ActionButton tokens={tokens} title="Explore this connection" onPress={() => onOpen(detour.discovery)} />
      <Text style={[s.small, { color: tokens.cardText }]}>Optional and free. Your daily discovery stays available.</Text>
    </View>
  );
}

function ActionButton({
  title,
  onPress,
  disabled,
  primary,
  flex,
  tokens,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  flex?: boolean;
  tokens: Tokens;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        {
          backgroundColor: primary ? tokens.accent : tokens.card,
          borderColor: primary ? tokens.accent : tokens.border,
          opacity: disabled ? 0.5 : pressed ? 0.78 : 1,
          flexGrow: flex ? 1 : undefined,
          flexBasis: flex ? "46%" : undefined,
        },
      ]}
    >
      <Text style={[s.buttonText, { color: primary ? (tokens.isDark ? ON_ACCENT : "#FFFFFF") : tokens.text }]}>{title}</Text>
    </Pressable>
  );
}

function FilterChip({
  title,
  selected,
  onPress,
  disabled,
  tokens,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  tokens: Tokens;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        s.chip,
        {
          backgroundColor: selected ? tokens.pillBg : tokens.card,
          borderColor: selected ? tokens.accent : tokens.border,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Text style={{ color: tokens.text, fontWeight: selected ? "700" : "500" }}>{selected ? "✓ " : ""}{title}</Text>
    </Pressable>
  );
}

function DiscoveryReflection({ discoveryId, owner, onOpenJournal }: { discoveryId: string; owner: string | null; onOpenJournal: () => void }) {
  const { tokens } = useTheme();
  const [copyStatus,setCopyStatus] = useState("");
  const [saving,setSaving] = useState(false);
  const [showNote,setShowNote] = useState(false);
  const note = discoveryNote(discoveryId);
  const ink = { color: tokens.text };
  const action = (title: string, run: () => void, disabled = false) => <Pressable accessibilityRole="button"
    accessibilityState={{ disabled }} disabled={disabled}
    onPress={run} style={[s.button,{borderColor:tokens.border,backgroundColor:tokens.bg}, disabled && { opacity: .5 }]}>
    <Text style={[s.buttonText,ink]}>{title}</Text>
  </Pressable>;
  async function saveToJournal() {
    if (!note || saving) return;
    setSaving(true);
    try {
      const title = note.split("\n", 1)[0] || "Discovery note";
      const copy = buildJournalCopy("discovery", discoveryId, title, note, "Discover");
      const saved = await saveJournalCopy(owner, copy);
      setCopyStatus(saved.reviews.some(r => r.id === copy.id) ? "Open Journal to review your local copy." : saved.duplicate
        ? "Already in your Journal."
        : saved.syncFailed
          ? "Saved on this device. Journal sync will retry."
          : "Saved to Journal.");
    } catch {
      setCopyStatus("Could not save to Journal.");
    } finally {
      setSaving(false);
    }
  }
  return <View style={{gap:10,borderTopWidth:1,borderColor:tokens.border,paddingTop:12}}>
    <Text style={[s.heading,ink]}>Make it your own</Text>
    <Text style={[s.body,ink]}>Keep the discovery in your Journal, add your own thoughts, or write a question for later.</Text>
    {action(saving ? "Saving…" : "Save to Journal", () => void saveToJournal(), saving || !note)}
    {action(showNote ? "Hide note template" : "Preview note template",()=>setShowNote(x=>!x))}
    {showNote && <Text selectable style={[s.body,ink]}>{note}</Text>}
    {!!copyStatus && <Text accessibilityLiveRegion="polite" style={[s.small,ink]}>{copyStatus}</Text>}
    {action("Open My Journal",onOpenJournal)}
    <Text style={[s.small,ink]}>Saving adds this public lesson template to your private Journal. It does not include other notes you have written.</Text>
  </View>;
}

function GravityLab() {
  const { tokens } = useTheme();
  const worlds = [{ name: "Earth", g: 9.81 }, { name: "Mars", g: 3.71 }, { name: "Moon", g: 1.62 }];
  const [index, setIndex] = useState(0);
  const result = jumpModel(worlds[index].g);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: tokens.text }}>Same takeoff speed: 3 m/s. Choose a world:</Text>
      <View style={s.wrap}>
        {worlds.map((w, i) => (
          <Pressable
            key={w.name}
            accessibilityRole="button"
            accessibilityState={{ selected: index === i }}
            onPress={() => setIndex(i)}
            style={[s.chip, { borderColor: index === i ? tokens.accent : tokens.border }]}
          >
            <Text style={{ color: tokens.text }}>{index === i ? "✓ " : ""}{w.name}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ height: 132, justifyContent: "flex-end", borderBottomWidth: 2, borderColor: tokens.border }}>
        <View style={{ height: Math.max(14, result.meters / 3 * 125), width: 36, backgroundColor: tokens.accent, borderRadius: 8, alignSelf: "center" }} />
      </View>
      <Text accessibilityLiveRegion="polite" style={{ color: tokens.text }}>
        {worlds[index].name}: {result.meters.toFixed(2)} m peak height · {result.seconds.toFixed(2)} s airborne
      </Text>
      <Text style={{ color: tokens.text }}>Model assumes level landing and no air resistance.</Text>
    </View>
  );
}

function ColorLab() {
  const { tokens } = useTheme();
  const [swap, setSwap] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[swap ? "#fff" : "#101010", swap ? "#101010" : "#fff"].map((bg, i) => (
          <View key={i} style={{ flex: 1, height: 100, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 46, height: 46, backgroundColor: "#808080" }} />
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={() => setSwap((x) => !x)} style={[s.button, { borderColor: tokens.border }]}>
        <Text style={{ color: tokens.text }}>Swap backgrounds</Text>
      </Pressable>
      <Text style={{ color: tokens.text }}>Both center squares are exactly #808080. Only their surroundings change.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  frame: { flex: 1, width: "100%", maxWidth: 880, alignSelf: "center" },
  list: { paddingHorizontal: 16, paddingBottom: 128 },
  header: { gap: 14, paddingTop: 8, paddingBottom: 6 },
  block: { gap: 8 },
  split: { gap: 12 },
  splitWide: { flexDirection: "row", alignItems: "stretch" },
  card: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 10 },
  quickRow: { flexDirection: "row", gap: 9 },
  quickTile: { flex: 1 },
  quickContent: { flex: 1, gap: 9, paddingHorizontal: 6, paddingVertical: 13, alignItems: "center",
    borderWidth: 1, borderRadius: 17 },
  quickLabel: { textAlign: "center", fontSize: 14, fontWeight: "700" },
  featured: { borderWidth: 1.5 },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.4 },
  featuredTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.2 },
  heading: { fontSize: 18, fontWeight: "700" },
  eyebrow: { fontSize: 11, fontWeight: "700", letterSpacing: 1.1 },
  body: { fontSize: 15, lineHeight: 22 },
  small: { fontSize: 12, lineHeight: 18 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filterRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 8 },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  button: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 44, justifyContent: "center" },
  buttonText: { fontWeight: "700", fontSize: 15 },
  search: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, minHeight: 48, fontSize: 16 },
  progress: { flexDirection: "row", gap: 6 },
  progressBar: { flex: 1, height: 6, borderRadius: 3 },
  streakRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  streakPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  streakLabel: { fontSize: 14, fontWeight: "700" },
  sectionHead: {
    paddingTop: 18,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  carousel: { height: CARD_H, marginBottom: 4 },
  topicCard: {
    height: CARD_H - 8,
    marginRight: CARD_GAP,
    borderWidth: 1,
    borderTopWidth: 3,
    borderRadius: 16,
    padding: 12,
    gap: 6,
    justifyContent: "space-between",
  },
  cardTitle: { fontSize: 16, lineHeight: 21, fontWeight: "700" },
  cardHook: { fontSize: 13, lineHeight: 18 },
  savedList: { height: 72 },
  savedChip: {
    width: 220,
    minHeight: 64,
    marginRight: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: "center",
  },
  related: {
    width: 220,
    minHeight: 84,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
    justifyContent: "center",
  },
});
