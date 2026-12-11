// app/(tabs)/collections.tsx
import React, { useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  FlatList,
  Pressable,
  Animated,
  Easing,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useCollections } from "../context/CollectionsContext";
import { useTheme } from "../context/ThemeContext";

const NEON = "#39FF14";

/** Tiny bottom toast tied to this screen only */
function useScreenToast(tokens: any) {
  const y = useRef(new Animated.Value(80)).current;
  const [msg, setMsg] = useState<string | null>(null);

  const show = (m: string) => {
    setMsg(m);
    Animated.timing(y, {
      toValue: 0,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(() => {
      setTimeout(() => {
        Animated.timing(y, {
          toValue: 80,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: false,
        }).start(() => setMsg(null));
      }, 1200);
    });
  };

  const Toast = msg ? (
    <Animated.View
      style={[
        S.toast,
        {
          transform: [{ translateY: y }],
          backgroundColor: tokens.card,
          borderColor: tokens.accent,
        },
      ]}
    >
      <Text style={[S.toastTxt, { color: tokens.text }]}>{msg}</Text>
    </Animated.View>
  ) : null;

  return { show, Toast };
}

/** Render only the visible face; actions remain separate buttons. */
function CardRow({
  item,
  onRemove,
  tokens,
}: {
  item: { id: any; front: string; back: string };
  onRemove: () => void;
  tokens: any;
}) {
  const [flipped, setFlipped] = useState(false);
  const flip = () => {
    void Haptics.selectionAsync().catch(() => {});
    setFlipped((value) => !value);
  };
  const handleRemove = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onRemove();
  };
  return (
    <View style={[S.card, { borderColor: tokens.border, backgroundColor: tokens.card }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${flipped ? "Answer" : "Question"}: ${flipped ? item.back : item.front}`}
        accessibilityHint={flipped ? "Show the question" : "Reveal the answer"}
        onPress={flip}
        style={{ minHeight: 56, justifyContent: "center" }}
      >
        <Text style={[S.faceLabel, { color: tokens.cardText }]}>
          {flipped ? "Answer" : "Question"}
        </Text>
        <Text style={[flipped ? S.backTxt : S.frontTxt, { color: flipped ? tokens.text : tokens.accent }]}>
          {flipped ? item.back : item.front}
        </Text>
      </Pressable>
      <View style={S.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${flipped ? "Show question" : "Reveal answer"}: ${item.front}`}
          style={[S.small, S.outline, { borderColor: tokens.border }]}
          onPress={flip}
        >
          <Text style={[S.smallTxt, { color: tokens.text }]}>Flip</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove saved card: ${item.front}`}
          style={[S.small, S.danger, {
            borderColor: "#ff6b6b",
            backgroundColor: tokens.isDark ? "rgba(255,107,107,0.18)" : "rgba(255,107,107,0.12)",
          }]}
          onPress={handleRemove}
        >
          <Text style={[S.smallTxt, { color: tokens.text }]}>Remove</Text>
        </Pressable>
      </View>
    </View>
  );
}

type Topic = {
  id: string;
  title: string;
  cards: { id: any; front: string; back: string }[];
};

function norm(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "");
}
/** Simple fuzzy score: subsequence score + inclusion boost */
function fuzzyScore(source: string, query: string) {
  const s = norm(source),
    q = norm(query);
  if (!q) return 0;
  if (s.includes(q)) return 100 + q.length; // strong boost for substring
  // subsequence scoring
  let si = 0,
    score = 0;
  for (let i = 0; i < q.length; i++) {
    const ch = q[i];
    const idx = s.indexOf(ch, si);
    if (idx === -1) return -1;
    score += 5 - Math.min(4, idx - si); // closer characters score higher
    si = idx + 1;
  }
  return score;
}

function normalizeTestAnswer(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export default function CollectionsTab() {
  const { ownerKey } = useCollections();
  return ownerKey === null ? null : <OwnedCollectionsTab key={ownerKey} />;
}

function OwnedCollectionsTab() {
  const coll = useCollections();
  const { tokens } = useTheme();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [query, setQuery] = useState(""); // 🔎 search

  const [testing, setTesting] = useState(false);
  const testCheckedRef = useRef(false);
  const [testCards, setTestCards] = useState<Topic["cards"]>([]);
  const [testIndex, setTestIndex] = useState(0);
  const [testAnswer, setTestAnswer] = useState("");
  const [testResult, setTestResult] = useState<
    "correct" | "incorrect" | null
  >(null);
  const [testScore, setTestScore] = useState(0);
  const [testFinished, setTestFinished] = useState(false);
  const [testMissedCards, setTestMissedCards] =
    useState<Topic["cards"]>([]);

  const { show, Toast } = useScreenToast(tokens);

  // ❶ Merge topics by title (case-insensitive).
  const topics: Topic[] = useMemo(() => {
    const src: Topic[] = (coll.topics || []) as any;
    const map = new Map<string, Topic>(); // key by normalized title
    for (const t of src) {
      const key = String(t?.title ?? "")
        .trim()
        .toLowerCase();
      const existing = map.get(key);
      if (existing) {
        const seen = new Set(existing.cards.map((c) => String(c.id)));
        for (const c of t.cards || []) {
          const cid = String(c.id);
          if (!seen.has(cid)) {
            existing.cards.push(c);
            seen.add(cid);
          }
        }
      } else {
        map.set(key, {
          id: String(t.id || key),
          title: String(t.title || "Untitled"),
          cards: [...(t.cards || [])],
        });
      }
    }
    return Array.from(map.values());
  }, [coll.topics]);

  const active = useMemo(
    () =>
      activeId
        ? topics.find((t) => t.id === activeId) || null
        : topics[0] || null,
    [topics, activeId]
  );

  // 🔎 Fuzzy filter the active set's cards on front+back
  const cards = useMemo(() => {
    const src = active?.cards ?? [];
    const q = query.trim();
    if (!q) return src;
    const scored = src
      .map((c) => {
        const s1 = fuzzyScore(c.front || "", q);
        const s2 = fuzzyScore(c.back || "", q);
        const s = Math.max(s1, s2);
        return { c, s };
      })
      .filter((x) => x.s >= 0);
    scored.sort((a, b) => b.s - a.s);
    return scored.map((x) => x.c);
  }, [active, query]);

  const totals = useMemo(
    () => ({
      sets: topics.length,
      cards: topics.reduce(
        (n, t) => n + (t.cards?.length || 0),
        0
      ),
    }),
    [topics]
  );

  async function addCard() {
    const f = front.trim(),
      b = back.trim();
    if (!f || !b) return;
    const targetId = active?.id || "user-my-flashcards";
    const targetTitle = active?.title || "My Flashcards";
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      await coll.addCard({ front: f, back: b }, targetId, targetTitle);
    } catch {
      show("Could not save this card. Your draft is still here.");
      return;
    }
    setFront("");
    setBack("");
    show("Saved to Collections");
  }

  function startTest() {
    testCheckedRef.current = false;
    const source = active?.cards ?? [];

    if (!source.length) {
      show("Add some flashcards before starting a test.");
      return;
    }

    const shuffled = [...source];

    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    setTestCards(shuffled);
    setTestIndex(0);
    setTestAnswer("");
    setTestResult(null);
    setTestScore(0);
    setTestFinished(false);
    setTestMissedCards([]);
    setTesting(true);
  }

  function retryMissedCards() {
    testCheckedRef.current = false;
    if (!testMissedCards.length) return;

    const shuffled = [...testMissedCards];

    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    Haptics.impactAsync(
      Haptics.ImpactFeedbackStyle.Medium
    ).catch(() => {});

    setTestCards(shuffled);
    setTestIndex(0);
    setTestAnswer("");
    setTestResult(null);
    setTestScore(0);
    setTestFinished(false);
    setTestMissedCards([]);
  }

  function exitTest() {
    testCheckedRef.current = false;
    setTesting(false);
    setTestCards([]);
    setTestIndex(0);
    setTestAnswer("");
    setTestResult(null);
    setTestScore(0);
    setTestFinished(false);
    setTestMissedCards([]);
  }

  function checkTestAnswer() {
    if (testCheckedRef.current || testResult) return;

    const card = testCards[testIndex];
    if (!card) return;

    const typed = normalizeTestAnswer(testAnswer);
    const expected = normalizeTestAnswer(card.back);

    if (!typed) return;
    testCheckedRef.current = true;

    if (typed === expected) {
      setTestResult("correct");
      setTestScore((score) => score + 1);
      Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success
      ).catch(() => {});
    } else {
      setTestResult("incorrect");

      setTestMissedCards((prev) => {
        const alreadySaved = prev.some(
          (item) => String(item.id) === String(card.id)
        );

        return alreadySaved ? prev : [...prev, card];
      });

      Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Error
      ).catch(() => {});
    }
  }

  function nextTestCard() {
    if (!testCheckedRef.current) return;
    testCheckedRef.current = false;
    if (testIndex >= testCards.length - 1) {
      setTestFinished(true);
      setTestAnswer("");
      setTestResult(null);
      return;
    }

    setTestIndex((index) => index + 1);
    setTestAnswer("");
    setTestResult(null);
  }

  if (testing) {
    const card = testCards[testIndex];
    const isLast = testIndex >= testCards.length - 1;
    const percent =
      testCards.length > 0
        ? Math.round((testScore / testCards.length) * 100)
        : 0;

    return (
      <LinearGradient colors={tokens.gradient} style={{ flex: 1 }}>
        <View style={S.testScreen}>
          <View style={S.testHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={[S.testTitle, { color: "#00E5FF" }]}>
                Test Me
              </Text>
              <Text style={[S.testSubtitle, { color: tokens.cardText }]}>
                {active?.title || "Flashcards"}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to Collections"
              onPress={exitTest}
              style={[
                S.testExit,
                {
                  borderColor: "#00E5FF",
                  backgroundColor: tokens.card,
                },
              ]}
            >
              <Text style={[S.testExitText, { color: "#00E5FF" }]}>
                Exit
              </Text>
            </Pressable>
          </View>

          {testFinished ? (
            <View
              style={[
                S.testResultCard,
                {
                  borderColor: "#00E5FF",
                  backgroundColor: tokens.card,
                },
              ]}
            >
              <Text style={[S.testFinishedLabel, { color: "#00E5FF" }]}>
                TEST COMPLETE
              </Text>

              <Text style={[S.testFinalScore, { color: tokens.text }]}>
                {testScore} / {testCards.length}
              </Text>

              <Text style={[S.testPercent, { color: tokens.cardText }]}>
                {percent}%
              </Text>

              {testMissedCards.length > 0 ? (
                <Pressable
                  style={S.testPrimaryButton}
                  accessibilityRole="button"
              accessibilityLabel="Retry missed cards"
              onPress={retryMissedCards}
                >
                  <Text style={S.testPrimaryButtonText}>
                    Retry Missed Cards ({testMissedCards.length})
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                style={[
                  testMissedCards.length > 0
                    ? S.testSecondaryButton
                    : S.testPrimaryButton,
                ]}
                accessibilityRole="button"
              accessibilityLabel="Test the selected set"
              onPress={startTest}
              >
                <Text
                  style={
                    testMissedCards.length > 0
                      ? [S.testSecondaryButtonText, { color: "#00E5FF" }]
                      : S.testPrimaryButtonText
                  }
                >
                  Shuffle & Test Again
                </Text>
              </Pressable>

              <Pressable
                style={[
                  S.testSecondaryButton,
                  {
                    borderColor: "#00E5FF",
                    backgroundColor: tokens.card,
                  },
                ]}
                accessibilityRole="button"
              accessibilityLabel="Back to Collections"
              onPress={exitTest}
              >
                <Text style={[S.testSecondaryButtonText, { color: "#00E5FF" }]}>
                  Back to Collections
                </Text>
              </Pressable>
            </View>
          ) : card ? (
            <>
              <Text style={[S.testProgress, { color: tokens.cardText }]}>
                Card {testIndex + 1} of {testCards.length}
              </Text>

              <View
                style={[
                  S.testQuestionCard,
                  {
                    borderColor: "#00E5FF",
                    backgroundColor: tokens.card,
                  },
                ]}
              >
                <Text style={S.testQuestionLabel}>
                  QUESTION
                </Text>

                <Text style={[S.testQuestion, { color: tokens.text }]}>
                  {card.front}
                </Text>
              </View>

              <TextInput
                accessibilityLabel="Your answer"
        value={testAnswer}
                onChangeText={setTestAnswer}
                editable={!testResult}
                placeholder="Type your answer..."
                placeholderTextColor={
                  tokens.isDark
                    ? "rgba(255,255,255,0.45)"
                    : "#6b7685"
                }
                style={[
                  S.testInput,
                  {
                    borderColor:
                      testResult === "correct"
                        ? "#39FF14"
                        : testResult === "incorrect"
                        ? "#FF5C8A"
                        : "#00E5FF",
                    backgroundColor: tokens.card,
                    color: tokens.text,
                  },
                ]}
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={() => {
                  if (!testResult) checkTestAnswer();
                }}
              />

              {!testResult ? (
                <Pressable
                  accessibilityState={{ disabled: !testAnswer.trim() }}
                  disabled={!testAnswer.trim()}
                  accessibilityRole="button"
              accessibilityLabel="Check answer"
              onPress={checkTestAnswer}
                  style={[
                    S.testPrimaryButton,
                    !testAnswer.trim() && { opacity: 0.4 },
                  ]}
                >
                  <Text style={S.testPrimaryButtonText}>
                    Check Answer
                  </Text>
                </Pressable>
              ) : (
                <View
                  style={[
                    S.testFeedback,
                    {
                      borderColor:
                        testResult === "correct"
                          ? "#39FF14"
                          : "#FF5C8A",
                      backgroundColor:
                        testResult === "correct"
                          ? "rgba(57,255,20,0.10)"
                          : "rgba(255,92,138,0.10)",
                    },
                  ]}
                >
                  <Text
                    style={[
                      S.testFeedbackTitle,
                      {
                        color:
                          testResult === "correct"
                            ? "#39FF14"
                            : "#FF7AA5",
                      },
                    ]}
                  >
                    {testResult === "correct"
                      ? "✓ Correct!"
                      : "Not quite"}
                  </Text>

                  {testResult === "incorrect" ? (
                    <>
                      <Text
                        style={[
                          S.testCorrectLabel,
                          { color: tokens.cardText },
                        ]}
                      >
                        Correct answer
                      </Text>
                      <Text
                        style={[
                          S.testCorrectAnswer,
                          { color: tokens.text },
                        ]}
                      >
                        {card.back}
                      </Text>
                    </>
                  ) : null}

                  <Pressable
                    accessibilityRole="button"
              accessibilityLabel="Next card or results"
              onPress={nextTestCard}
                    style={S.testPrimaryButton}
                  >
                    <Text style={S.testPrimaryButtonText}>
                      {isLast ? "See Results" : "Next Card"}
                    </Text>
                  </Pressable>
                </View>
              )}

              <Text style={[S.testRunningScore, { color: tokens.cardText }]}>
                Correct: {testScore}
              </Text>
            </>
          ) : (
            <View
              style={[
                S.testResultCard,
                {
                  borderColor: "#00E5FF",
                  backgroundColor: tokens.card,
                },
              ]}
            >
              <Text style={[S.testQuestion, { color: tokens.text }]}>
                No cards available for this test.
              </Text>

              <Pressable
                style={S.testPrimaryButton}
                accessibilityRole="button"
              accessibilityLabel="Back to Collections"
              onPress={exitTest}
              >
                <Text style={S.testPrimaryButtonText}>
                  Back to Collections
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {Toast}
      </LinearGradient>
    );
  }

  // Header = title + search + chips + creator
  const Header = (
    <View>
      <Text
        style={[
          S.h1,
          { color: tokens.accent },
        ]}
      >
        Collections
      </Text>
      <Text
        style={[
          S.sub,
          { color: tokens.cardText },
        ]}
      >
        {totals.sets} set{totals.sets === 1 ? "" : "s"} •{" "}
        {totals.cards} cards
      </Text>

      {/* ❤️ banner based on total saved cards */}
      <Text
        style={[
          S.note,
          { color: tokens.cardText, marginBottom: 4 },
        ]}
      >
        {totals.cards === 0
          ? "No saved cards yet — tap the bookmark on any flashcard to send cards here."
          : totals.cards < 10
          ? "Great start — you’ve begun building your personal deck."
          : totals.cards < 30
          ? "Nice work — your collection is really taking shape."
          : "You’ve built a powerful deck. Keep going!"}
      </Text>

      {/* 🔎 Search */}
      <TextInput
        accessibilityLabel="Search cards in the selected set"
        value={query}
        onChangeText={setQuery}
        placeholder="Search cards…"
        placeholderTextColor={
          tokens.isDark ? "rgba(255,255,255,0.6)" : "#6b7685"
        }
        style={[
          S.search,
          {
            borderColor: tokens.border,
            backgroundColor: tokens.card,
            color: tokens.text,
          },
        ]}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
      />

      {/* Sets (horizontal) */}
      <FlatList
        keyboardShouldPersistTaps="handled"
        horizontal
        data={topics}
        keyExtractor={(t, i) => `${t?.id ?? "set"}-${i}`}
        contentContainerStyle={{ paddingVertical: 8 }}
        showsHorizontalScrollIndicator={false}
        ListEmptyComponent={
          <Text
            style={[
              S.note,
              { color: tokens.cardText },
            ]}
          >
            No saved cards yet — tap the bookmark on any flashcard
            to send cards here, or create your first card below.
          </Text>
        }
        renderItem={({ item }) => {
          const isActive = active?.id === item.id;
          const handlePress = () => {
            void Haptics.selectionAsync().catch(() => {});
            setActiveId(item.id);
          };
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.title}, ${item.cards?.length || 0} saved cards`}
              accessibilityState={{ selected: isActive }}
              style={[
                S.setChip,
                {
                  borderColor: isActive
                    ? tokens.accent
                    : tokens.border,
                  backgroundColor: isActive
                    ? tokens.isDark
                      ? "rgba(57,255,20,0.18)"
                      : "rgba(57,255,20,0.1)"
                    : tokens.card,
                },
              ]}
              onPress={handlePress}
            >
              <Text
                style={[
                  S.setTxt,
                  { color: tokens.text },
                ]}
              >
                {item.title}
              </Text>
              <Text
                style={[
                  S.setCount,
                  { color: tokens.cardText },
                ]}
              >
                {item.cards?.length || 0}
              </Text>
            </Pressable>
          );
        }}
      />

      <Pressable
        accessibilityState={{ disabled: !active?.cards?.length }}
        disabled={!active?.cards?.length}
        accessibilityRole="button"
              accessibilityLabel="Test the selected set"
              onPress={startTest}
        style={[
          S.testLaunch,
          {
            borderColor: active?.cards?.length
              ? "#00E5FF"
              : tokens.border,
            backgroundColor: active?.cards?.length
              ? "rgba(0,229,255,0.08)"
              : tokens.card,
            opacity: active?.cards?.length ? 1 : 0.45,
          },
        ]}
      >
        <Text style={S.testLaunchTitle}>
          🧠 Test This Set
        </Text>

        <Text style={[S.testLaunchSub, { color: tokens.cardText }]}>
          {active?.cards?.length || 0} card
          {(active?.cards?.length || 0) === 1 ? "" : "s"} • shuffled • typed answers
        </Text>
      </Pressable>

      {/* Creator */}
      <View
        style={[
          S.editor,
          {
            borderColor: tokens.border,
            backgroundColor: tokens.card,
          },
        ]}
      >
        <Text
          style={[
            S.h2,
            { color: tokens.text },
          ]}
        >
          Create Flashcards{" "}
          {active ? `– ${active.title}` : ""}
        </Text>
        <TextInput
          style={[
            S.input,
            {
              borderColor: tokens.border,
              backgroundColor: tokens.card,
              color: tokens.text,
            },
          ]}
          accessibilityLabel="New card question"
        value={front}
          onChangeText={setFront}
          placeholder="Front (question/prompt)"
          placeholderTextColor={
            tokens.isDark ? "rgba(255,255,255,0.6)" : "#6b7685"
          }
        />
        <TextInput
          style={[
            S.input,
            {
              borderColor: tokens.border,
              backgroundColor: tokens.card,
              color: tokens.text,
            },
          ]}
          accessibilityLabel="New card answer"
        value={back}
          onChangeText={setBack}
          placeholder="Back (answer)"
          placeholderTextColor={
            tokens.isDark ? "rgba(255,255,255,0.6)" : "#6b7685"
          }
        />
        <View style={S.row}>
          <Pressable
            style={[
              S.btn,
              front.trim() && back.trim()
                ? {
                    borderColor: tokens.accent,
                    backgroundColor: tokens.isDark
                      ? "rgba(57,255,20,0.22)"
                      : "rgba(57,255,20,0.12)",
                  }
                : {
                    borderColor: tokens.border,
                    backgroundColor: tokens.isDark
                      ? "rgba(255,255,255,0.06)"
                      : "rgba(0,0,0,0.04)",
                  },
            ]}
            accessibilityState={{ disabled: !(front.trim() && back.trim()) }}
            disabled={!(front.trim() && back.trim())}
            accessibilityRole="button"
              accessibilityLabel="Add card"
              onPress={addCard}
          >
            <Text
              style={[
                S.btnTxt,
                { color: tokens.text },
              ]}
            >
              Add Card
            </Text>
          </Pressable>
          <View style={{ width: 10 }} />
          <Pressable
            style={[
              S.btn,
              {
                borderColor: tokens.border,
                backgroundColor: tokens.isDark
                  ? "rgba(255,255,255,0.04)"
                  : "rgba(0,0,0,0.03)",
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Clear new card draft"
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              setFront("");
              setBack("");
            }}
          >
            <Text
              style={[
                S.btnTxt,
                { color: tokens.text },
              ]}
            >
              Clear
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );

  return (
    <LinearGradient colors={tokens.gradient} style={{ flex: 1 }}>
      <View style={S.wrap}>
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={cards}
          keyExtractor={(c, i) =>
            `${active?.id ?? "no-set"}:${c?.id ?? "k"}-${i}`
          }
          ListHeaderComponent={Header}
          contentContainerStyle={{
            padding: 16,
            paddingBottom: 100,
          }}
          ItemSeparatorComponent={() => (
            <View style={{ height: 8 }} />
          )}
          renderItem={({ item }) => (
            <CardRow
              item={item}
              onRemove={() =>
                active &&
                coll.removeCard(
                  String(active.id),
                  String(item.id)
                ).catch(() => show("Could not remove this card."))
              }
              tokens={tokens}
            />
          )}
          ListEmptyComponent={
            <Text style={[S.note, { color: tokens.cardText }]}>
              {query.trim()
                ? "No matching cards in this set. Clear or change your search."
                : "Save a flashcard or create a card above to start practicing."}
            </Text>
          }
        />
        {Toast}
      </View>
    </LinearGradient>
  );
}

