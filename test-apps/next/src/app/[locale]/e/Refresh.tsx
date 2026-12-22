"use client";

import { useRouter } from "next/navigation";

export function Refresh() {
  const router = useRouter();
  return (
    <button data-testid="refresh" onClick={() => router.refresh()}>
      refresh
    </button>
  );
}
