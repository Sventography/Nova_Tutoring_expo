import React, { useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { editCurrentJournalBlock, journalBlocks, toggleJournalCheck } from "../_lib/journalFormatting";

type Palette = { color: string; borderColor: string; backgroundColor: string };
type Props = { body: string; palette: Palette; onEdit?: (update: (current: string) => string) => void; onToggle?: (line: number) => void;
  disabled?: boolean; focusRequest?: { line: number } | null };

export function JournalBodyBlocks({body, palette, onEdit, onToggle, disabled, focusRequest}: Props) {
  const blocks = journalBlocks(body);
  const inputs = useRef(new Map<number, TextInput>());
  useEffect(() => {
    if (focusRequest != null) inputs.current.get(focusRequest.line)?.focus();
  }, [focusRequest]);
  const formatted = blocks.some(block => block.kind !== "paragraph");
  return <View style={styles.stack}>{blocks.map(block => {
    const heading = block.kind === "heading";
    const check = block.kind === "check";
    const toggle = onToggle || (onEdit && ((line: number) => onEdit(current => toggleJournalCheck(current, line))));
    const textStyle = [styles.body, heading && styles.heading, check && block.checked && styles.completed, { color: palette.color }];
    return <View key={block.line} style={styles.row}>
      {check && <Pressable accessibilityRole="checkbox" aria-checked={block.checked} accessibilityState={{ checked: block.checked, disabled: !!disabled || !toggle }}
        accessibilityLabel={block.text.trim() || "Checklist item"} disabled={disabled || !toggle}
        onPress={() => toggle?.(block.line)} style={styles.check}>
        <Text style={[styles.marker, { color: palette.color }]}>{block.checked ? "☑" : "☐"}</Text>
      </Pressable>}
      {block.kind === "bullet" && <Text style={[styles.marker, { color: palette.color }]}>•</Text>}
      {onEdit ? <TextInput
        ref={node => { if (node) inputs.current.set(block.line, node); else inputs.current.delete(block.line); }}
        accessibilityLabel={heading ? "Note heading" : check ? "Checklist item text" : block.kind === "bullet" ? "Bullet text" : "Note body"}
        placeholder={heading ? "Heading" : check ? "Checklist item" : block.kind === "bullet" ? "Bullet" : "Write or paste your notes…"}
        placeholderTextColor={palette.color} value={block.text}
        onChangeText={text => onEdit(current => editCurrentJournalBlock(current, block, text))}
        autoComplete="off" importantForAutofill="no" multiline={block.kind === "paragraph"} textAlignVertical="top" editable={!disabled} maxLength={60000}
        style={[...textStyle, styles.input, palette, !formatted && styles.fullInput]}
      /> : <Text accessibilityRole={heading ? "header" : undefined} selectable style={[...textStyle, styles.saved]}>{block.text || " "}</Text>}
    </View>;
  })}</View>;
}
const styles = StyleSheet.create({
  stack: { gap: 6 },
  row: { flexDirection: "row", gap: 6, alignItems: "flex-start" },
  body: { fontSize: 16, lineHeight: 24 },
  completed: { textDecorationLine: "line-through" },
  heading: { fontSize: 20, lineHeight: 28, fontWeight: "700" },
  input: { flex: 1, minWidth: 0, minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  fullInput: { minHeight: 180 },
  saved: { flexShrink: 1 },
  check: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  marker: { fontSize: 22, lineHeight: 28 },
});
