"use client";

import { useEffect } from "react";
import NextLink from "next/link";
import { useI18n } from "@comvi/next";
import { Link, usePathname, useSwitchLocalePath } from "@comvi/next/navigation";

export function Navigation() {
  const { t, locale } = useI18n();
  const path = usePathname();
  // Lot C1 D: a layout switcher on useSwitchLocalePath (the named limit: in the server HTML
  // it has the untranslated slug of a page that gives `<LocaleParams>`).
  const switchLocalePath = useSwitchLocalePath();
  // The e2e waits for this: the layout's client tree has hydrated.
  useEffect(() => {
    document.documentElement.dataset.hydrated = "1";
  }, []);
  return (
    <nav>
      <span data-testid="nav-locale">{locale}</span>
      <Link href="/" data-testid="nav-home">
        {t("nav.home")}
      </Link>
      <Link href="/admin" data-testid="nav-admin">
        {t("nav.namespaces")}
      </Link>
      {/* A plain next/link, bypassing Comvi's API: the routing contract still records the
          locale it lands on (2.4, the client write in Next). */}
      {/* Not in the lot D1 domains variant: there `/de/…` is another domain's, which a plain
          next/link prefetches across origins (README, Domains: use Comvi's <Link>). */}
      {process.env.NEXT_PUBLIC_COMVI_E2E_D1 !== "1" && (
        <NextLink href="/de/admin" data-testid="raw-de-admin">
          de (next/link)
        </NextLink>
      )}
      {["en", "uk", "de", "ar"].map((l) => (
        <Link key={l} href={path} locale={l} data-testid={`switch-${l}`}>
          {l}
        </Link>
      ))}
      {/* A switcher that shows only the other locale: after each switch the address bar
          shows the public URL. */}
      <Link href={path} locale={locale === "uk" ? "en" : "uk"} data-testid="switch-toggle">
        {locale === "uk" ? "en" : "uk"}
      </Link>
      {/* Lot C1 fix BLOCKER: the same switch with an object href (a pathname with brackets
          that is not a key is a literal path, never a template). */}
      <Link
        href={{ pathname: path, query: { from: "obj" } }}
        locale="en"
        data-testid="switch-obj-en"
      >
        en (object)
      </Link>
      {/* The same page with another query: Next re-renders no layout for it. */}
      <Link href={`${path}?sort=price`} data-testid="nav-same-query">
        sort
      </Link>
      {["en", "de"].map((l) => (
        <span key={l} data-testid={`lsw-${l}`}>
          {switchLocalePath(l)}
        </span>
      ))}
    </nav>
  );
}
