"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ConcernsStep } from "@/components/profile/concerns-step";
import { ReviewStep } from "@/components/profile/review-step";
import { SafetyStep } from "@/components/profile/safety-step";
import {
  type SensitivityChoice,
  SensitivityStep,
} from "@/components/profile/sensitivity-step";
import {
  deriveSkinType,
  SkinTypeStep,
} from "@/components/profile/skin-type-step";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useSkinProfile } from "@/hooks/use-skin-profile";
import {
  type Concern,
  type RxMedication,
  SkinProfile,
  type SkinType,
} from "@/lib/schemas";

const TOTAL_STEPS = 5;

function getSafeNextPath(nextParam: string | null): string {
  if (!nextParam) {
    return "/analyze";
  }
  if (!nextParam.startsWith("/") || nextParam.startsWith("//")) {
    return "/analyze";
  }
  return nextParam;
}

interface WizardInnerProps {
  initialProfile: SkinProfile | null;
  onSave: (profile: SkinProfile) => void;
  nextPath: string;
}

function WizardInner({ initialProfile, onSave, nextPath }: WizardInnerProps) {
  const router = useRouter();
  const [step, setStep] = useState(1);

  const [q1, setQ1] = useState<SkinType | null>(null);
  const [q2, setQ2] = useState<SkinType | null>(null);
  const [skinType, setSkinType] = useState<SkinType | null>(
    initialProfile?.skinType ?? null,
  );

  const [sensitivityChoice, setSensitivityChoice] =
    useState<SensitivityChoice | null>(
      initialProfile ? (initialProfile.isSensitive ? "often" : "rarely") : null,
    );
  const [isSensitive, setIsSensitive] = useState<boolean | null>(
    initialProfile ? initialProfile.isSensitive : null,
  );

  const [concerns, setConcerns] = useState<Concern[]>(
    initialProfile?.concerns ?? [],
  );

  const [pregnancyStatus, setPregnancyStatus] = useState<
    SkinProfile["pregnancyStatus"] | null
  >(initialProfile?.pregnancyStatus ?? null);
  const [currentRx, setCurrentRx] = useState<RxMedication[]>(
    initialProfile?.currentRx ?? [],
  );
  const [knownAllergies, setKnownAllergies] = useState<string[]>(
    initialProfile?.knownAllergies ?? [],
  );

  const handleQ1Change = (value: SkinType) => {
    setQ1(value);
    if (q2) {
      setSkinType(deriveSkinType(value, q2));
    }
  };

  const handleQ2Change = (value: SkinType) => {
    setQ2(value);
    if (q1) {
      setSkinType(deriveSkinType(q1, value));
    }
  };

  const handleToggleConcern = (concern: Concern) => {
    setConcerns((prev) => {
      if (prev.includes(concern)) {
        return prev.filter((item) => item !== concern);
      }
      if (prev.length >= 3) {
        return prev;
      }
      return [...prev, concern];
    });
  };

  const handleToggleRx = (rx: RxMedication) => {
    setCurrentRx((prev) =>
      prev.includes(rx) ? prev.filter((item) => item !== rx) : [...prev, rx],
    );
  };

  const handleAddAllergy = (allergy: string) => {
    setKnownAllergies((prev) => [...prev, allergy]);
  };

  const handleRemoveAllergy = (allergy: string) => {
    setKnownAllergies((prev) => prev.filter((item) => item !== allergy));
  };

  const isStepValid = (() => {
    switch (step) {
      case 1:
        return skinType !== null;
      case 2:
        return isSensitive !== null;
      case 3:
        return concerns.length >= 1 && concerns.length <= 3;
      case 4:
        return pregnancyStatus !== null;
      case 5:
        return (
          skinType !== null &&
          isSensitive !== null &&
          concerns.length >= 1 &&
          pregnancyStatus !== null
        );
      default:
        return false;
    }
  })();

  const draftProfile: SkinProfile | null =
    skinType !== null &&
    isSensitive !== null &&
    concerns.length >= 1 &&
    pregnancyStatus !== null
      ? {
          version: 1,
          skinType,
          isSensitive,
          concerns,
          pregnancyStatus,
          currentRx,
          knownAllergies,
        }
      : null;

  const handleSave = () => {
    if (!draftProfile) {
      return;
    }
    const valid = SkinProfile.parse(draftProfile);
    onSave(valid);
    toast("Profile saved");
    router.push(nextPath);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
          <span>
            Step {step} of {TOTAL_STEPS}
          </span>
          <span>{Math.round((step / TOTAL_STEPS) * 100)}%</span>
        </div>
        <Progress value={(step / TOTAL_STEPS) * 100} />
      </div>

      <div className="rounded-2xl border border-border bg-white p-5 shadow-sm">
        {step === 1 ? (
          <SkinTypeStep
            q1={q1}
            q2={q2}
            skinType={skinType}
            onQ1Change={handleQ1Change}
            onQ2Change={handleQ2Change}
            onOverrideChange={setSkinType}
          />
        ) : null}

        {step === 2 ? (
          <SensitivityStep
            value={sensitivityChoice}
            onChange={(choice, sensitive) => {
              setSensitivityChoice(choice);
              setIsSensitive(sensitive);
            }}
          />
        ) : null}

        {step === 3 ? (
          <ConcernsStep selected={concerns} onToggle={handleToggleConcern} />
        ) : null}

        {step === 4 ? (
          <SafetyStep
            pregnancyStatus={pregnancyStatus}
            currentRx={currentRx}
            knownAllergies={knownAllergies}
            onPregnancyChange={setPregnancyStatus}
            onToggleRx={handleToggleRx}
            onAddAllergy={handleAddAllergy}
            onRemoveAllergy={handleRemoveAllergy}
          />
        ) : null}

        {step === 5 && draftProfile ? (
          <ReviewStep profile={draftProfile} />
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={step === 1}
          onClick={() => setStep((prev) => Math.max(1, prev - 1))}
          className="min-h-[44px] px-5"
        >
          Back
        </Button>

        {step < TOTAL_STEPS ? (
          <Button
            type="button"
            disabled={!isStepValid}
            onClick={() => setStep((prev) => Math.min(TOTAL_STEPS, prev + 1))}
            className="min-h-[44px] px-6"
          >
            Next
          </Button>
        ) : (
          <Button
            type="button"
            disabled={!draftProfile}
            onClick={handleSave}
            className="min-h-[44px] px-6"
          >
            Save my profile
          </Button>
        )}
      </div>
    </div>
  );
}

export function SkinProfileWizard() {
  const searchParams = useSearchParams();
  const { profile, setProfile, isLoaded } = useSkinProfile();
  const nextPath = getSafeNextPath(searchParams.get("next"));

  if (!isLoaded) {
    return null;
  }

  return (
    <WizardInner
      key={profile ? "saved" : "new"}
      initialProfile={profile}
      onSave={setProfile}
      nextPath={nextPath}
    />
  );
}
