// app/(auth)/register.tsx

import React, { useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuthAlert } from "../_lib/useAuthAlert";
import { useUser } from "../context/UserContext";

export default function Register() {
  const { signUpWithEmailPassword } = useUser();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const { alert, feedback } = useAuthAlert();

  async function submit() {
    if (inFlight.current) return;
    const trimmedEmail = email.trim();

    if (!username.trim()) {
      alert("Choose a username", "Use a nickname for your Nova profile.");
      return;
    }
    if (!trimmedEmail || !password.trim()) {
      alert("Register", "Please enter your email and password.");
      return;
    }

    if (password.length < 6) {
      alert("Register", "Password must be at least 6 characters.");
      return;
    }

    inFlight.current = true;
    setBusy(true);

    try {
      const result = await signUpWithEmailPassword(
        username,
        trimmedEmail,
        password
      );

      if (result.needsEmailConfirmation) {
        alert(
          "Check your email",
          `Check ${result.email} for instructions to confirm your Nova Tutoring account.`
        );
        return;
      }

      alert("Account created", "Your Nova Tutoring account is ready.");
    } catch (e: any) {
      alert(
        "Registration Failed",
        e?.message || "Could not create account."
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={s.c}>
      <Text style={s.h}>Create Account</Text>

      <TextInput
        value={username}
        onChangeText={setUsername}
        accessibilityLabel="Username"
        placeholder="Username or nickname"
        placeholderTextColor="#7d7d92"
        style={s.in}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
      />

      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        placeholderTextColor="#7d7d92"
        style={s.in}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        editable={!busy}
      />

      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="Password"
        placeholderTextColor="#7d7d92"
        style={s.in}
        secureTextEntry
        textContentType="newPassword"
        editable={!busy}
        onSubmitEditing={() => {
          if (!busy) void submit();
        }}
      />

      <Pressable
        onPress={() => void submit()}
        disabled={busy}
        style={[s.btn, { backgroundColor: busy ? "#2a2a3a" : "#8b74ff" }]}
      >
        <Text style={s.bt}>{busy ? "Creating…" : "Create Account"}</Text>
      </Pressable>
      {feedback}
    </View>
  );
}

const s = StyleSheet.create({
  c: {
    flex: 1,
    backgroundColor: "#0b0b10",
    padding: 16,
    gap: 12,
    justifyContent: "center",
  },
  h: {
    color: "white",
    fontSize: 24,
    fontWeight: "800",
    marginBottom: 8,
  },
  in: {
    backgroundColor: "#151522",
    borderWidth: 1,
    borderColor: "#2a2a3a",
    borderRadius: 12,
    color: "white",
    padding: 12,
  },
  btn: {
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  bt: {
    color: "white",
    fontWeight: "700",
  },
});
