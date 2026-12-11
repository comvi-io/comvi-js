"use client";
import NextLink from "next/link";
import { useI18n } from "@comvi/next";
import { Link, useSwitchLocalePath } from "@comvi/next/navigation";
import { routing } from "@/i18n/routing";

export function Switcher() {
  const to = useSwitchLocalePath();
  const { locale } = useI18n();
  const other = locale === "uk" ? "en" : "uk";
  // A switch URL carries the target's prefix: `<Link locale>` hands it over as it is.
  return (
    <>
      <Link href={to("uk")} locale="uk">
        uk
      </Link>{" "}
      {/* Two switcher shapes: one link per locale, and one link to the other locale only. */}
      {routing.locales.map((l) => (
        <Link key={l} href={to(l)} locale={l} data-testid={`switch-${l}`}>
          {l}
        </Link>
      ))}{" "}
      <Link href={to(other)} locale={other} data-testid="switch-toggle">
        {other}
      </Link>{" "}
      {/* A plain next/link to `/`: Next prefetches it with the cookie of the moment. */}
      <NextLink href="/" data-testid="raw-root">
        /
      </NextLink>
    </>
  );
}
