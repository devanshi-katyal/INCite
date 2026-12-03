export const VERDICT_TEXT = {
  good_fit: (skin: string) => `A good match for your ${skin} skin.`,
  mixed: (skin: string) =>
    `Some good points for your ${skin} skin, with a few things to watch.`,
  poor_fit: (skin: string) => {
    void skin;
    return `Probably not the best choice for your skin right now.`;
  },
  insufficient_evidence: (skin: string) =>
    `We couldn't find enough research to judge this for your ${skin} skin.`,
};

export const SKIN_TYPE_TEXT = {
  oily: "oily",
  dry: "dry",
  combination: "combination",
  normal: "normal",
};
// When isSensitive: prefix "sensitive, " → "sensitive, oily"

export const FIT_LABEL = {
  likely_helps: "Likely helps",
  may_help: "May help",
  weak_evidence: "Weak evidence",
  not_enough_evidence: "Not enough evidence",
};

export const EVIDENCE_LABEL = {
  A: {
    label: "Strong evidence",
    tip: "Many studies on people, reviewed together, point the same way.",
  },
  B: {
    label: "Good evidence",
    tip: "Tested on people and compared against a placebo or another treatment.",
  },
  C: {
    label: "Early evidence",
    tip: "Some results in people, but the studies are small or less controlled.",
  },
  D: {
    label: "Lab evidence only",
    tip: "Only tested on cells or animals so far. It may not work the same on your skin.",
  },
  E: {
    label: "Not backed by studies we found",
    tip: "Commonly said, but we couldn't find research to cite.",
  },
};

export const STUDY_TYPE_LABEL = {
  A: "Review of many studies",
  B: "Placebo-controlled trial",
  C: "Small or open study in people",
  D: "Lab or animal study",
};

export const TIMELINE_TEXT = (concernShort: string, weeks: number) =>
  `In studies, people noticed less ${concernShort} after about ${weeks} weeks.`;

export const CAVEATS = {
  concentration:
    "Labels don't show how much of each ingredient is inside. We use the order on the label as a rough guide.",
  rinseOff:
    "This is a rinse-off product, so ingredients spend less time on your skin.",
  formulaChanges:
    "Brands sometimes change formulas by country or year. Check your bottle matches.",
  notMedical:
    "This is information, not medical advice. For skin conditions, see a dermatologist.",
  unknownIngredients: (n: number) =>
    `We didn't recognise ${n} ingredient${n === 1 ? "" : "s"}, so they weren't checked.`,
};

export const RISK_TEXT = {
  fragrance_sensitive:
    "Contains fragrance or fragrance ingredients, which can irritate sensitive skin.",
  known_allergy: (name: string) =>
    `Contains ${name}, which you told us you're allergic to.`,
  pregnancy_retinoid:
    "Contains a retinoid. These are generally avoided during pregnancy and breastfeeding — check with your doctor.",
  pregnancy_hydroquinone:
    "Contains hydroquinone, which is often avoided during pregnancy — check with your doctor.",
  pregnancy_salicylic:
    "Contains salicylic acid near the top of the list. Ask your doctor if it's okay during pregnancy.",
  rx_irritation:
    "You use a prescription skin treatment. Combining it with this product's exfoliating ingredients may cause irritation.",
  isotretinoin:
    "You take isotretinoin, which makes skin very sensitive. Strong exfoliants or retinoids may be too harsh.",
  drying_alcohol:
    "Has drying alcohol near the top of the list, which may feel harsh on dry or sensitive skin.",
  essential_oil_phototoxic:
    "Contains citrus oil, which can make skin more sensitive to the sun.",
  research_risk: (ingredient: string) =>
    `Some studies report irritation or reactions with ${ingredient}.`,
};

export const DISCLAIMER =
  "INCIte shares published research in plain language. It is not medical advice and doesn't replace a dermatologist.";
