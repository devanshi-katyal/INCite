import type { Concern } from "@/lib/schemas";

export const CONCERN_LABELS: Record<
  Concern,
  { label: string; short: string; description: string }
> = {
  acne: {
    label: "Breakouts",
    short: "breakouts",
    description: "Pimples, blackheads or whiteheads",
  },
  oiliness: {
    label: "Oiliness & shine",
    short: "oiliness",
    description: "Skin gets shiny or greasy during the day",
  },
  dark_spots: {
    label: "Dark spots & uneven tone",
    short: "dark spots",
    description: "Sun spots or patches darker than the rest of your skin",
  },
  post_acne_marks: {
    label: "Marks left after breakouts",
    short: "post-breakout marks",
    description: "Brown, pink or red marks that stay after a pimple heals",
  },
  melasma: {
    label: "Melasma",
    short: "melasma",
    description: "Patchy brown areas, often on cheeks or forehead",
  },
  fine_lines: {
    label: "Fine lines & wrinkles",
    short: "fine lines",
    description: "Lines around eyes, forehead or mouth",
  },
  redness: {
    label: "Redness",
    short: "redness",
    description: "Skin that looks flushed or red",
  },
  dryness: {
    label: "Dryness & dehydration",
    short: "dryness",
    description: "Skin feels tight, flaky or rough",
  },
  texture: {
    label: "Rough or bumpy texture",
    short: "rough texture",
    description: "Skin doesn't feel smooth",
  },
  enlarged_pores: {
    label: "Visible pores",
    short: "visible pores",
    description: "Pores that look large, often on nose and cheeks",
  },
  barrier_damage: {
    label: "Irritated skin barrier",
    short: "irritation",
    description: "Skin stings, burns or reacts easily",
  },
};

export const DERM_NUDGE_CONCERNS: Concern[] = ["melasma"]; // show "consider a dermatologist" card

