"use client";

import { useEffect } from "react";

/**
 * Probe F.1 #7 (lot B-Next): the `routing` prop a Client Component gets from the `[locale]`
 * layout, as `<I18nProvider routing>` does. Counts the distinct `pathnames` objects this
 * document has seen, so the e2e can tell whether the object survives client navigations
 * (the core compiles once per map object).
 */
const seen: object[] = [];

export function RoutingProbe({ routing }: { routing: { pathnames?: object } }) {
  const map = routing.pathnames;
  if (map && !seen.includes(map)) seen.push(map);
  useEffect(() => {
    document.documentElement.dataset.pathnamesObjects = String(seen.length);
  });
  return null;
}
