import { Suspense } from "react";

import { SkinProfileWizard } from "@/components/profile/skin-profile-wizard";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProfilePage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          My skin profile
        </h1>
        <p className="text-sm text-muted-foreground">
          Takes about 2 minutes. Saved privately in your browser.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="space-y-4 rounded-2xl border border-border bg-white p-5 shadow-sm">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        }
      >
        <SkinProfileWizard />
      </Suspense>
    </div>
  );
}

