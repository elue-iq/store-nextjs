// Form pieces: a labelled text field, a choice sheet (province), and an error line.

import { useState } from "react";
import { FlatList, Modal, Platform, Pressable, StatusBar, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { colors, fonts, radius, space } from "@/theme";
import { T, tap } from "./ui";

export function Field({ label, error, note, ltr, ...input }: TextInputProps & { label: string; error?: string; note?: string; ltr?: boolean }) {
  return (
    <View style={{ gap: space.xs }}>
      <T v="label">{label}</T>
      <TextInput
        placeholderTextColor={colors.muted}
        {...input}
        style={[styles.input, ltr && { writingDirection: "ltr", textAlign: "left", fontFamily: fonts.arMedium }, error ? { borderColor: colors.error } : null, input.style]}
      />
      {note && !error ? <T v="caption">{note}</T> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </View>
  );
}

export function ErrorText({ children }: { children: string }) {
  return <T v="small" style={{ color: colors.error }}>{children}</T>;
}

export function Choice({ label, value, options, onChange, error, placeholder }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void; error?: string; placeholder: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      <T v="label">{label}</T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || placeholder}`}
        onPress={() => {
          tap();
          setOpen(true);
        }}
        style={[styles.input, { justifyContent: "center" }, error ? { borderColor: colors.error } : null]}
      >
        <Text style={[styles.inputText, !value && { color: colors.muted }]}>{value || placeholder}</Text>
      </Pressable>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <T v="title">{label}</T>
            <Pressable accessibilityRole="button" onPress={() => setOpen(false)} hitSlop={12}>
              <T v="label" style={{ color: colors.terracotta }}>إغلاق</T>
            </Pressable>
          </View>
          <FlatList
            data={options as string[]}
            keyExtractor={(o) => o}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  tap();
                  onChange(item);
                  setOpen(false);
                }}
                style={styles.option}
              >
                <T v={item === value ? "label" : "body"} style={item === value ? { color: colors.terracotta } : undefined}>
                  {item}
                </T>
                {item === value ? <T v="label" style={{ color: colors.terracotta }}>✓</T> : null}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    borderRadius: 12,
    paddingHorizontal: space.md,
    fontFamily: fonts.ar,
    fontSize: 16,
    color: colors.ink,
    textAlign: "right",
    writingDirection: "rtl",
  },
  inputText: { fontFamily: fonts.ar, fontSize: 16, color: colors.ink, writingDirection: "rtl" },
  // Android shows the sheet full screen, under the status bar: leave its room.
  sheet: { flex: 1, backgroundColor: colors.cream, direction: "rtl", paddingTop: Platform.OS === "android" ? (StatusBar.currentHeight ?? 24) : 0 },
  sheetHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: space.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  option: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space.lg, paddingVertical: space.md + 2, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
});

export const radiusInput = radius.panel;
