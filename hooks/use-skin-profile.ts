"use client";

import { useCallback, useSyncExternalStore } from "react";

import { SkinProfile } from "@/lib/schemas";

export const SKIN_PROFILE_STORAGE_KEY = "incite.profile.v1";

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined = undefined;
let cachedProfile: SkinProfile | null = null;

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SKIN_PROFILE_STORAGE_KEY) {
      cachedRaw = undefined;
      callback();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function notifyAll(): void {
  cachedRaw = undefined;
  for (const listener of listeners) {
    listener();
  }
}

function readProfileSnapshot(): SkinProfile | null {
  try {
    const raw = window.localStorage.getItem(SKIN_PROFILE_STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedProfile;
    }
    cachedRaw = raw;
    if (!raw) {
      cachedProfile = null;
      return null;
    }
    const parsedJson: unknown = JSON.parse(raw);
    const result = SkinProfile.safeParse(parsedJson);
    cachedProfile = result.success ? result.data : null;
    return cachedProfile;
  } catch {
    cachedRaw = null;
    cachedProfile = null;
    return null;
  }
}

function getServerSnapshot(): SkinProfile | null {
  return null;
}

function subscribeHydration(): () => void {
  return () => {};
}

function getClientHydrated(): boolean {
  return true;
}

function getServerHydrated(): boolean {
  return false;
}

export function useSkinProfile() {
  const isLoaded = useSyncExternalStore(
    subscribeHydration,
    getClientHydrated,
    getServerHydrated,
  );
  const profile = useSyncExternalStore(
    subscribe,
    readProfileSnapshot,
    getServerSnapshot,
  );

  const setProfile = useCallback((next: SkinProfile) => {
    const valid = SkinProfile.parse(next);
    try {
      window.localStorage.setItem(
        SKIN_PROFILE_STORAGE_KEY,
        JSON.stringify(valid),
      );
    } catch {
      // Ignore storage quota errors in restricted environments
    }
    notifyAll();
  }, []);

  const clearProfile = useCallback(() => {
    try {
      window.localStorage.removeItem(SKIN_PROFILE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    notifyAll();
  }, []);

  return { profile, setProfile, clearProfile, isLoaded };
}

