import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ACHIEVEMENT_LIST } from "../constants/achievements";
import {
  ACHIEVEMENT_EVENT,
  AchieveEmitter,
} from "../context/AchievementsContext";

type AchievementToast = {
  id: string;
  sequence: number;
  name: string;
  points: number;
};

function achievementIdFromPayload(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null || !("id" in payload)) {
    return null;
  }

  const id = payload.id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

export default function AchievementToasts() {
  const sequence = useRef(0);
  const [queue, setQueue] = useState<AchievementToast[]>([]);
  const visible = queue[0] ?? null;

  useEffect(() => {
    const subscription = AchieveEmitter.addListener(
      ACHIEVEMENT_EVENT,
      (payload: unknown) => {
        const id = achievementIdFromPayload(payload);
        if (!id) return;

        const achievement = ACHIEVEMENT_LIST.find((item) => item.id === id);
        if (!achievement) return;

        sequence.current += 1;
        setQueue((items) => [
          ...items,
          {
            id,
            sequence: sequence.current,
            name: achievement.title,
            points: achievement.coins ?? 0,
          },
        ]);
      }
    );

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timeout = setTimeout(() => {
      setQueue((items) => items.slice(1));
    }, 1400);
    return () => clearTimeout(timeout);
  }, [visible?.sequence]);

  if (!visible) return null;

  return (
    <View style={S.wrap}>
      <View style={S.toast}>
        <Ionicons name="sparkles-outline" size={16} color="#00e5ff" style={{ marginRight: 6 }} />
        <Text style={S.txt}>Achievement Unlocked: <Text style={S.name}>{visible.name}</Text> (+{visible.points})</Text>
      </View>
    </View>
  );
}

export const S = StyleSheet.create({
  wrap:{ position:"absolute", bottom:22, alignSelf:"center", zIndex: 9999 },
  toast:{
    flexDirection:"row", alignItems:"center",
    backgroundColor:"#0b2030", borderWidth:1, borderColor:"rgba(0,229,255,0.45)",
    paddingHorizontal:14, paddingVertical:10, borderRadius:999, shadowColor:"#00e5ff",
    shadowOffset:{width:0,height:0}, shadowOpacity:0.6, shadowRadius:10
  },
  txt:{ color:"#cfeff6", fontWeight:"900" },
  name:{ color:"#00e5ff" }
});
