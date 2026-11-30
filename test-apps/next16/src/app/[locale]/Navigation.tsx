"use client";

import { useEffect } from "react";
import NextLink from "next/link";
import { useI18n, Link, usePathname } from "@comvi/next";

export function Navigation() {
  const { t, locale } = useI18n();
  const path = usePathname();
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
      <NextLink href="/de/admin" data-testid="raw-de-admin">
        de (next/link)
      </NextLink>
      {["en", "uk", "de", "ar"].map((l) => (
        <Link key={l} href={path} locale={l} data-testid={`switch-${l}`}>
          {l}
        </Link>
      ))}
    </nav>
  );
}
