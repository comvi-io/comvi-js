"use client";

import { usePathname as useNextPathname } from "next/navigation";
import { Link, usePathname } from "@comvi/next";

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
} as const;

export function PathLinks() {
  const pathname = usePathname();
  // Next's own value, for fix round C1 (what the server sees after a rewrite).
  const nextPathname = useNextPathname();
  return (
    <nav>
      <span data-testid="client-pathname">{pathname}</span>
      <span data-testid="next-pathname">{nextPathname}</span>
      {Object.entries(PATH_LINKS).map(([name, href]) => (
        <Link key={name} href={href} data-testid={`go-${name}`}>
          {name}
        </Link>
      ))}
    </nav>
  );
}
