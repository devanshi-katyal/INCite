"use client";

import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";

import { RoutineStepInput } from "@/lib/schemas";

export const ROUTINE_STORAGE_KEY = "incite.routine.v1";

const StoredRoutineStepSchema = RoutineStepInput.extend({
  productName: z.string(),
  brand: z.string().nullable(),
});
export type StoredRoutineStep = z.infer<typeof StoredRoutineStepSchema>;

const StoredRoutineListSchema = z.array(StoredRoutineStepSchema);
const EMPTY_STEPS: StoredRoutineStep[] = [];

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined = undefined;
let cachedSteps: StoredRoutineStep[] = EMPTY_STEPS;

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === ROUTINE_STORAGE_KEY) {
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

function writeSteps(next: StoredRoutineStep[]): void {
  try {
    window.localStorage.setItem(ROUTINE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  cachedRaw = undefined;
  for (const listener of listeners) {
    listener();
  }
}

function readRoutineSnapshot(): StoredRoutineStep[] {
  try {
    const raw = window.localStorage.getItem(ROUTINE_STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedSteps;
    }
    cachedRaw = raw;
    if (!raw) {
      cachedSteps = EMPTY_STEPS;
      return cachedSteps;
    }
    const parsedJson: unknown = JSON.parse(raw);
    const result = StoredRoutineListSchema.safeParse(parsedJson);
    cachedSteps = result.success ? result.data : EMPTY_STEPS;
    return cachedSteps;
  } catch {
    cachedRaw = null;
    cachedSteps = EMPTY_STEPS;
    return EMPTY_STEPS;
  }
}

function getServerSnapshot(): StoredRoutineStep[] {
  return EMPTY_STEPS;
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

export function useRoutine() {
  const isLoaded = useSyncExternalStore(
    subscribeHydration,
    getClientHydrated,
    getServerHydrated,
  );
  const steps = useSyncExternalStore(
    subscribe,
    readRoutineSnapshot,
    getServerSnapshot,
  );

  const addStep = useCallback((step: StoredRoutineStep) => {
    const valid = StoredRoutineStepSchema.parse(step);
    const current = readRoutineSnapshot();
    const existingIdx = current.findIndex(
      (item) => item.productId === valid.productId,
    );
    const next =
      existingIdx >= 0
        ? current.map((item, idx) => (idx === existingIdx ? valid : item))
        : [...current, valid];
    writeSteps(next);
  }, []);

  const updateStep = useCallback(
    (
      productId: string,
      patch: Partial<Omit<StoredRoutineStep, "productId">>,
    ) => {
      const current = readRoutineSnapshot();
      const next = current.map((item) =>
        item.productId === productId ? { ...item, ...patch } : item,
      );
      writeSteps(next);
    },
    [],
  );

  const removeStep = useCallback((productId: string) => {
    const current = readRoutineSnapshot();
    writeSteps(current.filter((item) => item.productId !== productId));
  }, []);

  const clear = useCallback(() => {
    try {
      window.localStorage.removeItem(ROUTINE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    cachedRaw = undefined;
    for (const listener of listeners) {
      listener();
    }
  }, []);

  return { steps, addStep, updateStep, removeStep, clear, isLoaded };
}

