import type { ReactNode } from "react";

/** A page outside i18n (`"/outside": false`): outside `app/[locale]`, with its own root layout. */
export default function OutsideLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
