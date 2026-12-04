import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  SKIN_PROFILE_STORAGE_KEY,
  useSkinProfile,
} from "@/hooks/use-skin-profile";
import type { SkinProfile } from "@/lib/schemas";

const VALID_PROFILE: SkinProfile = {
  version: 1,
  skinType: "combination",
  isSensitive: true,
  concerns: ["acne", "dark_spots"],
  pregnancyStatus: "no",
  currentRx: ["tretinoin"],
  knownAllergies: ["fragrance"],
};

describe("useSkinProfile", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("loads null when storage is empty", async () => {
    const { result } = renderHook(() => useSkinProfile());

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.profile).toBeNull();
  });

  it("loads null when storage contains malformed JSON", async () => {
    window.localStorage.setItem(SKIN_PROFILE_STORAGE_KEY, "{not-valid-json");

    const { result } = renderHook(() => useSkinProfile());

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.profile).toBeNull();
  });

  it("loads null when stored JSON fails SkinProfile validation", async () => {
    window.localStorage.setItem(
      SKIN_PROFILE_STORAGE_KEY,
      JSON.stringify({ version: 1, skinType: "oily", concerns: [] }),
    );

    const { result } = renderHook(() => useSkinProfile());

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.profile).toBeNull();
  });

  it("loads an existing valid profile from localStorage", async () => {
    window.localStorage.setItem(
      SKIN_PROFILE_STORAGE_KEY,
      JSON.stringify(VALID_PROFILE),
    );

    const { result } = renderHook(() => useSkinProfile());

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.profile).toEqual(VALID_PROFILE);
  });

  it("persists setProfile and clears storage on clearProfile", async () => {
    const { result } = renderHook(() => useSkinProfile());
    await waitFor(() => expect(result.current.isLoaded).toBe(true));

    act(() => {
      result.current.setProfile(VALID_PROFILE);
    });

    expect(result.current.profile).toEqual(VALID_PROFILE);
    expect(
      JSON.parse(window.localStorage.getItem(SKIN_PROFILE_STORAGE_KEY) ?? ""),
    ).toEqual(VALID_PROFILE);

    act(() => {
      result.current.clearProfile();
    });

    expect(result.current.profile).toBeNull();
    expect(window.localStorage.getItem(SKIN_PROFILE_STORAGE_KEY)).toBeNull();
  });
});

