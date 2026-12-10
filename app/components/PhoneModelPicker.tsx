import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PHONE_MODELS } from "../constants/phoneModels";
import { useTheme } from "../context/ThemeContext";
import { topSafePadding } from "../_lib/screenChrome";

export default function PhoneModelField({
  value,
  onChange,
}: {
  value?: string | null;
  onChange: (model: string) => void;
}) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const groups = useMemo(
    () =>
      PHONE_MODELS.map((group) => ({
        brand: group.brand,
        models: group.models.filter((model) =>
          !needle || model.toLowerCase().includes(needle) || group.brand.toLowerCase().includes(needle)
        ),
      })).filter((group) => group.models.length > 0),
    [needle]
  );

  return (
    <View style={{ marginTop: 10 }}>
      <Text style={{ color: tokens.text, fontSize: 12, marginBottom: 6, fontWeight: "800" }}>
        Phone model
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `Phone model ${value}` : "Choose your phone model"}
        onPress={() => setOpen(true)}
        style={{
          minHeight: 44,
          justifyContent: "center",
          borderWidth: 1,
          borderColor: tokens.border,
          borderRadius: 10,
          paddingHorizontal: 12,
          backgroundColor: tokens.isDark ? "rgba(15,23,42,0.65)" : "rgba(255,255,255,0.8)",
        }}
      >
        <Text style={{ color: value ? tokens.text : tokens.cardText, fontWeight: "700" }}>
          {value || "Choose your phone"}
        </Text>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[styles.sheet, { backgroundColor: tokens.bg || "#06121a", paddingTop: topSafePadding(insets.top, 12) }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: tokens.text }]}>Choose your phone</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close phone list" onPress={() => setOpen(false)} style={styles.close}>
              <Text style={{ color: tokens.accent, fontWeight: "800" }}>Close</Text>
            </Pressable>
          </View>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search models"
            placeholderTextColor={tokens.cardText}
            autoCorrect={false}
            style={[styles.search, { color: tokens.text, borderColor: tokens.border }]}
          />
          <ScrollView keyboardShouldPersistTaps="handled">
            {groups.length === 0 ? (
              <Text style={{ color: tokens.cardText, padding: 16 }}>No models match that search.</Text>
            ) : null}
            {groups.map((group) => (
              <View key={group.brand}>
                <Text style={[styles.brand, { color: tokens.accent }]}>{group.brand}</Text>
                {group.models.map((model) => {
                  const selected = model === value;
                  return (
                    <Pressable
                      key={model}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        onChange(model);
                        setOpen(false);
                        setQuery("");
                      }}
                      style={[styles.row, selected && { backgroundColor: "rgba(0,229,255,0.12)" }]}
                    >
                      <Text style={{ color: tokens.text, fontWeight: selected ? "800" : "600" }}>{model}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingTop: 18 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, minHeight: 44 },
  title: { fontSize: 18, fontWeight: "800" },
  close: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  search: { margin: 16, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 44 },
  brand: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, fontSize: 13, fontWeight: "800", letterSpacing: 0.4 },
  row: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
});
