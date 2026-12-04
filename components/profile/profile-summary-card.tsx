"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useSkinProfile } from "@/hooks/use-skin-profile";
import { CONCERN_LABELS } from "@/lib/data/concerns";
import { SKIN_TYPE_TEXT } from "@/lib/data/copy";
import type { RxMedication, SkinProfile } from "@/lib/schemas";

const RX_LABELS: Record<RxMedication, string> = {
  tretinoin: "Tretinoin (Retin-A)",
  adapalene: "Adapalene (Differin)",
  tazarotene: "Tazarotene",
  isotretinoin_oral: "Isotretinoin tablets (Accutane)",
  benzoyl_peroxide_rx: "Prescription benzoyl peroxide",
  clindamycin: "Clindamycin",
  azelaic_acid_rx: "Prescription azelaic acid",
  hydroquinone: "Hydroquinone",
};

const PREGNANCY_LABELS: Record<SkinProfile["pregnancyStatus"], string> = {
  pregnant_or_breastfeeding: "Pregnant or breastfeeding",
  no: "No",
  prefer_not_to_say: "Prefer not to say",
};

interface ProfileSummaryCardProps {
  profile: SkinProfile;
  compact?: boolean;
}

export function ProfileSummaryCard({
  profile,
  compact = false,
}: ProfileSummaryCardProps) {
  const skinLabel = profile.isSensitive
    ? `sensitive, ${SKIN_TYPE_TEXT[profile.skinType]}`
    : SKIN_TYPE_TEXT[profile.skinType];
  const concernNames = profile.concerns.map((c) => CONCERN_LABELS[c].label);

  if (compact) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-white px-4 py-3 text-sm shadow-sm">
        <p className="text-foreground">
          <span className="text-muted-foreground">Based on:</span> {skinLabel}{" "}
          skin &middot; {concernNames.join(", ")}
        </p>
        <Link
          href="/profile"
          className="inline-flex min-h-[44px] items-center font-medium text-primary underline-offset-4 hover:underline sm:min-h-0"
        >
          Edit
        </Link>
      </div>
    );
  }

  return (
    <Card className="rounded-2xl border bg-white p-5 shadow-sm">
      <CardContent className="space-y-4 p-0">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Skin type
          </p>
          <p className="mt-1 text-base font-medium capitalize text-foreground">
            {skinLabel} skin
          </p>
        </div>

        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Goals
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {concernNames.map((label) => (
              <Badge key={label} variant="secondary">
                {label}
              </Badge>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Pregnancy / breastfeeding
          </p>
          <p className="mt-1 text-sm text-foreground">
            {PREGNANCY_LABELS[profile.pregnancyStatus]}
          </p>
        </div>

        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Prescription treatments
          </p>
          {profile.currentRx.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {profile.currentRx.map((rx) => (
                <Badge key={rx} variant="outline">
                  {RX_LABELS[rx]}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">None selected</p>
          )}
        </div>

        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Known allergies
          </p>
          {profile.knownAllergies.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {profile.knownAllergies.map((item) => (
                <Badge key={item} variant="outline">
                  {item}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">None added</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function ProfilePromptBanner() {
  const { profile, isLoaded } = useSkinProfile();

  if (!isLoaded || profile) {
    return null;
  }

  return (
    <Link
      href="/profile"
      className="flex min-h-[44px] items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-accent-soft px-4 py-3 text-sm font-medium text-primary transition-colors hover:bg-secondary"
    >
      <span>Start with a 2-minute skin profile</span>
      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
    </Link>
  );
}

