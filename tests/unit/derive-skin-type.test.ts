import { describe, expect, it } from "vitest";

import { deriveSkinType } from "@/components/profile/skin-type-step";
import type { SkinType } from "@/lib/schemas";

const ALL_TYPES: SkinType[] = ["oily", "dry", "combination", "normal"];

describe("deriveSkinType", () => {
  const expected: Record<SkinType, Record<SkinType, SkinType>> = {
    oily: {
      oily: "oily",
      dry: "oily",
      combination: "combination",
      normal: "oily",
    },
    dry: {
      oily: "dry",
      dry: "dry",
      combination: "combination",
      normal: "dry",
    },
    combination: {
      oily: "combination",
      dry: "combination",
      combination: "combination",
      normal: "combination",
    },
    normal: {
      oily: "normal",
      dry: "normal",
      combination: "combination",
      normal: "normal",
    },
  };

  for (const q1 of ALL_TYPES) {
    for (const q2 of ALL_TYPES) {
      it(`returns "${expected[q1][q2]}" for q1="${q1}", q2="${q2}"`, () => {
        expect(deriveSkinType(q1, q2)).toBe(expected[q1][q2]);
      });
    }
  }
});

