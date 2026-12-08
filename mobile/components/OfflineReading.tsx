import React, { useEffect, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bookmark, BookOpen, Heart, RefreshCw, WifiOff } from "lucide-react-native";
import { readCachedDiaries } from "../src/lib/offline-feed-storage";

type Diary = { id: string; title: string; scripture: string; content: string; author: string; liked: boolean; bookmarked: boolean };
export default function OfflineReading({ owner, accent, onRefresh }: {
  owner: string; accent: string; onRefresh: () => Promise<boolean>;
}) {
  const [posts, setPosts] = useState<Diary[]>([]);
  const [ready, setReady] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    void readCachedDiaries(owner).then(items => {
      if (active) { setPosts(items); setReady(true); }
    });
    return () => { active = false; };
  }, [owner]);

  async function refresh() {
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    setNotice(false);
    try { if (!(await onRefresh())) setNotice(true); }
    catch { setNotice(true); }
    finally { busy.current = false; setRefreshing(false); }
  }

  return <SafeAreaView style={s.screen}>
    <FlatList
      data={posts}
      keyExtractor={item => item.id}
      contentContainerStyle={s.list}
      onRefresh={refresh}
      refreshing={refreshing}
      ListHeaderComponent={
        <View style={[s.header, { backgroundColor: accent + "12" }]}>
          <WifiOff color={accent} size={24} />
          <Text accessibilityRole="header" style={s.title}>Offline reading</Text>
          <Text style={s.body}>Read recent reflections you’ve seen, liked or bookmarked. Reconnect to see new posts or make changes.</Text>
          <TouchableOpacity accessibilityRole="button" style={[s.button, { backgroundColor: accent }]} disabled={refreshing} onPress={refresh}>
            <RefreshCw size={17} color="#101828" /><Text style={s.buttonText}>{refreshing ? "Checking connection…" : "Try again"}</Text>
          </TouchableOpacity>
          {notice && <View style={s.notice}><Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.body}>Still offline. Check your internet connection and try again.</Text></View>}
        </View>
      }
      ListEmptyComponent={ready ? <View style={s.card}><BookOpen size={20} color={accent} /><Text style={s.postTitle}>No reflections saved yet</Text><Text style={s.body}>Open the feed when you’re online to save reflections here for next time.</Text></View> : null}
      renderItem={({ item }) => <View style={s.card}>
        <View style={s.meta}>
          <Text style={[s.body, s.author]}>{item.author}</Text>
          {item.liked && <Heart size={17} color={accent} accessibilityLabel="Liked" />}
          {item.bookmarked && <Bookmark size={17} color={accent} accessibilityLabel="Bookmarked" />}
        </View>
        {!!item.title && <Text style={s.postTitle}>{item.title}</Text>}
        {!!item.scripture && <Text style={s.scripture}>{item.scripture}</Text>}
        <Text style={s.body}>{item.content}</Text>
      </View>}
    />
  </SafeAreaView>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff" },
  list: { padding: 20, gap: 14, width: "100%", maxWidth: 640, alignSelf: "center" },
  header: { borderRadius: 20, padding: 20, gap: 10 },
  title: { fontSize: 28, fontWeight: "800", color: "#172033" },
  body: { fontSize: 15, lineHeight: 23, color: "#334155" },
  button: { minHeight: 48, padding: 12, borderRadius: 13, gap: 8, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#101828", fontSize: 15, fontWeight: "800", flexShrink: 1 },
  notice: { backgroundColor: "#fff", borderRadius: 10, padding: 10 },
  card: { borderRadius: 16, borderWidth: 1, borderColor: "#e2e8f0", gap: 8, padding: 16 },
  postTitle: { color: "#172033", fontSize: 18, fontWeight: "700" },
  meta: { flexDirection: "row", alignItems: "center", gap: 8 },
  author: { flex: 1, fontWeight: "600" },
  scripture: { color: "#334155", fontSize: 15, fontStyle: "italic" },
});
