"use client";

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
} as const;

export function PathLinks() {
  const pathname = usePathname();
  return (
    <nav>
      <span data-testid="client-pathname">{pathname}</span>
      {Object.entries(PATH_LINKS).map(([name, href]) => (
        <Link key={name} href={href} data-testid={`go-${name}`}>
          {name}
        </Link>
      ))}
    </nav>
  );
}
