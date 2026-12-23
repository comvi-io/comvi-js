"use client";

import { Link, useSwitchLocalePath } from "@comvi/next/navigation";

/** One switcher component, rendered by the header (a parallel route) and by the page. */
export function EntrySwitcher({ id }: { id: string }) {
  const switchLocalePath = useSwitchLocalePath();
  return (
    <nav>
      {["en", "de", "fr"].map((l) => (
        <Link key={l} href={switchLocalePath(l)} locale={l} data-testid={`${id}-${l}`}>
          {l}
        </Link>
      ))}
    </nav>
  );
}
