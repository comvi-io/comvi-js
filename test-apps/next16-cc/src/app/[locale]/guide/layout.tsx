import { Suspense, type ReactNode } from "react";

/** Cache Components needs the boundary: the slot reads the URL's `slug`. */
export default function Layout(props: { children: ReactNode; switcher: ReactNode }) {
  return (
    <>
      <header>
        <Suspense>{props.switcher}</Suspense>
      </header>
      <Suspense>{props.children}</Suspense>
    </>
  );
}
