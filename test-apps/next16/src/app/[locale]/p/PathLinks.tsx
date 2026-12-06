"use client";

import NextLink from "next/link";
import { usePathname as useNextPathname } from "next/navigation";
import { Link, usePathname } from "@comvi/next/navigation";

/** Links to every page of the pathnames fixture, by canonical href; the client e2e clicks them. */
export const PATH_LINKS = {
  about: "/p/about",
  slug: "/p/blog/hello",
  rest: "/p/docs/a/b",
  owner: "/p/news/sale",
  news: "/p/news/7",
  sibling: "/p/blog/new",
  umlaut: "/p/blog/%C3%BC",
  slash: "/p/blog/a%2Fb",
  catch: "/catch/x",
  help: "/p/artikel/help",
  readme: "/p/readme",
  old: "/p/x/old",
  dyn: "/p/x/dyn",
  only: "/p/only",
  outside: "/outside",
  post: "/p/post/hello",
} as const;

export function PathLinks() {
  const pathname = usePathname();
  // Next's own value, for fix round C1 (what the server sees after a rewrite).
  const nextPathname = useNextPathname();
  return (
    <nav>
      <span data-testid="client-pathname">{pathname}</span>
      {/* Not in the domains variant: its prerendered page of the custom-prefix locale (review
          R2c B1) must hydrate cleanly, and Next's own value is the INTERNAL path there (the
          code, `/uk/…`, where the browser has `/ua/…`), a mismatch of Next's, not Comvi's. */}
      {process.env.NEXT_PUBLIC_COMVI_E2E_D1 !== "1" && (
        <span data-testid="next-pathname">{nextPathname}</span>
      )}
      {Object.entries(PATH_LINKS).map(([name, href]) => (
        <Link key={name} href={href} data-testid={`go-${name}`}>
          {name}
        </Link>
      ))}
      {/* Lot C1 C: a template href; the e2e clicks it. */}
      <Link
        href={{ pathname: "/p/blog/[slug]", params: { slug: "tmpl x" } }}
        data-testid="go-template"
      >
        template
      </Link>
      {/* Lot C1 A: plain next/links to URLs the middleware answers with a 404 (not prefetched:
          a prefetch 404 is a console error on every page; the e2e sends prefetch requests
          itself). */}
      <NextLink href="/de/p/only" prefetch={false} data-testid="raw-de-only">
        de only
      </NextLink>
      {/* The client's cookie rule: a plain next/link to another locale's URL of a page that has
          no German URL. */}
      <NextLink href="/fr/p/seulement" prefetch={false} data-testid="raw-fr-only">
        fr only
      </NextLink>
      <NextLink href="/de/outside" prefetch={false} data-testid="raw-de-outside">
        de outside
      </NextLink>
    </nav>
  );
}
