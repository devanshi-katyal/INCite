"use client";

import { X } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { RxMedication, SkinProfile } from "@/lib/schemas";

type PregnancyStatus = SkinProfile["pregnancyStatus"];

const PREGNANCY_OPTIONS: { value: PregnancyStatus; label: string }[] = [
  { value: "pregnant_or_breastfeeding", label: "Pregnant or breastfeeding" },
  { value: "no", label: "No" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const RX_OPTIONS: { value: RxMedication; label: string }[] = [
  { value: "tretinoin", label: "Tretinoin (Retin-A)" },
  { value: "adapalene", label: "Adapalene (Differin)" },
  { value: "tazarotene", label: "Tazarotene" },
  { value: "isotretinoin_oral", label: "Isotretinoin tablets (Accutane)" },
  { value: "benzoyl_peroxide_rx", label: "Prescription benzoyl peroxide" },
  { value: "clindamycin", label: "Clindamycin" },
  { value: "azelaic_acid_rx", label: "Prescription azelaic acid" },
  { value: "hydroquinone", label: "Hydroquinone" },
];

interface SafetyStepProps {
  pregnancyStatus: PregnancyStatus | null;
  currentRx: RxMedication[];
  knownAllergies: string[];
  onPregnancyChange: (value: PregnancyStatus) => void;
  onToggleRx: (rx: RxMedication) => void;
  onAddAllergy: (allergy: string) => void;
  onRemoveAllergy: (allergy: string) => void;
}

export function SafetyStep({
  pregnancyStatus,
  currentRx,
  knownAllergies,
  onPregnancyChange,
  onToggleRx,
  onAddAllergy,
  onRemoveAllergy,
}: SafetyStepProps) {
  const [allergyDraft, setAllergyDraft] = useState("");
  const [allergyError, setAllergyError] = useState<string | null>(null);

  const handleAdd = () => {
    const trimmed = allergyDraft.trim();
    if (trimmed.length < 2) {
      setAllergyError("Please enter at least 2 characters.");
      return;
    }
    if (trimmed.length > 60) {
      setAllergyError("Keep allergy names under 60 characters.");
      return;
    }
    if (knownAllergies.length >= 10) {
      setAllergyError("You can add up to 10 allergies.");
      return;
    }
    if (
      knownAllergies.some(
        (existing) => existing.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      setAllergyError("Already added.");
      return;
    }
    onAddAllergy(trimmed);
    setAllergyDraft("");
    setAllergyError(null);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold text-foreground">
          Safety &amp; sensitivities
        </h2>
        <p className="text-sm text-muted-foreground">
          Used to flag ingredients that may clash with medications, pregnancy,
          or known allergies.
        </p>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-foreground">
          Are you currently pregnant or breastfeeding?
        </legend>
        <RadioGroup
          value={pregnancyStatus ?? ""}
          onValueChange={(value) => onPregnancyChange(value as PregnancyStatus)}
          className="gap-2.5"
        >
          {PREGNANCY_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-border bg-white px-4 py-3 text-sm transition-colors hover:border-primary/40 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent-soft/50"
            >
              <RadioGroupItem value={opt.value} id={`preg-${opt.value}`} />
              <span>{opt.label}</span>
            </label>
          ))}
        </RadioGroup>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-foreground">
          Any current prescription skin treatments? (optional)
        </legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {RX_OPTIONS.map((opt) => {
            const checked = currentRx.includes(opt.value);
            return (
              <label
                key={opt.value}
                className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-border bg-white px-3.5 py-2.5 text-sm transition-colors hover:border-primary/40"
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => onToggleRx(opt.value)}
                />
                <span>{opt.label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-2.5">
        <label
          htmlFor="known-allergy-input"
          className="block text-sm font-medium text-foreground"
        >
          Known ingredient allergies (optional, max 10)
        </label>
        <div className="flex gap-2">
          <Input
            id="known-allergy-input"
            value={allergyDraft}
            placeholder="e.g. fragrance, lanolin"
            disabled={knownAllergies.length >= 10}
            onChange={(e) => {
              setAllergyDraft(e.target.value);
              if (allergyError) {
                setAllergyError(null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAdd();
              }
            }}
            className="min-h-[44px] bg-white"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={handleAdd}
            disabled={knownAllergies.length >= 10}
            className="min-h-[44px] shrink-0 px-4"
          >
            Add
          </Button>
        </div>

        {allergyError ? (
          <p className="text-xs text-destructive">{allergyError}</p>
        ) : null}

        {knownAllergies.length > 0 ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {knownAllergies.map((item) => (
              <Badge
                key={item}
                variant="secondary"
                className="gap-1.5 py-1 pr-1.5 pl-3 text-sm"
              >
                <span>{item}</span>
                <button
                  type="button"
                  aria-label={`Remove ${item}`}
                  onClick={() => onRemoveAllergy(item)}
                  className="inline-flex size-5 items-center justify-center rounded-full hover:bg-black/10"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </Badge>
            ))}
          </div>
        ) : null}
      </div>

      <p className="text-xs text-muted-foreground">
        This stays on your device. We never store it.
      </p>
    </div>
  );
}
