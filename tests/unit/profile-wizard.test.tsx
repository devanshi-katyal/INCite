import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SkinProfileWizard } from "@/components/profile/skin-profile-wizard";
import { SKIN_PROFILE_STORAGE_KEY } from "@/hooks/use-skin-profile";
import { SkinProfile } from "@/lib/schemas";

const pushMock = vi.fn();
let nextParam: string | null = null;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () =>
    new URLSearchParams(nextParam ? `next=${nextParam}` : ""),
}));

const toastMock = vi.fn();
vi.mock("sonner", () => ({
  toast: (message: string) => toastMock(message),
}));

describe("SkinProfileWizard", () => {
  beforeEach(() => {
    nextParam = null;
    window.localStorage.clear();
    pushMock.mockReset();
    toastMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("walks through all 5 steps, persists SkinProfile to localStorage, and redirects", () => {
    render(<SkinProfileWizard />);

    // Step 1: SkinTypeStep — Next disabled until both Q1 and Q2 are answered
    const nextBtn = screen.getByRole("button", { name: /next/i });
    expect((nextBtn as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByText("Shiny or greasy all over"));
    expect((nextBtn as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByText("Shiny only in the middle of the face"));
    expect(screen.getByText(/Your skin type:/i).textContent).toContain(
      "Combination",
    );
    expect((nextBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(nextBtn);

    // Step 2: SensitivityStep
    const step2Next = screen.getByRole("button", { name: /next/i });
    expect((step2Next as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByText("Sometimes"));
    expect((step2Next as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(step2Next);

    // Step 3: ConcernsStep (melasma alert + 1-3 counter)
    const step3Next = screen.getByRole("button", { name: /next/i });
    expect((step3Next as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("0 of 3 selected")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Breakouts/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Melasma/i }));
    expect(screen.getByText("2 of 3 selected")).toBeTruthy();
    expect(
      screen.getByText(
        "Melasma can be stubborn. A dermatologist can help a lot alongside skincare.",
      ),
    ).toBeTruthy();
    expect((step3Next as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(step3Next);

    // Step 4: SafetyStep
    expect(
      screen.getByText("This stays on your device. We never store it."),
    ).toBeTruthy();
    const step4Next = screen.getByRole("button", { name: /next/i });
    expect((step4Next as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByText("No"));
    fireEvent.click(screen.getByText("Adapalene (Differin)"));

    const allergyInput = screen.getByPlaceholderText(/e\.g\. fragrance/i);
    fireEvent.change(allergyInput, { target: { value: "fragrance" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByText("fragrance")).toBeTruthy();

    expect((step4Next as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(step4Next);

    // Step 5: ReviewStep
    const saveBtn = screen.getByRole("button", { name: /save my profile/i });
    fireEvent.click(saveBtn);

    const raw = window.localStorage.getItem(SKIN_PROFILE_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = SkinProfile.parse(JSON.parse(raw!));
    expect(parsed).toEqual({
      version: 1,
      skinType: "combination",
      isSensitive: true,
      concerns: ["acne", "melasma"],
      pregnancyStatus: "no",
      currentRx: ["adapalene"],
      knownAllergies: ["fragrance"],
    });
    expect(toastMock).toHaveBeenCalledWith("Profile saved");
    expect(pushMock).toHaveBeenCalledWith("/analyze");
  });

  it("redirects to safe relative ?next= path and ignores external URLs", () => {
    nextParam = "https://evil.example/phish";
    render(<SkinProfileWizard />);

    fireEvent.click(screen.getByText("Tight, rough or flaky"));
    fireEvent.click(screen.getByText("Dull or flaky"));
    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    fireEvent.click(screen.getByText("Rarely or never"));
    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    fireEvent.click(screen.getByRole("button", { name: /^Breakouts/i }));
    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    fireEvent.click(screen.getByText("Prefer not to say"));
    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    fireEvent.click(screen.getByRole("button", { name: /save my profile/i }));
    expect(pushMock).toHaveBeenCalledWith("/analyze");
  });
});
