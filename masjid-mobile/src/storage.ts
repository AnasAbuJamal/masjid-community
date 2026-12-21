import { Platform } from "react-native";
import * as ExpoSecureStore from "expo-secure-store";
import type { CredentialStore } from "./credential-authority";

type WebStorageKind = "session" | "local";

function getWebStorage(kind: WebStorageKind): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return kind === "session" ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

function createWebStore(kind: WebStorageKind): CredentialStore {
  const memory = new Map<string, string>();
  return {
    async getItemAsync(key: string): Promise<string | null> {
      const storage = getWebStorage(kind);
      if (storage) {
        try {
          const value = storage.getItem(key);
          if (value !== null) return value;
        } catch {
          // Fall back to in-memory storage when web storage is blocked.
        }
      }
      return memory.get(key) ?? null;
    },
    async setItemAsync(key: string, value: string): Promise<void> {
      const storage = getWebStorage(kind);
      if (storage) {
        try {
          storage.setItem(key, value);
          memory.set(key, value);
          return;
        } catch {
          // Fall back to in-memory storage when quota or privacy mode blocks writes.
        }
      }
      memory.set(key, value);
    },
    async deleteItemAsync(key: string): Promise<void> {
      memory.delete(key);
      const storage = getWebStorage(kind);
      if (storage) {
        try {
          storage.removeItem(key);
        } catch {
          // Best-effort removal on restricted browsers; memory entry is already cleared.
        }
      }
    },
  };
}

/** Select OS-backed SecureStore on native or web storage with in-memory fallback on web. */
export function selectCredentialStore(
  nativeStore: CredentialStore,
  kind: WebStorageKind
): CredentialStore {
  return Platform.OS === "web" ? createWebStore(kind) : nativeStore;
}

/** Auth token storage: OS-backed SecureStore on native; tab-scoped sessionStorage on web. */
export const sessionSecureStore: CredentialStore = selectCredentialStore(
  ExpoSecureStore,
  "session"
);

/** Non-sensitive preference storage (language, selected public venue). */
export const preferencesStore: CredentialStore = selectCredentialStore(
  ExpoSecureStore,
  "local"
);
