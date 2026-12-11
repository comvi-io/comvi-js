import { notFound } from "next/navigation";

// A path no page has, under a locale: Next.js renders `[locale]/not-found.tsx` only
// for `notFound()` inside `[locale]`, so this catch-all calls it.
export default function CatchAll() {
  notFound();
}
