"use client";

import { ProfileSummaryCard } from "@/components/profile/profile-summary-card";
import type { SkinProfile } from "@/lib/schemas";

interface ReviewStepProps {
  profile: SkinProfile;
}

export function ReviewStep({ profile }: ReviewStepProps) {
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold text-foreground">
          Review your skin profile
        </h2>
        <p className="text-sm text-muted-foreground">
          Saved only in your browser so you can check products and routines.
        </p>
      </div>

      <ProfileSummaryCard profile={profile} />
    </div>
  );
}

