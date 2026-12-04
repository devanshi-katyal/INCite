import { ListChecks, Search, User } from "lucide-react";
import Link from "next/link";

const NAV_ITEMS = [
  {
    href: "/analyze",
    label: "Check a product",
    icon: Search,
  },
  {
    href: "/routine",
    label: "Check my routine",
    icon: ListChecks,
  },
  {
    href: "/profile",
    label: "My skin",
    icon: User,
  },
] as const;

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-white/90 backdrop-blur-sm">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-2 sm:py-3">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center px-1 text-lg font-semibold tracking-tight text-primary"
        >
          INCIte
        </Link>

        <nav
          aria-label="Main navigation"
          className="flex items-center gap-1 sm:gap-2"
        >
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] leading-tight text-foreground transition-colors hover:bg-secondary hover:text-primary sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm sm:font-medium"
            >
              <Icon className="size-4 shrink-0 sm:hidden" aria-hidden="true" />
              <span className="text-center">{label}</span>
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