export const S = StyleSheet.create({
  wrap: { flex: 1 },
  h1: { fontSize: 22, fontWeight: "800" },
  h2: {
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 6,
    marginTop: 8,
  },
  sub: { marginBottom: 6 },
  note: { opacity: 0.8 },

  search: {
    marginTop: 8,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
  },

  setChip: {
    minHeight: 48,
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  setTxt: { fontWeight: "700" },
  setCount: { fontWeight: "700" },

  editor: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },

  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },

  faceLabel: {
    fontSize: 12,
    marginBottom: 6,
    opacity: 0.9,
  },
  frontTxt: { fontWeight: "800", fontSize: 16, paddingRight: 2 },
  backTxt: { fontSize: 16, paddingRight: 2 },

  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
  },
  btn: {
    minHeight: 48,
    justifyContent: "center",
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1.5,
  },
  btnTxt: { fontWeight: "800" },

  small: {
    minHeight: 48,
    justifyContent: "center",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  danger: {},
  outline: {},

  smallTxt: { fontWeight: "700" },

  testLaunch: {
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1.6,
  },
  testLaunchTitle: {
    color: "#00E5FF",
    fontSize: 16,
    fontWeight: "900",
    textAlign: "center",
  },
  testLaunchSub: {
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 4,
  },

  testScreen: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 30,
  },
  testHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
  },
  testTitle: {
    fontSize: 28,
    fontWeight: "900",
  },
  testSubtitle: {
    fontSize: 14,
    fontWeight: "600",
    marginTop: 2,
  },
  testExit: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.4,
  },
  testExitText: {
    fontWeight: "800",
  },
  testProgress: {
    textAlign: "center",
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 12,
  },
  testQuestionCard: {
    minHeight: 150,
    borderWidth: 1.8,
    borderRadius: 18,
    padding: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
    shadowColor: "#00E5FF",
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  testQuestionLabel: {
    color: "#00E5FF",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
    marginBottom: 12,
  },
  testQuestion: {
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    lineHeight: 28,
  },
  testInput: {
    borderWidth: 1.7,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 17,
    fontWeight: "600",
    marginBottom: 14,
  },
  testPrimaryButton: {
    minHeight: 48,
    justifyContent: "center",
    backgroundColor: "#00E5FF",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    marginTop: 8,
  },
  testPrimaryButtonText: {
    color: "#001018",
    fontSize: 15,
    fontWeight: "900",
  },
  testSecondaryButton: {
    minHeight: 48,
    justifyContent: "center",
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    marginTop: 12,
  },
  testSecondaryButtonText: {
    fontSize: 15,
    fontWeight: "800",
  },
  testFeedback: {
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 16,
    marginTop: 2,
  },
  testFeedbackTitle: {
    fontSize: 18,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 8,
  },
  testCorrectLabel: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 4,
  },
  testCorrectAnswer: {
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 4,
    marginBottom: 6,
  },
  testRunningScore: {
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 16,
  },
  testResultCard: {
    borderWidth: 1.8,
    borderRadius: 20,
    padding: 24,
    marginTop: 40,
    shadowColor: "#00E5FF",
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  testFinishedLabel: {
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1.5,
    textAlign: "center",
  },
  testFinalScore: {
    fontSize: 44,
    fontWeight: "900",
    textAlign: "center",
    marginTop: 20,
  },
  testPercent: {
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 20,
  },

  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  toastTxt: { fontWeight: "700", textAlign: "center" },
});
