"use client";

import { Link, useSwitchLocalePath } from "@comvi/next/navigation";

export function GuideSwitcher() {
  const switchLocalePath = useSwitchLocalePath();
  return (
    <nav>
      {["en", "uk"].map((l) => (
        <Link key={l} href={switchLocalePath(l)} locale={l} data-testid={`guide-${l}`}>
          {l}
        </Link>
      ))}
    </nav>
  );
}
