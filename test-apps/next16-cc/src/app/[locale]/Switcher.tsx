"use client";
import { Link, useSwitchLocalePath } from "@comvi/next/navigation";

export function Switcher() {
  const to = useSwitchLocalePath();
  // A switch URL carries the target's prefix: `<Link locale>` hands it over as it is.
  return (
    <Link href={to("uk")} locale="uk">
      uk
    </Link>
  );
}
