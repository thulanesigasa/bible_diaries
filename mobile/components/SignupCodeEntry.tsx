import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Check } from "lucide-react-native";
import { FormInput } from "./KeyboardForm";
import { SIGNUP_CODE_LENGTH } from "../../shared/signup-otp.mjs";

const CONFETTI = [
  { x: 8, y: 31, width: 7, height: 12, rotation: -36, opacity: 0.55 },
  { x: 28, y: 8, width: 5, height: 5, rotation: 0, opacity: 0.8 },
  { x: 54, y: 0, width: 5, height: 9, rotation: -18, opacity: 0.43 },
  { x: 104, y: 3, width: 6, height: 10, rotation: 32, opacity: 0.75 },
  { x: 133, y: 16, width: 6, height: 6, rotation: 0, opacity: 0.48 },
  { x: 147, y: 39, width: 6, height: 12, rotation: 42, opacity: 0.8 },
  { x: 139, y: 77, width: 5, height: 5, rotation: 0, opacity: 0.64 },
  { x: 20, y: 80, width: 7, height: 7, rotation: 26, opacity: 0.70 },
];
const noDismiss = () => {};

function useReduceMotion() {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) setReduced(value);
    }).catch(() => { if (active) setReduced(true); });
    return () => { active = false; sub.remove(); };
  }, []);
  return reduced;
}

export function SignupCodeEntry({ code, onChange, accent, disabled, invalid, verified, failure }: {
  code: string;
  onChange: (code: string) => void;
  accent: string;
  disabled: boolean;
  invalid: boolean;
  verified: boolean;
  failure: number;
}) {
  const [focused, setFocused] = useState(false);
  const reduced = useReduceMotion();
  const shake = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const count = SIGNUP_CODE_LENGTH;
  useEffect(() => {
    if (!failure || !invalid || reduced !== false) return;
    const motion = Animated.sequence([-8, 8, -6, 6, -3, 0].map((toValue) =>
      Animated.timing(shake, { toValue, duration: 44, useNativeDriver: true })));
    motion.start();
    return () => { motion.stop(); shake.setValue(0); };
  }, [failure, invalid, reduced, shake]);
  useEffect(() => {
    if (!code.length || invalid || verified || reduced !== false) return;
    pulse.setValue(0.86);
    const motion = Animated.timing(pulse, { toValue: 1, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [code.length, invalid, pulse, reduced, verified]);

  return (
    <Animated.View style={[s.codeWrap, { transform: [{ translateX: shake }] }]}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.row}>
        {Array.from({ length: count }, (_, i) => {
          const active = focused && i === Math.min(code.length, count - 1) && !invalid && !verified;
          return <Animated.View key={i} style={[
            s.cell,
            code[i] && { backgroundColor: "#f8fafc" },
            active && { borderColor: accent, backgroundColor: accent + "12" },
            invalid && s.invalid,
            verified && { borderColor: accent, backgroundColor: accent + "18" },
            i === code.length - 1 && !invalid && !verified && { transform: [{ scale: pulse }] },
          ]}>
            <Text allowFontScaling={false} style={[s.digit, verified && { color: accent }]}>
              {code[i] || (active ? "|" : "")}
            </Text>
          </Animated.View>;
        })}
      </View>
      <FormInput
        accessibilityLabel="Verification code"
        accessibilityHint="Enter or paste the full code from your email"
        value={code}
        onChangeText={onChange}
        editable={!disabled && !verified}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={80}
        caretHidden
        style={s.input}
      />
    </Animated.View>
  );
}

export function SignupSuccessSheet({ visible, accent, onContinue }: {
  visible: boolean;
  accent: string;
  onContinue: () => void;
}) {
  const reduced = useReduceMotion();
  const progress = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!visible) return;
    if (reduced !== false) { progress.setValue(1); return; }
    progress.setValue(0);
    const motion = Animated.timing(progress, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [progress, reduced, visible]);

  return <Modal transparent visible={visible} onRequestClose={noDismiss} animationType="none" statusBarTranslucent>
    <View style={s.scrim}>
      <Animated.View accessibilityViewIsModal style={[s.sheet, { opacity: progress, transform: [{
        translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [42, 0] }),
      }] }]}>
        <SafeAreaView edges={["bottom"]} style={s.sheetSafeArea}>
          <ScrollView bounces={false} contentContainerStyle={s.sheetContent}>
            <View style={s.celebration}>
              <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.confetti}>
                {CONFETTI.map((piece, index) => <View key={index} style={{
                  position: "absolute", left: piece.x, top: piece.y,
                  width: piece.width, height: piece.height,
                  opacity: piece.opacity, borderRadius: piece.width === piece.height ? 5 : 2,
                  backgroundColor: accent, transform: [{ rotate: `${piece.rotation}deg` }],
                }} />)}
              </View>
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[s.badge, { backgroundColor: accent + "24" }]}
              >
                <Check size={42} color={accent} strokeWidth={3} />
              </View>
            </View>
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.successTitle}>Email verified</Text>
            <Text style={s.successText}>Your email address has been confirmed.</Text>
            <TouchableOpacity accessibilityRole="button" style={[s.continueButton, { backgroundColor: accent }]} onPress={onContinue}>
              <Text style={s.continueText}>Continue</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </Animated.View>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  codeWrap: { position: "relative" },
  row: { flexDirection: "row", gap: 4 },
  cell: { flex: 1, minWidth: 0, height: 50, borderWidth: 1.5, borderRadius: 9, borderColor: "#e2e8f0", alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  invalid: { borderColor: "#dc2626", backgroundColor: "#fef2f2" },
  digit: { fontSize: 17, fontWeight: "700", color: "#172033", fontVariant: ["tabular-nums"] },
  input: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, color: "transparent", backgroundColor: "transparent", padding: 0, fontSize: 16, opacity: 0.02 },
  scrim: { flex: 1, backgroundColor: "#0f172a66", justifyContent: "flex-end" },
  sheet: { width: "100%", maxWidth: 540, maxHeight: "92%", alignSelf: "center", borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: "#fff" },
  sheetSafeArea: { flexShrink: 1 },
  sheetContent: { padding: 24, alignItems: "center", gap: 8 },
  successTitle: { fontSize: 26, fontWeight: "800", color: "#172033", textAlign: "center" },
  successText: { fontSize: 15, lineHeight: 22, color: "#475569", textAlign: "center" },
  continueButton: { alignSelf: "stretch", minHeight: 52, borderRadius: 14, justifyContent: "center", alignItems: "center", padding: 12, marginTop: 12 },
  continueText: { fontSize: 16, fontWeight: "800", color: "#101828", textAlign: "center" },
  celebration: { width: 160, height: 116, alignItems: "center", justifyContent: "center" },
  confetti: { ...StyleSheet.absoluteFill },
  badge: { width: 76, height: 76, borderRadius: 28, alignItems: "center", justifyContent: "center", marginTop: 5 },
});
