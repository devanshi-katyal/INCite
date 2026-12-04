import { ArrowRight, ListChecks, Search } from "lucide-react";
import Link from "next/link";

import { ProfilePromptBanner } from "@/components/profile/profile-summary-card";

const HOW_IT_WORKS_STEPS = [
  {
    number: "1",
    title: "Tell us about your skin",
    description:
      "Answer five quick questions about your skin type, goals, and anything you avoid.",
  },
  {
    number: "2",
    title: "Find your product",
    description:
      "Search by name, scan a barcode, or snap a photo of the ingredient list.",
  },
  {
    number: "3",
    title: "Get a plain-English answer with sources",
    description:
      "See how the ingredients fit your skin, backed by published PubMed studies you can check.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-8 sm:py-12">
      <section className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Is this product actually good for <em className="italic">your</em>{" "}
          skin?
        </h1>
        <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
          We read the research so you don&apos;t have to &mdash; and show you
          every source.
        </p>
      </section>

      <ProfilePromptBanner />

      <section
        aria-label="Primary actions"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        <Link
          href="/analyze"
          className="group flex min-h-[44px] flex-col justify-between gap-4 rounded-2xl border border-border bg-white p-5 shadow-sm transition-colors hover:border-primary/40 hover:bg-secondary/40"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-primary">
              <Search className="size-5" aria-hidden="true" />
            </div>
            <ArrowRight
              className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
              aria-hidden="true"
            />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-foreground">
              Check a product
            </h2>
            <p className="text-sm text-muted-foreground">
              Search a product or scan its label to see how well it suits your
              skin.
            </p>
          </div>
        </Link>

        <Link
          href="/routine"
          className="group flex min-h-[44px] flex-col justify-between gap-4 rounded-2xl border border-border bg-white p-5 shadow-sm transition-colors hover:border-primary/40 hover:bg-secondary/40"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-primary">
              <ListChecks className="size-5" aria-hidden="true" />
            </div>
            <ArrowRight
              className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
              aria-hidden="true"
            />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-foreground">
              Check my routine
            </h2>
            <p className="text-sm text-muted-foreground">
              Spot ingredient clashes, over-exfoliation, and missing steps
              across AM &amp; PM.
            </p>
          </div>
        </Link>
      </section>

      <section aria-labelledby="how-it-works-heading" className="space-y-4">
        <h2
          id="how-it-works-heading"
          className="text-xl font-semibold text-foreground"
        >
          How it works
        </h2>
        <ol className="space-y-3">
          {HOW_IT_WORKS_STEPS.map((step) => (
            <li
              key={step.number}
              className="flex items-start gap-3 rounded-2xl border border-border bg-white p-5 shadow-sm"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-primary">
                {step.number}
              </span>
              <div className="space-y-1">
                <p className="font-medium text-foreground">{step.title}</p>
                <p className="text-sm text-muted-foreground">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
