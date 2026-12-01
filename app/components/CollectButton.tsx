import React from "react";
import { TouchableOpacity, Text, StyleSheet, ViewStyle } from "react-native";
import { useCollections, type CollectionCard } from "../context/CollectionsContext";

export default function CollectButton({
  card,
  style,
  topicId = "saved-flashcards",
}: {
  card: CollectionCard;
  topicId?: string;
  style?: ViewStyle;
}) {
  const { ownerKey, topics, addCard, removeCard } = useCollections();
  const saved = topics.some(topic =>
    topic.id === topicId && topic.cards.some(item => item.id === card.id)
  );

  const toggle = async () => {
    try {
      if (saved) await removeCard(topicId, card.id);
      else await addCard(card, topicId);
    } catch {
      // A session change invalidates this screen's storage scope.
    }
  };

  return (
    <TouchableOpacity style={[s.btn, style]} onPress={toggle} disabled={!ownerKey} hitSlop={10}
      accessibilityLabel={saved ? "Remove saved flashcard" : "Save flashcard"}>
      <Text style={[s.txt, saved && s.txtOn]}>{saved ? "✓" : "+"}</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  btn: {
    position: "absolute",
    right: 8,
    top: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: "#9fe6ff",
    backgroundColor: "rgba(0,229,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  txt: { color: "#9fe6ff", fontWeight: "900", fontSize: 18 },
  txtOn: { color: "#66ffb3" },
});
