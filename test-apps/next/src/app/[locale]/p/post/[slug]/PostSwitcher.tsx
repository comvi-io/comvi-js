"use client";

import { Link, useSwitchLocalePath } from "@comvi/next/navigation";

/** The documented switcher with translated slugs: `useSwitchLocalePath` + `<Link locale>`. */
export function PostSwitcher() {
  const switchLocalePath = useSwitchLocalePath();
  return (
    <nav>
      {["en", "de", "fr"].map((l) => {
        const href = switchLocalePath(l);
        return href ? (
          <Link key={l} href={href} locale={l} data-testid={`sls-${l}`}>
            {l}
          </Link>
        ) : null;
      })}
    </nav>
  );
}
