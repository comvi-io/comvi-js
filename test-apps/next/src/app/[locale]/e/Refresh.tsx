"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** `data-refreshed` counts the refreshes on screen: it changes together with the refreshed tree. */
export function Refresh() {
  const router = useRouter();
  const [refreshed, setRefreshed] = useState(0);
  const [, startTransition] = useTransition();
  return (
    <button
      data-testid="refresh"
      data-refreshed={refreshed}
      onClick={() =>
        startTransition(() => {
          router.refresh();
          setRefreshed((n) => n + 1);
        })
      }
    >
      refresh
    </button>
  );
}
