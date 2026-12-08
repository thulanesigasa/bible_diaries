import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";
import { gcm } from "@noble/ciphers/aes.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { captureOfflinePosts, getOfflinePosts } from "./offline-feed.mjs";

const DATA = "bd.offline.public-feed.v1";
const KEY = "bd.offline.public-feed.key.v1";
let work: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>) {
  const next = work.then(task, task);
  work = next.catch(() => {});
  return next;
}

async function readSnapshot() {
  const key = await SecureStore.getItemAsync(KEY);
  const value = await AsyncStorage.getItem(DATA);
  if (!key || !value) return null;
  try {
    const { nonce, ciphertext } = JSON.parse(value);
    const clear = gcm(hexToBytes(key), hexToBytes(nonce)).decrypt(hexToBytes(ciphertext));
    return JSON.parse(new TextDecoder().decode(clear));
  } catch {
    return null;
  }
}

export function readCachedDiaries(owner: string) {
  if (Platform.OS === "web") return Promise.resolve([]);
  return serial(async () => getOfflinePosts(await readSnapshot(), owner)).catch(() => []);
}

export function saveCachedDiaries(owner: string, posts: any[], seenIds: string[] = [], observedAt = Date.now()) {
  if (Platform.OS === "web" || !owner) return;
  void serial(async () => {
    const previous = await readSnapshot();
    if (previous?.owner === owner && previous.savedAt > observedAt) return;
    const snapshot = captureOfflinePosts({ owner, posts, previous, seenIds, now: observedAt });
    let key = await SecureStore.getItemAsync(KEY);
    if (!key) {
      key = bytesToHex(await Crypto.getRandomBytesAsync(32));
      await SecureStore.setItemAsync(KEY, key, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    }
    const nonce = await Crypto.getRandomBytesAsync(12);
    const ciphertext = gcm(hexToBytes(key), nonce).encrypt(new TextEncoder().encode(JSON.stringify(snapshot)));
    await AsyncStorage.setItem(DATA, JSON.stringify({ nonce: bytesToHex(nonce), ciphertext: bytesToHex(ciphertext) }));
  }).catch(() => {});
}

export function clearCachedDiaries(owner?: string) {
  if (Platform.OS === "web") return;
  void serial(async () => {
    if (owner && (await readSnapshot())?.owner !== owner) return;
    // Delete the encryption key first so an interrupted clear can't expose cached reading.
    await SecureStore.deleteItemAsync(KEY);
    await AsyncStorage.removeItem(DATA);
  }).catch(() => {});
}
