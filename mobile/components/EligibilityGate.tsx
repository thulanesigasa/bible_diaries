import { KeyboardForm } from "./KeyboardForm";
import React, { useState, useEffect, useRef, createContext, useContext } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  Alert,
  Linking,
  Share,
  StyleSheet,
  AppState,
  ActivityIndicator,
  DeviceEventEmitter,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronRight, Heart, LifeBuoy, LockKeyhole, LogOut, MailCheck, RefreshCw, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react-native";
import { cannotReachService } from "../src/lib/offline-feed.mjs";
import { supabase } from "../src/lib/supabase";
import MfaSettings from "./MfaSettings";
const MemberAccessContext = createContext(false);
export const useMemberAccess = () => useContext(MemberAccessContext);

export default function EligibilityGate({
  user,
  accent,
  children,
  bypass = false,
  verificationHold = false,
  onReady,
  onDenied,
  renderOffline,
}: {
  user: any;
  accent: string;
  children: React.ReactNode;
  bypass?: boolean;
  verificationHold?: boolean;
  onReady?: () => void;
  onDenied?: (owner: string) => void;
  renderOffline?: (owner: string, refresh: () => Promise<boolean>) => React.ReactNode;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const router = useRouter(),
    [status, setStatus] = useState<any>(null),
    [issue, setIssue] = useState<{ account: string; kind: "email" | "retry" | "offline" } | null>(null),
    [retrying, setRetrying] = useState(false),
    [signingOut, setSigningOut] = useState(false);
  const generation = useRef(0),
    ready = useRef(false);
  function receive(data: any) {
    setStatus({ ...data, account: user.id });
    setIssue(null);
    if (data.ready && !ready.current) onReady?.();
    if (!data.ready) onDenied?.(user.id);
    ready.current = !!data.ready;
  }
  async function load() {
    const g = ++generation.current;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), renderOffline ? 8000 : 12000);
    try {
      const { data, error } = await supabase.rpc("eligibility_status").abortSignal(controller.signal);
      if (error) throw error;
      if (g === generation.current) receive(data);
      return true;
    } catch (e) {
      if (g === generation.current) {
        const message = (e as { message?: string } | null)?.message;
        const emailRequired = message === "Confirm your email and sign in again";
        const offline = renderOffline && (controller.signal.aborted || cannotReachService(e));
        if (emailRequired || (!offline && (e as { code?: string } | null)?.code === "42501")) {
          ready.current = false;
          setStatus(null);
          onDenied?.(user.id);
        }
        setIssue({ account: user.id, kind: emailRequired ? "email" : offline ? "offline" : "retry" });
      }
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }
  useEffect(() => {
    ready.current = false;
    setStatus(null);
    if (!user) return;
    load();
    const timer = setInterval(load, 30000),
      listener = AppState.addEventListener("change", (s) => {
        if (s === "active") load();
      }),
      offlineRequested = DeviceEventEmitter.addListener("diary-feed-offline", (owner) => {
        if (renderOffline && owner === user.id) setIssue({ account: owner, kind: "offline" });
      }),
      completed = DeviceEventEmitter.addListener(
        "diary-eligibility-changed",
        (e) => {
          if (e.userId === user.id) receive(e.status);
        },
      );
    return () => {
      generation.current++;
      clearInterval(timer);
      listener.remove();
      completed.remove();
      offlineRequested.remove();
    };
  }, [user?.id]);
  useEffect(() => {
    if (user && !bypass && status?.account === user.id && status.setup_required)
      router.replace("/(auth)/complete-registration");
  }, [status, bypass, user?.id]);
  // A public-route bypass affects the panel only; it never grants member access.
  const showOffline = !!(renderOffline && !verificationHold && issue?.account === user?.id && issue?.kind === "offline");
  const canAccess = !!(user && status?.account === user.id && status.ready && !showOffline);
  const current = status?.account === user?.id ? status : null;
  const error = issue?.account === user?.id ? issue?.kind : null;
  const checking = (!current || current.setup_required) && !error;
  const emailNeeded = error === "email";
  const mfa = !error && current?.mfa_required;
  const revoked = current?.guardian_status === "revoked";
  const pink = accent === "#EC4899";
  const tint = pink ? "#FCE7F3" : "#E0F2FE";
  const rim = pink ? "#FBCFE8" : "#BAE6FD";
  const ink = pink ? "#9D174D" : "#075985";
  const StatusIcon = emailNeeded ? MailCheck : error ? ShieldAlert : mfa ? LockKeyhole : ShieldCheck;
  const title = emailNeeded ? "Confirm your email" : error ? "Couldn’t check access" : mfa
    ? "Verify your authenticator" : revoked ? "Guardian permission withdrawn" : "Waiting for guardian approval";
  const description = emailNeeded
    ? "Finish verifying your email, then sign in again to open Bible Diaries."
    : error ? "We couldn’t check your account right now. Try again in a moment."
    : mfa ? "Enter the current code from your authenticator app."
    : revoked ? "Your guardian has withdrawn permission. Contact your guardian or support for help."
    : "Your signup details are saved. Your parent or legal guardian needs to approve your account from their own verified adult account.";

  async function checkAgain() {
    if (retrying) return;
    setRetrying(true);
    try { await load(); } finally { setRetrying(false); }
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      router.replace("/(auth)/login");
    } catch {
      Alert.alert("Couldn’t sign out", "Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  const content = !user || bypass || canAccess ? children : (
    <>
      <View style={{ flex: 1, display: "none" }} pointerEvents="none">
        {children}
      </View>
      {showOffline ? renderOffline?.(user.id, load) : checking ? (
        <View style={s.loading} accessibilityLabel="Opening Bible Diaries" accessibilityState={{ busy: true }}>
          <ActivityIndicator color={accent} />
        </View>
      ) : (
        <KeyboardForm style={s.screen} contentContainerStyle={[s.page, { paddingTop: top + 24, paddingBottom: bottom + 24 }]}>
          <View style={s.brandRow}>
            <Image source={require("../assets/images/icon.png")} style={s.logo} resizeMode="contain" />
            <Text style={s.brand}>Bible <Text style={{ color: ink }}>Diaries</Text></Text>
          </View>

          <View style={[s.hero, { backgroundColor: tint, borderColor: rim }]}>
            <View pointerEvents="none" accessible={false} style={s.art}>
              <View style={[s.ring, { borderColor: rim }]} />
              <View style={[s.ring, s.innerRing, { borderColor: rim }]} />
              <View style={s.sparkle}><Sparkles size={22} color={ink} /></View>
              <View style={s.heart}><Heart size={16} color={accent} /></View>
            </View>
            <View style={s.badge}><StatusIcon size={29} color={ink} strokeWidth={1.8} /></View>
            <Text style={[s.eyebrow, { color: ink }]}>ACCOUNT ACCESS</Text>
            <Text accessibilityRole="header" style={s.title}>{title}</Text>
            <Text style={s.text} accessibilityLiveRegion="polite">{description}</Text>
          </View>

          {mfa ? <MfaSettings challengeOnly onVerified={load} /> : !error && (
            <View style={s.details}>
              <Text style={s.rowTitle}>Guardian email</Text>
              <Text style={s.text}>{current.guardian_email || "Contact support to correct the guardian address."}</Text>
              <Text style={s.note}>No invitation email is sent from this screen. Email verification confirms control of an address, not legal guardianship.</Text>
              <TouchableOpacity
                accessibilityRole="button"
                style={s.secondary}
                onPress={() => Share.share({
                  message: "Please read Bible Diaries privacy and safety notices in the app or at https://biblediaries.co.za/guardian, then sign into your own adult account using the guardian email I supplied and open Settings → Guardian permissions.",
                })}
              >
                <Text style={[s.rowTitle, { color: ink }]}>Share guardian instructions</Text>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: retrying || signingOut, busy: emailNeeded ? signingOut : retrying }}
            disabled={retrying || signingOut}
            style={[s.primary, { backgroundColor: accent }]}
            onPress={emailNeeded ? signOut : checkAgain}
          >
            {(emailNeeded ? signingOut : retrying) ? <ActivityIndicator color="#101828" /> : emailNeeded ? <LogOut size={19} color="#101828" /> : <RefreshCw size={19} color="#101828" />}
            <Text style={s.primaryText}>{emailNeeded ? signingOut ? "Signing out…" : "Back to sign in" : retrying ? "Checking access…" : "Check again"}</Text>
          </TouchableOpacity>

          <View style={s.actions}>
            <TouchableOpacity
              accessibilityRole="link"
              style={s.row}
              onPress={() => Linking.openURL("https://waiting.biblediaries.co.za/support#contact").catch(() => {
                Alert.alert("Couldn’t open support", "Visit waiting.biblediaries.co.za/support in your browser.");
              })}
            >
              <View style={[s.rowIcon, { backgroundColor: tint }]}><LifeBuoy size={19} color={ink} /></View>
              <View style={s.rowCopy}>
                <Text style={s.rowTitle}>Get account help</Text>
                <Text style={s.note}>Access, corrections or deletion requests</Text>
              </View>
              <ChevronRight size={18} color="#64748B" />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ busy: emailNeeded ? retrying : signingOut }}
              disabled={retrying || signingOut}
              style={[s.row, s.divider]}
              onPress={emailNeeded ? checkAgain : signOut}
            >
              <View style={[s.rowIcon, { backgroundColor: "#F1F5F9" }]}>
                {emailNeeded ? <RefreshCw size={19} color="#475569" /> : <LogOut size={19} color="#475569" />}
              </View>
              <Text style={[s.rowTitle, s.rowCopy]}>{emailNeeded ? retrying ? "Checking access…" : "Check again" : signingOut ? "Signing out…" : "Sign out"}</Text>
              <ChevronRight size={18} color="#64748B" />
            </TouchableOpacity>
          </View>
        </KeyboardForm>
      )}
    </>
  );
  return <MemberAccessContext.Provider value={canAccess && !verificationHold}>{content}</MemberAccessContext.Provider>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff" },
  loading: { flex: 1, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  page: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 22, gap: 16, maxWidth: 520, width: "100%", alignSelf: "center" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 2 },
  logo: { width: 36, height: 36 },
  brand: { color: "#172033", fontSize: 23, fontWeight: "800", flexShrink: 1 },
  hero: { overflow: "hidden", borderWidth: 1, borderRadius: 24, padding: 22, gap: 9 },
  art: { position: "absolute", width: 180, height: 180, top: -45, right: -36 },
  ring: { position: "absolute", width: 164, height: 164, borderRadius: 82, borderWidth: 1, top: 2, right: 2 },
  innerRing: { width: 126, height: 126, borderRadius: 63, top: 21, right: 21 },
  sparkle: { position: "absolute", top: 66, right: 69 },
  heart: { position: "absolute", top: 93, right: 105, transform: [{ rotate: "-15deg" }] },
  badge: { alignSelf: "flex-start", width: 57, height: 57, borderRadius: 18, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", marginBottom: 8 },
  eyebrow: { fontSize: 11, letterSpacing: 1.7, fontWeight: "800" },
  title: { fontSize: 29, fontWeight: "800", color: "#172033" },
  text: { fontSize: 15, lineHeight: 23, color: "#334155" },
  primary: { minHeight: 54, borderRadius: 15, padding: 13, flexDirection: "row", gap: 9, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#101828", fontSize: 16, fontWeight: "800", flexShrink: 1, textAlign: "center" },
  details: { borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 16, padding: 16, gap: 7 },
  secondary: { minHeight: 44, justifyContent: "center" },
  actions: { borderRadius: 16, borderWidth: 1, borderColor: "#E2E8F0", overflow: "hidden" },
  row: { minHeight: 58, paddingHorizontal: 13, paddingVertical: 10, alignItems: "center", flexDirection: "row", gap: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#CBD5E1" },
  rowIcon: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 15, color: "#172033", fontWeight: "700" },
  note: { fontSize: 13, lineHeight: 19, color: "#475569" },
});
