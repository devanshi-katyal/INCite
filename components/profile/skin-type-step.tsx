"use client";

import { Card, CardContent } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SkinType } from "@/lib/schemas";

export function deriveSkinType(q1: SkinType, q2: SkinType): SkinType {
  if (q1 === q2) {
    return q1;
  }
  if (q1 === "combination" || q2 === "combination") {
    return "combination";
  }
  return q1;
}

const Q1_OPTIONS: { value: SkinType; label: string }[] = [
  { value: "dry", label: "Tight, rough or flaky" },
  { value: "oily", label: "Shiny or greasy all over" },
  {
    value: "combination",
    label: "Shiny on forehead and nose, normal or dry elsewhere",
  },
  { value: "normal", label: "Comfortable — not oily, not tight" },
];

const Q2_OPTIONS: { value: SkinType; label: string }[] = [
  { value: "dry", label: "Dull or flaky" },
  { value: "oily", label: "Shiny everywhere" },
  { value: "combination", label: "Shiny only in the middle of the face" },
  { value: "normal", label: "About the same as the morning" },
];

const SKIN_TYPE_DISPLAY: Record<SkinType, string> = {
  dry: "Dry",
  oily: "Oily",
  combination: "Combination",
  normal: "Normal",
};

interface SkinTypeStepProps {
  q1: SkinType | null;
  q2: SkinType | null;
  skinType: SkinType | null;
  onQ1Change: (value: SkinType) => void;
  onQ2Change: (value: SkinType) => void;
  onOverrideChange: (value: SkinType) => void;
}

export function SkinTypeStep({
  q1,
  q2,
  skinType,
  onQ1Change,
  onQ2Change,
  onOverrideChange,
}: SkinTypeStepProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold text-foreground">
          How does your skin usually behave?
        </h2>
        <p className="text-sm text-muted-foreground">
          Answer these two quick questions so we can figure out your skin type.
        </p>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-foreground">
          About 2 hours after washing your face (no products), how does it feel?
        </legend>
        <RadioGroup
          value={q1 ?? ""}
          onValueChange={(value) => onQ1Change(value as SkinType)}
          className="gap-2.5"
        >
          {Q1_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-border bg-white px-4 py-3 text-sm transition-colors hover:border-primary/40 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent-soft/50"
            >
              <RadioGroupItem value={opt.value} id={`q1-${opt.value}`} />
              <span>{opt.label}</span>
            </label>
          ))}
        </RadioGroup>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-foreground">
          By the middle of the day, your skin usually looks&hellip;
        </legend>
        <RadioGroup
          value={q2 ?? ""}
          onValueChange={(value) => onQ2Change(value as SkinType)}
          className="gap-2.5"
        >
          {Q2_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-border bg-white px-4 py-3 text-sm transition-colors hover:border-primary/40 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent-soft/50"
            >
              <RadioGroupItem value={opt.value} id={`q2-${opt.value}`} />
              <span>{opt.label}</span>
            </label>
          ))}
        </RadioGroup>
      </fieldset>

      {skinType ? (
        <Card className="rounded-2xl border bg-accent-soft/40 p-4 shadow-none">
          <CardContent className="flex flex-col gap-3 p-0 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-foreground">
              Your skin type:{" "}
              <strong className="font-semibold">
                {SKIN_TYPE_DISPLAY[skinType]}
              </strong>
            </p>
            <div className="flex items-center gap-2">
              <label
                htmlFor="skin-type-override"
                className="text-xs text-muted-foreground"
              >
                Not right? Change it
              </label>
              <Select
                value={skinType}
                onValueChange={(value) => onOverrideChange(value as SkinType)}
              >
                <SelectTrigger
                  id="skin-type-override"
                  aria-label="Not right? Change it"
                  className="min-h-[44px] bg-white sm:min-h-[36px]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(SKIN_TYPE_DISPLAY) as SkinType[]).map(
                    (type) => (
                      <SelectItem key={type} value={type}>
                        {SKIN_TYPE_DISPLAY[type]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

