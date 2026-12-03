import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: {
    NCBI_API_KEY: "test-key",
    NCBI_EMAIL: "test@example.com",
  },
}));

import { gradeEvidence, studyTypeLabel } from "@/lib/pipeline/grade-evidence";

describe("gradeEvidence", () => {
  it("returns A for Meta-Analysis or Systematic Review regardless of population", () => {
    expect(gradeEvidence(["Meta-Analysis"], "human")).toBe("A");
    expect(gradeEvidence(["Systematic Review"], "human")).toBe("A");
    expect(gradeEvidence(["Systematic Review", "Review"], "unclear")).toBe("A");
  });

  it("returns B for Randomized Controlled Trial in humans, and D otherwise", () => {
    expect(gradeEvidence(["Randomized Controlled Trial"], "human")).toBe("B");
    expect(gradeEvidence(["Randomized Controlled Trial"], "animal")).toBe("D");
    expect(gradeEvidence(["Randomized Controlled Trial"], "in_vitro")).toBe(
      "D",
    );
    expect(gradeEvidence(["Randomized Controlled Trial"], "unclear")).toBe("D");
  });

  it("returns C for other clinical trials in humans, and D otherwise", () => {
    const trialTypes = [
      "Clinical Trial",
      "Clinical Trial, Phase II",
      "Clinical Trial, Phase III",
      "Clinical Trial, Phase IV",
      "Controlled Clinical Trial",
    ];

    for (const pt of trialTypes) {
      expect(gradeEvidence([pt], "human")).toBe("C");
      expect(gradeEvidence([pt], "animal")).toBe("D");
      expect(gradeEvidence([pt], "in_vitro")).toBe("D");
    }
  });

  it("returns C for observational/other human studies and D for non-human/unclear", () => {
    expect(gradeEvidence(["Journal Article"], "human")).toBe("C");
    expect(gradeEvidence([], "human")).toBe("C");
    expect(gradeEvidence(["Journal Article"], "animal")).toBe("D");
    expect(gradeEvidence(["Journal Article"], "in_vitro")).toBe("D");
    expect(gradeEvidence(["Journal Article"], "unclear")).toBe("D");
  });

  it("maps evidence levels A-D to plain-language studyTypeLabel strings", () => {
    expect(studyTypeLabel("A")).toBe("Review of many studies");
    expect(studyTypeLabel("B")).toBe("Placebo-controlled trial");
    expect(studyTypeLabel("C")).toBe("Small or open study in people");
    expect(studyTypeLabel("D")).toBe("Lab or animal study");
  });
});
