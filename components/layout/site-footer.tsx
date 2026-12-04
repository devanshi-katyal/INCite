import Link from "next/link";

import { DISCLAIMER } from "@/lib/data/copy";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background py-6">
      <div className="mx-auto flex max-w-4xl flex-col gap-2 px-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>{DISCLAIMER}</p>
        <Link
          href="/about"
          className="inline-flex min-h-[44px] shrink-0 items-center font-medium text-foreground underline-offset-4 hover:underline sm:min-h-0"
        >
          About INCIte
        </Link>
      </div>
    </footer>
  );
}

