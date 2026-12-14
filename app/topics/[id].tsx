import FooterDonate from "@/components/FooterDonate";
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, FlatList, Pressable } from "react-native";
import { useLocalSearchParams, Link } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACK_TAP_TARGET, topSafePadding } from "../_lib/screenChrome";
import { getTopicById } from "../constants/flashcards";
import { getTopics, getCardsById, toQA } from "../_lib/flashcards";
import { useCollections } from "../context/CollectionsContext";

function CardView({
  front,
  back,
  onSave,
  saved,
}: {
  front: string;
  back: string;
  onSave: () => Promise<void>;
  saved: boolean;
}) {
  const [flip, setFlip] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <View style={s.cardWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={flip ? back : front}
        style={[s.card, flip && s.cardOn]}
        onPress={() => setFlip((v) => !v)}
      >
        <Text style={s.cardT}>{flip ? back : front}</Text>
        <Text style={s.hint}>
          {flip ? "tap to see front" : "tap to see back"}
        </Text>
      </Pressable>
      <Pressable style={s.save} accessibilityRole="button"
        accessibilityLabel={`${saved ? "Saved" : "Save"}: ${front}`}
        disabled={saved || busy}
        onPress={async () => {
          setError(false);
          setBusy(true);
          try { await onSave(); } catch { setError(true); } finally { setBusy(false); }
        }}>
        <Text style={s.saveT}>{saved ? "Saved" : busy ? "Saving…" : "Save"}</Text>
      </Pressable>
      {error && <Text accessibilityRole="alert" style={s.hint}>Could not save. Try again.</Text>}
    </View>
  );
}

export default function TopicScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { addCard, topics } = useCollections();
  const topic = useMemo(() => {
    const current = getTopics().find(t => t.id === id);
    if (current) {
      const cards = getCardsById(current.id).flatMap(card => {
        const qa = toQA(card);
        return qa ? [{ front: qa.question, back: qa.answer }] : [];
      });
      return { ...current, cards };
    }
    const legacy = getTopicById(id);
    return legacy && { ...legacy, cards: legacy.cards.map(c => ({ front: c.q, back: c.a })) };
  }, [id]);
  const savedCards = topics.find(t => t.id === id)?.cards ?? [];
  if (!topic)
    return (
      <View style={[s.c, { paddingTop: topSafePadding(insets.top, 12) }]}>
        <Text style={s.tt}>Topic not found</Text>
        <Link style={s.backT} href="/topics">Browse flashcards</Link>
        <FooterDonate />
      </View>
    );
  return (
    <View style={[s.c, { paddingTop: topSafePadding(insets.top, 12) }]}>
      <Link href="/topics" asChild>
        <Pressable style={s.back}>
          <Text style={s.backT}>← Topics</Text>
        </Pressable>
      </Link>
      <Text style={s.tt}>{topic.title}</Text>
      <FlatList
        data={topic.cards}
        keyExtractor={(x, i) => String(i)}
        numColumns={2}
        contentContainerStyle={{ paddingBottom: 60 }}
        renderItem={({ item }) => (
          <CardView
            front={item.front}
            back={item.back}
            saved={savedCards.some(c => c.front === item.front && c.back === item.back)}
            onSave={() => addCard(item, topic.id, topic.title)}
          />
        )}
      />
      <FooterDonate />
    </View>
  );
}

const s = StyleSheet.create({
  c: {
    flex: 1,
    backgroundColor: "#0b0b16",
    paddingHorizontal: 12,
  },
  tt: {
    color: "#cfe6ff",
    fontSize: 24,
    fontWeight: "800",
    marginBottom: 8,
    textAlign: "center",
  },
  back: {
    position: "absolute",
    left: 16,
    bottom: 16,
    zIndex: 10,
    minHeight: BACK_TAP_TARGET,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderWidth: 2,
    borderColor: "#0ff",
    borderRadius: 10,
    backgroundColor: "#111",
  },
  backT: { color: "#0ff", fontWeight: "800" },
  cardWrap: { flex: 1, margin: 8 },
  card: {
    flex: 1,
    aspectRatio: 1,
    borderWidth: 2,
    borderColor: "#0ff",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
    backgroundColor: "#111",
  },
  cardOn: { borderColor: "#9ff" },
  cardT: {
    color: "#cfe6ff",
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  hint: { color: "#7f9bb8", fontSize: 11, marginTop: 8 },
  save: {
    marginTop: 8,
    alignSelf: "center",
    borderWidth: 2,
    borderColor: "#0ff",
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: "#111",
  },
  saveT: { color: "#0ff", fontWeight: "800" },
});
