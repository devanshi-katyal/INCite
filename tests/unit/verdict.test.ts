import { describe, expect, it } from "vitest";

import { computeVerdict } from "@/lib/pipeline/score-product";
import type { ConcernFit, RiskFlag } from "@/lib/schemas";

function fit(level: ConcernFit["level"]): ConcernFit {
  return {
    concern: "acne",
    level,
    score: level === "likely_helps" ? 4 : level === "may_help" ? 2 : 0,
    topIngredientSlugs: [],
    note: null,
    citationIds: [],
  };
}

function flag(severity: RiskFlag["severity"]): RiskFlag {
  return {
    id: "f1",
    code: "test",
    severity,
    ingredientSlugs: [],
    message: "msg",
    citationIds: [],
  };
}

describe("computeVerdict", () => {
  it("returns poor_fit when any flag has severity warning", () => {
    expect(
      computeVerdict(
        [fit("likely_helps"), fit("likely_helps")],
        [flag("warning")],
      ),
    ).toBe("poor_fit");
  });

  it("returns insufficient_evidence when all concernFits are not_enough_evidence", () => {
    expect(
      computeVerdict(
        [fit("not_enough_evidence"), fit("not_enough_evidence")],
        [flag("info")],
      ),
    ).toBe("insufficient_evidence");
  });

  it("returns good_fit when helps >= ceil(concerns/2) and cautions <= 1", () => {
    expect(
      computeVerdict(
        [fit("likely_helps"), fit("may_help"), fit("not_enough_evidence")],
        [flag("caution"), flag("info")],
      ),
    ).toBe("good_fit");
  });

  it("returns mixed when helps < ceil(concerns/2) or cautions > 1", () => {
    expect(
      computeVerdict(
        [fit("may_help"), fit("weak_evidence"), fit("not_enough_evidence")],
        [],
      ),
    ).toBe("mixed");

    expect(
      computeVerdict(
        [fit("likely_helps"), fit("likely_helps")],
        [flag("caution"), flag("caution")],
      ),
    ).toBe("mixed");
  });
});
