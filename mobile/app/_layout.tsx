import { userError } from '../../shared/user-error.mjs';
import EligibilityGate from "../components/EligibilityGate";
import ActivityNotifications from "../components/ActivityNotifications";
import AppNavigator from "../components/AppNavigator";
import AppLockGate from "../components/AppLockGate";
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
} from "react";
import { useFonts } from "expo-font";
import { useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import {
  View,
  Text,
  ActivityIndicator,
  Platform,
  StyleSheet,
  TouchableOpacity,
} from "react-native";
import { readNativeSessionOwner, supabase } from "../src/lib/supabase";
import { cannotReachService } from "../src/lib/offline-feed.mjs";
import { clearCachedDiaries } from "../src/lib/offline-feed-storage";
import OfflineReading from "../components/OfflineReading";
import StoreUpdateNotice from "../components/StoreUpdateNotice";
import UpdateModal from "../components/UpdateModal";
import { useOTAUpdate } from "../src/hooks/useOTAUpdate";

// Prevent splash screen auto-hiding
SplashScreen.preventAutoHideAsync();

// Create Global App Context
const AppContext = createContext<{
  user: any;
  profile: any;
  setProfile: React.Dispatch<React.SetStateAction<any>>;
  showToast: (msg: string, type?: "success" | "error") => void;
  loading: boolean;
  hideTabBar: boolean;
  setHideTabBar: React.Dispatch<React.SetStateAction<boolean>>;
  accent: string;
  setVerificationHold: React.Dispatch<React.SetStateAction<boolean>>;
  supabase: any;
} | null>(null);

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf"),
  });

  const [storeUpdateVisible,setStoreUpdateVisible]=useState(false);
  const [user, setUser] = useState<any>(null);
  const userIdRef = useRef<string | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [hideTabBar, setHideTabBar] = useState(false);
  const [verificationHold, setVerificationHold] = useState(false);
  const [toasts, setToasts] = useState<
    { id: string; message: string; type?: "success" | "error" }[]
  >([]);

  // OTA update state — drives the <UpdateModal> overlay
  const { isUpdateAvailable, isDownloading, applyUpdate, dismissUpdate, error: updateError } =
    useOTAUpdate();

  const segments = useSegments();
  const publicVerification = verificationHold && segments[0] === "(auth)";

  const showToast = (
    message: string,
    type: "success" | "error" = "success",
  ) => {
    const id = Math.random().toString();
    setToasts((prev) => [...prev, { id, message: userError(message), type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  };

  const fetchProfile = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId);

      if (userIdRef.current !== userId) return;
      if (error) {
        console.error("Operation failed.");
        setLoading(false);
      } else if (data && data.length > 0) {
        const { data: contacts } = await supabase
          .from("profile_contacts")
          .select("address,phone_number")
          .eq("user_id", userId)
          .maybeSingle();
        if (userIdRef.current !== userId) return;
        setProfile({ ...data[0], ...contacts });
        setLoading(false);
      } else {
        setProfile(null);
        setLoading(false);
      }
    } catch (e) {
      console.error("Operation failed.");
      setLoading(false);
    }
  };

  // Auth Listener
  useEffect(() => {
    let authChanged = false,
      active = true;
    let authTimer: ReturnType<typeof setTimeout> | undefined;
    async function bootstrap() {
      const saved = await readNativeSessionOwner();
      try {
        const request = supabase.auth.getUser();
        const { data, error } = Platform.OS === "web" ? await request : await Promise.race([
          request,
          new Promise<never>((_, reject) => {
            authTimer = setTimeout(() => reject(Object.assign(new Error(), { name: "TimeoutError" })), 6500);
          }),
        ]);
        if (!active || authChanged) return;
        const owner = data.user ?? (cannotReachService(error) ? saved : null);
        userIdRef.current = owner?.id ?? null;
        setUser(owner);
        if (data.user) void fetchProfile(data.user.id);
        else if (!owner && saved) clearCachedDiaries(saved.id);
      } catch (error) {
        if (active && !authChanged && saved && cannotReachService(error)) {
          userIdRef.current = saved.id;
          setUser(saved);
        }
      } finally {
        clearTimeout(authTimer);
        if (active && !authChanged) setLoading(false);
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event: string, session: any) => {
      if (!active || (event === "INITIAL_SESSION" && Platform.OS !== "web")) return;
      authChanged = true;
      const previous = userIdRef.current;
      const activeUser = session?.user ?? null;
      if (event === "SIGNED_OUT" || (previous && previous !== activeUser?.id)) clearCachedDiaries();
      userIdRef.current = activeUser?.id || null;
      if (previous !== userIdRef.current) setProfile(null);
      setUser(activeUser);
      if (activeUser) {
        setTimeout(() => fetchProfile(activeUser.id), 0);
      } else {
        setLoading(false);
      }
    });
    void bootstrap();

    return () => {
      active = false;
      clearTimeout(authTimer);
      userIdRef.current = null;
      subscription.unsubscribe();
    };
  }, []);

  // Handle splash screen hiding
  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  // Derive accent from gender stored in profile
  const accent = profile?.gender === "Female" ? "#EC4899" : "#0EA5E9";

  if ((!fontsLoaded && !fontError) || (loading && !user)) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={accent} />
      </View>
    );
  }

  return (
    <AppContext.Provider
      value={{
        user,
        profile,
        setProfile,
        showToast,
        loading,
        hideTabBar,
        setHideTabBar,
        accent,
        setVerificationHold,
        supabase,
      }}
    >
      <AppLockGate userId={user?.id} publicVerification={publicVerification}>
        <EligibilityGate
          user={user}
          accent={accent}
          bypass={
            publicVerification ||
            segments.join("/").endsWith("reset-password") ||
            segments.join("/").endsWith("complete-registration") ||
            segments[0] === "policies" ||
            segments[0] === "help" || segments[0] === "auth"
          }
          verificationHold={verificationHold}
          onReady={() => user && fetchProfile(user.id)}
          onDenied={Platform.OS === "web" ? undefined : (owner) => clearCachedDiaries(owner)}
          renderOffline={Platform.OS === "web" ? undefined : (owner, refresh) =>
            <OfflineReading key={owner} owner={owner} accent={accent} onRefresh={refresh} />}
        >
          <ActivityNotifications><AppNavigator accent={accent} verificationHold={verificationHold} /></ActivityNotifications>
        </EligibilityGate>

        {/* Floating Toast notification HUD overlay */}
        <View style={styles.toastContainer} pointerEvents="none">
          {toasts.map((toast) => (
            <View
              key={toast.id}
              style={[
                styles.toast,
                { borderLeftColor: accent },
                toast.type === "error" && styles.toastError,
              ]}
            >
              <Text style={styles.toastText}>{toast.message}</Text>
            </View>
          ))}
        </View>

        {/* OTA Update Modal — only visible in production when a new bundle is available */}
        <StoreUpdateNotice onVisible={setStoreUpdateVisible}/>
        <UpdateModal
          visible={isUpdateAvailable && !storeUpdateVisible}
          isDownloading={isDownloading}
          error={updateError}
          onUpdate={applyUpdate}
          onDismiss={dismissUpdate}
          accent={accent}
        />
      </AppLockGate>
    </AppContext.Provider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  toastContainer: {
    position: "absolute",
    bottom: 40,
    left: 20,
    right: 20,
    alignItems: "center",
    zIndex: 9999,
  },
  toast: {
    backgroundColor: "#0F172A",
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    borderLeftWidth: 4,
    marginBottom: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    width: "100%",
  },
  toastError: {
    borderLeftColor: "#EF4444",
  },
  toastText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "500",
  },
});
