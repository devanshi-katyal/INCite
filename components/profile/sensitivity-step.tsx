"use client";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export type SensitivityChoice = "often" | "sometimes" | "rarely";

const SENSITIVITY_OPTIONS: {
  value: SensitivityChoice;
  label: string;
  helper: string;
}[] = [
  {
    value: "often",
    label: "Often",
    helper:
      "Fragrance, strong actives, or new products frequently bother my skin.",
  },
  {
    value: "sometimes",
    label: "Sometimes",
    helper: "Occasional stinging or redness when trying stronger formulas.",
  },
  {
    value: "rarely",
    label: "Rarely or never",
    helper: "My skin handles most everyday skincare without reacting.",
  },
];

interface SensitivityStepProps {
  value: SensitivityChoice | null;
  onChange: (choice: SensitivityChoice, isSensitive: boolean) => void;
}

export function SensitivityStep({ value, onChange }: SensitivityStepProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold text-foreground">
          Do skincare products often sting, burn, itch or turn your skin red?
        </h2>
        <p className="text-sm text-muted-foreground">
          This helps us highlight potential irritants like fragrance or
          high-strength drying alcohol.
        </p>
      </div>

      <RadioGroup
        value={value ?? ""}
        onValueChange={(next) => {
          const choice = next as SensitivityChoice;
          onChange(choice, choice !== "rarely");
        }}
        className="gap-3"
      >
        {SENSITIVITY_OPTIONS.map((opt) => (
          <label
            key={opt.value}
            className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-border bg-white px-4 py-3.5 transition-colors hover:border-primary/40 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent-soft/50"
          >
            <RadioGroupItem
              value={opt.value}
              id={`sensitivity-${opt.value}`}
              className="mt-0.5"
            />
            <span className="space-y-0.5">
              <span className="block text-sm font-medium text-foreground">
                {opt.label}
              </span>
              <span className="block text-xs text-muted-foreground">
                {opt.helper}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}
