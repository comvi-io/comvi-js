import type { ReactNode } from "react";
import { connection } from "next/server";
import { Link } from "@comvi/next/navigation";
import { Refresh } from "./Refresh";

/** A header in a layout: its switcher is the parallel route `@switcher`. */
export default async function Layout({
  children,
  switcher,
}: {
  children: ReactNode;
  switcher: ReactNode;
}) {
  await connection();
  return (
    <>
      <header>{switcher}</header>
      <Link
        href={{ pathname: "/e/entry/[slug]", params: { slug: "world" } }}
        data-testid="go-world"
      >
        world
      </Link>
      <Link href={{ pathname: "/e/tag/[slug]", params: { slug: "red" } }} data-testid="go-tag">
        tag
      </Link>
      <Link href={{ pathname: "/e/entry/[slug]", params: { slug: "late" } }} data-testid="go-late">
        late
      </Link>
      <Link href="/p/about" data-testid="go-away">
        away
      </Link>
      <Link href="/e" data-testid="go-home">
        home
      </Link>
      <Link href="/e/plain" data-testid="go-plain">
        plain
      </Link>
      <Refresh />
      {children}
    </>
  );
}
