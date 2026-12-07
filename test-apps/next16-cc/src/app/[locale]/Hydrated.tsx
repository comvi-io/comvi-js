"use client";
import { useEffect } from "react";

// The smoke specs wait for this: the layout's client tree has hydrated.
export function Hydrated() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = "1";
  }, []);
  return null;
}
