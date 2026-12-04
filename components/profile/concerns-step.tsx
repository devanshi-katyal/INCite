"use client";

import { Info } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { CONCERN_LABELS, DERM_NUDGE_CONCERNS } from "@/lib/data/concerns";
import { Concern } from "@/lib/schemas";

interface ConcernsStepProps {
  selected: Concern[];
  onToggle: (concern: Concern) => void;
}

export function ConcernsStep({ selected, onToggle }: ConcernsStepProps) {
  const showDermNudge = selected.some((c) => DERM_NUDGE_CONCERNS.includes(c));
  const atLimit = selected.length >= 3;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-foreground">
            What are your top skin goals?
          </h2>
          <p className="text-sm text-muted-foreground">
            Pick 1 to 3 concerns you want products checked for.
          </p>
        </div>
        <span className="text-sm font-medium text-primary">
          {selected.length} of 3 selected
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {Concern.options.map((concern) => {
          const isSelected = selected.includes(concern);
          const disabled = atLimit && !isSelected;
          const info = CONCERN_LABELS[concern];

          return (
            <button
              key={concern}
              type="button"
              aria-pressed={isSelected}
              disabled={disabled}
              onClick={() => onToggle(concern)}
              className={`flex min-h-[44px] flex-col items-start rounded-xl border px-4 py-3 text-left transition-colors ${
                isSelected
                  ? "border-primary bg-accent-soft/70 text-foreground"
                  : "border-border bg-white text-foreground hover:border-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
              }`}
            >
              <span className="text-sm font-medium">{info.label}</span>
              <span className="mt-0.5 text-xs text-muted-foreground">
                {info.description}
              </span>
            </button>
          );
        })}
      </div>

      {showDermNudge ? (
        <Alert className="rounded-xl border-primary/30 bg-accent-soft/50 text-foreground">
          <Info className="size-4 text-primary" aria-hidden="true" />
          <AlertDescription>
            Melasma can be stubborn. A dermatologist can help a lot alongside
            skincare.
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

