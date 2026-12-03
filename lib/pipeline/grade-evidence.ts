import "server-only";

import { STUDY_TYPE_LABEL } from "@/lib/data/copy";
import type { CitationLevel } from "@/lib/schemas";

const LEVEL_C_TRIAL_TYPES = new Set([
  "Clinical Trial",
  "Clinical Trial, Phase II",
  "Clinical Trial, Phase III",
  "Clinical Trial, Phase IV",
  "Controlled Clinical Trial",
]);

export function gradeEvidence(
  publicationTypes: string[],
  population: string,
): CitationLevel {
  const types = new Set(publicationTypes);

  if (types.has("Meta-Analysis") || types.has("Systematic Review")) {
    return "A";
  }

  if (types.has("Randomized Controlled Trial")) {
    return population === "human" ? "B" : "D";
  }

  for (const pt of LEVEL_C_TRIAL_TYPES) {
    if (types.has(pt)) {
      return population === "human" ? "C" : "D";
    }
  }

  if (population === "human") {
    return "C";
  }

  return "D";
}

export function studyTypeLabel(level: CitationLevel): string {
  return STUDY_TYPE_LABEL[level];
}

